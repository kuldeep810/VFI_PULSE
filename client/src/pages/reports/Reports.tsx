// Reports & Analytics — 7 report tabs with filters and CSV exports (prototype `lte`).
import { useMemo, useState } from 'react';
import { AlarmClock, BarChart3, Building2, CheckCircle2, Download, Flag, RotateCcw, Timer, Users } from 'lucide-react';
import {
  addDays,
  avgCompletionHours,
  completedOnTime,
  dailySeries,
  daysUntilDue,
  departmentStats,
  employeeStats,
  formatHours,
  hoursBetween,
  isOverdue,
  pct,
  PRIORITIES,
  PRIORITY_META,
  priorityStats,
  reviewEvents,
  scopeDeptIds,
  STATUS_LABELS,
  STATUSES,
  statusCounts,
  statusDistribution,
  toYMD,
  todayYMD,
  visiblePeople,
  type TicketListItem,
} from '@vfi/shared';
import { useDepartments, useLookup, useTickets, useUsers } from '@/api/hooks';
import { useMe } from '@/auth/AuthContext';
import { CompletedOpenChart, CreatedVsCompletedChart, SimpleBarChart, StatusDonut } from '@/components/charts';
import { Button, Card, CsvExportModal, EmptyState, Input, PageHeader, PriorityBadge, Select, Spinner, StatCard, StatusBadge, Td, Th } from '@/components/ui';
import { cx, fmtDate, fmtDateTime, toCsv } from '@/lib/format';

const REPORTS = [
  { key: 'overall', label: 'Overall task performance', icon: BarChart3 },
  { key: 'employee', label: 'Employee performance', icon: Users },
  { key: 'department', label: 'Department performance', icon: Building2 },
  { key: 'overdue', label: 'Overdue task report', icon: AlarmClock },
  { key: 'completion', label: 'Completion report', icon: CheckCircle2 },
  { key: 'turnaround', label: 'Approval turnaround', icon: Timer },
  { key: 'priority', label: 'Priority-wise report', icon: Flag },
] as const;
type ReportKey = (typeof REPORTS)[number]['key'];

const mean = (xs: number[]) => {
  const v = xs.filter((x) => Number.isFinite(x));
  return v.length ? v.reduce((a, b) => a + b, 0) / v.length : NaN;
};

const median = (xs: number[]) => {
  const v = xs.filter((x) => Number.isFinite(x)).sort((a, b) => a - b);
  if (!v.length) return NaN;
  return v.length % 2 ? v[(v.length - 1) / 2] : (v[v.length / 2 - 1] + v[v.length / 2]) / 2;
};

const timeToComplete = (t: TicketListItem) => hoursBetween(t.createdAt, t.completedAt);

type Row = Record<string, string | number>;

/** Generic data table with CSV export (prototype `Na`). */
function DataTable({ title, rows, onExport, empty = 'No rows' }: { title: string; rows: Row[]; onExport: () => void; empty?: string }) {
  const cols = rows[0] ? Object.keys(rows[0]) : [];
  return (
    <Card
      title={title}
      pad={false}
      action={
        <Button size="sm" icon={Download} onClick={onExport} disabled={!rows.length}>
          Export CSV
        </Button>
      }
    >
      {rows.length ? (
        <div className="scroll-thin overflow-x-auto">
          <table className="w-full min-w-[720px]">
            <thead>
              <tr>
                {cols.map((c) => (
                  <Th key={c}>{c}</Th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((r, i) => (
                <tr key={i} className="hover:bg-ivory-50">
                  {cols.map((c) => (
                    <Td key={c} className={cx(typeof r[c] === 'number' && 'tabular', 'max-w-[260px] truncate whitespace-nowrap')}>
                      {String(r[c] ?? '')}
                    </Td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="px-4 py-6 text-center text-[13px] text-ink-500">{empty}</p>
      )}
    </Card>
  );
}

export default function Reports() {
  const me = useMe();
  const lk = useLookup();
  const { tickets, isLoading } = useTickets();
  const users = useUsers();
  const departments = useDepartments();

  const [tab, setTab] = useState<ReportKey>('overall');
  const [from, setFrom] = useState(() => toYMD(addDays(new Date(), -44)));
  const [to, setTo] = useState(todayYMD());
  const [dept, setDept] = useState('');
  const [emp, setEmp] = useState('');
  const [prio, setPrio] = useState('');
  const [status, setStatus] = useState('');
  const [csv, setCsv] = useState<{ name: string; data: string; rows: number } | null>(null);

  const scopeDepts = useMemo(() => {
    const ids = scopeDeptIds(me, departments.map((d) => d.id));
    return departments.filter((d) => ids.includes(d.id));
  }, [me, departments]);
  const employees = useMemo(
    () => visiblePeople(me, users).filter((u) => u.role === 'employee' && (!dept || u.departmentId === dept)),
    [me, users, dept],
  );
  const filtered = useMemo(
    () =>
      tickets.filter((t) => {
        const created = toYMD(new Date(t.createdAt));
        return (
          created >= from &&
          created <= to &&
          (!dept || t.departmentId === dept) &&
          (!emp || t.assigneeId === emp) &&
          (!prio || t.priority === prio) &&
          (!status || (status === 'overdue' ? isOverdue(t) : t.status === status))
        );
      }),
    [tickets, from, to, dept, emp, prio, status],
  );

  if (isLoading) return <Spinner />;

  const c = statusCounts(filtered);
  const reviews = reviewEvents(filtered);
  const people = employeeStats(filtered, employees).filter((p) => !emp || p.id === emp);
  const depts = departmentStats(
    filtered,
    scopeDepts.filter((d) => !dept || d.id === dept),
  );
  const prios = priorityStats(filtered);

  const exportCsv = (name: string, rows: Row[]) => setCsv({ name: `vfi-${name}-${from}-to-${to}.csv`, data: toCsv(rows), rows: rows.length });
  const baseRow = (t: TicketListItem): Row => ({
    'Ticket ID': t.ticketNo,
    Title: t.title,
    Employee: lk.userName(t.assigneeId),
    Department: lk.deptName(t.departmentId),
    Priority: PRIORITY_META[t.priority].label,
    Status: STATUS_LABELS[t.status],
    Created: fmtDateTime(t.createdAt),
    Due: t.dueDate,
  });

  const summary = (
    <div className="mb-5 grid grid-cols-2 gap-3 md:grid-cols-4 2xl:grid-cols-7">
      <StatCard label="Tasks assigned" value={c.total} />
      <StatCard label="Completed" value={c.completed} tone="green" />
      <StatCard label="Pending" value={c.open} tone="blue" />
      <StatCard label="Overdue" value={c.overdue} tone="red" />
      <StatCard label="Completion" value={`${c.completionRate}%`} />
      <StatCard label="Avg. completion time" value={<span className="text-[20px]">{formatHours(avgCompletionHours(filtered))}</span>} />
      <StatCard
        label="Approval turnaround"
        value={<span className="text-[20px]">{formatHours(mean(reviews.map((r) => r.hours)))}</span>}
        hint={`${reviews.length} decisions`}
      />
    </div>
  );

  let body: React.ReactNode;
  if (!filtered.length) {
    body = (
      <Card>
        <EmptyState title="No tickets match these filters" body="Widen the date range or clear a filter." />
      </Card>
    );
  } else if (tab === 'overall') {
    const rows: Row[] = STATUSES.map((s) => ({ Status: STATUS_LABELS[s], Tickets: filtered.filter((t) => t.status === s).length })).concat([
      { Status: 'Overdue (any status)', Tickets: c.overdue },
    ]);
    body = (
      <div className="space-y-5">
        <div className="grid gap-5 xl:grid-cols-3">
          <Card title="Created vs completed" className="xl:col-span-2">
            <CreatedVsCompletedChart data={dailySeries(filtered, { from, to })} />
          </Card>
          <Card title="Status distribution">
            <StatusDonut data={statusDistribution(filtered)} />
          </Card>
        </div>
        <Card
          title="Status summary"
          pad={false}
          action={
            <Button
              size="sm"
              icon={Download}
              onClick={() =>
                exportCsv('overall', [...rows, ...filtered.map((t) => ({ Status: `${t.ticketNo} · ${t.title}`, Tickets: STATUS_LABELS[t.status] }))])
              }
            >
              Export CSV
            </Button>
          }
        >
          <table className="w-full">
            <thead>
              <tr>
                <Th>Status</Th>
                <Th className="text-right">Tickets</Th>
                <Th className="text-right">Share</Th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.Status}>
                  <Td>{r.Status}</Td>
                  <Td className="text-right tabular">{r.Tickets}</Td>
                  <Td className="text-right text-ink-500 tabular">{pct(Number(r.Tickets), c.total)}%</Td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      </div>
    );
  } else if (tab === 'employee') {
    const rows: Row[] = people.map((p) => ({
      Employee: p.name,
      Department: lk.deptName(p.departmentId),
      Assigned: p.total,
      Completed: p.completed,
      Pending: p.open,
      Overdue: p.overdue,
      'Completion %': p.completionRate,
      'Avg completion': formatHours(p.avgHours),
      'On-time %': p.onTimeRate,
      Revisions: p.revisions,
    }));
    body = (
      <div className="space-y-5">
        <Card title="Completed vs open by employee">
          <CompletedOpenChart data={people.map((p) => ({ first: p.first, name: p.name, completed: p.completed, open: p.open }))} />
        </Card>
        <DataTable title="Employee performance" rows={rows} onExport={() => exportCsv('employee-performance', rows)} />
      </div>
    );
  } else if (tab === 'department') {
    const rows: Row[] = depts.map((d) => ({
      Department: d.name,
      Assigned: d.total,
      Completed: d.completed,
      Pending: d.open,
      Overdue: d.overdue,
      'Awaiting approval': d.awaiting,
      'Completion %': d.completionRate,
      'Avg completion': formatHours(d.avgHours),
    }));
    body = (
      <div className="space-y-5">
        <Card title="Tickets by department">
          <SimpleBarChart data={depts.map((d) => ({ name: d.code, Tickets: d.total }))} dataKey="Tickets" nameKey="name" label="Tickets" />
        </Card>
        <DataTable title="Department performance" rows={rows} onExport={() => exportCsv('department-performance', rows)} />
      </div>
    );
  } else if (tab === 'overdue') {
    const list = filtered.filter((t) => isOverdue(t)).sort((a, b) => a.dueDate.localeCompare(b.dueDate));
    const rows: Row[] = list.map((t) => ({ ...baseRow(t), 'Days overdue': Math.abs(daysUntilDue(t)), Progress: `${t.progress}%` }));
    body = (
      <div className="space-y-5">
        <Card title="Overdue tickets by department">
          <SimpleBarChart
            color="#C8423B"
            data={depts.map((d) => ({ name: d.code, Overdue: d.overdue }))}
            dataKey="Overdue"
            nameKey="name"
            label="Overdue"
            height={200}
          />
        </Card>
        <DataTable title={`Overdue tasks (${list.length})`} rows={rows} onExport={() => exportCsv('overdue', rows)} empty="No overdue tasks in this selection" />
      </div>
    );
  } else if (tab === 'completion') {
    const list = filtered.filter((t) => t.completedAt).sort((a, b) => b.completedAt!.localeCompare(a.completedAt!));
    const rows: Row[] = list.map((t) => ({
      ...baseRow(t),
      Completed: fmtDateTime(t.completedAt),
      'Time to complete': formatHours(timeToComplete(t)),
      'On time': completedOnTime(t) ? 'Yes' : 'No',
      Rounds: t.submissions.length,
      'Approved by': lk.userName(t.approvedById),
    }));
    body = (
      <div className="space-y-5">
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <StatCard label="Completed" value={list.length} tone="green" />
          <StatCard label="On time" value={`${pct(list.filter(completedOnTime).length, list.length)}%`} />
          <StatCard label="First-time approval" value={`${pct(list.filter((t) => t.submissions.length === 1).length, list.length)}%`} />
          <StatCard label="Median completion" value={<span className="text-[20px]">{formatHours(median(list.map(timeToComplete)))}</span>} />
        </div>
        <DataTable title="Completed tasks" rows={rows} onExport={() => exportCsv('completion', rows)} empty="No completed tasks in this selection" />
      </div>
    );
  } else if (tab === 'turnaround') {
    const reviewers = Array.from(new Set(reviews.map((r) => r.s.decidedBy))).map((id) => {
      const mine = reviews.filter((r) => r.s.decidedBy === id);
      return {
        name: lk.userName(id).split(' ')[0],
        full: lk.userName(id),
        hours: Math.round(mean(mine.map((r) => r.hours)) * 10) / 10,
        n: mine.length,
        rejected: mine.filter((r) => r.s.decision === 'rejected').length,
      };
    });
    const rows: Row[] = [...reviews]
      .sort((a, b) => (b.s.decidedAt || '').localeCompare(a.s.decidedAt || ''))
      .map(({ t, s, hours }) => ({
        'Ticket ID': t.ticketNo,
        Title: t.title,
        Employee: lk.userName(t.assigneeId),
        Round: s.round,
        Submitted: fmtDateTime(s.submittedAt),
        Decided: fmtDateTime(s.decidedAt),
        Decision: s.decision === 'approved' ? 'Approved' : 'Rejected',
        Reviewer: lk.userName(s.decidedBy),
        Turnaround: formatHours(hours),
      }));
    const waiting = filtered.filter((t) => t.status === 'awaiting_approval');
    body = (
      <div className="space-y-5">
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <StatCard label="Average turnaround" value={<span className="text-[20px]">{formatHours(mean(reviews.map((r) => r.hours)))}</span>} />
          <StatCard label="Median turnaround" value={<span className="text-[20px]">{formatHours(median(reviews.map((r) => r.hours)))}</span>} />
          <StatCard label="Rejection rate" value={`${pct(reviews.filter((r) => r.s.decision === 'rejected').length, reviews.length)}%`} tone="orange" />
          <StatCard label="Waiting now" value={waiting.length} tone="indigo" hint="Awaiting approval" />
        </div>
        <Card title="Average turnaround by reviewer (hours)">
          {reviewers.length ? (
            <SimpleBarChart data={reviewers} dataKey="hours" nameKey="name" label="Avg hours" height={200} />
          ) : (
            <p className="py-6 text-center text-[13px] text-ink-500">No review decisions in this selection</p>
          )}
        </Card>
        <DataTable title="Review decisions" rows={rows} onExport={() => exportCsv('approval-turnaround', rows)} empty="No review decisions in this selection" />
      </div>
    );
  } else {
    const rows: Row[] = prios.map((p) => ({
      Priority: PRIORITY_META[p.priority].label,
      Assigned: p.total,
      Completed: p.completed,
      Pending: p.open,
      Overdue: p.overdue,
      'Completion %': p.completionRate,
      'Avg completion': formatHours(p.avgHours),
    }));
    const openList = filtered
      .filter((t) => t.status !== 'completed')
      .sort((a, b) => PRIORITY_META[b.priority].rank - PRIORITY_META[a.priority].rank || a.dueDate.localeCompare(b.dueDate))
      .slice(0, 10);
    body = (
      <div className="space-y-5">
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          {prios.map((p) => (
            <StatCard
              key={p.priority}
              label={PRIORITY_META[p.priority].label}
              value={p.total}
              hint={`${p.open} open · ${p.overdue} overdue`}
              tone={p.priority === 'urgent' ? 'red' : p.priority === 'high' ? 'orange' : p.priority === 'medium' ? 'blue' : 'default'}
            />
          ))}
        </div>
        <DataTable title="Priority-wise summary" rows={rows} onExport={() => exportCsv('priority', rows)} />
        <Card title="Open tickets by priority" pad={false}>
          {openList.length ? (
            <ul className="divide-y divide-stone-line">
              {openList.map((t) => (
                <li key={t.id} className="flex flex-wrap items-center gap-3 px-4 py-2.5 text-[13px]">
                  <PriorityBadge p={t.priority} />
                  <span className="font-mono text-[11.5px] text-ink-500">{t.ticketNo}</span>
                  <span className="min-w-0 flex-1 truncate">{t.title}</span>
                  <span className="text-ink-500">{lk.userName(t.assigneeId)}</span>
                  <StatusBadge status={t.status} ticket={t} />
                </li>
              ))}
            </ul>
          ) : (
            <p className="px-4 py-6 text-center text-[13px] text-ink-500">No open tickets in this selection</p>
          )}
        </Card>
      </div>
    );
  }

  const label = REPORTS.find((r) => r.key === tab)?.label;
  const filterLabel = 'text-[11.5px] text-ink-500';

  return (
    <div className="animate-fade">
      <PageHeader
        title="Reports & Analytics"
        sub={me.role === 'manager' ? 'Your departments' : 'Organisation-wide'}
        actions={
          <Button
            icon={Download}
            onClick={() =>
              exportCsv(
                'tickets',
                filtered.map((t) => ({
                  ...baseRow(t),
                  Progress: `${t.progress}%`,
                  Completed: t.completedAt ? fmtDateTime(t.completedAt) : '',
                  Overdue: isOverdue(t) ? 'Yes' : 'No',
                })),
              )
            }
          >
            Export filtered tickets
          </Button>
        }
      />

      <Card className="mb-5" pad={false}>
        <div className="grid grid-cols-2 gap-2 p-3 md:grid-cols-3 xl:grid-cols-6">
          <label className={filterLabel}>
            From
            <Input type="date" value={from} max={to} onChange={(e) => setFrom(e.target.value)} className="mt-1" />
          </label>
          <label className={filterLabel}>
            To
            <Input type="date" value={to} min={from} onChange={(e) => setTo(e.target.value)} className="mt-1" />
          </label>
          <label className={filterLabel}>
            Department
            <div className="mt-1">
              <Select
                value={dept}
                onChange={(e) => {
                  setDept(e.target.value);
                  setEmp('');
                }}
              >
                <option value="">All</option>
                {scopeDepts.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </Select>
            </div>
          </label>
          <label className={filterLabel}>
            Employee
            <div className="mt-1">
              <Select value={emp} onChange={(e) => setEmp(e.target.value)}>
                <option value="">All</option>
                {employees.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name}
                  </option>
                ))}
              </Select>
            </div>
          </label>
          <label className={filterLabel}>
            Priority
            <div className="mt-1">
              <Select value={prio} onChange={(e) => setPrio(e.target.value)}>
                <option value="">All</option>
                {PRIORITIES.map((p) => (
                  <option key={p} value={p}>
                    {PRIORITY_META[p].label}
                  </option>
                ))}
              </Select>
            </div>
          </label>
          <label className={filterLabel}>
            Status
            <div className="mt-1">
              <Select value={status} onChange={(e) => setStatus(e.target.value)}>
                <option value="">All</option>
                {STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {STATUS_LABELS[s]}
                  </option>
                ))}
                <option value="overdue">Overdue</option>
              </Select>
            </div>
          </label>
        </div>
        {(dept || emp || prio || status) && (
          <div className="border-t border-stone-line px-3 py-2">
            <Button
              size="sm"
              variant="ghost"
              icon={RotateCcw}
              onClick={() => {
                setDept('');
                setEmp('');
                setPrio('');
                setStatus('');
              }}
            >
              Clear filters
            </Button>
          </div>
        )}
      </Card>

      <div className="grid gap-5 lg:grid-cols-[230px_minmax(0,1fr)]">
        <nav className="scroll-thin flex gap-1 overflow-x-auto lg:flex-col lg:overflow-visible" aria-label="Reports">
          {REPORTS.map((r) => (
            <button
              key={r.key}
              onClick={() => setTab(r.key)}
              className={cx(
                'flex shrink-0 items-center gap-2.5 rounded-md px-3 py-2 text-left text-[13px] transition',
                tab === r.key ? 'bg-white font-medium text-ink shadow-card ring-1 ring-stone-line' : 'text-ink-700 hover:bg-white/60',
              )}
            >
              <r.icon className={cx('h-4 w-4', tab === r.key ? 'text-accent' : 'text-ink-400')} />
              {r.label}
            </button>
          ))}
        </nav>
        <div className="min-w-0">
          <h2 className="mb-3 text-[16px] font-semibold">
            {label}{' '}
            <span className="text-[13px] font-normal text-ink-500">
              · {fmtDate(from)} – {fmtDate(to)} · {filtered.length} tickets
            </span>
          </h2>
          {summary}
          {body}
        </div>
      </div>

      {csv && <CsvExportModal open onClose={() => setCsv(null)} filename={csv.name} csv={csv.data} rows={csv.rows} />}
    </div>
  );
}
