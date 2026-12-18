// Request validation schemas shared by server (enforcement) and client (inline form errors).
import { z } from 'zod';
import { PRIORITIES } from './constants';

const ymd = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use a valid date');
const priority = z.enum(PRIORITIES as [string, ...string[]]) as z.ZodType<'low' | 'medium' | 'high' | 'urgent'>;

export const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email('Enter a valid email'),
  password: z.string().min(1, 'Password is required'),
});

export const emailOnlySchema = loginSchema.pick({ email: true });
export const loginCodeSchema = emailOnlySchema.extend({
  code: z.string().trim().regex(/^\d{6}$/, 'Enter the 6-digit code from the email'),
});

export const passwordRule = z
  .string()
  .min(8, 'Use at least 8 characters')
  .regex(/[A-Za-z]/, 'Include at least one letter')
  .regex(/\d/, 'Include at least one number');

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, 'Current password is required'),
  newPassword: passwordRule,
});

export const taskFormSchema = z
  .object({
    title: z.string().trim().min(1, 'Task title is required').min(5, 'Use at least 5 characters').max(200),
    description: z.string().trim().min(1, 'Description is required').max(10_000),
    instructions: z.string().trim().max(5_000).default(''),
    assigneeIds: z.array(z.string()).min(1, 'Assign at least one employee').max(100),
    priority,
    startDate: ymd.or(z.literal('')).refine((v) => !!v, 'Start date is required'),
    dueDate: ymd.or(z.literal('')).refine((v) => !!v, 'Due date is required'),
  })
  .refine((f) => !f.startDate || !f.dueDate || f.dueDate >= f.startDate, {
    message: 'Due date cannot be before the start date',
    path: ['dueDate'],
  });

export const draftSchema = z.object({
  form: z
    .object({
      title: z.string().trim().min(1, 'Add a title before saving a draft').max(200),
    })
    .passthrough(),
});

export const editTicketSchema = z
  .object({
    title: z.string().trim().min(1, 'Title is required').max(200),
    description: z.string().trim().min(1, 'Description is required').max(10_000),
    instructions: z.string().trim().max(5_000).default(''),
    priority,
    startDate: ymd,
    dueDate: ymd,
  })
  .refine((f) => f.dueDate >= f.startDate, { message: 'Due date cannot be before the start date', path: ['dueDate'] });

export const progressSchema = z.object({
  progress: z.coerce.number().min(0).max(100),
  note: z.string().trim().max(2_000).default(''),
});

export const commentSchema = z.object({
  text: z.string().trim().min(1, 'Comment cannot be empty').max(5_000),
});

export const messageSchema = z.object({
  text: z.string().trim().min(1, 'Message cannot be empty').max(4_000, 'Message is too long (4,000 characters at most)'),
});

export const submitSchema = z.object({
  note: z.string().trim().min(1, 'A completion note is required').max(5_000),
});

export const approveSchema = z.object({
  remarks: z.string().trim().max(2_000).default(''),
});

export const rejectSchema = z.object({
  reason: z.string().trim().min(5, 'A rejection reason is required (at least 5 characters)').max(2_000),
  instructions: z.string().trim().max(5_000).default(''),
});

export const userSchema = z.object({
  name: z.string().trim().min(1, 'Name is required').max(120),
  email: z.string().trim().toLowerCase().email('Enter a valid email'),
  empCode: z.string().trim().min(1, 'Employee ID is required').max(40),
  role: z.enum(['super_admin', 'employee']),
  designation: z.string().trim().max(120).default(''),
  phone: z.string().trim().max(40).optional().default(''),
});

export const settingsSchema = z
  .object({
    orgName: z.string().trim().min(1).max(120),
    orgShortName: z.string().trim().min(1).max(20),
    orgEmail: z.string().trim().email('Enter a valid email'),
    orgAddress: z.string().trim().max(300),
    timezone: z.string().min(1),
    ticketPrefix: z.string().regex(/^[A-Z0-9-]{2,16}$/, 'Prefix: 2–16 capital letters, digits or hyphens'),
    ticketPadding: z.coerce.number().int().min(3, 'Padding must be between 3 and 8 digits').max(8, 'Padding must be between 3 and 8 digits'),
    nextSeq: z.coerce.number().int().min(1),
    priorities: z
      .array(z.object({ key: priority, label: z.string().trim().min(1).max(30), targetDays: z.coerce.number().int().min(0).max(365) }))
      .length(4),
    dueSoonHours: z.coerce.number().int().min(1).max(24 * 14),
  })
  .partial();

/** Turn a ZodError into a { field: message } map plus a first message. */
export const flattenZod = (err: z.ZodError) => {
  const details: Record<string, string> = {};
  for (const issue of err.issues) {
    const key = issue.path.join('.') || '_';
    if (!details[key]) details[key] = issue.message;
  }
  return { error: err.issues[0]?.message ?? 'Invalid input', details };
};
