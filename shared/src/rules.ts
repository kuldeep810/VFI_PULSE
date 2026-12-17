// Role permissions and ticket scope rules — a 1:1 port of the prototype's logic.
// The server enforces these; the client uses the same functions to decide what to show.
import type { Role, Ticket, TicketStatus, User } from './types';

export type Permission =
  | 'view_all_departments'
  | 'view_team_tickets'
  | 'create_task'
  | 'edit_task'
  | 'approve'
  | 'view_reports'
  | 'manage_departments'
  | 'manage_users'
  | 'configure_settings'
  | 'has_own_tasks';

export const PERMISSIONS: Record<Role, Permission[]> = {
  super_admin: [
    'view_all_departments',
    'view_team_tickets',
    'create_task',
    'edit_task',
    'approve',
    'view_reports',
    'manage_departments',
    'manage_users',
    'configure_settings',
  ],
  manager: ['view_team_tickets', 'create_task', 'edit_task', 'approve', 'view_reports'],
  employee: ['has_own_tasks'],
};

export const PERMISSION_LABELS: Record<Permission, string> = {
  view_all_departments: 'View all departments',
  view_team_tickets: 'View team / department tickets',
  create_task: 'Create & assign tasks',
  edit_task: 'Edit tasks',
  approve: 'Approve or reject submissions',
  view_reports: 'View reports & analytics',
  manage_departments: 'Manage departments',
  manage_users: 'Manage users & roles',
  configure_settings: 'Configure system settings',
  has_own_tasks: 'Receive tasks, update progress & submit work',
};

type UserLike = Pick<User, 'id' | 'role' | 'managedDeptIds'>;
type TicketLike = Pick<Ticket, 'assigneeId' | 'assignedById' | 'departmentId' | 'status'>;

export const can = (user: Pick<User, 'role'> | null | undefined, perm: Permission): boolean =>
  !!user && PERMISSIONS[user.role].includes(perm);

/** Department ids whose tickets/people the user oversees. */
export const scopeDeptIds = (user: UserLike, allDeptIds: string[]): string[] =>
  user.role === 'super_admin' ? allDeptIds : user.role === 'manager' ? user.managedDeptIds : [];

/** Can the user open this ticket at all? */
export const canViewTicket = (user: UserLike, t: TicketLike): boolean =>
  user.role === 'super_admin'
    ? true
    : user.role === 'manager'
      ? user.managedDeptIds.includes(t.departmentId) || t.assignedById === user.id
      : t.assigneeId === user.id;

/** Can the user approve / reject this ticket? Never their own work. */
export const canApproveTicket = (user: UserLike, t: TicketLike): boolean =>
  t.assigneeId === user.id
    ? false
    : user.role === 'super_admin'
      ? true
      : user.role === 'manager'
        ? user.managedDeptIds.includes(t.departmentId)
        : false;

export const canEditTicket = (user: UserLike, t: TicketLike): boolean =>
  t.status !== 'completed' && canApproveTicket(user, t);

export const isAssignee = (user: Pick<User, 'id'>, t: Pick<Ticket, 'assigneeId'>): boolean => t.assigneeId === user.id;

/** Comment / upload rights: the assignee, an approver, or whoever assigned it. */
export const canParticipate = (user: UserLike, t: TicketLike): boolean =>
  isAssignee(user, t) || canApproveTicket(user, t) || t.assignedById === user.id;

/** Employees the user may assign work to. */
export const assignableUsers = <U extends Pick<User, 'role' | 'status' | 'departmentId'>>(me: UserLike, users: U[]): U[] =>
  users.filter(
    (u) =>
      u.role === 'employee' &&
      u.status === 'active' &&
      (me.role === 'super_admin' || (me.role === 'manager' && me.managedDeptIds.includes(u.departmentId))),
  );

/** People the user may see in Employees / My Team. */
export const visiblePeople = <U extends Pick<User, 'id' | 'role' | 'departmentId'>>(me: UserLike, users: U[]): U[] =>
  me.role === 'super_admin'
    ? users
    : me.role === 'manager'
      ? users.filter((u) => u.id === me.id || (u.role === 'employee' && me.managedDeptIds.includes(u.departmentId)))
      : users.filter((u) => u.id === me.id);

export const canStart = (status: TicketStatus) => status === 'new';
export const canUpdateProgress = (status: TicketStatus) => status === 'in_progress' || status === 'revision_required';
export const canSubmit = (status: TicketStatus) => status === 'in_progress' || status === 'revision_required';
