// "You have unread messages" emails.
// A message waits 30 minutes (most are read in the app by then). One email then covers everything
// unread, nobody gets more than one every 2 hours, and the same message never triggers a second one.
import { Message, User } from '../db/models';
import { mailEnabled, sendUnreadMessagesMail } from './mail.service';

const WAIT_MS = 30 * 60_000;
const MIN_GAP_MS = 2 * 3_600_000;
const UNREAD = { readAt: null, deletedAt: null };

/** Returns how many people were emailed. */
export async function runUnreadMessageCheck(now = new Date()) {
  if (!mailEnabled()) return 0;
  const waiting = await Message.distinct('toId', { ...UNREAD, emailedAt: null, createdAt: { $lte: new Date(now.getTime() - WAIT_MS) } });
  if (!waiting.length) return 0;
  const people = await User.find(
    { _id: { $in: waiting }, status: 'active', 'notificationPrefs.message': { $ne: false } },
    { name: 1, email: 1 },
  ).lean();
  let sent = 0;
  for (const person of people) {
    const toId = person._id;
    if (await Message.exists({ toId, emailedAt: { $gt: new Date(now.getTime() - MIN_GAP_MS) } })) continue;
    const unread = await Message.find({ toId, ...UNREAD }, { fromId: 1 }).sort({ _id: -1 }).lean();
    if (!unread.length) continue;
    const counts = new Map<string, number>();
    for (const m of unread) counts.set(m.fromId, (counts.get(m.fromId) ?? 0) + 1);
    const senders = await User.find({ _id: { $in: [...counts.keys()] } }, { name: 1 }).lean();
    // Marked before sending, so a crash can never cause the same email twice.
    await Message.updateMany({ _id: { $in: unread.map((m) => m._id) }, emailedAt: null }, { $set: { emailedAt: now } });
    sendUnreadMessagesMail(
      person,
      [...counts].map(([id, count]) => ({ id, name: senders.find((s) => s._id === id)?.name ?? 'Someone', count })),
    );
    sent++;
  }
  return sent;
}
