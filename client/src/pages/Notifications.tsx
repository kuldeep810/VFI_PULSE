// Notifications — all / unread, filter by type, mark read (prototype `cte`).
import type { ComponentType } from 'react';
import {
  AlertTriangle,
  Bell,
  CheckCheck,
  CheckCircle2,
  Clock,
  Info,
  MessageSquare,
  RefreshCw,
  RotateCcw,
  Send,
  UserPlus,
  XCircle,
  type LucideProps,
} from 'lucide-react';
import { NOTIFICATION_TYPES, type NotificationType } from '@vfi/shared';
import { api } from '@/api/client';
import { useNotifications } from '@/api/hooks';
import { Button, Card, EmptyState, PageHeader, Select, Tabs } from '@/components/ui';
import { useRun } from '@/components/ui/toast';
import { cx, fmtDateTime, timeAgo } from '@/lib/format';
import { paths, useGo } from '@/lib/nav';
import { useSaved } from '@/lib/saved';

const TYPE_UI: Record<NotificationType, [ComponentType<LucideProps>, string]> = {
  assigned: [UserPlus, 'bg-sky-50 text-sky-700'],
  due_soon: [Clock, 'bg-amber-50 text-amber-700'],
  overdue: [AlertTriangle, 'bg-red-50 text-red-700'],
  status_changed: [RefreshCw, 'bg-stone-soft text-ink-700'],
  submitted: [Send, 'bg-indigo-50 text-indigo-700'],
  approved: [CheckCircle2, 'bg-emerald-50 text-emerald-700'],
  rejected: [XCircle, 'bg-red-50 text-red-700'],
  revision_requested: [RotateCcw, 'bg-orange-50 text-orange-700'],
  comment: [MessageSquare, 'bg-stone-soft text-ink-700'],
  message: [MessageSquare, 'bg-stone-soft text-ink-700'],
};

const INVALIDATE = [['notifications']];

export default function Notifications() {
  const all = useNotifications();
  const run = useRun();
  const go = useGo();
  const [tab, setTab] = useSaved<'all' | 'unread'>('notifications.tab', 'all', { memoryOnly: true });
  const [type, setType] = useSaved('notifications.type', '', { memoryOnly: true });
  const unread = all.filter((n) => !n.read).length;
  const rows = all.filter((n) => (tab === 'all' || !n.read) && (!type || n.type === type));
  const markRead = (id: string) => run(() => api.post(`/notifications/${id}/read`), undefined, INVALIDATE);

  return (
    <div className="max-w-4xl animate-fade">
      <PageHeader
        title="Notifications"
        sub={`${unread} unread of ${all.length}`}
        actions={
          <Button
            icon={CheckCheck}
            onClick={() => void run(() => api.post('/notifications/read-all'), { title: 'All notifications marked as read' }, INVALIDATE)}
            disabled={!unread}
          >
            Mark all as read
          </Button>
        }
      />
      <Card pad={false}>
        <div className="flex items-center justify-between gap-2 px-3">
          <Tabs
            tabs={[
              { key: 'all', label: 'All', count: all.length },
              { key: 'unread', label: 'Unread', count: unread },
            ]}
            value={tab}
            onChange={setTab}
          />
          <div className="w-48 py-2">
            <Select value={type} onChange={(e) => setType(e.target.value)} aria-label="Type">
              <option value="">All types</option>
              {NOTIFICATION_TYPES.filter((n) => !n.emailOnly).map((n) => (
                <option key={n.key} value={n.key}>
                  {n.label}
                </option>
              ))}
            </Select>
          </div>
        </div>
        {rows.length === 0 ? (
          <EmptyState icon={Bell} title={tab === 'unread' ? "You're all caught up" : 'No notifications'} />
        ) : (
          <ul className="divide-y divide-stone-line">
            {rows.map((n) => {
              const [I, tone] = TYPE_UI[n.type] ?? [Bell, 'bg-stone-soft text-ink-700'];
              return (
                <li key={n.id} className={cx('group flex gap-3 px-4 py-3', !n.read && 'bg-accent-50/30')}>
                  <span className={cx('flex h-8 w-8 shrink-0 items-center justify-center rounded-full', tone)}>
                    <I className="h-4 w-4" />
                  </span>
                  <button
                    className="min-w-0 flex-1 text-left"
                    onClick={() => {
                      if (!n.read) void markRead(n.id);
                      if (n.ticketId) go(paths.ticket(n.ticketId));
                    }}
                  >
                    <span className="flex items-center gap-2">
                      <span className={cx('text-[13.5px]', n.read ? 'text-ink-700' : 'font-semibold text-ink')}>{n.title}</span>
                      {!n.read && <span className="h-1.5 w-1.5 rounded-full bg-accent" />}
                    </span>
                    <span className="block truncate text-[13px] text-ink-500">{n.message}</span>
                    <span className="mt-0.5 block text-[11.5px] text-ink-400" title={fmtDateTime(n.createdAt)}>
                      {timeAgo(n.createdAt)} · in-app
                    </span>
                  </button>
                  {!n.read && (
                    <button
                      onClick={() => void markRead(n.id)}
                      className="self-center rounded px-2 py-1 text-[12px] text-ink-500 hover:bg-stone-soft hover:text-ink"
                    >
                      Mark read
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </Card>
      <p className="mt-3 flex gap-1.5 text-[12px] text-ink-500">
        <Info className="mt-0.5 h-3.5 w-3.5" />
        Notifications are delivered in-app and update live. Email delivery can be enabled later via Amazon SES.
      </p>
    </div>
  );
}
