// Compact ticket and activity lists used on dashboards (prototype `ci` and `fx`).
import type { ReactNode } from 'react';
import type { ActivityFeedItem, TicketListItem } from '@vfi/shared';
import { useLookup } from '@/api/hooks';
import { cx, timeAgo } from '@/lib/format';
import { paths, useGo } from '@/lib/nav';
import { Avatar, StatusBadge } from './ui';

type Row = Pick<TicketListItem, 'id' | 'title' | 'ticketNo' | 'assigneeId' | 'status' | 'dueDate'>;

export function TicketRowList<T extends Row>({ rows, empty, right }: { rows: T[]; empty: string; right?: (t: T) => ReactNode }) {
  const go = useGo();
  const lk = useLookup();
  if (!rows.length) return <p className="px-4 py-6 text-center text-[13px] text-ink-500">{empty}</p>;
  return (
    <ul className="divide-y divide-stone-line">
      {rows.map((t) => (
        <li key={t.id}>
          <button onClick={() => go(paths.ticket(t.id))} className="flex w-full items-center gap-3 px-4 py-2.5 text-left hover:bg-ivory-50">
            <Avatar user={lk.user(t.assigneeId)} size={26} />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[13px] font-medium text-ink">{t.title}</span>
              <span className="block truncate text-[11.5px] text-ink-500">
                <span className="font-mono">{t.ticketNo}</span> · {lk.userName(t.assigneeId)}
              </span>
            </span>
            <span className="shrink-0 text-right">{right ? right(t) : <StatusBadge status={t.status} />}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}

const dotFor = (type: string) =>
  type === 'approved'
    ? 'bg-emerald-600'
    : type === 'rejected' || type === 'overdue'
      ? 'bg-red-600'
      : type === 'submitted' || type === 'resubmitted'
        ? 'bg-indigo-500'
        : 'bg-ink-300';

export function ActivityFeed({ items, loading }: { items: ActivityFeedItem[]; loading?: boolean }) {
  const go = useGo();
  const lk = useLookup();
  if (loading) return <p className="px-4 py-6 text-center text-[13px] text-ink-500">Loading…</p>;
  if (!items.length) return <p className="px-4 py-6 text-center text-[13px] text-ink-500">No activity yet</p>;
  return (
    <ul className="divide-y divide-stone-line">
      {items.map(({ activity: a, ticketId, ticketNo, title }) => (
        <li key={a.id}>
          <button onClick={() => go(paths.ticket(ticketId))} className="flex w-full gap-3 px-4 py-2.5 text-left hover:bg-ivory-50">
            <span className={cx('mt-1.5 h-2 w-2 shrink-0 rounded-full', dotFor(a.type))} />
            <span className="min-w-0 flex-1">
              <span className="block text-[13px] text-ink">
                <b className="font-medium">{lk.userName(a.userId)}</b>{' '}
                <span className="text-ink-700">{a.message.charAt(0).toLowerCase() + a.message.slice(1)}</span>
              </span>
              <span className="block truncate text-[11.5px] text-ink-500">
                <span className="font-mono">{ticketNo}</span> · {title}
              </span>
            </span>
            <span className="shrink-0 text-[11.5px] text-ink-400">{timeAgo(a.createdAt)}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}
