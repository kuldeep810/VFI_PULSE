// Role permissions and ticket rules.
// The server enforces these; the client uses the same functions to decide what to show.
import type { Role, Ticket, TicketStatus, User } from './types';

export type Permission =
  | 'view_team_tickets'
  | 'create_task'
  | 'edit_task'
  | 'approve'
  | 'view_reports'
  | 'manage_users'
  | 'configure_settings'
  | 'has_own_tasks';

export const PERMISSIONS: Record<Role, Permission[]> = {
  super_admin: ['view_team_tickets', 'create_task', 'edit_task', 'approve', 'view_reports', 'manage_users', 'configure_settings'],
  employee: ['has_own_tasks'],
};

export const PERMISSION_LABELS: Record<Permission, string> = {
  view_team_tickets: 'View all tickets',
  create_task: 'Create & assign tasks to any employee',
  edit_task: 'Edit tasks',
  approve: 'Approve or reject submissions',
  view_reports: 'View reports & analytics',
  manage_users: 'Add and manage employees',
  configure_settings: 'Configure system settings',
  has_own_tasks: 'Receive tasks, update progress & submit work',
};

type UserLike = Pick<User, 'id' | 'role'>;
type TicketLike = Pick<Ticket, 'assigneeId' | 'assignedById' | 'status'>;

export const can = (user: Pick<User, 'role'> | null | undefined, perm: Permission): boolean =>
  !!user && (PERMISSIONS[user.role] ?? []).includes(perm);

export const isAdmin = (user: Pick<User, 'role'>): boolean => user.role === 'super_admin';

/** Admins see every ticket; employees see their own. */
export const canViewTicket = (user: UserLike, t: TicketLike): boolean => isAdmin(user) || t.assigneeId === user.id;

/** Can the user approve / reject this ticket? Never their own work. */
export const canApproveTicket = (user: UserLike, t: TicketLike): boolean => isAdmin(user) && t.assigneeId !== user.id;

export const canEditTicket = (user: UserLike, t: TicketLike): boolean => t.status !== 'completed' && canApproveTicket(user, t);

export const isAssignee = (user: Pick<User, 'id'>, t: Pick<Ticket, 'assigneeId'>): boolean => t.assigneeId === user.id;

/** Comment / upload rights: the assignee or an admin. */
export const canParticipate = (user: UserLike, t: TicketLike): boolean => canViewTicket(user, t);

/** People a task can be assigned to: every active employee. */
export const assignableUsers = <U extends Pick<User, 'role' | 'status'>>(me: Pick<User, 'role'>, users: U[]): U[] =>
  isAdmin(me) ? users.filter((u) => u.role === 'employee' && u.status === 'active') : [];

/** People whose profile and contact details the user may see. */
export const visiblePeople = <U extends Pick<User, 'id'>>(me: UserLike, users: U[]): U[] =>
  isAdmin(me) ? users : users.filter((u) => u.id === me.id);

export const canStart = (status: TicketStatus) => status === 'new';
export const canUpdateProgress = (status: TicketStatus) => status === 'in_progress' || status === 'revision_required';
export const canSubmit = (status: TicketStatus) => status === 'in_progress' || status === 'revision_required';
