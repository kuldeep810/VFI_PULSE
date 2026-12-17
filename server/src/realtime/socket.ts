// Live updates: each signed-in browser joins rooms for its user, its role and the departments it manages.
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
  dept: (id: string) => `dept:${id}`,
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
    if (u.role === 'manager') socket.join(u.managedDeptIds.map(rooms.dept));
  });

  logger.info('Realtime (Socket.IO) ready');
  return io;
}

/** Tell everyone who can see this ticket that it changed. */
export function emitTicketChanged(t: { _id?: string; id?: string; assigneeId: string; assignedById: string; departmentId: string }) {
  if (!io) return;
  const id = t._id ?? t.id;
  io.to([rooms.user(t.assigneeId), rooms.user(t.assignedById), rooms.dept(t.departmentId), rooms.admins]).emit('ticket:changed', { id });
}

export function emitNotification(userIds: string[]) {
  if (!io || !userIds.length) return;
  io.to(userIds.map(rooms.user)).emit('notification:new');
}

/** Users, departments or settings changed — everyone refreshes reference data. */
export function emitDirectoryChanged() {
  io?.to(rooms.everyone).emit('directory:changed');
}

/** Force a user's open sessions to re-check auth (e.g. after deactivation). */
export function emitSessionRevoked(userId: string) {
  if (!io) return;
  io.to(rooms.user(userId)).emit('session:revoked');
  io.in(rooms.user(userId)).disconnectSockets(true);
}
