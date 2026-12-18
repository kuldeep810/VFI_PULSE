// Direct messages between two users. Every query is keyed on the signed-in user,
// so nobody (Admins included) can read a conversation they are not part of.
import { Router } from 'express';
import { messageSchema, type Conversation, type DirectMessage } from '@vfi/shared';
import { Message, User } from '../db/models';
import { badRequest, forbidden, notFound, parse, toDTO } from '../lib/http';
import { me } from '../middleware/auth';
import { emitMessage, emitMessageChanged, emitMessagesRead } from '../realtime/socket';

export const messagesRouter = Router();

const PAGE_SIZE = 50;
const pairKey = (a: string, b: string) => [a, b].sort().join(':');
const VISIBLE = { pair: 0, emailedAt: 0 } as const;

/** My conversations, most recent first. */
messagesRouter.get('/', async (req, res) => {
  const id = me(req).id;
  const rows = await Message.aggregate([
    { $match: { $or: [{ fromId: id }, { toId: id }] } },
    { $sort: { _id: -1 } },
    {
      $group: {
        _id: '$pair',
        last: { $first: '$$ROOT' },
        unread: { $sum: { $cond: [{ $and: [{ $eq: ['$toId', id] }, { $eq: ['$readAt', null] }, { $eq: [{ $ifNull: ['$deletedAt', null] }, null] }] }, 1, 0] } },
      },
    },
    { $sort: { 'last._id': -1 } },
    { $project: { last: VISIBLE } },
  ]);
  const conversations: Conversation[] = rows.map((r) => {
    const last = toDTO<DirectMessage>(r.last);
    return { userId: last.fromId === id ? last.toId : last.fromId, last: { ...last, text: last.text.slice(0, 140) }, unread: r.unread };
  });
  res.json({ conversations });
});

/** One conversation, oldest first; `before` (a message id) loads the previous page. */
messagesRouter.get('/:userId', async (req, res) => {
  const pair = pairKey(me(req).id, String(req.params.userId));
  const before = typeof req.query.before === 'string' ? req.query.before : '';
  const rows = await Message.find({ pair, ...(before ? { _id: { $lt: before } } : {}) }, VISIBLE)
    .sort({ _id: -1 })
    .limit(PAGE_SIZE + 1)
    .lean();
  const hasMore = rows.length > PAGE_SIZE;
  res.json({ messages: toDTO(rows.slice(0, PAGE_SIZE).reverse()), hasMore });
});

messagesRouter.post('/:userId', async (req, res) => {
  const fromId = me(req).id;
  const toId = String(req.params.userId);
  const { text } = parse(messageSchema, req.body);
  if (toId === fromId) throw badRequest('You cannot message yourself');
  const to = await User.findById(toId, { status: 1 }).lean();
  if (!to) throw notFound('User not found');
  if (to.status !== 'active') throw badRequest('This account is inactive and cannot receive messages');
  const doc = (await Message.create({ pair: pairKey(fromId, toId), fromId, toId, text })).toObject();
  emitMessage(doc);
  const { pair: _pair, emailedAt: _emailed, ...message } = doc;
  res.status(201).json({ message: toDTO(message) });
});

/** Only the sender can change a message, and not once it is deleted. Returns the updated message. */
async function changeOwnMessage(myId: string, peerId: string, messageId: string, change: Record<string, unknown>) {
  const updated = await Message.findOneAndUpdate(
    { _id: messageId, pair: pairKey(myId, peerId), fromId: myId, deletedAt: null },
    { $set: change },
    { returnDocument: 'after', projection: VISIBLE, lean: true },
  );
  if (!updated) {
    const theirs = await Message.exists({ _id: messageId, pair: pairKey(myId, peerId), fromId: peerId });
    throw theirs ? forbidden('You can only change your own messages') : notFound('This message has been deleted');
  }
  emitMessageChanged(myId, peerId);
  return toDTO<DirectMessage>(updated);
}

messagesRouter.patch('/:userId/:messageId', async (req, res) => {
  const { text } = parse(messageSchema, req.body);
  const [myId, peerId, messageId] = [me(req).id, String(req.params.userId), String(req.params.messageId)];
  const same = await Message.findOne({ _id: messageId, pair: pairKey(myId, peerId), fromId: myId, deletedAt: null, text }, VISIBLE).lean();
  // Saving without changing anything does not mark it as edited.
  res.json({ message: same ? toDTO(same) : await changeOwnMessage(myId, peerId, messageId, { text, editedAt: new Date() }) });
});

/** Delete for both people: the text is erased and a "message deleted" marker stays. */
messagesRouter.delete('/:userId/:messageId', async (req, res) => {
  const message = await changeOwnMessage(me(req).id, String(req.params.userId), String(req.params.messageId), { text: '', deletedAt: new Date() });
  res.json({ message });
});

/** Mark everything this person sent me as read. */
messagesRouter.post('/:userId/read', async (req, res) => {
  const id = me(req).id;
  const peerId = String(req.params.userId);
  const r = await Message.updateMany({ pair: pairKey(id, peerId), toId: id, readAt: null }, { $set: { readAt: new Date() } });
  if (r.modifiedCount) emitMessagesRead(id, peerId);
  res.json({ ok: true });
});
