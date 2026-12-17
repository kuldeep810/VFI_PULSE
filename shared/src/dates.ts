// Date helpers. Due/start dates are calendar dates ("YYYY-MM-DD") interpreted in local time,
// exactly like the prototype. The server sets process.env.TZ to the organisation time zone.
import type { Ticket } from './types';

export const nowIso = () => new Date().toISOString();

export const toYMD = (d: Date): string => {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
};

export const todayYMD = () => toYMD(new Date());

export const parseYMD = (s: string): Date => {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
};

export const addDays = (d: Date, n: number): Date => {
  const r = new Date(d);
  r.setDate(r.getDate() + n);
  return r;
};

export const endOfDayYMD = (s: string): Date => {
  const d = parseYMD(s);
  d.setHours(23, 59, 59, 999);
  return d;
};

type DueLike = Pick<Ticket, 'status' | 'dueDate'>;

export const isOverdue = (t: DueLike, now: Date = new Date()): boolean =>
  t.status !== 'completed' && endOfDayYMD(t.dueDate).getTime() < now.getTime();

export const isDueToday = (t: DueLike): boolean => t.status !== 'completed' && t.dueDate === todayYMD();

export const isDueSoon = (t: DueLike, hours: number, now: Date = new Date()): boolean =>
  t.status === 'completed' || isOverdue(t, now) ? false : endOfDayYMD(t.dueDate).getTime() - now.getTime() <= hours * 3_600_000;

/** Whole days from today until the due date (negative when late). */
export const daysUntilDue = (t: Pick<Ticket, 'dueDate'>): number => {
  const today = parseYMD(todayYMD()).getTime();
  return Math.round((parseYMD(t.dueDate).getTime() - today) / 86_400_000);
};

/** Hours between two ISO timestamps (NaN if either missing). */
export const hoursBetween = (from?: string | null, to?: string | null): number =>
  from && to ? (new Date(to).getTime() - new Date(from).getTime()) / 3_600_000 : NaN;

export const formatTicketNo = (prefix: string, year: number, seq: number, padding: number) =>
  `${prefix}-${year}-${String(seq).padStart(padding, '0')}`;

export const seqFromTicketNo = (ticketNo: string): number => Number(ticketNo.split('-').pop()) || 0;

/** Display status: "overdue" overrides open statuses past their due date. */
export const displayStatus = (t: DueLike) => (isOverdue(t) ? 'overdue' : t.status);

export type DateRangeKey = 'today' | 'week' | 'month' | '90d' | 'all';

export const DATE_RANGES: { key: DateRangeKey; label: string }[] = [
  { key: 'today', label: 'Today' },
  { key: 'week', label: 'This week' },
  { key: 'month', label: 'This month' },
  { key: '90d', label: 'Last 90 days' },
  { key: 'all', label: 'All time' },
];

/** Start of the given range (inclusive), or null for all time. */
export const rangeStart = (key: DateRangeKey, now: Date = new Date()): Date | null => {
  const d = new Date(now);
  d.setHours(0, 0, 0, 0);
  switch (key) {
    case 'today':
      return d;
    case 'week': {
      const day = (d.getDay() + 6) % 7; // Monday = 0
      return addDays(d, -day);
    }
    case 'month':
      return new Date(d.getFullYear(), d.getMonth(), 1);
    case '90d':
      return addDays(d, -89);
    default:
      return null;
  }
};
