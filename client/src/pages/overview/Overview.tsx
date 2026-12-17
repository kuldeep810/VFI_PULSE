// Role-based overview dashboards — ported from the prototype (admin `qee`, manager `Vee`, employee `Kee`).
import { useMemo, useState } from 'react';
import { ArrowRight, Plus, ShieldCheck } from 'lucide-react';
import {
  addDays,
  avgCompletionHours,
  canApproveTicket,
  dailySeries,
  daysUntilDue,
  departmentStats,
  employeeStats,
  formatHours,
  inRange,
  isOverdue,
  presetRange,
  PRIORITY_META,
  priorityStats,
  scopeDeptIds,
  statusCounts,
  statusDistribution,
  toYMD,
  todayYMD,
  visiblePeople,
  type Range,
  type TicketListItem,
} from '@vfi/shared';
import { useActivity, useDepartments, useLookup, useTickets, useUsers } from '@/api/hooks';
import { useMe } from '@/auth/AuthContext';
import { BarList, CompletedOpenChart, CreatedVsCompletedChart, PriorityBars, StatusDonut } from '@/components/charts';
import { ActivityFeed, TicketRowList } from '@/components/TicketRows';
import { Button, Card, DueLabel, EmptyState, Input, PriorityBadge, Progress, Spinner, StatCard } from '@/components/ui';
import { cx, fmtDate, greeting, timeAgo } from '@/lib/format';
import { paths, useGo } from '@/lib/nav';

const ticketsWith = (param: string, value: string) => `${paths.tickets}?${param}=${encodeURIComponent(value)}`;

// ---------------------------------------------------------------- date range picker (prototype Wee / Hee)
type Preset = 'today' | 'week' | 'month' | 'all' | 'custom';

function useDateRange(tickets: TicketListItem[]) {
  const [preset, setPreset] = useState<Preset>('all');
  const [custom, setCustom] = useState({ from: toYMD(addDays(new Date(), -13)), to: todayYMD() });
  const range: Range = preset === 'custom' ? { ...custom, label: 'Custom range' } : presetRange(preset, tickets);
  return { preset, setPreset, custom, setCustom, range };
}

function RangePicker({
  preset,
  setPreset,
  custom,
  setCustom,
}: {
  preset: Preset;
  setPreset: (p: Preset) => void;
  custom: { from: string; to: string };
  setCustom: (c: { from: string; to: string }) => void;
}) {
  const options: [Preset, string][] = [
    ['today', 'Today'],
    ['week', 'This week'],
    ['month', 'This month'],
    ['all', 'All time'],
    ['custom', 'Custom'],
  ];
  return (
    <div className="flex flex-wrap items-center gap-2">
      <div className="inline-flex rounded-md border border-stone-line bg-white p-0.5" role="group" aria-label="Date range">
        {options.map(([k, label]) => (
          <button
            key={k}
            onClick={() => setPreset(k)}
            className={cx('rounded px-2.5 py-1 text-[12.5px] font-medium transition', preset === k ? 'bg-ink text-white' : 'text-ink-700 hover:bg-ivory-100')}
          >
            {label}
          </button>
        ))}
      </div>
      {preset === 'custom' && (
        <div className="flex items-center gap-1.5">
          <Input type="date" value={custom.from} max={custom.to} onChange={(e) => setCustom({ ...custom, from: e.target.value })} className="w-[150px]" aria-label="From date" />
          <span className="text-ink-400">–</span>
          <Input type="date" value={custom.to} min={custom.from} onChange={(e) => setCustom({ ...custom, to: e.target.value })} className="w-[150px]" aria-label="To date" />
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- Super Admin
function AdminOverview() {
  const me = useMe();
  const go = useGo();
  const { tickets } = useTickets();
  const users = useUsers();
  const departments = useDepartments();
  const activity = useActivity({ limit: 7 });
  const { preset, setPreset, custom, setCustom, range } = useDateRange(tickets);

  const inRangeTickets = useMemo(() => tickets.filter((t) => inRange(t.createdAt, range)), [tickets, range]);
  const c = statusCounts(inRangeTickets);
  const series = useMemo(() => {
    const base = preset === 'all' ? presetRange('quarter', tickets) : preset === 'today' ? { ...range, from: toYMD(addDays(new Date(), -6)) } : range;
    return dailySeries(tickets, { ...base, from: preset === 'all' ? presetRange('all', tickets).from : base.from });
  }, [tickets, preset, range]);
  const depts = departmentStats(inRangeTickets, departments).sort((a, b) => b.total - a.total);
  const people = employeeStats(
    inRangeTickets,
    users.filter((u) => u.role === 'employee' && u.status === 'active'),
  );
  const prio = priorityStats(inRangeTickets);
  const overdue = tickets.filter((t) => isOverdue(t)).sort((a, b) => a.dueDate.localeCompare(b.dueDate));
  const completed = tickets.filter((t) => t.completedAt).sort((a, b) => b.completedAt!.localeCompare(a.completedAt!));

  return (
    <div className="animate-fade space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-[22px] font-semibold tracking-tight">
            {greeting()}, {me.name.split(' ')[0]}
          </h1>
          <p className="mt-1 text-[13.5px] text-ink-500">
            Organisation overview · tickets created {range.label.toLowerCase() === 'all time' ? 'all time' : `in ${range.label.toLowerCase()}`} ({fmtDate(range.from)} –{' '}
            {fmtDate(range.to)})
          </p>
        </div>
        <RangePicker preset={preset} setPreset={setPreset} custom={custom} setCustom={setCustom} />
      </div>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <StatCard label="Total tickets" value={c.total} hint={`${c.open} open`} onClick={() => go(paths.tickets)} icon={ArrowRight} />
        <StatCard label="New / pending" value={c.new} tone="blue" hint="Not started" onClick={() => go(ticketsWith('status', 'new'))} />
        <StatCard label="In progress" value={c.inProgress} tone="amber" hint={`${c.revision} in revision`} onClick={() => go(ticketsWith('status', 'in_progress'))} />
        <StatCard label="Awaiting approval" value={c.awaiting} tone="indigo" hint="Needs a reviewer" onClick={() => go(paths.approvals)} />
        <StatCard label="Overdue" value={c.overdue} tone="red" hint="Past due, not approved" onClick={() => go(ticketsWith('status', 'overdue'))} />
        <StatCard
          label="Completed"
          value={c.completed}
          tone="green"
          hint={`Avg ${formatHours(avgCompletionHours(inRangeTickets))}`}
          onClick={() => go(paths.reports)}
        />
      </div>

      <div className="grid gap-5 xl:grid-cols-3">
        <Card title="Tasks created vs completed" sub={`Daily · ${fmtDate(series[0]?.date)} – ${fmtDate(series[series.length - 1]?.date)}`} className="xl:col-span-2">
          <CreatedVsCompletedChart data={series} />
        </Card>
        <Card title="Task status distribution">
          <div className="mb-4 flex items-end gap-3">
            <div className="text-[34px] font-semibold leading-none tabular">{c.completionRate}%</div>
            <div className="pb-1 text-[12.5px] text-ink-500">
              completion rate
              <br />
              {c.completed} of {c.total} tickets approved
            </div>
          </div>
          <StatusDonut data={statusDistribution(inRangeTickets)} onSelect={(s) => go(ticketsWith('status', s))} />
        </Card>
      </div>

      <div className="grid gap-5 lg:grid-cols-3">
        <Card title="Department-wise distribution" sub="Tickets per department · red = overdue">
          {depts.every((d) => !d.total) ? (
            <EmptyState title="No tickets in this range" />
          ) : (
            <BarList
              rows={depts.map((d) => ({ key: d.id, label: d.name, value: d.total - d.overdue, danger: d.overdue, sub: d.overdue ? `· ${d.overdue} overdue` : undefined }))}
              max={Math.max(1, ...depts.map((d) => d.total))}
              onSelect={(id) => go(ticketsWith('dept', id))}
            />
          )}
        </Card>
        <Card title="Employee workload" sub="Open tickets per person">
          {people.some((p) => p.open) ? (
            <BarList
              rows={people
                .filter((p) => p.open)
                .sort((a, b) => b.open - a.open)
                .slice(0, 8)
                .map((p) => ({ key: p.id, label: p.name, value: p.open, sub: p.overdue ? `· ${p.overdue} overdue` : undefined }))}
              onSelect={(id) => go(paths.employee(id))}
            />
          ) : (
            <EmptyState title="No open tickets" />
          )}
        </Card>
        <Card title="Priority-wise breakdown" sub="Open vs completed by priority">
          <PriorityBars rows={prio} />
          <div className="mt-4 grid grid-cols-2 gap-2 border-t border-stone-line pt-3 text-[12.5px]">
            {prio.map((p) => (
              <div key={p.priority} className="flex justify-between">
                <span className="text-ink-500">{PRIORITY_META[p.priority].label} overdue</span>
                <span className={cx('font-medium tabular', p.overdue ? 'text-red-700' : '')}>{p.overdue}</span>
              </div>
            ))}
          </div>
        </Card>
      </div>

      <Card
        title="Employee performance comparison"
        sub="Completed vs open tickets per employee"
        action={
          <Button size="sm" variant="ghost" onClick={() => go(paths.reports)}>
            Full report <ArrowRight className="h-3.5 w-3.5" />
          </Button>
        }
      >
        <CompletedOpenChart data={people.map((p) => ({ first: p.first, name: p.name, completed: p.completed, open: p.open }))} />
      </Card>

      <div className="grid gap-5 lg:grid-cols-3">
        <Card
          title={`Overdue tasks (${overdue.length})`}
          pad={false}
          action={
            <Button size="sm" variant="ghost" onClick={() => go(ticketsWith('status', 'overdue'))}>
              View all
            </Button>
          }
        >
          <TicketRowList rows={overdue.slice(0, 6)} empty="Nothing overdue" right={(t) => <DueLabel t={t} />} />
        </Card>
        <Card title="Recently completed" pad={false}>
          <TicketRowList
            rows={completed.slice(0, 6)}
            empty="No completed tickets yet"
            right={(t) => <span className="text-[12px] text-ink-500">{timeAgo(t.completedAt!)}</span>}
          />
        </Card>
        <Card title="Recent activity" pad={false}>
          <ActivityFeed items={activity.items} loading={activity.isLoading} />
        </Card>
      </div>
      <p className="text-[11.5px] text-ink-400">All figures are calculated live from ticket data.</p>
    </div>
  );
}

// ---------------------------------------------------------------- Manager
function ManagerOverview() {
  const me = useMe();
  const go = useGo();
  const { tickets } = useTickets();
  const users = useUsers();
  const departments = useDepartments();
  const activity = useActivity({ limit: 6 });

  const c = statusCounts(tickets);
  const pending = tickets
    .filter((t) => t.status === 'awaiting_approval' && canApproveTicket(me, t))
    .sort((a, b) => (a.submittedAt || '').localeCompare(b.submittedAt || ''));
  const team = visiblePeople(me, users).filter((u) => u.role === 'employee' && u.status === 'active');
  const people = employeeStats(tickets, team);
  const approaching = tickets
    .filter((t) => t.status !== 'completed' && !isOverdue(t) && daysUntilDue(t) <= 3)
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate));
  const overdue = tickets.filter((t) => isOverdue(t));
  const recent = [...tickets].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).slice(0, 6);
  const scope = scopeDeptIds(me, departments.map((d) => d.id));
  const deptNames = departments
    .filter((d) => scope.includes(d.id))
    .map((d) => d.name)
    .join(', ');

  return (
    <div className="animate-fade space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-[22px] font-semibold tracking-tight">
            {greeting()}, {me.name.split(' ')[0]}
          </h1>
          <p className="mt-1 text-[13.5px] text-ink-500">
            Your team · {deptNames || '—'} · {team.length} people
          </p>
        </div>
        <div className="flex gap-2">
          {pending.length > 0 && (
            <Button icon={ShieldCheck} onClick={() => go(paths.approvals)}>
              Review {pending.length} submission{pending.length > 1 ? 's' : ''}
            </Button>
          )}
          <Button variant="primary" icon={Plus} onClick={() => go(paths.create)}>
            Assign task
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <StatCard label="My team's tasks" value={c.total} hint={`${c.completionRate}% completed`} onClick={() => go(paths.tickets)} icon={ArrowRight} />
        <StatCard label="Pending" value={c.new} tone="blue" hint="Not started" onClick={() => go(ticketsWith('status', 'new'))} />
        <StatCard label="In progress" value={c.inProgress + c.revision} tone="amber" hint={`${c.revision} in revision`} onClick={() => go(ticketsWith('status', 'in_progress'))} />
        <StatCard label="Overdue" value={c.overdue} tone="red" hint="Past due date" onClick={() => go(ticketsWith('status', 'overdue'))} />
        <StatCard label="Awaiting my approval" value={pending.length} tone="indigo" hint="Ready for review" onClick={() => go(paths.approvals)} />
        <StatCard label="Completed" value={c.completed} tone="green" hint={`Avg ${formatHours(avgCompletionHours(tickets))}`} />
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        <Card
          title="Submissions requiring approval"
          pad={false}
          action={
            <Button size="sm" variant="ghost" onClick={() => go(paths.approvals)}>
              Open approvals
            </Button>
          }
        >
          <TicketRowList
            rows={pending.slice(0, 6)}
            empty="No submissions waiting — you're up to date"
            right={(t) => <span className="text-[12px] text-ink-500">{t.submittedAt ? timeAgo(t.submittedAt) : '—'}</span>}
          />
        </Card>
        <Card title="Tasks approaching deadline" sub="Due within 3 days" pad={false}>
          <TicketRowList rows={[...overdue, ...approaching].slice(0, 6)} empty="No deadlines in the next 3 days" right={(t) => <DueLabel t={t} />} />
        </Card>
      </div>

      <div className="grid gap-5 lg:grid-cols-[1fr_1.4fr]">
        <Card title="Team workload" sub="Open tickets per person · red = overdue">
          {people.length ? (
            <BarList
              rows={[...people]
                .sort((a, b) => b.open - a.open)
                .map((p) => ({ key: p.id, label: p.name, value: p.open - p.overdue, danger: p.overdue, sub: `${p.completed} done` }))}
              max={Math.max(1, ...people.map((p) => p.open))}
              onSelect={(id) => go(paths.employee(id))}
            />
          ) : (
            <EmptyState title="No employees in your departments yet" />
          )}
        </Card>
        <Card title="Employee-wise task distribution">
          <CompletedOpenChart data={people.map((p) => ({ first: p.first, name: p.name, completed: p.completed, open: p.open }))} height={240} />
        </Card>
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        <Card title="Recently updated tickets" pad={false}>
          <TicketRowList rows={recent} empty="No tickets yet" />
        </Card>
        <Card title="Team activity" pad={false}>
          <ActivityFeed items={activity.items} loading={activity.isLoading} />
        </Card>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- Employee
function EmployeeOverview() {
  const me = useMe();
  const go = useGo();
  const lk = useLookup();
  const { tickets: all } = useTickets();
  const activity = useActivity({ limit: 6, mine: true });

  const mine = all.filter((t) => t.assigneeId === me.id);
  const c = statusCounts(mine);
  const open = mine.filter((t) => t.status !== 'completed');
  const upcoming = open
    .filter((t) => t.status !== 'awaiting_approval')
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate))
    .slice(0, 6);
  const priority = open
    .filter((t) => t.priority === 'urgent' || t.priority === 'high')
    .sort((a, b) => PRIORITY_META[b.priority].rank - PRIORITY_META[a.priority].rank || a.dueDate.localeCompare(b.dueDate))
    .slice(0, 5);
  const recent = [...mine].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 5);
  const revisions = mine.filter((t) => t.status === 'revision_required');
  const rejectedCount = mine.reduce((n, t) => n + t.submissions.filter((s) => s.decision === 'rejected').length, 0);
  const toMine = () => go(paths.myTasks);

  return (
    <div className="animate-fade space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-[22px] font-semibold tracking-tight">
            {greeting()}, {me.name.split(' ')[0]}
          </h1>
          <p className="mt-1 text-[13.5px] text-ink-500">
            {me.designation || 'Employee'} · {lk.deptName(me.departmentId)} · reports to {lk.userName(me.managerId)}
          </p>
        </div>
        <Button variant="primary" onClick={toMine}>
          Open My Tasks <ArrowRight className="h-4 w-4" />
        </Button>
      </div>

      {revisions.length > 0 && (
        <button
          onClick={() => go(paths.ticket(revisions[0].id))}
          className="flex w-full items-center gap-3 rounded-lg border border-orange-200 bg-orange-50 px-4 py-3 text-left hover:bg-orange-100/60"
        >
          <span className="h-2 w-2 rounded-full bg-orange-600" />
          <span className="flex-1 text-[13.5px] text-orange-950">
            <b className="font-semibold">
              {revisions.length} task{revisions.length > 1 ? 's' : ''} returned for revision.
            </b>{' '}
            {revisions[0].ticketNo}: {revisions[0].submissions[revisions[0].submissions.length - 1]?.remarks}
          </span>
          <ArrowRight className="h-4 w-4 text-orange-800" />
        </button>
      )}

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-7">
        <StatCard label="My total tasks" value={c.total} onClick={toMine} />
        <StatCard label="New" value={c.new} tone="blue" onClick={toMine} />
        <StatCard label="In progress" value={c.inProgress} tone="amber" onClick={toMine} />
        <StatCard label="Due today" value={c.dueToday} tone="orange" onClick={toMine} />
        <StatCard label="Overdue" value={c.overdue} tone="red" onClick={toMine} />
        <StatCard label="Awaiting review" value={c.awaiting} tone="indigo" onClick={toMine} />
        <StatCard label="Completed" value={c.completed} tone="green" onClick={toMine} />
      </div>

      <div className="grid gap-5 lg:grid-cols-[1.4fr_1fr]">
        <Card title="My upcoming deadlines" pad={false}>
          <TicketRowList
            rows={upcoming}
            empty="No open deadlines"
            right={(t) => (
              <span className="flex flex-col items-end gap-1">
                <DueLabel t={t} />
                <span className="w-16">
                  <Progress value={t.progress} />
                </span>
              </span>
            )}
          />
        </Card>
        <Card title="Personal completion rate">
          <div className="flex items-end gap-3">
            <div className="text-[40px] font-semibold leading-none tabular">{c.completionRate}%</div>
            <div className="pb-1 text-[12.5px] text-ink-500">
              {c.completed} of {c.total} tasks approved
            </div>
          </div>
          <Progress value={c.completionRate} className="mt-4 h-2" />
          <dl className="mt-5 grid grid-cols-2 gap-3 text-[12.5px]">
            <div className="rounded-md bg-ivory-100 px-3 py-2.5">
              <dt className="text-ink-500">Avg. completion time</dt>
              <dd className="mt-0.5 text-[15px] font-semibold tabular">{formatHours(avgCompletionHours(mine))}</dd>
            </div>
            <div className="rounded-md bg-ivory-100 px-3 py-2.5">
              <dt className="text-ink-500">Revisions requested</dt>
              <dd className="mt-0.5 text-[15px] font-semibold tabular">{rejectedCount}</dd>
            </div>
          </dl>
        </Card>
      </div>

      <div className="grid gap-5 lg:grid-cols-3">
        <Card title="Priority tasks" sub="Urgent and high, still open" pad={false}>
          <TicketRowList rows={priority} empty="No urgent or high-priority work open" right={(t) => <PriorityBadge p={t.priority} />} />
        </Card>
        <Card title="Recently assigned" pad={false}>
          <TicketRowList rows={recent} empty="Nothing assigned yet" right={(t) => <span className="text-[12px] text-ink-500">{timeAgo(t.createdAt)}</span>} />
        </Card>
        <Card title="Recent activity" pad={false}>
          <ActivityFeed items={activity.items} loading={activity.isLoading} />
        </Card>
      </div>
    </div>
  );
}

export default function Overview() {
  const me = useMe();
  const { isLoading } = useTickets();
  if (isLoading) return <Spinner />;
  return me.role === 'super_admin' ? <AdminOverview /> : me.role === 'manager' ? <ManagerOverview /> : <EmployeeOverview />;
}
