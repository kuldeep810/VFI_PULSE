import { useMemo, useState } from 'react';
import { useParams } from 'react-router-dom';
import { ArrowLeft, Building2, IdCard, KeyRound, Mail, Pencil, Phone, PlusSquare, Users } from 'lucide-react';
import { assignableUsers, avgCompletionHours, completedOnTime, formatHours, pct, ROLE_LABELS, statusCounts, visiblePeople } from '@vfi/shared';
import { api } from '@/api/client';
import { useActivity, useLookup, useTickets, useUsers } from '@/api/hooks';
import { useMe } from '@/auth/AuthContext';
import { Avatar, Button, Card, ConfirmDialog, EmptyState, PriorityBadge, Progress, StatCard, StatusBadge } from '@/components/ui';
import { useRun } from '@/components/ui/toast';
import { fmtDate, timeAgo } from '@/lib/format';
import { paths, useGo } from '@/lib/nav';
import { AccountStatusPill, TempPasswordModal, UserFormModal } from './people/forms';

export default function EmployeeProfile() {
  const { id = '' } = useParams();
  const me = useMe();
  const users = useUsers();
  const { tickets } = useTickets();
  const lk = useLookup();
  const go = useGo();
  const run = useRun();
  const [editing, setEditing] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const [temp, setTemp] = useState<{ name: string; email: string; password: string } | null>(null);
  const { items: activity } = useActivity({ assigneeId: id, limit: 8 });

  const person = users.find((u) => u.id === id);
  const mine = useMemo(() => tickets.filter((t) => t.assigneeId === id).sort((a, b) => b.createdAt.localeCompare(a.createdAt)), [tickets, id]);

  if (!users.length) return null;
  if (!person || (me.role !== 'super_admin' && !visiblePeople(me, users).some((u) => u.id === id))) {
    return <EmptyState title="Profile not available" body="This person is outside your team." action={<Button onClick={() => go(paths.overview)}>Back</Button>} />;
  }

  const c = statusCounts(mine);
  const done = mine.filter((t) => t.completedAt);
  const reviewed = tickets.filter((t) => t.submissions.some((s) => s.decidedBy === person.id)).length;
  const canAssign = assignableUsers(me, [person]).length > 0;
  const isAdmin = me.role === 'super_admin';

  const resetPassword = async () => {
    const r = await run(() => api.post<{ tempPassword: string }>(`/users/${person.id}/reset-password`), { title: 'Password reset', body: person.name }, [['users']]);
    if (r) setTemp({ name: person.name, email: person.email, password: r.tempPassword });
  };

  return (
    <div className="animate-fade">
      <button onClick={() => go(paths.employees)} className="mb-3 inline-flex items-center gap-1.5 text-[12.5px] text-ink-500 hover:text-ink">
        <ArrowLeft className="h-3.5 w-3.5" />
        Back to {me.role === 'manager' ? 'team' : 'employees'}
      </button>
      <Card className="mb-5">
        <div className="flex flex-wrap items-center gap-4">
          <Avatar user={person} size={64} />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-[20px] font-semibold tracking-tight">{person.name}</h1>
              <AccountStatusPill status={person.status} />
            </div>
            <p className="text-[13.5px] text-ink-500">
              {person.designation} · {ROLE_LABELS[person.role]}
            </p>
            <div className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-[12.5px] text-ink-700">
              <span className="inline-flex items-center gap-1.5">
                <IdCard className="h-3.5 w-3.5 text-ink-400" />
                <span className="font-mono">{person.empCode}</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Building2 className="h-3.5 w-3.5 text-ink-400" />
                {lk.deptName(person.departmentId)}
              </span>
              {person.email && (
                <a href={`mailto:${person.email}`} className="inline-flex items-center gap-1.5 hover:text-ink">
                  <Mail className="h-3.5 w-3.5 text-ink-400" />
                  {person.email}
                </a>
              )}
              {person.phone && (
                <span className="inline-flex items-center gap-1.5">
                  <Phone className="h-3.5 w-3.5 text-ink-400" />
                  {person.phone}
                </span>
              )}
              <span className="inline-flex items-center gap-1.5">
                <Users className="h-3.5 w-3.5 text-ink-400" />
                Reports to {lk.userName(person.managerId)}
              </span>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            {canAssign && person.status === 'active' && (
              <Button variant="primary" icon={PlusSquare} onClick={() => go(`${paths.create}?assignee=${person.id}`)}>
                Assign task
              </Button>
            )}
            {isAdmin && person.id !== me.id && (
              <Button icon={KeyRound} onClick={() => setConfirmReset(true)}>
                Reset password
              </Button>
            )}
            {isAdmin && (
              <Button icon={Pencil} onClick={() => setEditing(true)}>
                Edit
              </Button>
            )}
          </div>
        </div>
      </Card>

      {person.role === 'employee' ? (
        <>
          <div className="mb-5 grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-8">
            <StatCard label="Total assigned" value={c.total} onClick={() => go(`${paths.tickets}?assignee=${person.id}`)} />
            <StatCard label="Pending" value={c.new} tone="blue" />
            <StatCard label="In progress" value={c.inProgress + c.revision} tone="amber" />
            <StatCard label="Awaiting review" value={c.awaiting} tone="indigo" />
            <StatCard label="Overdue" value={c.overdue} tone="red" />
            <StatCard label="Completed" value={c.completed} tone="green" />
            <StatCard label="Completion rate" value={`${c.completionRate}%`} />
            <StatCard
              label="Avg. completion"
              value={<span className="text-[20px]">{formatHours(avgCompletionHours(mine))}</span>}
              hint={`${pct(done.filter(completedOnTime).length, done.length)}% on time`}
            />
          </div>
          <div className="grid gap-5 lg:grid-cols-[1.5fr_1fr]">
            <Card
              title={`Tickets (${mine.length})`}
              pad={false}
              action={
                me.role !== 'employee' &&
                mine.length > 0 && (
                  <Button size="sm" variant="ghost" onClick={() => go(`${paths.tickets}?assignee=${person.id}`)}>
                    View in list
                  </Button>
                )
              }
            >
              {mine.length === 0 ? (
                <EmptyState title="No tickets assigned" />
              ) : (
                <ul className="divide-y divide-stone-line">
                  {mine.map((t) => (
                    <li key={t.id}>
                      <button onClick={() => go(paths.ticket(t.id))} className="flex w-full flex-wrap items-center gap-3 px-4 py-2.5 text-left hover:bg-ivory-50">
                        <span className="w-[124px] font-mono text-[11.5px] text-ink-500">{t.ticketNo}</span>
                        <span className="min-w-0 flex-1 truncate text-[13px] font-medium">{t.title}</span>
                        <PriorityBadge p={t.priority} />
                        <span className="w-14">
                          <Progress value={t.progress} />
                        </span>
                        <StatusBadge status={t.status} ticket={t} />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
            <Card title="Recent ticket activity" pad={false}>
              <ul className="divide-y divide-stone-line">
                {activity.length === 0 && <li className="px-4 py-6 text-center text-[13px] text-ink-500">No activity</li>}
                {activity.map(({ activity: a, ticketNo, ticketId }) => (
                  <li key={a.id}>
                    <button onClick={() => go(paths.ticket(ticketId))} className="block w-full px-4 py-2.5 text-left hover:bg-ivory-50">
                      <p className="text-[13px]">
                        <b className="font-medium">{lk.userName(a.userId)}</b> · {a.message}
                      </p>
                      <p className="text-[11.5px] text-ink-500">
                        <span className="font-mono">{ticketNo}</span> · {timeAgo(a.createdAt)}
                      </p>
                    </button>
                  </li>
                ))}
              </ul>
            </Card>
          </div>
        </>
      ) : (
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <StatCard
            label="Authorised departments"
            value={person.role === 'super_admin' ? 'All' : person.managedDeptIds.length}
            hint={person.managedDeptIds.map((d) => lk.deptName(d)).join(', ') || 'Organisation-wide'}
          />
          <StatCard label="Tickets assigned by them" value={tickets.filter((t) => t.assignedById === person.id).length} />
          <StatCard label="Submissions reviewed" value={reviewed} />
          <StatCard label="Joined" value={<span className="text-[18px]">{fmtDate(person.joinedAt)}</span>} />
        </div>
      )}
      {editing && <UserFormModal user={person} onClose={() => setEditing(false)} />}
      <ConfirmDialog
        open={confirmReset}
        onClose={() => setConfirmReset(false)}
        onConfirm={() => void resetPassword()}
        title={`Reset password for ${person.name}?`}
        confirmLabel="Reset password"
        danger
        body="A new temporary password will be generated and they will be signed out of all devices. They must choose a new password at their next sign-in."
      />
      <TempPasswordModal info={temp} onClose={() => setTemp(null)} />
    </div>
  );
}
