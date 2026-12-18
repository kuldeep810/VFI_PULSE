// Live updates: each signed-in browser joins rooms for its user and role.
import type { Server as HttpServer } from 'node:http';
import { parse as parseCookie } from 'cookie';
import { Server } from 'socket.io';
import { env } from '../config/env';
import { logger } from '../lib/logger';
import { SESSION_COOKIE, verifySessionToken } from '../middleware/auth';
import { User } from '../db/models';

let io: Server | null = null;

export const rooms = {
  user: (id: string) => `user:${id}`,
  admins: 'role:super_admin',
  everyone: 'all',
};

export function initRealtime(server: HttpServer) {
  io = new Server(server, {
    path: '/socket.io',
    cors: env.isProd ? undefined : { origin: env.APP_URL, credentials: true },
  });

  io.use(async (socket, next) => {
    try {
      const cookies = parseCookie(socket.handshake.headers.cookie || '');
      const payload = verifySessionToken(cookies[SESSION_COOKIE] || '');
      const user = await User.findById(payload.sub).select('+tokenVersion').lean();
      if (!user || user.status !== 'active' || (user.tokenVersion ?? 0) !== payload.v) return next(new Error('unauthorized'));
      socket.data.user = user;
      next();
    } catch {
      next(new Error('unauthorized'));
    }
  });

  io.on('connection', (socket) => {
    const u = socket.data.user;
    socket.join([rooms.user(u._id), rooms.everyone]);
    if (u.role === 'super_admin') socket.join(rooms.admins);
  });

  logger.info('Realtime (Socket.IO) ready');
  return io;
}

/** Tell everyone who can see this ticket that it changed. */
export function emitTicketChanged(t: { _id?: string; id?: string; assigneeId: string; assignedById: string }) {
  if (!io) return;
  const id = t._id ?? t.id;
  io.to([rooms.user(t.assigneeId), rooms.user(t.assignedById), rooms.admins]).emit('ticket:changed', { id });
}

export function emitNotification(userIds: string[]) {
  if (!io || !userIds.length) return;
  io.to(userIds.map(rooms.user)).emit('notification:new');
}

/** A direct message was sent. Goes only to the two people in the conversation. */
export function emitMessage(m: { fromId: string; toId: string; text: string }) {
  if (!io) return;
  const preview = m.text.slice(0, 140);
  io.to(rooms.user(m.toId)).emit('message:new', { peerId: m.fromId, incoming: true, preview });
  io.to(rooms.user(m.fromId)).emit('message:new', { peerId: m.toId, incoming: false, preview }); // sender's other tabs
}

/** A message was edited or deleted: both people refresh the conversation. */
export function emitMessageChanged(a: string, b: string) {
  if (!io) return;
  io.to(rooms.user(a)).emit('message:changed', { peerId: b });
  io.to(rooms.user(b)).emit('message:changed', { peerId: a });
}

/** `readerId` read the messages from `peerId`: clears badges for one, shows "Seen" to the other. */
export function emitMessagesRead(readerId: string, peerId: string) {
  if (!io) return;
  io.to(rooms.user(readerId)).emit('message:read', { peerId });
  io.to(rooms.user(peerId)).emit('message:read', { peerId: readerId });
}

/** Users or settings changed — everyone refreshes reference data. */
export function emitDirectoryChanged() {
  io?.to(rooms.everyone).emit('directory:changed');
}

/** Force a user's open sessions to re-check auth (e.g. after deactivation). */
export function emitSessionRevoked(userId: string) {
  if (!io) return;
  io.to(rooms.user(userId)).emit('session:revoked');
  io.in(rooms.user(userId)).disconnectSockets(true);
}
