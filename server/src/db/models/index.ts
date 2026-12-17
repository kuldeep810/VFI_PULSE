import mongoose, { Schema, Types } from 'mongoose';
import { DEFAULT_SETTINGS, NOTIFICATION_TYPES, PRIORITIES, STATUSES } from '@vfi/shared';

// String ids keep every reference comparable as plain strings across server, client and rules.
const newId = () => new Types.ObjectId().toHexString();
const idField = { type: String, default: newId };
const opts = { versionKey: false as const };

// ---------- Users ----------
const userSchema = new Schema(
  {
    _id: idField,
    empCode: { type: String, required: true, trim: true },
    name: { type: String, required: true, trim: true },
    email: { type: String, required: true, lowercase: true, trim: true },
    passwordHash: { type: String, required: true, select: false },
    mustChangePassword: { type: Boolean, default: true },
    tokenVersion: { type: Number, default: 0, select: false },
    role: { type: String, enum: ['super_admin', 'manager', 'employee'], required: true },
    departmentId: { type: String, required: true },
    designation: { type: String, default: '' },
    managerId: { type: String, default: null },
    managedDeptIds: { type: [String], default: [] },
    status: { type: String, enum: ['active', 'inactive'], default: 'active' },
    avatarColor: { type: String, default: '#2F56A6' },
    phone: { type: String, default: '' },
    joinedAt: { type: Date, default: () => new Date() },
    notificationPrefs: { type: Schema.Types.Mixed, default: {} },
    lastLoginAt: { type: Date, default: null },
  },
  { ...opts, timestamps: true, minimize: false },
);
userSchema.index({ email: 1 }, { unique: true });
userSchema.index({ empCode: 1 }, { unique: true, collation: { locale: 'en', strength: 2 } });
export const User = mongoose.model('User', userSchema);

// ---------- Departments ----------
const departmentSchema = new Schema(
  {
    _id: idField,
    name: { type: String, required: true, trim: true },
    code: { type: String, required: true, trim: true, uppercase: true },
    headId: { type: String, default: null },
    description: { type: String, default: '' },
  },
  { ...opts, timestamps: true },
);
departmentSchema.index({ name: 1 }, { unique: true, collation: { locale: 'en', strength: 2 } });
export const Department = mongoose.model('Department', departmentSchema);

// ---------- Tickets ----------
const attachmentSchema = new Schema(
  {
    _id: idField,
    name: { type: String, required: true },
    size: { type: Number, required: true },
    mime: { type: String, default: 'application/octet-stream' },
    storageKey: { type: String, required: true },
    context: { type: String, enum: ['brief', 'submission', 'general'], default: 'general' },
    uploadedBy: { type: String, required: true },
    uploadedAt: { type: Date, default: () => new Date() },
  },
  opts,
);

const commentSchema = new Schema(
  { _id: idField, userId: String, text: String, createdAt: { type: Date, default: () => new Date() } },
  opts,
);

const activitySchema = new Schema(
  {
    _id: idField,
    type: { type: String, required: true },
    userId: { type: String, required: true },
    message: { type: String, required: true },
    createdAt: { type: Date, default: () => new Date() },
    meta: { type: Schema.Types.Mixed },
  },
  opts,
);

const submissionSchema = new Schema(
  {
    _id: idField,
    round: Number,
    note: String,
    attachments: { type: [attachmentSchema], default: [] },
    submittedBy: String,
    submittedAt: Date,
    decision: { type: String, enum: ['approved', 'rejected'] },
    decidedBy: String,
    decidedAt: Date,
    remarks: String,
    revisionInstructions: String,
  },
  opts,
);

const ticketSchema = new Schema(
  {
    _id: idField,
    ticketNo: { type: String, required: true },
    groupId: { type: String, default: null },
    title: { type: String, required: true },
    description: { type: String, default: '' },
    instructions: { type: String, default: '' },
    category: { type: String, required: true },
    departmentId: { type: String, required: true },
    assigneeId: { type: String, required: true },
    assignedById: { type: String, required: true },
    priority: { type: String, enum: PRIORITIES, required: true },
    status: { type: String, enum: STATUSES, default: 'new' },
    progress: { type: Number, default: 0 },
    startDate: { type: String, required: true },
    dueDate: { type: String, required: true },
    startedAt: { type: Date, default: null },
    submittedAt: { type: Date, default: null },
    completedAt: { type: Date, default: null },
    approvedById: { type: String, default: null },
    attachments: { type: [attachmentSchema], default: [] },
    comments: { type: [commentSchema], default: [] },
    activity: { type: [activitySchema], default: [] },
    submissions: { type: [submissionSchema], default: [] },
    flags: {
      dueSoonNotified: { type: Boolean, default: false },
      overdueNotified: { type: Boolean, default: false },
    },
  },
  { ...opts, timestamps: true },
);
ticketSchema.index({ ticketNo: 1 }, { unique: true });
ticketSchema.index({ assigneeId: 1, status: 1 });
ticketSchema.index({ departmentId: 1, status: 1 });
ticketSchema.index({ assignedById: 1 });
ticketSchema.index({ status: 1, dueDate: 1 });
ticketSchema.index({ groupId: 1 });
export const Ticket = mongoose.model('Ticket', ticketSchema);

// ---------- Notifications ----------
const notificationSchema = new Schema(
  {
    _id: idField,
    userId: { type: String, required: true },
    type: { type: String, enum: NOTIFICATION_TYPES.map((n) => n.key), required: true },
    title: { type: String, required: true },
    message: { type: String, required: true },
    ticketId: { type: String, default: null },
    read: { type: Boolean, default: false },
    channel: { type: String, default: 'in_app' },
    createdAt: { type: Date, default: () => new Date() },
  },
  opts,
);
notificationSchema.index({ userId: 1, createdAt: -1 });
notificationSchema.index({ userId: 1, read: 1 });
export const Notification = mongoose.model('Notification', notificationSchema);

// ---------- Drafts ----------
const draftSchema = new Schema(
  {
    _id: idField,
    ownerId: { type: String, required: true, index: true },
    form: { type: Schema.Types.Mixed, required: true },
    savedAt: { type: Date, default: () => new Date() },
  },
  { ...opts, minimize: false },
);
export const Draft = mongoose.model('Draft', draftSchema);

// ---------- Settings (single document) ----------
export const SETTINGS_ID = 'global';
const settingsSchema = new Schema(
  {
    _id: { type: String, default: SETTINGS_ID },
    orgName: { type: String, default: DEFAULT_SETTINGS.orgName },
    orgShortName: { type: String, default: DEFAULT_SETTINGS.orgShortName },
    orgEmail: { type: String, default: DEFAULT_SETTINGS.orgEmail },
    orgAddress: { type: String, default: DEFAULT_SETTINGS.orgAddress },
    timezone: { type: String, default: DEFAULT_SETTINGS.timezone },
    ticketPrefix: { type: String, default: DEFAULT_SETTINGS.ticketPrefix },
    ticketPadding: { type: Number, default: DEFAULT_SETTINGS.ticketPadding },
    nextSeq: { type: Number, default: DEFAULT_SETTINGS.nextSeq },
    categories: { type: [String], default: DEFAULT_SETTINGS.categories },
    priorities: {
      type: [{ _id: false, key: String, label: String, targetDays: Number }],
      default: DEFAULT_SETTINGS.priorities,
    },
    dueSoonHours: { type: Number, default: DEFAULT_SETTINGS.dueSoonHours },
  },
  { ...opts, timestamps: true },
);
export const SettingsModel = mongoose.model('Settings', settingsSchema);
