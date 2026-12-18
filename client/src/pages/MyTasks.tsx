import { useMemo, useState } from 'react';
import { ArrowRight, CalendarDays, ListChecks, Play, RotateCcw } from 'lucide-react';
import { daysUntilDue, isDueToday, isOverdue, type TicketListItem } from '@vfi/shared';
import { api } from '@/api/client';
import { useLookup, useTickets } from '@/api/hooks';
import { useMe } from '@/auth/AuthContext';
import { Avatar, Button, Card, ConfirmDialog, EmptyState, PageHeader, PriorityBadge, Progress, SearchInput, Spinner, StatusBadge, Tabs } from '@/components/ui';
import { useRun } from '@/components/ui/toast';
import { cx, fmtDate } from '@/lib/format';
import { paths, useGo } from '@/lib/nav';
import { useSaved } from '@/lib/saved';
import { PRIORITY_UI } from '@/lib/ui-meta';

const FILTERS = {
  all: () => true,
  new: (t: TicketListItem) => t.status === 'new',
  in_progress: (t: TicketListItem) => t.status === 'in_progress',
  due_today: (t: TicketListItem) => isDueToday(t),
  overdue: (t: TicketListItem) => isOverdue(t),
  review: (t: TicketListItem) => t.status === 'awaiting_approval',
  revision: (t: TicketListItem) => t.status === 'revision_required',
  completed: (t: TicketListItem) => t.status === 'completed',
};
type TabKey = keyof typeof FILTERS;

const TAB_LABELS: [TabKey, string][] = [
  ['all', 'All'],
  ['new', 'New'],
  ['in_progress', 'In Progress'],
  ['due_today', 'Due Today'],
  ['overdue', 'Overdue'],
  ['review', 'Under Review'],
  ['revision', 'Revision Required'],
  ['completed', 'Completed'],
];

export default function MyTasks() {
  const me = useMe();
  const go = useGo();
  const lk = useLookup();
  const run = useRun();
  const { tickets, isLoading } = useTickets();
  const [tab, setTab] = useSaved<TabKey>('my-tasks.tab', 'all', { memoryOnly: true });
  const [q, setQ] = useSaved('my-tasks.q', '', { memoryOnly: true });
  const [starting, setStarting] = useState<TicketListItem | null>(null);

  const mine = useMemo(() => tickets.filter((t) => t.assigneeId === me.id), [tickets, me.id]);
  const tabs = TAB_LABELS.map(([key, label]) => ({ key, label, count: mine.filter(FILTERS[key]).length }));

  const list = useMemo(() => {
    const s = q.toLowerCase();
    return mine
      .filter(FILTERS[tab])
      .filter((t) => !s || t.title.toLowerCase().includes(s) || t.ticketNo.toLowerCase().includes(s))
      .sort((a, b) => {
        const done = +(a.status === 'completed') - +(b.status === 'completed');
        return done || a.dueDate.localeCompare(b.dueDate) || PRIORITY_UI[b.priority].rank - PRIORITY_UI[a.priority].rank;
      });
  }, [mine, tab, q]);

  return (
    <div className="animate-fade">
      <PageHeader
        title="My Tasks"
        sub={`${mine.filter((t) => t.status !== 'completed').length} open · ${mine.filter((t) => isOverdue(t)).length} overdue · ${
          mine.filter((t) => t.status === 'revision_required').length
        } need revision`}
        actions={<SearchInput value={q} onChange={setQ} placeholder="Search my tasks…" className="w-full sm:w-64" />}
      />
      <Card pad={false}>
        <div className="px-3">
          <Tabs tabs={tabs} value={tab} onChange={setTab} />
        </div>
        {isLoading ? (
          <Spinner />
        ) : list.length === 0 ? (
          <EmptyState
            icon={ListChecks}
            title={tab === 'all' ? 'No tasks assigned yet' : 'Nothing here'}
            body={tab === 'overdue' ? 'Great — none of your tasks are overdue.' : 'Tasks assigned to you will appear in this list.'}
          />
        ) : (
          <ul className="divide-y divide-stone-line">
            {list.map((t) => {
              const late = isOverdue(t);
              const d = daysUntilDue(t);
              const last = t.submissions[t.submissions.length - 1];
              return (
                <li
                  key={t.id}
                  className="group flex cursor-pointer flex-col gap-3 px-4 py-3.5 hover:bg-ivory-50 sm:flex-row sm:items-center"
                  onClick={() => go(paths.ticket(t.id))}
                >
                  <div className="min-w-0 flex-1">
                    <div className="mb-1 flex flex-wrap items-center gap-2">
                      <span className="font-mono text-[11.5px] text-ink-500">{t.ticketNo}</span>
                      <PriorityBadge p={t.priority} />
                      <StatusBadge status={t.status} ticket={t} />
                    </div>
                    <div className="truncate text-[14px] font-medium text-ink">{t.title}</div>
                    <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-[12.5px] text-ink-500">
                      <span className="inline-flex items-center gap-1.5">
                        <Avatar user={lk.user(t.assignedById)} size={16} />
                        {lk.userName(t.assignedById)}
                      </span>
                      <span
                        className={cx(
                          'inline-flex items-center gap-1',
                          late ? 'font-medium text-red-700' : d <= 1 && t.status !== 'completed' ? 'text-orange-700' : '',
                        )}
                      >
                        <CalendarDays className="h-3.5 w-3.5" />
                        Due {fmtDate(t.dueDate)}
                        {t.status !== 'completed' && (late ? ` · ${Math.abs(d)}d overdue` : d === 0 ? ' · today' : '')}
                      </span>
                      {t.status === 'revision_required' && last?.remarks && <span className="text-orange-700">Revision: {last.remarks.slice(0, 60)}</span>}
                    </div>
                  </div>
                  <div className="flex items-center gap-3 sm:w-[300px] sm:justify-end">
                    <div className="hidden w-24 md:block">
                      <Progress value={t.progress} />
                      <div className="mt-1 text-right text-[11px] text-ink-500 tabular">{t.progress}%</div>
                    </div>
                    {t.status === 'new' && (
                      <Button
                        size="sm"
                        variant="primary"
                        icon={Play}
                        onClick={(e) => {
                          e.stopPropagation();
                          setStarting(t);
                        }}
                      >
                        Start
                      </Button>
                    )}
                    {t.status === 'revision_required' && (
                      <Button
                        size="sm"
                        icon={RotateCcw}
                        onClick={(e) => {
                          e.stopPropagation();
                          go(paths.ticket(t.id));
                        }}
                      >
                        Revise
                      </Button>
                    )}
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={(e) => {
                        e.stopPropagation();
                        go(paths.ticket(t.id));
                      }}
                    >
                      Open <ArrowRight className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </Card>
      {starting && (
        <ConfirmDialog
          open
          onClose={() => setStarting(null)}
          title="Start this task?"
          confirmLabel="Start task"
          body={
            <>
              <b>{starting.ticketNo}</b> will move from New to In Progress.
            </>
          }
          onConfirm={() => {
            const t = starting;
            void run(() => api.post(`/tickets/${t.id}/start`), { title: 'Task started', body: `${t.ticketNo} is now In Progress` });
          }}
        />
      )}
    </div>
  );
}
