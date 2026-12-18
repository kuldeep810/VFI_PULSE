import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { addDays, toYMD } from '@vfi/shared';
import { createApp } from '../src/app';
import { LoginCode, Message, Notification, SettingsModel, Ticket, User } from '../src/db/models';
import { sendCredentialsMail, setMailSender, type Mail } from '../src/services/mail.service';
import { runUnreadMessageCheck } from '../src/services/message-mail.service';
import { runDueDateCheck } from '../src/services/ticket.service';

let mongo: MongoMemoryServer;
const app = createApp();
const PASSWORD = 'Passw0rd!x';
const year = new Date().getFullYear();
const today = toYMD(new Date());
const inDays = (n: number) => toYMD(addDays(new Date(), n));

let ids: Record<string, string> = {};
let mails: Mail[] = [];
const mailsTo = (key: string) => mails.filter((m) => m.to === `${key}@vfigroup.org`).map((m) => m.subject);

async function makeUser(key: string, data: Record<string, unknown>) {
  const u = await User.create({
    empCode: `E-${key}`,
    name: `${key[0].toUpperCase()}${key.slice(1)} Person`,
    email: `${key}@vfigroup.org`,
    passwordHash: await bcrypt.hash(PASSWORD, 4),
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

const requestCode = (key: string) => request(app).post('/api/auth/login/code').send({ email: `${key}@vfigroup.org` });
const verifyCode = (key: string, code: string) => request(app).post('/api/auth/login/code/verify').send({ email: `${key}@vfigroup.org`, code });
const codeFor = (key: string) => /^\d{6}$/m.exec(mails.filter((m) => m.to === `${key}@vfigroup.org`).at(-1)!.text)![0];

const taskForm = (over: Record<string, unknown> = {}) => ({
  title: 'Prepare monthly sales report',
  description: 'Zone-wise primary and secondary sales.',
  instructions: '',
  assigneeIds: [ids.emp1],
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
  mails = [];
  setMailSender(async (m) => mails.push(m));
  await makeUser('admin', { role: 'super_admin' });
  await makeUser('boss', { role: 'super_admin' });
  await makeUser('emp1', { role: 'employee' });
  await makeUser('emp2', { role: 'employee' });
  await makeUser('emp3', { role: 'employee' });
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

  it('signs in with an emailed code that works once', async () => {
    await requestCode('emp1');
    const code = codeFor('emp1');
    expect((await verifyCode('emp2', code)).status).toBe(401); // someone else's code
    const ok = await verifyCode('emp1', code);
    expect(ok.status).toBe(200);
    expect(ok.body.user.email).toBe('emp1@vfigroup.org');
    const cookie = ok.headers['set-cookie'];
    expect((await request(app).get('/api/tickets').set('Cookie', cookie)).status).toBe(200);
    expect((await verifyCode('emp1', code)).status).toBe(401);
  });

  it('limits guesses, expiry and how often codes are sent', async () => {
    await requestCode('emp1');
    const code = codeFor('emp1');
    const wrong = code === '000000' ? '111111' : '000000';
    await Promise.all(Array.from({ length: 5 }, () => verifyCode('emp1', wrong)));
    expect((await verifyCode('emp1', code)).status).toBe(401);

    await requestCode('emp1'); // too soon after the last one
    expect(mailsTo('emp1')).toHaveLength(1);

    const age = (ms: number) => LoginCode.updateOne({ _id: ids.emp1 }, { $set: { sentAt: new Date(Date.now() - ms) } });
    await age(60_000);
    await requestCode('emp1');
    await LoginCode.updateOne({ _id: ids.emp1 }, { $set: { expiresAt: new Date(Date.now() - 1) } });
    expect((await verifyCode('emp1', codeFor('emp1'))).status).toBe(401);

    for (let i = 0; i < 6; i++) {
      await age(60_000);
      await requestCode('emp1');
    }
    expect(mailsTo('emp1')).toHaveLength(5);
  });

  it('does not reveal which accounts exist, and sends nothing to deactivated ones', async () => {
    await User.updateOne({ _id: ids.emp2 }, { status: 'inactive' });
    for (const key of ['nobody', 'emp2']) expect((await requestCode(key)).body).toEqual({ ok: true });
    expect(mails).toHaveLength(0);
    await requestCode('emp1');
    const code = codeFor('emp1');
    await User.updateOne({ _id: ids.emp1 }, { status: 'inactive' });
    expect((await verifyCode('emp1', code)).status).toBe(401);
    expect((await LoginCode.findById(ids.emp1).lean())!.codeHash).not.toBe(code);
  });

  it('turns code sign-in off when email is not set up', async () => {
    expect((await request(app).get('/api/auth/login/options')).body).toEqual({ code: true });
    setMailSender(null);
    expect((await request(app).get('/api/auth/login/options')).body).toEqual({ code: false });
    expect((await requestCode('emp1')).status).toBe(503);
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
    const boss = await login('boss');
    const res = await boss.post('/api/tickets').send(taskForm({ assigneeIds: [ids.emp1, ids.emp2] }));
    expect(res.status).toBe(201);
    const [a, b] = res.body.tickets;
    expect(a.ticketNo).toBe(`VFI-TKT-${year}-0001`);
    expect(b.ticketNo).toBe(`VFI-TKT-${year}-0002`);
    expect(a.groupId).toBeTruthy();
    expect(a.groupId).toBe(b.groupId);
    expect(a.status).toBe('new');
    expect(await Notification.countDocuments({ type: 'assigned' })).toBe(2);
  });

  it('lets an Admin assign to any active employee, and nobody else assign at all', async () => {
    const boss = await login('boss');
    const all = await boss.post('/api/tickets').send(taskForm({ assigneeIds: [ids.emp1, ids.emp2, ids.emp3] }));
    expect(all.status).toBe(201);
    await User.updateOne({ _id: ids.emp2 }, { status: 'inactive' });
    for (const id of [ids.emp2, ids.admin]) {
      const res = await boss.post('/api/tickets').send(taskForm({ assigneeIds: [id] }));
      expect(res.status).toBe(400);
      expect(res.body.error).toContain('cannot be assigned tasks');
    }
    const denied = await (await login('emp1')).post('/api/tickets').send(taskForm());
    expect(denied.status).toBe(403);
    expect(denied.body.error).toBe('You do not have permission to create tasks');
  });

  it('validates the form like the prototype', async () => {
    const boss = await login('boss');
    const res = await boss.post('/api/tickets').send(taskForm({ title: 'abc', dueDate: inDays(-5) }));
    expect(res.status).toBe(400);
    expect(res.body.details.title).toBe('Use at least 5 characters');
    expect(res.body.details.dueDate).toBe('Due date cannot be before the start date');
  });

  it('never issues duplicate ticket numbers under concurrent creation', async () => {
    const boss = await login('boss');
    const results = await Promise.all(Array.from({ length: 6 }, () => boss.post('/api/tickets').send(taskForm())));
    expect(results.every((r) => r.status === 201)).toBe(true);
    const nos = results.map((r) => r.body.tickets[0].ticketNo);
    expect(new Set(nos).size).toBe(6);
  });
});

describe('ticket lifecycle', () => {
  it('runs start → progress → submit → reject → resubmit → approve with the right guards', async () => {
    const boss = await login('boss');
    const emp = await login('emp1');
    const other = await login('emp2');
    const created = await boss.post('/api/tickets').send(taskForm());
    const id = created.body.tickets[0].id;

    expect((await other.post(`/api/tickets/${id}/start`)).body.error).toBe('Only the assigned employee can start this task');
    expect((await emp.post(`/api/tickets/${id}/submit`).field('data', JSON.stringify({ note: 'x' }))).body.error).toBe(
      'Start the task before submitting it',
    );

    const started = await emp.post(`/api/tickets/${id}/start`);
    expect(started.body.ticket.status).toBe('in_progress');
    expect(started.body.ticket.progress).toBe(5);
    expect((await emp.post(`/api/tickets/${id}/start`)).body.error).toBe('This task has already been started');
    expect(await Notification.countDocuments({ userId: ids.boss, type: 'status_changed' })).toBe(1);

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
    const dl = await boss.get(`/api/tickets/${id}/files/${fileId}`);
    expect(dl.status).toBe(200);
    expect(dl.text).toContain('a,b');

    expect((await emp.post(`/api/tickets/${id}/approve`).send({})).body.error).toBe('You cannot approve your own submission');
    expect((await boss.post(`/api/tickets/${id}/reject`).send({ reason: 'no' })).body.error).toBe(
      'A rejection reason is required (at least 5 characters)',
    );

    const rej = await boss.post(`/api/tickets/${id}/reject`).send({ reason: 'West zone numbers wrong', instructions: 'Re-pull from SAP' });
    expect(rej.body.ticket.status).toBe('revision_required');
    expect(rej.body.ticket.submissions[0].decision).toBe('rejected');
    expect(await Notification.countDocuments({ userId: ids.emp1, type: { $in: ['rejected', 'revision_requested'] } })).toBe(2);

    const resub = await emp.post(`/api/tickets/${id}/submit`).field('data', JSON.stringify({ note: 'Fixed as requested.' }));
    expect(resub.body.ticket.status).toBe('awaiting_approval');
    expect(resub.body.ticket.submissions).toHaveLength(2);
    expect(resub.body.ticket.activity.at(-1).message).toBe('Resubmitted for approval (round 2)');

    expect((await other.post(`/api/tickets/${id}/approve`).send({})).status).toBe(403);

    const ok = await boss.post(`/api/tickets/${id}/approve`).send({ remarks: 'Good work' });
    expect(ok.body.ticket.status).toBe('completed');
    expect(ok.body.ticket.completedAt).toBeTruthy();
    expect(ok.body.ticket.submissions[1].decision).toBe('approved');

    const locked = await emp.post(`/api/tickets/${id}/attachments`).attach('files', Buffer.from('x'), 'late.txt');
    expect(locked.body.error).toBe('Completed tickets are locked');
    expect((await boss.patch(`/api/tickets/${id}`).send({ ...taskForm(), title: 'Changed title' })).body.error).toBe('You cannot edit this ticket');
  });

  it('records edits, resets due-date flags and rejects no-op edits', async () => {
    const boss = await login('boss');
    const id = (await boss.post('/api/tickets').send(taskForm())).body.tickets[0].id;
    await Ticket.updateOne({ _id: id }, { 'flags.dueSoonNotified': true });
    const body = { title: 'Prepare monthly sales report', description: 'Zone-wise primary and secondary sales.', instructions: '', priority: 'high', startDate: today, dueDate: inDays(3) };
    expect((await boss.patch(`/api/tickets/${id}`).send(body)).body.error).toBe('No changes to save');
    const res = await boss.patch(`/api/tickets/${id}`).send({ ...body, priority: 'urgent', dueDate: inDays(5) });
    expect(res.body.ticket.activity.at(-1).message).toBe(`Edited priority → Urgent, due date → ${inDays(5)}`);
    expect(res.body.ticket.flags.dueSoonNotified).toBe(false);
  });
});

describe('visibility scope', () => {
  it('limits lists and detail access by role', async () => {
    const boss = await login('boss');
    await boss.post('/api/tickets').send(taskForm({ assigneeIds: [ids.emp1, ids.emp2] }));

    const emp = await login('emp1');
    const empList = (await emp.get('/api/tickets')).body.tickets;
    expect(empList).toHaveLength(1);
    expect(empList[0].assigneeId).toBe(ids.emp1);
    expect(empList[0].description).toBeUndefined();

    // Every Admin sees every ticket, whoever created it.
    const all = (await (await login('admin')).get('/api/tickets')).body.tickets;
    expect(all).toHaveLength(2);

    const denied = await emp.get(`/api/tickets/${all.find((t: any) => t.assigneeId === ids.emp2).id}`);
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
    const boss = await login('boss');
    const res = await boss.post('/api/tickets').send(taskForm({ startDate: inDays(-5), dueDate: inDays(-1) }));
    const id = res.body.tickets[0].id;
    expect(await runDueDateCheck()).toBe(1);
    const t = await Ticket.findById(id).lean();
    expect(t!.flags!.overdueNotified).toBe(true);
    expect(t!.activity.at(-1)!.message).toBe(`Marked overdue — due date ${inDays(-1)} passed`);
    expect(await Notification.countDocuments({ type: 'overdue', userId: { $in: [ids.emp1, ids.boss] } })).toBe(2);
    expect(await runDueDateCheck()).toBe(0);
  });

  it('sends a single deadline-approaching alert for tickets due today', async () => {
    const boss = await login('boss');
    await boss.post('/api/tickets').send(taskForm({ dueDate: today }));
    expect(await runDueDateCheck()).toBe(1);
    expect(await Notification.countDocuments({ type: 'due_soon', userId: ids.emp1 })).toBe(1);
    expect(await runDueDateCheck()).toBe(0);
  });

  it('respects notification preferences', async () => {
    await User.updateOne({ _id: ids.emp1 }, { $set: { 'notificationPrefs.assigned': false } });
    const boss = await login('boss');
    await boss.post('/api/tickets').send(taskForm());
    expect(await Notification.countDocuments({ type: 'assigned' })).toBe(0);
  });
});

describe('settings', () => {
  it('refuses a next ticket number that would create duplicates', async () => {
    const boss = await login('boss');
    await boss.post('/api/tickets').send(taskForm({ assigneeIds: [ids.emp1, ids.emp2] }));
    const admin = await login('admin');
    const bad = await admin.patch('/api/settings').send({ nextSeq: 2 });
    expect(bad.body.error).toBe('Next number must be greater than 2 to avoid duplicates');
    const badPrefix = await admin.patch('/api/settings').send({ ticketPrefix: 'vfi tkt' });
    expect(badPrefix.body.error).toBe('Prefix: 2–16 capital letters, digits or hyphens');
    const ok = await admin.patch('/api/settings').send({ nextSeq: 100, ticketPrefix: 'VFI-T' });
    expect(ok.status).toBe(200);
    const next = await boss.post('/api/tickets').send(taskForm());
    expect(next.body.tickets[0].ticketNo).toBe(`VFI-T-${year}-0100`);
    expect((await (await login('emp1')).patch('/api/settings').send({ nextSeq: 500 })).status).toBe(403);
    expect(await SettingsModel.countDocuments()).toBe(1);
  });
});

describe('direct messages', () => {
  it('delivers a message, counts it as unread, and clears it once read', async () => {
    const a = await login('emp1');
    const b = await login('emp3');
    const sent = await a.post(`/api/messages/${ids.emp3}`).send({ text: '  Hello there  ' });
    expect(sent.status).toBe(201);
    expect(sent.body.message).toMatchObject({ fromId: ids.emp1, toId: ids.emp3, text: 'Hello there', readAt: null });
    expect(sent.body.message.pair).toBeUndefined();

    const list = await b.get('/api/messages');
    expect(list.body.conversations).toHaveLength(1);
    expect(list.body.conversations[0]).toMatchObject({ userId: ids.emp1, unread: 1 });
    // The sender's own message is never unread for the sender, and they cannot mark it read.
    expect((await a.get('/api/messages')).body.conversations[0]).toMatchObject({ userId: ids.emp3, unread: 0 });
    await a.post(`/api/messages/${ids.emp3}/read`);
    expect((await b.get('/api/messages')).body.conversations[0].unread).toBe(1);

    await b.post(`/api/messages/${ids.emp1}/read`);
    expect((await b.get('/api/messages')).body.conversations[0].unread).toBe(0);
    expect((await a.get(`/api/messages/${ids.emp3}`)).body.messages[0].readAt).toBeTruthy();
  });

  it('keeps a conversation private to its two people, even from an Admin', async () => {
    const a = await login('emp1');
    await a.post(`/api/messages/${ids.emp2}`).send({ text: 'Private' });
    const admin = await login('admin');
    expect((await admin.get('/api/messages')).body.conversations).toEqual([]);
    for (const id of [ids.emp1, ids.emp2, `${ids.emp1}:${ids.emp2}`]) {
      expect((await admin.get(`/api/messages/${id}`)).body.messages).toEqual([]);
    }
    expect((await request(app).get('/api/messages')).status).toBe(401);
  });

  it('rejects empty, oversized, self-addressed, unknown and inactive recipients', async () => {
    const a = await login('emp1');
    await User.updateOne({ _id: ids.emp2 }, { status: 'inactive' });
    expect((await a.post(`/api/messages/${ids.boss}`).send({ text: '   ' })).status).toBe(400);
    expect((await a.post(`/api/messages/${ids.boss}`).send({ text: 'x'.repeat(4001) })).status).toBe(400);
    expect((await a.post(`/api/messages/${ids.emp1}`).send({ text: 'me' })).status).toBe(400);
    expect((await a.post('/api/messages/nobody').send({ text: 'hi' })).status).toBe(404);
    expect((await a.post(`/api/messages/${ids.emp2}`).send({ text: 'hi' })).status).toBe(400);
  });

  it('pages through a long conversation in order without gaps or repeats', async () => {
    const a = await login('emp1');
    const pair = [ids.emp1, ids.boss].sort().join(':');
    for (let i = 1; i <= 120; i++) await Message.create({ pair, fromId: i % 2 ? ids.emp1 : ids.boss, toId: i % 2 ? ids.boss : ids.emp1, text: `m${i}` });
    let all: string[] = [];
    let before = '';
    for (let page = 0; page < 5; page++) {
      const r = await a.get(`/api/messages/${ids.boss}${before ? `?before=${before}` : ''}`);
      all = [...r.body.messages.map((m: { text: string }) => m.text), ...all];
      if (!r.body.hasMore) break;
      before = r.body.messages[0].id;
    }
    expect(all).toEqual(Array.from({ length: 120 }, (_, i) => `m${i + 1}`));
  });

  it('lets only the sender edit, and marks the message as edited', async () => {
    const a = await login('emp1');
    const b = await login('emp3');
    const { id } = (await a.post(`/api/messages/${ids.emp3}`).send({ text: 'Helo' })).body.message;
    const url = `/api/messages/${ids.emp3}/${id}`;
    expect((await a.patch(url).send({ text: 'Helo' })).body.message.editedAt).toBeNull();
    const edited = await a.patch(url).send({ text: 'Hello' });
    expect(edited.body.message).toMatchObject({ text: 'Hello', readAt: null });
    expect(edited.body.message.editedAt).toBeTruthy();
    expect(edited.body.message.emailedAt).toBeUndefined();
    expect((await a.patch(url).send({ text: '  ' })).status).toBe(400);
    expect((await b.patch(`/api/messages/${ids.emp1}/${id}`).send({ text: 'x' })).status).toBe(403);
    expect((await b.delete(`/api/messages/${ids.emp1}/${id}`)).status).toBe(403);
    const admin = await login('admin');
    for (const peer of [ids.emp1, ids.emp3]) expect((await admin.patch(`/api/messages/${peer}/${id}`).send({ text: 'x' })).status).toBe(404);
    expect((await b.get(`/api/messages/${ids.emp1}`)).body.messages[0].text).toBe('Hello');
  });

  it('erases a deleted message for both people and leaves a marker', async () => {
    const a = await login('emp1');
    const b = await login('emp3');
    const { id } = (await a.post(`/api/messages/${ids.emp3}`).send({ text: 'Oops secret' })).body.message;
    expect((await a.delete(`/api/messages/${ids.emp3}/${id}`)).status).toBe(200);
    const [m] = (await b.get(`/api/messages/${ids.emp1}`)).body.messages;
    expect(m).toMatchObject({ id, text: '' });
    expect(m.deletedAt).toBeTruthy();
    expect((await b.get('/api/messages')).body.conversations[0].unread).toBe(0);
    expect(JSON.stringify(await Message.findById(id).lean())).not.toContain('secret');
    expect((await a.patch(`/api/messages/${ids.emp3}/${id}`).send({ text: 'back' })).status).toBe(404);
    expect((await a.delete(`/api/messages/${ids.emp3}/${id}`)).status).toBe(404);
  });

  it('emails about unread messages once, at most every two hours', async () => {
    const a = await login('emp1');
    const boss = await login('boss');
    const at = (min: number) => new Date(Date.now() + min * 60_000);
    const unreadMails = () => mailsTo('emp3').filter((s) => s.includes('unread'));
    await a.post(`/api/messages/${ids.emp3}`).send({ text: 'secret one' });
    const two = (await a.post(`/api/messages/${ids.emp3}`).send({ text: 'two' })).body.message;
    expect(await runUnreadMessageCheck(at(10))).toBe(0); // too soon
    expect(await runUnreadMessageCheck(at(31))).toBe(1);
    expect(unreadMails()).toEqual(['You have 2 unread messages from Emp1 Person']);
    expect(mails.at(-1)!.text + mails.at(-1)!.html).not.toContain('secret');
    expect(await runUnreadMessageCheck(at(400))).toBe(0); // nothing new, so no nagging

    // New message within two hours of that email: held back, then one email covers everything unread.
    await boss.post(`/api/messages/${ids.emp3}`).send({ text: 'three' });
    await a.delete(`/api/messages/${ids.emp3}/${two.id}`);
    expect(await runUnreadMessageCheck(at(90))).toBe(0);
    expect(await runUnreadMessageCheck(at(152))).toBe(1);
    expect(unreadMails()[1]).toBe('You have 2 unread messages');
  });

  it('sends no unread email if read, switched off, inactive or email is not set up', async () => {
    const a = await login('emp1');
    const later = () => new Date(Date.now() + 31 * 60_000);
    for (const key of ['emp2', 'emp3', 'boss']) await a.post(`/api/messages/${ids[key]}`).send({ text: 'hi' });
    await (await login('emp3')).post(`/api/messages/${ids.emp1}/read`);
    const pref = await (await login('boss')).patch('/api/auth/me/notification-prefs').send({ type: 'message', enabled: false });
    expect(pref.status).toBe(200);
    await User.updateOne({ _id: ids.emp2 }, { status: 'inactive' });
    expect(await runUnreadMessageCheck(later())).toBe(0);
    await User.updateOne({ _id: ids.emp2 }, { status: 'active' });
    setMailSender(null);
    expect(await runUnreadMessageCheck(later())).toBe(0);
    setMailSender(async (m) => mails.push(m));
    expect(await runUnreadMessageCheck(later())).toBe(1); // nothing was lost while email was off
  });
});

describe('users', () => {
  const person = { name: 'New Person', email: 'new@vfigroup.org', empCode: 'E-new', role: 'employee' };

  it('lets an Admin add an employee with no department, who can be assigned work straight away', async () => {
    const boss = await login('boss');
    const res = await boss.post('/api/users').send(person);
    expect(res.status).toBe(201);
    expect(res.body.tempPassword).toBeTruthy();
    expect((await boss.post('/api/tickets').send(taskForm({ assigneeIds: [res.body.user.id] }))).status).toBe(201);
    expect((await (await login('emp1')).post('/api/users').send({ ...person, email: 'x@vfigroup.org', empCode: 'x' })).status).toBe(403);
  });

  it('emails the password, which works without a forced change', async () => {
    const boss = await login('boss');
    const { user, tempPassword, emailed } = (await boss.post('/api/users').send(person)).body;
    expect(emailed).toBe(true);
    expect(mailsTo('new')).toEqual(['Your VFI Pulse account is ready']);
    expect(mails[0].text).toContain(`Password: ${tempPassword}`);
    const agent = request.agent(app);
    expect((await agent.post('/api/auth/login').send({ email: person.email, password: tempPassword })).status).toBe(200);
    expect((await agent.get('/api/tickets')).status).toBe(200);

    const reset = (await boss.post(`/api/users/${user.id}/reset-password`)).body;
    expect(mails.at(-1)!.text).toContain(`Password: ${reset.tempPassword}`);
    expect((await agent.get('/api/tickets')).status).toBe(401);

    setMailSender(null);
    expect((await boss.post('/api/users').send({ ...person, email: 'n2@vfigroup.org', empCode: 'E-n2' })).body.emailed).toBe(false);
  });

  it('only knows two roles', async () => {
    const boss = await login('boss');
    expect((await boss.post('/api/users').send({ ...person, role: 'manager' })).status).toBe(400);
    expect((await boss.patch(`/api/users/${ids.emp1}`).send({ role: 'super_admin' })).body.user.role).toBe('super_admin');
    expect((await boss.patch(`/api/users/${ids.boss}`).send({ role: 'employee' })).status).toBe(400);
  });
});

describe('email', () => {
  it('mails the employee and the assigner through the whole workflow', async () => {
    const boss = await login('boss');
    const emp = await login('emp1');
    const t = (await boss.post('/api/tickets').send(taskForm({ title: 'Print <b>banner</b>' }))).body.tickets[0];
    expect(mailsTo('emp1')).toEqual([`New task assigned: Print <b>banner</b> (${t.ticketNo})`]);
    expect(mailsTo('boss')).toEqual([`You assigned a task: Print <b>banner</b> (${t.ticketNo})`]);
    expect(mailsTo('admin')).toEqual([]);
    expect(mails[0].html).toContain(`/tickets/${t.id}`);
    expect(mails[0].html).not.toContain('<b>banner');

    mails = [];
    await emp.post(`/api/tickets/${t.id}/start`);
    await emp.post(`/api/tickets/${t.id}/submit`).field('data', JSON.stringify({ note: 'All done' }));
    expect(mailsTo('boss').map((s) => s.split(':')[0])).toEqual(['Work started', 'Work submitted for approval']);
    expect(mails[1].text).toContain('All done');

    // A different Admin reviews it: both the employee and the assigner hear about it, once each.
    mails = [];
    const admin = await login('admin');
    await admin.post(`/api/tickets/${t.id}/reject`).send({ reason: 'Wrong size', instructions: 'Use A3' });
    expect(mailsTo('emp1')).toHaveLength(1);
    expect(mailsTo('boss')).toHaveLength(1);
    expect(mails[0].text).toContain('Use A3');
    expect(mailsTo('admin')).toEqual([]);
  });

  it('sends the assigner one summary when a task goes to several people', async () => {
    const boss = await login('boss');
    await boss.post('/api/tickets').send(taskForm({ assigneeIds: [ids.emp1, ids.emp2, ids.emp3] }));
    expect(mails).toHaveLength(4);
    expect(mailsTo('boss')).toEqual(['You assigned 3 tasks: Prepare monthly sales report']);
  });

  it('sends one at a time, with sign-in codes ahead of task emails', async () => {
    const order: string[] = [];
    let active = 0;
    let overlap = false;
    const boss = await login('boss');
    setMailSender(async (m) => {
      overlap ||= active > 0;
      active++;
      await new Promise((r) => setTimeout(r, 60));
      active--;
      order.push(m.subject);
    }, 20);
    await boss.post('/api/tickets').send(taskForm({ assigneeIds: [ids.emp1, ids.emp2, ids.emp3] }));
    await requestCode('emp1');
    await vi.waitFor(() => expect(order).toHaveLength(5), { timeout: 4000 });
    expect(overlap).toBe(false);
    expect(order.indexOf('Your VFI Pulse sign-in code')).toBeLessThan(4);
  });

  it('does not keep retrying an address the provider refuses', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout'] });
    try {
      const tries: Record<string, number> = {};
      setMailSender(async (m) => {
        tries[m.to] = (tries[m.to] ?? 0) + 1;
        throw Object.assign(new Error('no'), { name: m.to === 'refused@x.org' ? 'MessageRejected' : 'TooManyRequestsException' });
      });
      sendCredentialsMail({ name: 'A', email: 'refused@x.org' }, 'pw', 'welcome');
      sendCredentialsMail({ name: 'B', email: 'busy@x.org' }, 'pw', 'welcome');
      await vi.advanceTimersByTimeAsync(400_000);
      expect(tries).toEqual({ 'refused@x.org': 1, 'busy@x.org': 4 });
    } finally {
      vi.useRealTimers();
    }
  });

  it('never blocks the action when email fails or is switched off', async () => {
    const boss = await login('boss');
    setMailSender(async () => Promise.reject(new Error('mail server down')));
    expect((await boss.post('/api/tickets').send(taskForm())).status).toBe(201);
    setMailSender(null);
    expect((await boss.post('/api/tickets').send(taskForm())).status).toBe(201);
    expect((await boss.get('/api/settings')).body.settings.emailEnabled).toBe(false);
  });

  it('respects notification preferences', async () => {
    await User.updateOne({ _id: ids.emp1 }, { $set: { 'notificationPrefs.assigned': false } });
    await (await login('boss')).post('/api/tickets').send(taskForm());
    expect(mailsTo('emp1')).toEqual([]);
  });

  it('asks every Admin to review when the assigner has left', async () => {
    const t = (await (await login('boss')).post('/api/tickets').send(taskForm())).body.tickets[0];
    await User.updateOne({ _id: ids.boss }, { status: 'inactive' });
    const emp = await login('emp1');
    await emp.post(`/api/tickets/${t.id}/start`);
    await emp.post(`/api/tickets/${t.id}/submit`).field('data', JSON.stringify({ note: 'Done' }));
    expect(mailsTo('admin')[0]).toContain('Work submitted for approval');
  });
});
