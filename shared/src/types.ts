// Data shapes exchanged between the API and the web client.
// IDs are strings everywhere (MongoDB ids serialised as hex strings).

/** Two roles. 'super_admin' is the stored key for the role shown as "Admin". */
export type Role = 'super_admin' | 'employee';
export type UserStatus = 'active' | 'inactive';
export type TicketStatus = 'new' | 'in_progress' | 'awaiting_approval' | 'revision_required' | 'completed';
/** Status used for display / filters: includes the computed "overdue" state. */
export type DisplayStatus = TicketStatus | 'overdue';
export type Priority = 'low' | 'medium' | 'high' | 'urgent';
export type NotificationType =
  | 'message'
  | 'assigned'
  | 'due_soon'
  | 'overdue'
  | 'status_changed'
  | 'submitted'
  | 'approved'
  | 'rejected'
  | 'revision_requested'
  | 'comment';
export type AttachmentContext = 'brief' | 'submission' | 'general';
export type ActivityType =
  | 'created'
  | 'assigned'
  | 'started'
  | 'progress'
  | 'comment'
  | 'attachment'
  | 'submitted'
  | 'resubmitted'
  | 'approved'
  | 'rejected'
  | 'edited'
  | 'overdue';

export interface User {
  id: string;
  empCode: string;
  name: string;
  email: string;
  role: Role;
  designation: string;
  status: UserStatus;
  avatarColor: string;
  phone?: string;
  joinedAt?: string;
  notificationPrefs?: Partial<Record<NotificationType, boolean>>;
  lastLoginAt?: string | null;
  createdAt?: string;
}

export interface Attachment {
  id: string;
  name: string;
  size: number;
  mime: string;
  context: AttachmentContext;
  uploadedBy: string;
  uploadedAt: string;
}

export interface Comment {
  id: string;
  userId: string;
  text: string;
  createdAt: string;
}

export interface Activity {
  id: string;
  type: ActivityType;
  /** user id, or "system" for automated events */
  userId: string;
  message: string;
  createdAt: string;
  meta?: Record<string, unknown>;
}

export interface Submission {
  id: string;
  round: number;
  note: string;
  attachments: Attachment[];
  submittedBy: string;
  submittedAt: string;
  decision?: 'approved' | 'rejected';
  decidedBy?: string;
  decidedAt?: string;
  remarks?: string;
  revisionInstructions?: string;
}

export interface TicketFlags {
  dueSoonNotified?: boolean;
  overdueNotified?: boolean;
}

export interface Ticket {
  id: string;
  ticketNo: string;
  groupId?: string | null;
  title: string;
  description: string;
  instructions: string;
  assigneeId: string;
  assignedById: string;
  priority: Priority;
  status: TicketStatus;
  progress: number;
  startDate: string; // YYYY-MM-DD
  dueDate: string; // YYYY-MM-DD
  createdAt: string;
  updatedAt: string;
  startedAt?: string | null;
  submittedAt?: string | null;
  completedAt?: string | null;
  approvedById?: string | null;
  attachments: Attachment[];
  comments: Comment[];
  activity: Activity[];
  submissions: Submission[];
  flags: TicketFlags;
}

/** Submission summary carried on list rows (no attachments). */
export type SubmissionSummary = Pick<
  Submission,
  'id' | 'round' | 'note' | 'submittedBy' | 'submittedAt' | 'decision' | 'decidedBy' | 'decidedAt' | 'remarks' | 'revisionInstructions'
>;

/** Light row used by lists, dashboards and reports (no comments / activity / file data). */
export type TicketListItem = Omit<Ticket, 'attachments' | 'comments' | 'activity' | 'submissions' | 'description' | 'instructions'> & {
  submissions: SubmissionSummary[];
  attachmentCount: number;
  commentCount: number;
};

/** One activity entry joined with its ticket, for activity feeds. */
export interface ActivityFeedItem {
  activity: Activity;
  ticketId: string;
  ticketNo: string;
  title: string;
}

export interface AppNotification {
  id: string;
  userId: string;
  type: NotificationType;
  title: string;
  message: string;
  ticketId?: string | null;
  read: boolean;
  createdAt: string;
}

/** A direct message between two users. Only those two can read it. */
export interface DirectMessage {
  id: string;
  fromId: string;
  toId: string;
  text: string;
  readAt: string | null;
  createdAt: string;
  editedAt?: string | null;
  /** Set when the sender deleted it. The text is erased; a "deleted" marker stays. */
  deletedAt?: string | null;
}

/** One row in the Messages list: the other person, the latest message and my unread count. */
export interface Conversation {
  userId: string;
  last: DirectMessage;
  unread: number;
}

export interface PrioritySetting {
  key: Priority;
  label: string;
  targetDays: number;
}

export interface Settings {
  orgName: string;
  orgShortName: string;
  orgEmail: string;
  orgAddress: string;
  timezone: string;
  ticketPrefix: string;
  ticketPadding: number;
  nextSeq: number;
  priorities: PrioritySetting[];
  dueSoonHours: number;
  /** Read-only: is outgoing email configured on the server? */
  emailEnabled?: boolean;
}

export interface TaskForm {
  title: string;
  description: string;
  instructions: string;
  assigneeIds: string[];
  priority: Priority;
  startDate: string;
  dueDate: string;
}

export interface Draft {
  id: string;
  ownerId: string;
  savedAt: string;
  form: TaskForm;
}

export interface ApiError {
  error: string;
  details?: Record<string, string>;
}
