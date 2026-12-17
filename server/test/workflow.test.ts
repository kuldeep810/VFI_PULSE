import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { addDays, toYMD } from '@vfi/shared';
import { createApp } from '../src/app';
import { Department, Notification, SettingsModel, Ticket, User } from '../src/db/models';
import { runDueDateCheck } from '../src/services/ticket.service';

let mongo: MongoMemoryServer;
const app = createApp();
const PASSWORD = 'Passw0rd!x';
const year = new Date().getFullYear();
const today = toYMD(new Date());
const inDays = (n: number) => toYMD(addDays(new Date(), n));

let ids: Record<string, string> = {};

async function makeUser(key: string, data: Record<string, unknown>) {
  const u = await User.create({
    empCode: `E-${key}`,
    name: `${key[0].toUpperCase()}${key.slice(1)} Person`,
    email: `${key}@vfigroup.org`,
    passwordHash: await bcrypt.hash(PASSWORD, 4),
    mustChangePassword: false,
    ...data,
  });
  ids[key] = u._id;
}

async function login(key: string) {
  const agent = request.agent(app);
  const res = await agent.post('/api/auth/login').send({ email: `${key}@vfigroup.org`, password: PASSWORD });
  expect(res.status).toBe(200);
  return agent;
}

const taskForm = (over: Record<string, unknown> = {}) => ({
  title: 'Prepare monthly sales report',
  description: 'Zone-wise primary and secondary sales.',
  instructions: '',
  departmentId: ids.mkt,
  assigneeIds: [ids.emp1],
  category: 'Reporting',
  priority: 'high',
  startDate: today,
  dueDate: inDays(3),
  ...over,
});

beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri());
  await Promise.all(Object.values(mongoose.models).map((m) => m.syncIndexes()));
});

afterAll(async () => {
  await mongoose.disconnect();
  await mongo?.stop();
});

beforeEach(async () => {
  await mongoose.connection.db!.dropDatabase();
  await Promise.all(Object.values(mongoose.models).map((m) => m.syncIndexes()));
  ids = {};
  const mkt = await Department.create({ name: 'Marketing', code: 'MKT' });
  const fin = await Department.create({ name: 'Finance', code: 'FIN' });
  ids.mkt = mkt._id;
  ids.fin = fin._id;
  await makeUser('admin', { role: 'super_admin', departmentId: ids.mkt });
  await makeUser('mgr', { role: 'manager', departmentId: ids.mkt, managedDeptIds: [ids.mkt] });
  await makeUser('finmgr', { role: 'manager', departmentId: ids.fin, managedDeptIds: [ids.fin] });
  await makeUser('emp1', { role: 'employee', departmentId: ids.mkt, managerId: ids.mgr });
  await makeUser('emp2', { role: 'employee', departmentId: ids.mkt, managerId: ids.mgr });
  await makeUser('finemp', { role: 'employee', departmentId: ids.fin, managerId: ids.finmgr });
});

describe('authentication', () => {
  it('rejects bad credentials and accepts good ones', async () => {
    const bad = await request(app).post('/api/auth/login').send({ email: 'emp1@vfigroup.org', password: 'wrong' });
    expect(bad.status).toBe(401);
    expect(bad.body.error).toBe('Incorrect email or password');
    const agent = await login('emp1');
    const me = await agent.get('/api/auth/me');
    expect(me.body.user.email).toBe('emp1@vfigroup.org');
    expect(me.body.user.passwordHash).toBeUndefined();
  });

  it('requires a password change before using the app, then lets the user in', async () => {
    await User.updateOne({ _id: ids.emp1 }, { mustChangePassword: true });
    const agent = await login('emp1');
    const blocked = await agent.get('/api/tickets');
    expect(blocked.status).toBe(403);
    expect(blocked.body.code).toBe('PASSWORD_CHANGE_REQUIRED');
    const changed = await agent.post('/api/auth/change-password').send({ currentPassword: PASSWORD, newPassword: 'NewPassw0rd' });
    expect(changed.status).toBe(200);
    expect((await agent.get('/api/tickets')).status).toBe(200);
  });

  it('blocks deactivated users and revokes their session', async () => {
    const emp = await login('emp1');
    const admin = await login('admin');
    expect((await admin.patch(`/api/users/${ids.emp1}/status`).send({ status: 'inactive' })).status).toBe(200);
    expect((await emp.get('/api/tickets')).status).toBe(401);
    const again = await request(app).post('/api/auth/login').send({ email: 'emp1@vfigroup.org', password: PASSWORD });
    expect(again.status).toBe(403);
  });
});

describe('creating tasks', () => {
  it('gives each assignee their own numbered ticket in one group and notifies them', async () => {
    const mgr = await login('mgr');
    const res = await mgr.post('/api/tickets').send(taskForm({ assigneeIds: [ids.emp1, ids.emp2] }));
    expect(res.status).toBe(201);
    const [a, b] = res.body.tickets;
    expect(a.ticketNo).toBe(`VFI-TKT-${year}-0001`);
    expect(b.ticketNo).toBe(`VFI-TKT-${year}-0002`);
    expect(a.groupId).toBeTruthy();
    expect(a.groupId).toBe(b.groupId);
    expect(a.status).toBe('new');
    expect(await Notification.countDocuments({ type: 'assigned' })).toBe(2);
  });

  it('enforces assignment scope and permissions', async () => {
    const mgr = await login('mgr');
    const out = await mgr.post('/api/tickets').send(taskForm({ assigneeIds: [ids.finemp] }));
    expect(out.status).toBe(400);
    expect(out.body.error).toBe('Finemp Person is outside your assignment scope');
    const emp = await login('emp1');
    const denied = await emp.post('/api/tickets').send(taskForm());
    expect(denied.status).toBe(403);
    expect(denied.body.error).toBe('You do not have permission to create tasks');
  });

  it('validates the form like the prototype', async () => {
    const mgr = await login('mgr');
    const res = await mgr.post('/api/tickets').send(taskForm({ title: 'abc', dueDate: inDays(-5) }));
    expect(res.status).toBe(400);
    expect(res.body.details.title).toBe('Use at least 5 characters');
    expect(res.body.details.dueDate).toBe('Due date cannot be before the start date');
  });

  it('never issues duplicate ticket numbers under concurrent creation', async () => {
    const mgr = await login('mgr');
    const results = await Promise.all(Array.from({ length: 6 }, () => mgr.post('/api/tickets').send(taskForm())));
    expect(results.every((r) => r.status === 201)).toBe(true);
    const nos = results.map((r) => r.body.tickets[0].ticketNo);
    expect(new Set(nos).size).toBe(6);
  });
});

describe('ticket lifecycle', () => {
  it('runs start → progress → submit → reject → resubmit → approve with the right guards', async () => {
    const mgr = await login('mgr');
    const emp = await login('emp1');
    const other = await login('emp2');
    const created = await mgr.post('/api/tickets').send(taskForm());
    const id = created.body.tickets[0].id;

    expect((await other.post(`/api/tickets/${id}/start`)).body.error).toBe('Only the assigned employee can start this task');
    expect((await emp.post(`/api/tickets/${id}/submit`).field('data', JSON.stringify({ note: 'x' }))).body.error).toBe(
      'Start the task before submitting it',
    );

    const started = await emp.post(`/api/tickets/${id}/start`);
    expect(started.body.ticket.status).toBe('in_progress');
    expect(started.body.ticket.progress).toBe(5);
    expect((await emp.post(`/api/tickets/${id}/start`)).body.error).toBe('This task has already been started');
    expect(await Notification.countDocuments({ userId: ids.mgr, type: 'status_changed' })).toBe(1);

    const prog = await emp.post(`/api/tickets/${id}/progress`).send({ progress: 40, note: 'Draft ready' });
    expect(prog.body.ticket.progress).toBe(40);
    expect(prog.body.ticket.comments[0].text).toBe('Progress update (40%): Draft ready');

    const noNote = await emp.post(`/api/tickets/${id}/submit`).field('data', JSON.stringify({ note: '' }));
    expect(noNote.status).toBe(400);
    expect(noNote.body.error).toBe('A completion note is required');

    const sub = await emp
      .post(`/api/tickets/${id}/submit`)
      .field('data', JSON.stringify({ note: 'Done, report attached.' }))
      .attach('files', Buffer.from('a,b\n1,2\n'), 'report.csv');
    expect(sub.status).toBe(200);
    expect(sub.body.ticket.status).toBe('awaiting_approval');
    expect(sub.body.ticket.progress).toBe(100);
    expect(sub.body.ticket.submissions[0].attachments[0].name).toBe('report.csv');
    expect(sub.body.ticket.submissions[0].attachments[0].storageKey).toBeUndefined();

    // download the deliverable as the manager
    const fileId = sub.body.ticket.submissions[0].attachments[0].id;
    const dl = await mgr.get(`/api/tickets/${id}/files/${fileId}`);
    expect(dl.status).toBe(200);
    expect(dl.text).toContain('a,b');

    expect((await emp.post(`/api/tickets/${id}/approve`).send({})).body.error).toBe('You cannot approve your own submission');
    expect((await mgr.post(`/api/tickets/${id}/reject`).send({ reason: 'no' })).body.error).toBe(
      'A rejection reason is required (at least 5 characters)',
    );

    const rej = await mgr.post(`/api/tickets/${id}/reject`).send({ reason: 'West zone numbers wrong', instructions: 'Re-pull from SAP' });
    expect(rej.body.ticket.status).toBe('revision_required');
    expect(rej.body.ticket.submissions[0].decision).toBe('rejected');
    expect(await Notification.countDocuments({ userId: ids.emp1, type: { $in: ['rejected', 'revision_requested'] } })).toBe(2);

    const resub = await emp.post(`/api/tickets/${id}/submit`).field('data', JSON.stringify({ note: 'Fixed as requested.' }));
    expect(resub.body.ticket.status).toBe('awaiting_approval');
    expect(resub.body.ticket.submissions).toHaveLength(2);
    expect(resub.body.ticket.activity.at(-1).message).toBe('Resubmitted for approval (round 2)');

    const finDenied = await (await login('finmgr')).post(`/api/tickets/${id}/approve`).send({});
    expect(finDenied.status).toBe(403);

    const ok = await mgr.post(`/api/tickets/${id}/approve`).send({ remarks: 'Good work' });
    expect(ok.body.ticket.status).toBe('completed');
    expect(ok.body.ticket.completedAt).toBeTruthy();
    expect(ok.body.ticket.submissions[1].decision).toBe('approved');

    const locked = await emp.post(`/api/tickets/${id}/attachments`).attach('files', Buffer.from('x'), 'late.txt');
    expect(locked.body.error).toBe('Completed tickets are locked');
    expect((await mgr.patch(`/api/tickets/${id}`).send({ ...taskForm(), title: 'Changed title' })).body.error).toBe('You cannot edit this ticket');
  });

  it('records edits, resets due-date flags and rejects no-op edits', async () => {
    const mgr = await login('mgr');
    const id = (await mgr.post('/api/tickets').send(taskForm())).body.tickets[0].id;
    await Ticket.updateOne({ _id: id }, { 'flags.dueSoonNotified': true });
    const body = { title: 'Prepare monthly sales report', description: 'Zone-wise primary and secondary sales.', instructions: '', category: 'Reporting', priority: 'high', startDate: today, dueDate: inDays(3) };
    expect((await mgr.patch(`/api/tickets/${id}`).send(body)).body.error).toBe('No changes to save');
    const res = await mgr.patch(`/api/tickets/${id}`).send({ ...body, priority: 'urgent', dueDate: inDays(5) });
    expect(res.body.ticket.activity.at(-1).message).toBe(`Edited priority → Urgent, due date → ${inDays(5)}`);
    expect(res.body.ticket.flags.dueSoonNotified).toBe(false);
  });
});

describe('visibility scope', () => {
  it('limits lists and detail access by role', async () => {
    const mgr = await login('mgr');
    await mgr.post('/api/tickets').send(taskForm({ assigneeIds: [ids.emp1, ids.emp2] }));
    const fin = await login('finmgr');
    await fin.post('/api/tickets').send(taskForm({ departmentId: ids.fin, assigneeIds: [ids.finemp] }));

    const empList = (await (await login('emp1')).get('/api/tickets')).body.tickets;
    expect(empList).toHaveLength(1);
    expect(empList[0].assigneeId).toBe(ids.emp1);
    expect(empList[0].description).toBeUndefined();

    expect((await mgr.get('/api/tickets')).body.tickets).toHaveLength(2);
    expect((await (await login('admin')).get('/api/tickets')).body.tickets).toHaveLength(3);

    const finTicket = (await fin.get('/api/tickets')).body.tickets[0];
    const denied = await mgr.get(`/api/tickets/${finTicket.id}`);
    expect(denied.status).toBe(403);
    expect(denied.body.error).toBe("You don't have access to this ticket");
  });

  it('hides contact details of people outside your scope', async () => {
    const emp = await login('emp1');
    const users = (await emp.get('/api/users')).body.users;
    const self = users.find((u: any) => u.id === ids.emp1);
    const colleague = users.find((u: any) => u.id === ids.emp2);
    expect(self.email).toBe('emp1@vfigroup.org');
    expect(colleague.name).toBe('Emp2 Person');
    expect(colleague.email).toBeUndefined();
  });
});

describe('due-date job', () => {
  it('marks overdue tickets once and notifies assignee and approvers', async () => {
    const mgr = await login('mgr');
    const res = await mgr.post('/api/tickets').send(taskForm({ startDate: inDays(-5), dueDate: inDays(-1) }));
    const id = res.body.tickets[0].id;
    expect(await runDueDateCheck()).toBe(1);
    const t = await Ticket.findById(id).lean();
    expect(t!.flags!.overdueNotified).toBe(true);
    expect(t!.activity.at(-1)!.message).toBe(`Marked overdue — due date ${inDays(-1)} passed`);
    expect(await Notification.countDocuments({ type: 'overdue', userId: { $in: [ids.emp1, ids.mgr] } })).toBe(2);
    expect(await runDueDateCheck()).toBe(0);
  });

  it('sends a single deadline-approaching alert for tickets due today', async () => {
    const mgr = await login('mgr');
    await mgr.post('/api/tickets').send(taskForm({ dueDate: today }));
    expect(await runDueDateCheck()).toBe(1);
    expect(await Notification.countDocuments({ type: 'due_soon', userId: ids.emp1 })).toBe(1);
    expect(await runDueDateCheck()).toBe(0);
  });

  it('respects notification preferences', async () => {
    await User.updateOne({ _id: ids.emp1 }, { $set: { 'notificationPrefs.assigned': false } });
    const mgr = await login('mgr');
    await mgr.post('/api/tickets').send(taskForm());
    expect(await Notification.countDocuments({ type: 'assigned' })).toBe(0);
  });
});

describe('settings', () => {
  it('refuses a next ticket number that would create duplicates', async () => {
    const mgr = await login('mgr');
    await mgr.post('/api/tickets').send(taskForm({ assigneeIds: [ids.emp1, ids.emp2] }));
    const admin = await login('admin');
    const bad = await admin.patch('/api/settings').send({ nextSeq: 2 });
    expect(bad.body.error).toBe('Next number must be greater than 2 to avoid duplicates');
    const badPrefix = await admin.patch('/api/settings').send({ ticketPrefix: 'vfi tkt' });
    expect(badPrefix.body.error).toBe('Prefix: 2–16 capital letters, digits or hyphens');
    const ok = await admin.patch('/api/settings').send({ nextSeq: 100, ticketPrefix: 'VFI-T' });
    expect(ok.status).toBe(200);
    const next = await mgr.post('/api/tickets').send(taskForm());
    expect(next.body.tickets[0].ticketNo).toBe(`VFI-T-${year}-0100`);
    expect((await mgr.patch('/api/settings').send({ nextSeq: 500 })).status).toBe(403);
    expect(await SettingsModel.countDocuments()).toBe(1);
  });
});
