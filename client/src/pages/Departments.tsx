import { useMemo, useState } from 'react';
import { Building2, Pencil, Plus } from 'lucide-react';
import { departmentStats, scopeDeptIds, type Department } from '@vfi/shared';
import { useDepartments, useLookup, useTickets, useUsers } from '@/api/hooks';
import { useMe } from '@/auth/AuthContext';
import { Avatar, Button, Card, PageHeader, Progress } from '@/components/ui';
import { cx } from '@/lib/format';
import { paths, useGo } from '@/lib/nav';
import { DepartmentFormModal } from './people/forms';

export default function Departments() {
  const me = useMe();
  const departments = useDepartments();
  const users = useUsers();
  const { tickets } = useTickets();
  const lk = useLookup();
  const go = useGo();
  const [editing, setEditing] = useState<Department | 'new' | null>(null);
  const isAdmin = me.role === 'super_admin';

  const inScope = useMemo(() => {
    const ids = scopeDeptIds(me, departments.map((d) => d.id));
    return departments.filter((d) => ids.includes(d.id));
  }, [me, departments]);
  const stats = useMemo(() => departmentStats(tickets, inScope), [tickets, inScope]);

  return (
    <div className="animate-fade">
      <PageHeader
        title="Departments"
        sub={isAdmin ? `${inScope.length} departments · statistics calculated live from ticket data` : 'Departments you manage'}
        actions={
          isAdmin && (
            <Button variant="primary" icon={Plus} onClick={() => setEditing('new')}>
              New department
            </Button>
          )
        }
      />
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {inScope.map((d) => {
          const s = stats.find((x) => x.id === d.id)!;
          const people = users.filter((u) => u.departmentId === d.id && u.status === 'active');
          return (
            <Card key={d.id}>
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="flex h-8 min-w-8 items-center justify-center rounded-md bg-stone-soft px-1 text-[11px] font-semibold text-ink-700">{d.code}</span>
                    <h3 className="text-[15px] font-semibold">{d.name}</h3>
                  </div>
                  <p className="mt-2 line-clamp-2 min-h-[36px] text-[12.5px] text-ink-500">{d.description || 'No description'}</p>
                </div>
                {isAdmin && <Button size="sm" variant="ghost" icon={Pencil} onClick={() => setEditing(d)} aria-label={`Edit ${d.name}`} />}
              </div>
              <div className="mt-3 flex items-center justify-between text-[12.5px]">
                <span className="inline-flex items-center gap-2">
                  <Avatar user={lk.user(d.headId)} size={22} />
                  <span>
                    <span className="text-ink-500">Head · </span>
                    {lk.userName(d.headId)}
                  </span>
                </span>
                <span className="text-ink-500">
                  {people.length} employee{people.length === 1 ? '' : 's'}
                </span>
              </div>
              <div className="mt-4 grid grid-cols-4 gap-2 border-t border-stone-line pt-3 text-center">
                {(
                  [
                    ['Total', s.total, ''],
                    ['Pending', s.open, ''],
                    ['Completed', s.completed, 'text-emerald-700'],
                    ['Overdue', s.overdue, s.overdue ? 'text-red-700' : ''],
                  ] as const
                ).map(([label, value, cls]) => (
                  <div key={label}>
                    <div className={cx('text-[18px] font-semibold tabular', cls)}>{value}</div>
                    <div className="text-[11.5px] text-ink-500">{label}</div>
                  </div>
                ))}
              </div>
              <div className="mt-3">
                <Progress value={s.completionRate} />
                <div className="mt-1 flex justify-between text-[11.5px] text-ink-500">
                  <span>{s.completionRate}% completed</span>
                  <button className="hover:text-ink" onClick={() => go(`${paths.tickets}?dept=${d.id}`)}>
                    View tickets →
                  </button>
                </div>
              </div>
            </Card>
          );
        })}
        {inScope.length === 0 && (
          <Card>
            <div className="flex flex-col items-center py-8 text-ink-500">
              <Building2 className="mb-2 h-6 w-6" />
              No departments in your scope
            </div>
          </Card>
        )}
      </div>
      {editing && <DepartmentFormModal dept={editing === 'new' ? undefined : editing} onClose={() => setEditing(null)} />}
    </div>
  );
}
