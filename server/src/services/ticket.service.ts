// Ticket lifecycle — every rule and message mirrors the prototype's store actions.
import { Types } from 'mongoose';

type FilterQuery<_T = any> = Record<string, any>;
import {
  canApproveTicket,
  canEditTicket,
  canParticipate,
  canViewTicket,
  editTicketSchema,
  formatTicketNo,
  isDueSoon,
  isOverdue,
  PRIORITY_META,
  taskFormSchema,
  type ActivityFeedItem,
  type ActivityType,
  type Ticket as TicketDTO,
  type TicketListItem,
  type User as UserDTO,
} from '@vfi/shared';
import { Department, Draft, Ticket, User } from '../db/models';
import { badRequest, conflict, forbidden, HttpError, notFound, parse, toDTO } from '../lib/http';
import { logger } from '../lib/logger';
import { emitTicketChanged } from '../realtime/socket';
import { approverIds, notify } from './notify.service';
import { getSettings, reserveSequence } from './settings.service';
import { buildKey, storage } from './storage.service';

const newId = () => new Types.ObjectId().toHexString();

const activity = (type: ActivityType, userId: string, message: string, meta?: Record<string, unknown>) => ({
  _id: newId(),
  type,
  userId,
  message,
  createdAt: new Date(),
  ...(meta ? { meta } : {}),
});

/** Mongo filter for the tickets a user may see (prototype `Uy`). */
export function scopeFilter(user: UserDTO): FilterQuery<any> {
  if (user.role === 'super_admin') return {};
  if (user.role === 'manager') return { $or: [{ departmentId: { $in: user.managedDeptIds } }, { assignedById: user.id }] };
  return { assigneeId: user.id };
}

type TicketDoc = Record<string, any> & {
  _id: string;
  ticketNo: string;
  title: string;
  status: TicketDTO['status'];
  assigneeId: string;
  assignedById: string;
  departmentId: string;
};

const asRule = (t: TicketDoc) => ({ ...t, id: t._id }) as any;

async function load(id: string): Promise<TicketDoc> {
  const t = await Ticket.findOne({ $or: [{ _id: id }, { ticketNo: id }] }).lean();
  if (!t) throw notFound('Ticket not found');
  return t as unknown as TicketDoc;
}

/** Apply an update only if the ticket is still in the status we validated against. */
async function guardedUpdate(t: TicketDoc, update: Record<string, unknown>) {
  const res = await Ticket.findOneAndUpdate({ _id: t._id, status: t.status }, update, { returnDocument: 'after', lean: true });
  if (!res) throw conflict('This ticket was just updated by someone else. Refresh and try again.');
  emitTicketChanged(res as any);
  return toDTO<TicketDTO>(res);
}

async function storeFiles(files: Express.Multer.File[], prefix: string, userId: string, context: 'brief' | 'submission' | 'general') {
  const out = [];
  for (const f of files) {
    const id = newId();
    // multer decodes multipart filenames as latin1; restore UTF-8 names.
    const name = Buffer.from(f.originalname, 'latin1').toString('utf8');
    const key = buildKey(prefix, id, name);
    await storage.put(key, f.buffer, f.mimetype);
    out.push({ _id: id, name, size: f.size, mime: f.mimetype || 'application/octet-stream', storageKey: key, context, uploadedBy: userId, uploadedAt: new Date() });
  }
  return out;
}

// ---------------------------------------------------------------- reads

const LIST_PROJECTION = {
  description: 0,
  instructions: 0,
  activity: 0,
  'submissions.attachments': 0,
};

export async function listTickets(user: UserDTO): Promise<TicketListItem[]> {
  const rows = await Ticket.aggregate([
    { $match: scopeFilter(user) },
    { $sort: { createdAt: -1 } },
    {
      $addFields: {
        attachmentCount: { $size: '$attachments' },
        commentCount: { $size: '$comments' },
      },
    },
    { $project: { ...LIST_PROJECTION, attachments: 0, comments: 0 } },
  ]);
  return toDTO<TicketListItem[]>(rows);
}

export async function getTicket(user: UserDTO, id: string): Promise<TicketDTO> {
  const t = await load(id);
  if (!canViewTicket(user, asRule(t))) throw new HttpError(403, "You don't have access to this ticket");
  return toDTO<TicketDTO>(t);
}

/** Most recent activity across the tickets a user can see (optionally one assignee's tickets). */
export async function activityFeed(user: UserDTO, opts: { limit: number; assigneeId?: string; mine?: boolean }): Promise<ActivityFeedItem[]> {
  const match: FilterQuery<any> = { ...scopeFilter(user) };
  if (opts.assigneeId) match.assigneeId = opts.assigneeId;
  if (opts.mine) match.assigneeId = user.id;
  const rows = await Ticket.aggregate([
    { $match: match },
    { $project: { ticketNo: 1, title: 1, activity: 1 } },
    { $unwind: '$activity' },
    { $sort: { 'activity.createdAt': -1 } },
    { $limit: Math.min(Math.max(opts.limit, 1), 100) },
  ]);
  return rows.map((r) => ({ ticketId: r._id, ticketNo: r.ticketNo, title: r.title, activity: toDTO(r.activity) }));
}

// ---------------------------------------------------------------- create

export async function createTasks(me: UserDTO, input: unknown, files: Express.Multer.File[], draftId?: string) {
  if (me.role !== 'super_admin' && me.role !== 'manager') throw forbidden('You do not have permission to create tasks');
  const form = parse(taskFormSchema, input);
  const settings = await getSettings();
  if (!settings.categories.includes(form.category)) throw badRequest('Select a category', { category: 'Select a category' });
  if (!(await Department.exists({ _id: form.departmentId }))) throw badRequest('Select a department', { departmentId: 'Select a department' });

  const assigneeIds = Array.from(new Set(form.assigneeIds));
  const scope: FilterQuery<any> = { role: 'employee', status: 'active' };
  if (me.role === 'manager') scope.departmentId = { $in: me.managedDeptIds };
  const allowed = await User.find({ ...scope, _id: { $in: assigneeIds } }, { name: 1, departmentId: 1 }).lean();
  const allowedMap = new Map(allowed.map((u) => [u._id, u]));
  const outside = assigneeIds.find((id) => !allowedMap.has(id));
  if (outside) {
    const u = await User.findById(outside, { name: 1 }).lean();
    throw badRequest(`${u?.name ?? 'Unknown'} is outside your assignment scope`);
  }

  const brief = await storeFiles(files, 'briefs', me.id, 'brief');

  // Reserve ticket numbers atomically; skip any number that somehow already exists.
  const year = new Date().getFullYear();
  const numbers: string[] = [];
  let { first, settings: s } = await reserveSequence(assigneeIds.length);
  let seq = first;
  let pending = assigneeIds.length;
  for (let guard = 0; pending > 0 && guard < 50; guard++) {
    const batch = Array.from({ length: pending }, (_, i) => formatTicketNo(s.ticketPrefix, year, seq + i, s.ticketPadding));
    const taken = new Set((await Ticket.find({ ticketNo: { $in: batch } }, { ticketNo: 1 }).lean()).map((t) => t.ticketNo));
    for (const no of batch) if (!taken.has(no)) numbers.push(no);
    pending = assigneeIds.length - numbers.length;
    if (pending > 0) ({ first: seq, settings: s } = await reserveSequence(pending));
  }

  const groupId = assigneeIds.length > 1 ? newId() : null;
  const now = new Date();
  const docs = assigneeIds.map((uid, i) => {
    const assignee = allowedMap.get(uid)!;
    return {
      _id: newId(),
      ticketNo: numbers[i],
      groupId,
      title: form.title,
      description: form.description,
      instructions: form.instructions,
      category: form.category,
      departmentId: assignee.departmentId || form.departmentId,
      assigneeId: uid,
      assignedById: me.id,
      priority: form.priority,
      status: 'new',
      progress: 0,
      startDate: form.startDate,
      dueDate: form.dueDate,
      createdAt: now,
      updatedAt: now,
      attachments: brief.map((a) => ({ ...a, _id: newId() })),
      comments: [],
      submissions: [],
      flags: {},
      activity: [activity('created', me.id, 'Task created'), activity('assigned', me.id, `Assigned to ${assignee.name}`, { assigneeId: uid })],
    };
  });
  await Ticket.insertMany(docs);
  if (draftId) await Draft.deleteOne({ _id: draftId, ownerId: me.id });

  for (const t of docs) {
    emitTicketChanged(t);
    await notify({
      userIds: [t.assigneeId],
      type: 'assigned',
      title: 'New task assigned',
      message: `${t.ticketNo} · ${t.title} — due ${t.dueDate}`,
      ticketId: t._id,
      excludeUserId: me.id,
    });
  }
  return toDTO<TicketDTO[]>(docs);
}

// ---------------------------------------------------------------- employee actions

export async function startTask(me: UserDTO, id: string) {
  const t = await load(id);
  if (t.assigneeId !== me.id) throw forbidden('Only the assigned employee can start this task');
  if (t.status !== 'new') throw badRequest('This task has already been started');
  const now = new Date();
  const out = await guardedUpdate(t, {
    $set: { status: 'in_progress', startedAt: now, updatedAt: now, progress: Math.max(t.progress ?? 0, 5) },
    $push: { activity: activity('started', me.id, 'Started work · status changed to In Progress') },
  });
  await notify({
    userIds: [t.assignedById],
    type: 'status_changed',
    title: 'Work started',
    message: `${me.name} started ${t.ticketNo} · ${t.title}`,
    ticketId: t._id,
    excludeUserId: me.id,
  });
  return out;
}

export async function updateProgress(me: UserDTO, id: string, progress: number, note: string) {
  const t = await load(id);
  if (t.assigneeId !== me.id) throw forbidden('Only the assigned employee can update progress');
  if (t.status !== 'in_progress' && t.status !== 'revision_required') {
    throw badRequest(t.status === 'new' ? 'Start the task before updating progress' : 'Progress cannot be changed in the current status');
  }
  const p = Math.max(0, Math.min(100, Math.round(progress)));
  const now = new Date();
  const push: Record<string, unknown> = {
    activity: activity('progress', me.id, `Progress updated to ${p}%${note ? ` — ${note}` : ''}`, { progress: p }),
  };
  if (note) push.comments = { _id: newId(), userId: me.id, text: `Progress update (${p}%): ${note}`, createdAt: now };
  return guardedUpdate(t, { $set: { progress: p, updatedAt: now }, $push: push });
}

export async function addComment(me: UserDTO, id: string, text: string) {
  const t = await load(id);
  if (!canParticipate(me, asRule(t))) throw forbidden('You cannot comment on this ticket');
  if (!text.trim()) throw badRequest('Comment cannot be empty');
  const now = new Date();
  const res = await Ticket.findByIdAndUpdate(
    t._id,
    {
      $set: { updatedAt: now },
      $push: { comments: { _id: newId(), userId: me.id, text: text.trim(), createdAt: now }, activity: activity('comment', me.id, 'Added a comment') },
    },
    { returnDocument: 'after', lean: true },
  );
  emitTicketChanged(res as any);
  await notify({
    userIds: [t.assigneeId, t.assignedById],
    type: 'comment',
    title: 'New comment',
    message: `${me.name} on ${t.ticketNo}: “${text.trim().slice(0, 80)}”`,
    ticketId: t._id,
    excludeUserId: me.id,
  });
  return toDTO<TicketDTO>(res);
}

export async function addAttachments(me: UserDTO, id: string, files: Express.Multer.File[]) {
  const t = await load(id);
  if (!canParticipate(me, asRule(t))) throw forbidden('You cannot upload to this ticket');
  if (t.status === 'completed') throw badRequest('Completed tickets are locked');
  if (!files.length) throw badRequest('Choose at least one file');
  const stored = await storeFiles(files, `tickets/${t._id}`, me.id, 'general');
  const now = new Date();
  const res = await Ticket.findOneAndUpdate(
    { _id: t._id, status: { $ne: 'completed' } },
    {
      $set: { updatedAt: now },
      $push: {
        attachments: { $each: stored },
        activity: activity('attachment', me.id, `Uploaded ${stored.length} file${stored.length > 1 ? 's' : ''}: ${stored.map((f) => f.name).join(', ')}`),
      },
    },
    { returnDocument: 'after', lean: true },
  );
  if (!res) throw badRequest('Completed tickets are locked');
  emitTicketChanged(res as any);
  return toDTO<TicketDTO>(res);
}

export async function submitWork(me: UserDTO, id: string, note: string, files: Express.Multer.File[]) {
  const t = await load(id);
  if (t.assigneeId !== me.id) throw forbidden('Only the assigned employee can submit this task');
  if (t.status === 'awaiting_approval') throw badRequest('This task is already awaiting approval');
  if (t.status !== 'in_progress' && t.status !== 'revision_required') {
    throw badRequest(t.status === 'new' ? 'Start the task before submitting it' : 'This task cannot be submitted');
  }
  if (!note.trim()) throw badRequest('A completion note is required');
  const round = (t.submissions?.length ?? 0) + 1;
  const isResubmit = t.status === 'revision_required';
  const stored = await storeFiles(files, `tickets/${t._id}`, me.id, 'submission');
  const now = new Date();
  const out = await guardedUpdate(t, {
    $set: { status: 'awaiting_approval', progress: 100, submittedAt: now, updatedAt: now },
    $push: {
      submissions: { _id: newId(), round, note: note.trim(), attachments: stored, submittedBy: me.id, submittedAt: now },
      activity: activity(isResubmit ? 'resubmitted' : 'submitted', me.id, `${isResubmit ? 'Resubmitted' : 'Submitted'} for approval (round ${round})`, { round }),
    },
  });
  await notify({
    userIds: await approverIds(t),
    type: 'submitted',
    title: isResubmit ? 'Revised work resubmitted' : 'Work submitted for approval',
    message: `${me.name} · ${t.ticketNo} · ${t.title}`,
    ticketId: t._id,
    excludeUserId: me.id,
  });
  return out;
}

// ---------------------------------------------------------------- reviewer actions

function assertCanReview(me: UserDTO, t: TicketDoc, verb: 'approved' | 'rejected') {
  if (!canApproveTicket(me, asRule(t))) {
    throw forbidden(t.assigneeId === me.id && verb === 'approved' ? 'You cannot approve your own submission' : 'This ticket is outside your approval scope');
  }
  if (t.status !== 'awaiting_approval') throw badRequest(`Only submitted tasks can be ${verb}`);
}

export async function approveWork(me: UserDTO, id: string, remarks: string) {
  const t = await load(id);
  assertCanReview(me, t, 'approved');
  const last = t.submissions.length - 1;
  const now = new Date();
  const out = await guardedUpdate(t, {
    $set: {
      status: 'completed',
      completedAt: now,
      approvedById: me.id,
      updatedAt: now,
      progress: 100,
      [`submissions.${last}.decision`]: 'approved',
      [`submissions.${last}.decidedBy`]: me.id,
      [`submissions.${last}.decidedAt`]: now,
      ...(remarks ? { [`submissions.${last}.remarks`]: remarks } : {}),
    },
    $push: { activity: activity('approved', me.id, `Approved · ticket marked Completed${remarks ? ` — ${remarks}` : ''}`) },
  });
  await notify({
    userIds: [t.assigneeId],
    type: 'approved',
    title: 'Work approved',
    message: `${t.ticketNo} · ${t.title} was approved by ${me.name}`,
    ticketId: t._id,
    excludeUserId: me.id,
  });
  return out;
}

export async function rejectWork(me: UserDTO, id: string, reason: string, instructions: string) {
  const t = await load(id);
  assertCanReview(me, t, 'rejected');
  if (reason.trim().length < 5) throw badRequest('A rejection reason is required (at least 5 characters)');
  const last = t.submissions.length - 1;
  const now = new Date();
  const out = await guardedUpdate(t, {
    $set: {
      status: 'revision_required',
      updatedAt: now,
      [`submissions.${last}.decision`]: 'rejected',
      [`submissions.${last}.decidedBy`]: me.id,
      [`submissions.${last}.decidedAt`]: now,
      [`submissions.${last}.remarks`]: reason.trim(),
      ...(instructions ? { [`submissions.${last}.revisionInstructions`]: instructions } : {}),
    },
    $push: { activity: activity('rejected', me.id, `Returned for revision: ${reason.trim()}`) },
  });
  await notify({
    userIds: [t.assigneeId],
    type: 'rejected',
    title: 'Submission rejected',
    message: `${t.ticketNo} · ${reason.trim()}`,
    ticketId: t._id,
    excludeUserId: me.id,
  });
  if (instructions) {
    await notify({
      userIds: [t.assigneeId],
      type: 'revision_requested',
      title: 'Revision requested',
      message: `${t.ticketNo} · ${instructions.slice(0, 100)}`,
      ticketId: t._id,
      excludeUserId: me.id,
    });
  }
  return out;
}

export async function editTicket(me: UserDTO, id: string, input: unknown) {
  const t = await load(id);
  if (!canEditTicket(me, asRule(t))) throw forbidden('You cannot edit this ticket');
  const patch = parse(editTicketSchema, input);
  const settings = await getSettings();
  if (patch.category !== t.category && !settings.categories.includes(patch.category)) throw badRequest('Select a category');

  const changes: string[] = [];
  for (const k of ['title', 'priority', 'category', 'startDate', 'dueDate'] as const) {
    if (t[k] !== patch[k]) {
      changes.push(
        k === 'priority'
          ? `priority → ${PRIORITY_META[patch.priority].label}`
          : k === 'dueDate'
            ? `due date → ${patch.dueDate}`
            : k === 'startDate'
              ? `start date → ${patch.startDate}`
              : k,
      );
    }
  }
  if (t.description !== patch.description) changes.push('description');
  if ((t.instructions ?? '') !== patch.instructions) changes.push('instructions');
  if (!changes.length) throw badRequest('No changes to save');

  const now = new Date();
  const set: Record<string, unknown> = { ...patch, updatedAt: now };
  if (t.dueDate !== patch.dueDate) set.flags = { dueSoonNotified: false, overdueNotified: false };
  const out = await guardedUpdate(t, { $set: set, $push: { activity: activity('edited', me.id, `Edited ${changes.join(', ')}`) } });
  await notify({
    userIds: [t.assigneeId],
    type: 'status_changed',
    title: 'Task updated',
    message: `${t.ticketNo}: ${changes.join(', ')}`,
    ticketId: t._id,
    excludeUserId: me.id,
  });
  return out;
}

// ---------------------------------------------------------------- files

export async function findAttachment(me: UserDTO, ticketId: string, attachmentId: string) {
  const t = await load(ticketId);
  if (!canViewTicket(me, asRule(t))) throw new HttpError(403, "You don't have access to this ticket");
  const all = [...(t.attachments ?? []), ...(t.submissions ?? []).flatMap((s: any) => s.attachments ?? [])];
  const a = all.find((x: any) => x._id === attachmentId);
  if (!a) throw notFound('File not found');
  return a as { name: string; mime: string; storageKey: string };
}

// ---------------------------------------------------------------- scheduled check

/** Flags due-soon and overdue tickets once each and notifies people (prototype `DC`). Returns count. */
export async function runDueDateCheck(): Promise<number> {
  const settings = await getSettings();
  const now = new Date();
  const open = await Ticket.find(
    { status: { $ne: 'completed' }, 'flags.overdueNotified': { $ne: true } },
    { ticketNo: 1, title: 1, status: 1, dueDate: 1, assigneeId: 1, assignedById: 1, departmentId: 1, flags: 1 },
  ).lean();
  let count = 0;
  for (const t of open as unknown as TicketDoc[]) {
    try {
      if (isOverdue(t as any, now)) {
        const res = await Ticket.updateOne(
          { _id: t._id, 'flags.overdueNotified': { $ne: true } },
          {
            $set: { 'flags.overdueNotified': true, 'flags.dueSoonNotified': true },
            $push: { activity: activity('overdue', 'system', `Marked overdue — due date ${t.dueDate} passed`) },
          },
        );
        if (!res.modifiedCount) continue;
        count++;
        emitTicketChanged(t);
        await notify({
          userIds: [t.assigneeId, ...(await approverIds(t))],
          type: 'overdue',
          title: 'Task overdue',
          message: `${t.ticketNo} · ${t.title} passed its due date`,
          ticketId: t._id,
        });
      } else if (!t.flags?.dueSoonNotified && isDueSoon(t as any, settings.dueSoonHours, now)) {
        const res = await Ticket.updateOne({ _id: t._id, 'flags.dueSoonNotified': { $ne: true } }, { $set: { 'flags.dueSoonNotified': true } });
        if (!res.modifiedCount) continue;
        count++;
        await notify({
          userIds: [t.assigneeId],
          type: 'due_soon',
          title: 'Deadline approaching',
          message: `${t.ticketNo} · ${t.title} is due ${t.dueDate}`,
          ticketId: t._id,
        });
      }
    } catch (err) {
      logger.error({ err, ticket: t.ticketNo }, 'Due-date check failed for ticket');
    }
  }
  return count;
}
