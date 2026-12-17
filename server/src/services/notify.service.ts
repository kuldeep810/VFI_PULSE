import type { NotificationType } from '@vfi/shared';
import { Notification, User } from '../db/models';
import { emitNotification } from '../realtime/socket';

export interface NotifyInput {
  userIds: (string | null | undefined)[];
  type: NotificationType;
  title: string;
  message: string;
  ticketId?: string;
  excludeUserId?: string;
}

/** Creates in-app notifications, honouring each recipient's per-type preference (prototype `gC`). */
export async function notify(input: NotifyInput) {
  const ids = Array.from(new Set(input.userIds)).filter((id): id is string => !!id && id !== input.excludeUserId);
  if (!ids.length) return 0;
  const users = await User.find({ _id: { $in: ids }, status: 'active' }, { notificationPrefs: 1 }).lean();
  const recipients = users.filter((u) => (u.notificationPrefs as Record<string, boolean> | undefined)?.[input.type] !== false);
  if (!recipients.length) return 0;
  const now = new Date();
  await Notification.insertMany(
    recipients.map((u) => ({
      userId: u._id,
      type: input.type,
      title: input.title,
      message: input.message,
      ticketId: input.ticketId ?? null,
      createdAt: now,
    })),
  );
  emitNotification(recipients.map((u) => u._id));
  return recipients.length;
}

/** People who should hear about a submission: the assigner plus active managers of the ticket's department. */
export async function approverIds(t: { assignedById: string; departmentId: string }) {
  const managers = await User.find({ role: 'manager', status: 'active', managedDeptIds: t.departmentId }, { _id: 1 }).lean();
  return [t.assignedById, ...managers.map((m) => m._id)];
}
