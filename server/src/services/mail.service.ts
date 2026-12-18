// Outgoing email through Amazon SES (signs in with the server's IAM role) or any SMTP server.
// Off until MAIL_DRIVER is set. Emails go out one at a time, within the provider's rate limit.
// Sending never blocks or fails the action that triggered it.
import { SendEmailCommand, SESv2Client } from '@aws-sdk/client-sesv2';
import nodemailer from 'nodemailer';
import { PRIORITY_META } from '@vfi/shared';
import { env } from '../config/env';
import { Ticket, User } from '../db/models';
import { logger } from '../lib/logger';

export interface Mail {
  to: string;
  subject: string;
  text: string;
  html: string;
}
type Sender = (m: Mail) => Promise<unknown>;

function createSender(): Sender | null {
  const from = env.MAIL_FROM;
  if (env.MAIL_DRIVER === 'ses') {
    const ses = new SESv2Client({ region: env.AWS_REGION });
    const utf8 = (Data: string) => ({ Data, Charset: 'UTF-8' });
    return (m) =>
      ses.send(
        new SendEmailCommand({
          FromEmailAddress: from,
          Destination: { ToAddresses: [m.to] },
          Content: { Simple: { Subject: utf8(m.subject), Body: { Text: utf8(m.text), Html: utf8(m.html) } } },
        }),
      );
  }
  if (env.MAIL_DRIVER === 'smtp') {
    const transport = nodemailer.createTransport({
      host: env.SMTP_HOST,
      port: env.SMTP_PORT,
      secure: env.SMTP_PORT === 465,
      requireTLS: env.SMTP_PORT === 587,
      auth: env.SMTP_USER ? { user: env.SMTP_USER, pass: env.SMTP_PASS } : undefined,
      pool: true,
      maxConnections: 1,
    });
    return (m) => transport.sendMail({ from, ...m });
  }
  return null;
}

let send: Sender | null = createSender();
let gapMs = 1000 / env.MAIL_PER_SECOND;
export const mailEnabled = () => !!send;
/** Tests swap in a recorder, sent without spacing unless a gap is given. */
export const setMailSender = (s: Sender | null, gap = 0) => {
  send = s;
  gapMs = gap;
  queue.length = 0;
};

const RETRY_AFTER_MS = [5_000, 60_000, 300_000];
// Trying again cannot fix these: refused address, missing permission, bad request.
const PERMANENT = new Set(['MessageRejected', 'BadRequestException', 'AccessDeniedException', 'AccessDenied', 'NotFoundException', 'MailFromDomainNotVerifiedException']);
const isPermanent = (err: unknown) => {
  const e = err as { name?: string; responseCode?: number };
  return PERMANENT.has(e?.name ?? '') || (e?.responseCode ?? 0) >= 500;
};

interface Job {
  mail: Mail;
  urgent: boolean;
  attempt: number;
}
const queue: Job[] = [];
let sending = false;

/** Queue an email. Urgent ones (sign-in codes) go ahead of everything that is not urgent. */
function enqueue(job: Job) {
  const at = job.urgent ? queue.findIndex((j) => !j.urgent) : -1;
  if (at >= 0) queue.splice(at, 0, job);
  else queue.push(job);
  void drain();
}

async function drain() {
  if (sending) return;
  sending = true;
  for (let job = queue.shift(); job; job = queue.shift()) {
    await attemptSend(job);
    if (gapMs) await new Promise((r) => setTimeout(r, gapMs));
  }
  sending = false;
}

async function attemptSend(job: Job) {
  if (!send) return;
  try {
    await send(job.mail);
  } catch (err) {
    const wait = isPermanent(err) ? undefined : RETRY_AFTER_MS[job.attempt];
    logger.warn({ err, subject: job.mail.subject, attempt: job.attempt + 1, retrying: wait != null }, 'Email not sent');
    if (wait != null) setTimeout(() => enqueue({ ...job, attempt: job.attempt + 1 }), wait).unref();
  }
}

const deliver = (mail: Mail, urgent = false) => enqueue({ mail, urgent, attempt: 0 });

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const oneLine = (s: string) => s.replace(/\s+/g, ' ').trim();
const niceDate = (ymd: string) =>
  new Date(`${ymd}T00:00:00Z`).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC' });

interface MailBody {
  heading: string;
  message: string;
  note?: string;
  /** Large, easy to read code (sign-in OTP). */
  code?: string;
  blocks?: { title?: string; rows: string[][]; url: string; button: string }[];
  footer: string;
}

/** The plain-text and HTML versions of one email. Everything dynamic is escaped. */
function compose(name: string, b: MailBody): Pick<Mail, 'text' | 'html'> {
  const hi = `Hello ${name.split(' ')[0]},`;
  const blocks = b.blocks ?? [];
  const text = [
    hi,
    '',
    `${b.heading}. ${b.message}`,
    ...(b.code ? ['', b.code] : []),
    ...(b.note ? ['', b.note] : []),
    ...blocks.flatMap((x) => ['', ...(x.title ? [x.title] : []), ...x.rows.map(([k, v]) => `${k}: ${v}`), `${x.button}: ${x.url}`]),
    '',
    `VFI Pulse. ${b.footer}`,
  ].join('\n');
  const html = `<div style="background:#faf8f4;padding:24px;font-family:Arial,sans-serif;color:#1f1e1c;font-size:14px;line-height:1.5">
<div style="max-width:560px;margin:0 auto;background:#fff;border:1px solid #e6e1d9;border-radius:8px;padding:24px">
<p style="margin:0 0 12px">${esc(hi)}</p>
<h1 style="font-size:18px;margin:0 0 6px">${esc(b.heading)}</h1>
<p style="margin:0 0 16px;color:#3a3835">${esc(b.message)}</p>
${b.code ? `<p style="margin:0 0 16px;font-family:Menlo,Consolas,monospace;font-size:28px;font-weight:bold;letter-spacing:6px">${esc(b.code)}</p>` : ''}
${b.note ? `<p style="margin:0 0 16px;padding:10px 12px;background:#f6f3ee;border-radius:6px;white-space:pre-wrap">${esc(b.note)}</p>` : ''}
${blocks
  .map(
    (x) => `<div style="border-top:1px solid #e6e1d9;padding:16px 0">
${x.title ? `<p style="margin:0 0 8px;font-weight:bold">${esc(x.title)}</p>` : ''}
<table style="font-size:13px;border-collapse:collapse">${x.rows.map(([k, v]) => `<tr><td style="padding:2px 16px 2px 0;color:#6b6862">${esc(k)}</td><td style="padding:2px 0">${esc(v)}</td></tr>`).join('')}</table>
<p style="margin:14px 0 0"><a href="${esc(x.url)}" style="background:#2f56a6;color:#fff;text-decoration:none;padding:9px 16px;border-radius:6px;display:inline-block">${x.button}</a></p>
</div>`,
  )
  .join('')}
<p style="margin:8px 0 0;color:#6b6862;font-size:12px">${esc(b.footer)}</p>
</div></div>`;
  return { text, html };
}

interface Recipient {
  name: string;
  email: string;
}
const appUrl = () => env.APP_URL.replace(/\/$/, '');

/** Sign-in details for a new employee, or after an Admin resets a password. Returns false if email is off. */
export function sendCredentialsMail(to: Recipient, password: string, kind: 'welcome' | 'reset'): boolean {
  if (!send) return false;
  const welcome = kind === 'welcome';
  const body = compose(to.name, {
    heading: welcome ? 'Your VFI Pulse account is ready' : 'Your VFI Pulse password was reset',
    message: welcome ? 'You can sign in with these details to see and update your tasks.' : 'Sign in with this new password. Your old one no longer works.',
    blocks: [{ rows: [['Email', to.email], ['Password', password]], url: appUrl(), button: 'Sign in' }],
    footer: 'Keep this email private. You can also sign in with a one-time code, and change your password any time in Settings → My profile.',
  });
  deliver({ to: to.email, subject: welcome ? 'Your VFI Pulse account is ready' : 'Your new VFI Pulse password', ...body });
  return true;
}

export function sendLoginCodeMail(to: Recipient, code: string, minutes: number) {
  if (!send) return;
  const body = compose(to.name, {
    heading: 'Your sign-in code',
    message: `Enter this code to sign in to VFI Pulse. It works once and expires in ${minutes} minutes.`,
    code,
    footer: 'If you did not ask for this code, ignore this email and do not share the code with anyone.',
  });
  deliver({ to: to.email, subject: 'Your VFI Pulse sign-in code', ...body }, true);
}

/** Says who wrote and how many, never the message text: conversations stay inside the app. */
export function sendUnreadMessagesMail(to: Recipient, from: { id: string; name: string; count: number }[]) {
  const total = from.reduce((n, f) => n + f.count, 0);
  const messages = (n: number) => `${n} unread message${n === 1 ? '' : 's'}`;
  const heading = `You have ${messages(total)}`;
  const body = compose(to.name, {
    heading,
    message: from.length === 1 ? `${from[0].name} is waiting for you in VFI Pulse.` : `${from.length} people are waiting for you in VFI Pulse.`,
    blocks: [{ rows: from.map((f) => [f.name, messages(f.count)]), url: `${appUrl()}/messages${from.length === 1 ? `/${from[0].id}` : ''}`, button: 'Open messages' }],
    footer: 'Sent at most once every 2 hours. You can turn this off in Settings → Notification preferences.',
  });
  deliver({ to: to.email, subject: oneLine(from.length === 1 ? `${heading} from ${from[0].name}` : heading), ...body });
}

interface TicketMail {
  to: Recipient[];
  heading: string;
  message: string;
  note?: string;
  ticketIds: string[];
}

/** Queue one email per recipient about one or more tickets. */
export async function sendTicketMail({ to, heading, message, note, ticketIds }: TicketMail) {
  if (!send) return;
  try {
    const tickets = await Ticket.find({ _id: { $in: ticketIds } }, { ticketNo: 1, title: 1, priority: 1, dueDate: 1, assigneeId: 1, assignedById: 1 })
      .sort({ ticketNo: 1 })
      .lean();
    if (!tickets.length) return;
    const people = await User.find({ _id: { $in: tickets.flatMap((t) => [t.assigneeId, t.assignedById]) } }, { name: 1 }).lean();
    const nameOf = (id: string) => people.find((p) => p._id === id)?.name ?? '—';
    const blocks = tickets.map((t) => ({
      title: t.title,
      url: `${appUrl()}/tickets/${t._id}`,
      button: 'Open ticket',
      rows: [
        ['Ticket', t.ticketNo],
        ['Assigned to', nameOf(t.assigneeId)],
        ['Assigned by', nameOf(t.assignedById)],
        ['Priority', PRIORITY_META[t.priority as keyof typeof PRIORITY_META].label],
        ['Due date', niceDate(t.dueDate)],
      ],
    }));
    const subject = oneLine(tickets.length > 1 ? `${heading}: ${tickets[0].title}` : `${heading}: ${tickets[0].title} (${tickets[0].ticketNo})`);
    const footer = 'You can choose which updates you receive in Settings → Notification preferences.';
    for (const person of to) deliver({ to: person.email, subject, ...compose(person.name, { heading, message, note, blocks, footer }) });
  } catch (err) {
    logger.error({ err, ticketIds }, 'Could not prepare email');
  }
}
