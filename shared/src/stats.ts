// Dashboard & report metrics — ported 1:1 from the prototype so every figure matches.
import { PRIORITIES } from './constants';
import { addDays, hoursBetween, isDueToday, isOverdue, parseYMD, toYMD } from './dates';
import type { Department, Priority, Submission, Ticket, TicketStatus, User } from './types';

/** Fields the stats functions need (works on full tickets and list summaries). */
export type StatTicket = Pick<
  Ticket,
  'id' | 'status' | 'dueDate' | 'createdAt' | 'completedAt' | 'departmentId' | 'assigneeId' | 'priority'
> & { submissions: Pick<Submission, 'decision' | 'submittedAt' | 'decidedAt' | 'decidedBy' | 'round'>[] };

export const pct = (n: number, d: number) => (d ? Math.round((n / d) * 100) : 0);

export interface StatusCounts {
  total: number;
  new: number;
  inProgress: number;
  awaiting: number;
  revision: number;
  completed: number;
  overdue: number;
  dueToday: number;
  open: number;
  completionRate: number;
}

export function statusCounts(tickets: StatTicket[]): StatusCounts {
  const c: StatusCounts = {
    total: tickets.length,
    new: 0,
    inProgress: 0,
    awaiting: 0,
    revision: 0,
    completed: 0,
    overdue: 0,
    dueToday: 0,
    open: 0,
    completionRate: 0,
  };
  for (const t of tickets) {
    if (t.status === 'new') c.new++;
    else if (t.status === 'in_progress') c.inProgress++;
    else if (t.status === 'awaiting_approval') c.awaiting++;
    else if (t.status === 'revision_required') c.revision++;
    else if (t.status === 'completed') c.completed++;
    if (isOverdue(t)) c.overdue++;
    if (isDueToday(t)) c.dueToday++;
  }
  c.open = c.total - c.completed;
  c.completionRate = pct(c.completed, c.total);
  return c;
}

const mean = (xs: number[]) => {
  const v = xs.filter((x) => Number.isFinite(x));
  return v.length ? v.reduce((a, b) => a + b, 0) / v.length : NaN;
};

/** Average hours from creation to approval for completed tickets. */
export const avgCompletionHours = (tickets: StatTicket[]) =>
  mean(tickets.filter((t) => t.completedAt).map((t) => hoursBetween(t.createdAt, t.completedAt)));

/** Every decided submission with its review turnaround in hours. */
export const reviewEvents = <T extends StatTicket>(tickets: T[]) =>
  tickets.flatMap((t) =>
    t.submissions.filter((s) => s.decidedAt).map((s) => ({ t, s, hours: hoursBetween(s.submittedAt, s.decidedAt) })),
  );

/** Approved on or before the end of the due date. */
export const completedOnTime = (t: StatTicket) =>
  !!t.completedAt && new Date(t.completedAt) <= new Date(parseYMD(t.dueDate).getTime() + 86_400_000 - 1);

export interface Range {
  from: string;
  to: string;
  label: string;
}

/** Is an ISO timestamp's calendar date inside the range? */
export const inRange = (iso: string | null | undefined, r: Range | null) => {
  if (!iso || !r) return !!iso || !r;
  const d = toYMD(new Date(iso));
  return d >= r.from && d <= r.to;
};

export type RangePreset = 'today' | 'week' | 'month' | 'quarter' | 'all';

export function presetRange(preset: RangePreset, tickets: Pick<Ticket, 'createdAt'>[]): Range {
  const now = new Date();
  const today = toYMD(now);
  if (preset === 'today') return { from: today, to: today, label: 'Today' };
  if (preset === 'week') {
    const dow = (now.getDay() + 6) % 7;
    return { from: toYMD(addDays(now, -dow)), to: today, label: 'This week' };
  }
  if (preset === 'month') return { from: toYMD(new Date(now.getFullYear(), now.getMonth(), 1)), to: today, label: 'This month' };
  if (preset === 'quarter') return { from: toYMD(addDays(now, -89)), to: today, label: 'Last 90 days' };
  const earliest = tickets.reduce((min, t) => (t.createdAt < min ? t.createdAt : min), new Date().toISOString());
  return { from: toYMD(new Date(earliest)), to: today, label: 'All time' };
}

/** Daily created vs completed series between range.from and range.to (max 400 days). */
export function dailySeries(tickets: StatTicket[], r: Pick<Range, 'from' | 'to'>) {
  const out: { date: string; label: string; created: number; completed: number }[] = [];
  let d = parseYMD(r.from);
  const end = parseYMD(r.to);
  let guard = 0;
  while (d <= end && guard++ < 400) {
    const ymd = toYMD(d);
    out.push({
      date: ymd,
      label: d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short' }),
      created: tickets.filter((t) => toYMD(new Date(t.createdAt)) === ymd).length,
      completed: tickets.filter((t) => t.completedAt && toYMD(new Date(t.completedAt)) === ymd).length,
    });
    d = addDays(d, 1);
  }
  return out;
}

export const departmentStats = (tickets: StatTicket[], departments: Pick<Department, 'id' | 'name' | 'code'>[]) =>
  departments.map((d) => {
    const ts = tickets.filter((t) => t.departmentId === d.id);
    return { id: d.id, name: d.name, code: d.code, ...statusCounts(ts), avgHours: avgCompletionHours(ts) };
  });

export const employeeStats = (tickets: StatTicket[], users: Pick<User, 'id' | 'name' | 'departmentId'>[]) =>
  users.map((u) => {
    const ts = tickets.filter((t) => t.assigneeId === u.id);
    const done = ts.filter((t) => t.completedAt);
    return {
      id: u.id,
      name: u.name,
      first: u.name.split(' ')[0],
      departmentId: u.departmentId,
      ...statusCounts(ts),
      avgHours: avgCompletionHours(ts),
      onTimeRate: pct(done.filter(completedOnTime).length, done.length),
      revisions: ts.reduce((n, t) => n + t.submissions.filter((s) => s.decision === 'rejected').length, 0),
    };
  });

export const priorityStats = (tickets: StatTicket[]) =>
  PRIORITIES.map((p: Priority) => {
    const ts = tickets.filter((t) => t.priority === p);
    return { priority: p, ...statusCounts(ts), avgHours: avgCompletionHours(ts) };
  });

export const statusDistribution = (tickets: StatTicket[]): { status: TicketStatus; value: number }[] => {
  const c = statusCounts(tickets);
  return [
    { status: 'new', value: c.new },
    { status: 'in_progress', value: c.inProgress },
    { status: 'awaiting_approval', value: c.awaiting },
    { status: 'revision_required', value: c.revision },
    { status: 'completed', value: c.completed },
  ];
};

/** Hours → "35 min" / "5.2 h" / "3.1 days", "—" when unknown. */
export const formatHours = (h: number) =>
  !Number.isFinite(h) ? '—' : h < 1 ? `${Math.max(1, Math.round(h * 60))} min` : h < 48 ? `${h.toFixed(1)} h` : `${(h / 24).toFixed(1)} days`;
