import type { NotificationType, Priority, PrioritySetting, Role, Settings, TicketStatus } from './types';

export const ROLE_LABELS: Record<Role, string> = {
  super_admin: 'Super Admin',
  manager: 'Manager',
  employee: 'Employee',
};

export const STATUS_LABELS: Record<TicketStatus | 'overdue', string> = {
  new: 'New',
  in_progress: 'In Progress',
  awaiting_approval: 'Awaiting Approval',
  revision_required: 'Revision Required',
  completed: 'Completed',
  overdue: 'Overdue',
};

/** Chart colours, identical to the prototype. */
export const STATUS_CHART: Record<TicketStatus | 'overdue', string> = {
  new: '#4A90C9',
  in_progress: '#D99A2B',
  awaiting_approval: '#5B5FC7',
  revision_required: '#D9682B',
  completed: '#3E9A6B',
  overdue: '#C8423B',
};

export const STATUSES: TicketStatus[] = ['new', 'in_progress', 'awaiting_approval', 'revision_required', 'completed'];

export const PRIORITIES: Priority[] = ['low', 'medium', 'high', 'urgent'];

export const PRIORITY_META: Record<Priority, { label: string; rank: number; chart: string }> = {
  low: { label: 'Low', rank: 0, chart: '#A9A49B' },
  medium: { label: 'Medium', rank: 1, chart: '#4A90C9' },
  high: { label: 'High', rank: 2, chart: '#D9822B' },
  urgent: { label: 'Urgent', rank: 3, chart: '#C8423B' },
};

export const NOTIFICATION_TYPES: { key: NotificationType; label: string; desc: string }[] = [
  { key: 'assigned', label: 'New task assigned', desc: 'When a ticket is assigned to you' },
  { key: 'due_soon', label: 'Deadline approaching', desc: 'When a ticket is due within the alert window' },
  { key: 'overdue', label: 'Task overdue', desc: 'When a ticket passes its due date' },
  { key: 'status_changed', label: 'Status changed', desc: 'When work starts on a ticket you assigned' },
  { key: 'submitted', label: 'Work submitted', desc: 'When an employee submits work for your approval' },
  { key: 'approved', label: 'Work approved', desc: 'When your submission is approved' },
  { key: 'rejected', label: 'Work rejected', desc: 'When your submission is returned' },
  { key: 'revision_requested', label: 'Revision requested', desc: 'Revision instructions from your manager' },
  { key: 'comment', label: 'New comment', desc: 'When someone comments on your ticket' },
];

export const NOTIFICATION_CHANNELS = [
  { key: 'in_app', label: 'In-app', enabled: true, note: 'Active — shown in the bell and Notifications page.' },
  { key: 'email', label: 'Email', enabled: false, note: 'Not connected yet. Requires an SMTP / Amazon SES integration.' },
  { key: 'push', label: 'Mobile push', enabled: false, note: 'Not connected yet. Requires FCM / APNs.' },
  { key: 'teams', label: 'Microsoft Teams', enabled: false, note: 'Not connected yet. Requires a Teams webhook.' },
] as const;

export const DEFAULT_CATEGORIES = [
  'Campaign',
  'Design',
  'Reporting',
  'Sales Follow-up',
  'Finance & Accounts',
  'HR & People',
  'IT Support',
  'Operations',
  'Production',
  'Compliance',
  'Administration',
  'General',
];

export const DEFAULT_PRIORITIES: PrioritySetting[] = [
  { key: 'low', label: 'Low', targetDays: 10 },
  { key: 'medium', label: 'Medium', targetDays: 7 },
  { key: 'high', label: 'High', targetDays: 3 },
  { key: 'urgent', label: 'Urgent', targetDays: 1 },
];

export const DEFAULT_SETTINGS: Settings = {
  orgName: 'VFI Group',
  orgShortName: 'VFI',
  orgEmail: 'operations@vfigroup.org',
  orgAddress: 'Corporate Office, Mumbai, Maharashtra, India',
  timezone: 'Asia/Kolkata',
  ticketPrefix: 'VFI-TKT',
  ticketPadding: 4,
  nextSeq: 1,
  categories: DEFAULT_CATEGORIES,
  priorities: DEFAULT_PRIORITIES,
  dueSoonHours: 24,
};

export const DEFAULT_DEPARTMENTS = [
  { name: 'Marketing', code: 'MKT', description: 'Brand, campaigns, catalogues and dealer communication.' },
  { name: 'Sales', code: 'SAL', description: 'Dealer network, key accounts and institutional orders.' },
  { name: 'Finance', code: 'FIN', description: 'Accounts payable, expense control and reconciliations.' },
  { name: 'Human Resources', code: 'HR', description: 'Hiring, onboarding, attendance and compliance training.' },
  { name: 'IT', code: 'IT', description: 'Systems access, SAP and Salesforce support, end-user devices.' },
  { name: 'Operations', code: 'OPS', description: 'Warehousing, inventory, dispatch and production planning.' },
  { name: 'Production', code: 'PRD', description: 'Foam and mattress lines, maintenance and quality control.' },
  { name: 'Administration', code: 'ADM', description: 'Facilities, travel, vendor AMCs and office services.' },
];

export const AVATAR_COLORS = [
  '#2F56A6',
  '#3E7C6B',
  '#9A5B3C',
  '#6B5B95',
  '#8A6D3B',
  '#4F6D7A',
  '#A0525F',
  '#5E7D3A',
  '#7A6A58',
  '#3D6A8F',
];

/** Upload limits. */
export const MAX_FILE_BYTES = 25 * 1024 * 1024;
export const MAX_FILES_PER_UPLOAD = 10;
export const ALLOWED_FILE_EXTENSIONS = [
  'pdf', 'doc', 'docx', 'xls', 'xlsx', 'xlsm', 'csv', 'ppt', 'pptx', 'txt', 'rtf',
  'png', 'jpg', 'jpeg', 'gif', 'webp', 'svg', 'zip', 'eml', 'msg', 'odt', 'ods',
];
