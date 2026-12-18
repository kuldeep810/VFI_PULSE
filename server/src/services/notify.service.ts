import type { NotificationType, User as UserDTO } from '@vfi/shared';
import { Notification, User } from '../db/models';
import { emitNotification } from '../realtime/socket';
import { sendTicketMail } from './mail.service';

export interface NotifyInput {
  userIds: (string | null | undefined)[];
  type: NotificationType;
  title: string;
  message: string;
  ticketId?: string;
  excludeUserId?: string;
  /** Longer text for the email only (completion note, remarks, revision instructions). */
  emailNote?: string;
  /** false = in-app only. */
  email?: boolean;
}

/** In-app notification plus email, honouring each recipient's per-type preference. */
export async function notify(input: NotifyInput) {
  const ids = Array.from(new Set(input.userIds)).filter((id): id is string => !!id && id !== input.excludeUserId);
  if (!ids.length) return 0;
  const users = await User.find({ _id: { $in: ids }, status: 'active' }, { notificationPrefs: 1, email: 1, name: 1 }).lean();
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
  if (input.email !== false && input.ticketId) {
    await sendTicketMail({ to: recipients, heading: input.title, message: input.message, note: input.emailNote, ticketIds: [input.ticketId] });
  }
  return recipients.length;
}

/** One confirmation email to the person who assigned the work, covering every ticket created. */
export async function mailAssignmentSummary(me: UserDTO, tickets: { _id: string }[]) {
  const n = tickets.length;
  await sendTicketMail({
    to: [me],
    heading: n > 1 ? `You assigned ${n} tasks` : 'You assigned a task',
    message: n > 1 ? 'Each person has their own ticket and has been notified.' : 'The employee has been notified.',
    ticketIds: tickets.map((t) => t._id),
  });
}

/** Who reviews a submission: the assigner, or every active Admin if the assigner has left. */
export async function reviewerIds(t: { assignedById: string }) {
  const admins = await User.find({ role: 'super_admin', status: 'active' }, { _id: 1 }).lean();
  return admins.some((a) => a._id === t.assignedById) ? [t.assignedById] : admins.map((a) => a._id);
}
