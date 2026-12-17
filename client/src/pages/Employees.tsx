import { useMemo, useState } from 'react';
import { Pencil, UserCheck, UserPlus, Users, UserX } from 'lucide-react';
import { ROLE_LABELS, statusCounts, visiblePeople, type User } from '@vfi/shared';
import { api } from '@/api/client';
import { useDepartments, useLookup, useTickets, useUsers } from '@/api/hooks';
import { useMe } from '@/auth/AuthContext';
import { Avatar, Button, Card, ConfirmDialog, EmptyState, PageHeader, SearchInput, Select, Td, Th } from '@/components/ui';
import { useRun } from '@/components/ui/toast';
import { cx } from '@/lib/format';
import { paths, useGo } from '@/lib/nav';
import { AccountStatusPill, UserFormModal } from './people/forms';

const ROLE_ORDER = ['super_admin', 'manager', 'employee'];

export default function Employees() {
  const me = useMe();
  const users = useUsers();
  const departments = useDepartments();
  const { tickets } = useTickets();
  const lk = useLookup();
  const go = useGo();
  const run = useRun();
  const [q, setQ] = useState('');
  const [dept, setDept] = useState('');
  const [status, setStatus] = useState('active');
  const [role, setRole] = useState('');
  const [editing, setEditing] = useState<User | 'new' | null>(null);
  const [toggling, setToggling] = useState<User | null>(null);
  const isAdmin = me.role === 'super_admin';

  const rows = useMemo(() => {
    const s = q.toLowerCase();
    return visiblePeople(me, users)
      .filter(
        (u) =>
          (!s || `${u.name} ${u.empCode} ${u.email ?? ''} ${u.designation}`.toLowerCase().includes(s)) &&
          (!dept || u.departmentId === dept) &&
          (!status || u.status === status) &&
          (!role || u.role === role),
      )
      .sort((a, b) => ROLE_ORDER.indexOf(a.role) - ROLE_ORDER.indexOf(b.role) || a.name.localeCompare(b.name));
  }, [me, users, q, dept, status, role]);

  const counts = (u: User) => statusCounts(tickets.filter((t) => t.assigneeId === u.id));

  return (
    <div className="animate-fade">
      <PageHeader
        title={isAdmin ? 'Employees' : 'My Team'}
        sub={`${rows.length} people`}
        actions={
          isAdmin && (
            <Button variant="primary" icon={UserPlus} onClick={() => setEditing('new')}>
              Add employee
            </Button>
          )
        }
      />
      <Card pad={false}>
        <div className="flex flex-wrap gap-2 border-b border-stone-line p-3">
          <SearchInput value={q} onChange={setQ} placeholder="Search name, ID, email…" className="w-full sm:w-64" />
          <div className="grid flex-1 grid-cols-3 gap-2 sm:flex sm:flex-none">
            <Select value={dept} onChange={(e) => setDept(e.target.value)} aria-label="Department">
              <option value="">All departments</option>
              {departments.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </Select>
            {isAdmin && (
              <Select value={role} onChange={(e) => setRole(e.target.value)} aria-label="Role">
                <option value="">All roles</option>
                <option value="super_admin">Super Admin</option>
                <option value="manager">Manager</option>
                <option value="employee">Employee</option>
              </Select>
            )}
            <Select value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Status">
              <option value="">All statuses</option>
              <option value="active">Active</option>
              <option value="inactive">Inactive</option>
            </Select>
          </div>
        </div>
        {rows.length === 0 ? (
          <EmptyState icon={Users} title="No people match" />
        ) : (
          <div className="scroll-thin overflow-x-auto">
            <table className="w-full min-w-[980px]">
              <thead>
                <tr>
                  <Th>Employee</Th>
                  <Th>Employee ID</Th>
                  <Th>Email</Th>
                  <Th>Department</Th>
                  <Th>Designation</Th>
                  <Th>Reporting manager</Th>
                  <Th>Open / done</Th>
                  <Th>Status</Th>
                  <Th className="text-right">Action</Th>
                </tr>
              </thead>
              <tbody>
                {rows.map((u) => {
                  const c = counts(u);
                  return (
                    <tr key={u.id} className={cx('cursor-pointer hover:bg-ivory-50', u.status === 'inactive' && 'opacity-60')} onClick={() => go(paths.employee(u.id))}>
                      <Td>
                        <span className="inline-flex items-center gap-2.5">
                          <Avatar user={u} size={30} />
                          <span>
                            <span className="block font-medium">{u.name}</span>
                            <span className="block text-[11.5px] text-ink-500">{ROLE_LABELS[u.role]}</span>
                          </span>
                        </span>
                      </Td>
                      <Td className="font-mono text-[12px] text-ink-500">{u.empCode}</Td>
                      <Td className="text-ink-700">{u.email || '—'}</Td>
                      <Td className="whitespace-nowrap">{lk.deptName(u.departmentId)}</Td>
                      <Td className="whitespace-nowrap text-ink-700">{u.designation}</Td>
                      <Td className="whitespace-nowrap text-ink-700">{lk.userName(u.managerId)}</Td>
                      <Td className="whitespace-nowrap tabular">
                        {u.role === 'employee' ? (
                          <>
                            {c.open} / {c.completed}
                            {c.overdue > 0 && <span className="ml-1.5 text-red-700">· {c.overdue} late</span>}
                          </>
                        ) : (
                          '—'
                        )}
                      </Td>
                      <Td>
                        <AccountStatusPill status={u.status} />
                      </Td>
                      <Td className="whitespace-nowrap text-right">
                        {isAdmin ? (
                          <span className="inline-flex gap-1" onClick={(e) => e.stopPropagation()}>
                            <Button size="sm" variant="ghost" icon={Pencil} onClick={() => setEditing(u)} aria-label={`Edit ${u.name}`}>
                              Edit
                            </Button>
                            {u.id !== me.id && (
                              <Button size="sm" variant="ghost" icon={u.status === 'active' ? UserX : UserCheck} onClick={() => setToggling(u)}>
                                {u.status === 'active' ? 'Deactivate' : 'Activate'}
                              </Button>
                            )}
                          </span>
                        ) : (
                          <Button
                            size="sm"
                            onClick={(e) => {
                              e.stopPropagation();
                              go(paths.employee(u.id));
                            }}
                          >
                            Profile
                          </Button>
                        )}
                      </Td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>
      {editing && <UserFormModal user={editing === 'new' ? undefined : editing} onClose={() => setEditing(null)} />}
      {toggling && (
        <ConfirmDialog
          open
          onClose={() => setToggling(null)}
          danger={toggling.status === 'active'}
          title={toggling.status === 'active' ? `Deactivate ${toggling.name}?` : `Activate ${toggling.name}?`}
          confirmLabel={toggling.status === 'active' ? 'Deactivate' : 'Activate'}
          body={
            toggling.status === 'active'
              ? 'They will no longer be able to sign in or receive new tasks. Existing tickets and history are kept.'
              : 'They will be able to sign in and receive tasks again.'
          }
          onConfirm={() => {
            const u = toggling;
            void run(
              () => api.patch(`/users/${u.id}/status`, { status: u.status === 'active' ? 'inactive' : 'active' }),
              { title: u.status === 'active' ? 'Account deactivated' : 'Account activated', body: u.name },
              [['users']],
            );
          }}
        />
      )}
    </div>
  );
}
