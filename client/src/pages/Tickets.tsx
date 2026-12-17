import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Download, Plus, RotateCcw, SearchX } from 'lucide-react';
import {
  addDays,
  can,
  isDueToday,
  isOverdue,
  PRIORITIES,
  scopeDeptIds,
  STATUSES,
  todayYMD,
  toYMD,
  visiblePeople,
  type TicketListItem,
} from '@vfi/shared';
import { useDepartments, useLookup, useSettings, useTickets, useUsers } from '@/api/hooks';
import { useMe } from '@/auth/AuthContext';
import {
  Avatar,
  Button,
  Card,
  CsvExportModal,
  EmptyState,
  PageHeader,
  Pagination,
  PriorityBadge,
  SearchInput,
  Select,
  Spinner,
  StatusBadge,
  Td,
  Th,
} from '@/components/ui';
import { cx, fmtDate, fmtDateTime, timeAgo, toCsv } from '@/lib/format';
import { paths, useGo } from '@/lib/nav';
import { PRIORITY_UI, STATUS_UI } from '@/lib/ui-meta';

const PAGE_SIZE = 12;

type Lookup = ReturnType<typeof useLookup>;

/** CSV rows for a ticket list (prototype `Gee`). */
export function ticketsCsv(rows: TicketListItem[], lk: Lookup) {
  return toCsv(
    rows.map((t) => ({
      'Ticket ID': t.ticketNo,
      'Task Title': t.title,
      'Assigned Employee': lk.userName(t.assigneeId),
      Department: lk.deptName(t.departmentId),
      'Assigned By': lk.userName(t.assignedById),
      Priority: PRIORITY_UI[t.priority].label,
      Status: STATUS_UI[t.status].label,
      Overdue: isOverdue(t) ? 'Yes' : 'No',
      Progress: `${t.progress}%`,
      Category: t.category,
      'Created Date': fmtDateTime(t.createdAt),
      'Start Date': t.startDate,
      'Due Date': t.dueDate,
      'Completed At': t.completedAt ? fmtDateTime(t.completedAt) : '',
      'Last Updated': fmtDateTime(t.updatedAt),
      Submissions: t.submissions.length,
    })),
  );
}

type Sort = 'newest' | 'oldest' | 'deadline' | 'priority' | 'updated';
const FILTER_KEYS = ['q', 'assignee', 'dept', 'priority', 'status', 'category', 'due'] as const;
type FilterKey = (typeof FILTER_KEYS)[number];

export default function Tickets() {
  const me = useMe();
  const go = useGo();
  const lk = useLookup();
  const { tickets, isLoading } = useTickets();
  const users = useUsers();
  const departments = useDepartments();
  const settings = useSettings();
  const [params, setParams] = useSearchParams();
  const [page, setPage] = useState(1);
  const [exporting, setExporting] = useState(false);

  const f = (k: FilterKey) => params.get(k) ?? '';
  const sort = (params.get('sort') as Sort) || 'newest';

  const setFilter = (k: FilterKey | 'sort', v: string) => {
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        if (v) next.set(k, v);
        else next.delete(k);
        return next;
      },
      { replace: true },
    );
    if (k !== 'sort') setPage(1);
  };

  const employees = useMemo(() => visiblePeople(me, users).filter((u) => u.role === 'employee'), [me, users]);
  const depts = useMemo(() => {
    const ids = scopeDeptIds(me, departments.map((d) => d.id));
    return departments.filter((d) => ids.includes(d.id));
  }, [me, departments]);

  const q = f('q'),
    assignee = f('assignee'),
    dept = f('dept'),
    priority = f('priority'),
    status = f('status'),
    category = f('category'),
    due = f('due');

  const filtered = useMemo(() => {
    const s = q.trim().toLowerCase();
    const today = todayYMD();
    const week = toYMD(addDays(new Date(), 7));
    const out = tickets.filter(
      (t) =>
        (!s || t.ticketNo.toLowerCase().includes(s) || t.title.toLowerCase().includes(s)) &&
        (!assignee || t.assigneeId === assignee) &&
        (!dept || t.departmentId === dept) &&
        (!priority || t.priority === priority) &&
        (!category || t.category === category) &&
        (!status || (status === 'overdue' ? isOverdue(t) : t.status === status)) &&
        (!due ||
          (due === 'overdue'
            ? isOverdue(t)
            : due === 'today'
              ? isDueToday(t)
              : due === 'week'
                ? t.status !== 'completed' && t.dueDate >= today && t.dueDate <= week
                : due === 'later'
                  ? t.dueDate > week
                  : true)),
    );
    return [...out].sort((a, b) =>
      sort === 'newest'
        ? b.createdAt.localeCompare(a.createdAt)
        : sort === 'oldest'
          ? a.createdAt.localeCompare(b.createdAt)
          : sort === 'deadline'
            ? a.dueDate.localeCompare(b.dueDate)
            : sort === 'updated'
              ? b.updatedAt.localeCompare(a.updatedAt)
              : PRIORITY_UI[b.priority].rank - PRIORITY_UI[a.priority].rank || a.dueDate.localeCompare(b.dueDate),
    );
  }, [tickets, q, assignee, dept, priority, status, category, due, sort]);

  const pages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const current = Math.min(page, pages);
  const rows = filtered.slice((current - 1) * PAGE_SIZE, current * PAGE_SIZE);
  const hasFilters = FILTER_KEYS.some((k) => !!f(k));

  const reset = () => {
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        FILTER_KEYS.forEach((k) => next.delete(k));
        return next;
      },
      { replace: true },
    );
    setPage(1);
  };

  const categories = useMemo(() => {
    const set = new Set(settings.categories);
    if (category) set.add(category);
    return Array.from(set);
  }, [settings.categories, category]);

  return (
    <div className="animate-fade">
      <PageHeader
        title={me.role === 'manager' ? 'Team Tickets' : 'All Tickets'}
        sub={
          me.role === 'manager'
            ? `Tickets in ${depts.map((d) => d.name).join(', ')}`
            : `${tickets.length} tickets across ${departments.length} departments`
        }
        actions={
          <>
            <Button icon={Download} onClick={() => setExporting(true)}>
              Export CSV
            </Button>
            {can(me, 'create_task') && (
              <Button variant="primary" icon={Plus} onClick={() => go(paths.create)}>
                Create task
              </Button>
            )}
          </>
        }
      />
      <Card pad={false}>
        <div className="flex flex-wrap items-center gap-2 border-b border-stone-line p-3">
          <SearchInput value={q} onChange={(v) => setFilter('q', v)} placeholder="Search ticket ID or title…" className="w-full sm:w-64" />
          <div className="grid flex-1 grid-cols-2 gap-2 sm:flex sm:flex-wrap">
            <Select value={assignee} onChange={(e) => setFilter('assignee', e.target.value)} aria-label="Filter by employee">
              <option value="">All employees</option>
              {employees.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.name}
                </option>
              ))}
            </Select>
            <Select value={dept} onChange={(e) => setFilter('dept', e.target.value)} aria-label="Filter by department">
              <option value="">All departments</option>
              {depts.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </Select>
            <Select value={priority} onChange={(e) => setFilter('priority', e.target.value)} aria-label="Filter by priority">
              <option value="">All priorities</option>
              {PRIORITIES.map((p) => (
                <option key={p} value={p}>
                  {PRIORITY_UI[p].label}
                </option>
              ))}
            </Select>
            <Select value={status} onChange={(e) => setFilter('status', e.target.value)} aria-label="Filter by status">
              <option value="">All statuses</option>
              {STATUSES.map((s) => (
                <option key={s} value={s}>
                  {STATUS_UI[s].label}
                </option>
              ))}
              <option value="overdue">Overdue</option>
            </Select>
            <Select value={category} onChange={(e) => setFilter('category', e.target.value)} aria-label="Filter by category">
              <option value="">All categories</option>
              {categories.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </Select>
            <Select value={due} onChange={(e) => setFilter('due', e.target.value)} aria-label="Filter by due date">
              <option value="">Any due date</option>
              <option value="overdue">Overdue</option>
              <option value="today">Due today</option>
              <option value="week">Due in next 7 days</option>
              <option value="later">Due later</option>
            </Select>
            <Select value={sort} onChange={(e) => setFilter('sort', e.target.value === 'newest' ? '' : e.target.value)} aria-label="Sort">
              <option value="newest">Sort: Newest</option>
              <option value="oldest">Sort: Oldest</option>
              <option value="deadline">Sort: Deadline</option>
              <option value="priority">Sort: Priority</option>
              <option value="updated">Sort: Last updated</option>
            </Select>
          </div>
          {hasFilters && (
            <Button size="sm" variant="ghost" icon={RotateCcw} onClick={reset}>
              Reset
            </Button>
          )}
        </div>
        {isLoading ? (
          <Spinner />
        ) : filtered.length === 0 ? (
          <EmptyState
            icon={SearchX}
            title="No tickets match these filters"
            body="Try clearing a filter or searching for a different ticket number."
            action={hasFilters ? <Button onClick={reset}>Clear filters</Button> : undefined}
          />
        ) : (
          <div className="scroll-thin overflow-x-auto">
            <table className="w-full min-w-[1080px]">
              <thead>
                <tr>
                  <Th>Ticket ID</Th>
                  <Th>Task title</Th>
                  <Th>Assigned employee</Th>
                  <Th>Department</Th>
                  <Th>Assigned by</Th>
                  <Th>Priority</Th>
                  <Th>Status</Th>
                  <Th onClick={() => setFilter('sort', sort === 'newest' ? 'oldest' : '')} active={sort === 'newest' || sort === 'oldest'}>
                    Created {sort === 'oldest' ? '↑' : sort === 'newest' ? '↓' : ''}
                  </Th>
                  <Th onClick={() => setFilter('sort', 'deadline')} active={sort === 'deadline'}>
                    Due date {sort === 'deadline' ? '↑' : ''}
                  </Th>
                  <Th onClick={() => setFilter('sort', 'updated')} active={sort === 'updated'}>
                    Updated
                  </Th>
                  <Th className="text-right">Action</Th>
                </tr>
              </thead>
              <tbody>
                {rows.map((t) => (
                  <tr key={t.id} onClick={() => go(paths.ticket(t.id))} className="cursor-pointer transition-colors hover:bg-ivory-50">
                    <Td className="whitespace-nowrap font-mono text-[12px] text-ink-500">{t.ticketNo}</Td>
                    <Td className="max-w-[260px]">
                      <span className="block truncate font-medium text-ink">{t.title}</span>
                      <span className="block text-[11.5px] text-ink-500">{t.category}</span>
                    </Td>
                    <Td>
                      <span className="inline-flex items-center gap-2 whitespace-nowrap">
                        <Avatar user={lk.user(t.assigneeId)} size={22} />
                        {lk.userName(t.assigneeId)}
                      </span>
                    </Td>
                    <Td className="whitespace-nowrap text-ink-700">{lk.deptName(t.departmentId)}</Td>
                    <Td className="whitespace-nowrap text-ink-700">{lk.userName(t.assignedById)}</Td>
                    <Td>
                      <PriorityBadge p={t.priority} />
                    </Td>
                    <Td>
                      <StatusBadge status={t.status} ticket={t} />
                    </Td>
                    <Td className="whitespace-nowrap text-ink-700 tabular">{fmtDate(t.createdAt)}</Td>
                    <Td className={cx('whitespace-nowrap tabular', isOverdue(t) ? 'font-medium text-red-700' : 'text-ink-700')}>{fmtDate(t.dueDate)}</Td>
                    <Td className="whitespace-nowrap text-ink-500">{timeAgo(t.updatedAt)}</Td>
                    <Td className="text-right">
                      <Button
                        size="sm"
                        onClick={(e) => {
                          e.stopPropagation();
                          go(paths.ticket(t.id));
                        }}
                      >
                        Open
                      </Button>
                    </Td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {!isLoading && filtered.length > 0 && <Pagination page={current} pages={pages} total={filtered.length} pageSize={PAGE_SIZE} onPage={setPage} />}
      </Card>
      {exporting && (
        <CsvExportModal open onClose={() => setExporting(false)} filename={`vfi-tickets-${todayYMD()}.csv`} csv={ticketsCsv(filtered, lk)} rows={filtered.length} />
      )}
    </div>
  );
}
