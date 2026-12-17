// Approvals — submissions waiting for review and the decision history (prototype `rte`).
import { useMemo, useState } from 'react';
import { CheckCircle2, Clock, ShieldCheck, XCircle } from 'lucide-react';
import { canApproveTicket, formatHours, hoursBetween, isOverdue } from '@vfi/shared';
import { useLookup, useTickets } from '@/api/hooks';
import { useMe } from '@/auth/AuthContext';
import { ReviewModal } from '@/components/TicketActions';
import { Avatar, Button, Card, EmptyState, PageHeader, SearchInput, Select, Tabs, Td, Th } from '@/components/ui';
import { cx, fmtDate, fmtDateTime } from '@/lib/format';
import { paths, useGo } from '@/lib/nav';

export default function Approvals() {
  const me = useMe();
  const lk = useLookup();
  const go = useGo();
  const { tickets } = useTickets();
  const [tab, setTab] = useState<'pending' | 'history'>('pending');
  const [reviewId, setReviewId] = useState<string | null>(null);
  const [q, setQ] = useState('');
  const [decision, setDecision] = useState('');

  const scoped = useMemo(() => tickets.filter((t) => canApproveTicket(me, t)), [me, tickets]);
  const pending = useMemo(
    () => scoped.filter((t) => t.status === 'awaiting_approval').sort((a, b) => (a.submittedAt || '').localeCompare(b.submittedAt || '')),
    [scoped],
  );
  const history = useMemo(
    () =>
      scoped
        .flatMap((t) => t.submissions.filter((s) => s.decision).map((s) => ({ t, s })))
        .sort((a, b) => (b.s.decidedAt || '').localeCompare(a.s.decidedAt || '')),
    [scoped],
  );

  const s = q.toLowerCase();
  const pendingRows = pending.filter(
    (t) => !s || t.ticketNo.toLowerCase().includes(s) || t.title.toLowerCase().includes(s) || lk.userName(t.assigneeId).toLowerCase().includes(s),
  );
  const historyRows = history.filter(
    ({ t, s: sub }) => (!decision || sub.decision === decision) && (!s || t.ticketNo.toLowerCase().includes(s) || t.title.toLowerCase().includes(s)),
  );
  const nowIso = new Date().toISOString();

  return (
    <div className="animate-fade">
      <PageHeader
        title="Approvals"
        sub={me.role === 'super_admin' ? 'All submissions across the organisation' : 'Submissions from your departments'}
        actions={<SearchInput value={q} onChange={setQ} placeholder="Search ticket, task or employee…" className="w-full sm:w-72" />}
      />
      <Card pad={false}>
        <div className="flex items-center justify-between gap-2 px-3">
          <Tabs
            tabs={[
              { key: 'pending', label: 'Awaiting my approval', count: pending.length },
              { key: 'history', label: 'Approval history', count: history.length },
            ]}
            value={tab}
            onChange={setTab}
          />
          {tab === 'history' && (
            <div className="w-40 py-2">
              <Select value={decision} onChange={(e) => setDecision(e.target.value)} aria-label="Decision">
                <option value="">All decisions</option>
                <option value="approved">Approved</option>
                <option value="rejected">Rejected</option>
              </Select>
            </div>
          )}
        </div>

        {tab === 'pending' ? (
          pendingRows.length === 0 ? (
            <EmptyState icon={ShieldCheck} title="No submissions waiting" body="When an employee marks a task as done, it appears here for review." />
          ) : (
            <div className="scroll-thin overflow-x-auto">
              <table className="w-full min-w-[940px]">
                <thead>
                  <tr>
                    <Th>Ticket ID</Th>
                    <Th>Task</Th>
                    <Th>Employee</Th>
                    <Th>Department</Th>
                    <Th>Submission date</Th>
                    <Th>Due date</Th>
                    <Th>Submission note</Th>
                    <Th className="text-right">Action</Th>
                  </tr>
                </thead>
                <tbody>
                  {pendingRows.map((t) => {
                    const last = t.submissions[t.submissions.length - 1];
                    return (
                      <tr key={t.id} className="cursor-pointer hover:bg-ivory-50" onClick={() => setReviewId(t.id)}>
                        <Td className="whitespace-nowrap font-mono text-[12px] text-ink-500">{t.ticketNo}</Td>
                        <Td className="max-w-[210px]">
                          <span className="block truncate font-medium">{t.title}</span>
                          <span className="text-[11.5px] text-ink-500">{last && last.round > 1 ? `Resubmission · round ${last.round}` : 'First submission'}</span>
                        </Td>
                        <Td>
                          <span className="inline-flex items-center gap-2 whitespace-nowrap">
                            <Avatar user={lk.user(t.assigneeId)} size={22} />
                            {lk.userName(t.assigneeId)}
                          </span>
                        </Td>
                        <Td className="whitespace-nowrap">{lk.deptName(t.departmentId)}</Td>
                        <Td className="whitespace-nowrap tabular">
                          {fmtDateTime(last?.submittedAt)}
                          <span className="mt-0.5 flex items-center gap-1 text-[11.5px] text-ink-500">
                            <Clock className="h-3 w-3" />
                            waiting {formatHours(hoursBetween(last?.submittedAt, nowIso))}
                          </span>
                        </Td>
                        <Td className={cx('whitespace-nowrap tabular', isOverdue(t) && 'font-medium text-red-700')}>{fmtDate(t.dueDate)}</Td>
                        <Td className="max-w-[190px]">
                          <span className="line-clamp-2 text-ink-700">{last?.note}</span>
                        </Td>
                        <Td className="whitespace-nowrap text-right">
                          <Button
                            size="sm"
                            variant="primary"
                            onClick={(e) => {
                              e.stopPropagation();
                              setReviewId(t.id);
                            }}
                          >
                            Review
                          </Button>
                        </Td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )
        ) : historyRows.length === 0 ? (
          <EmptyState title="No decisions yet" />
        ) : (
          <div className="scroll-thin overflow-x-auto">
            <table className="w-full min-w-[960px]">
              <thead>
                <tr>
                  <Th>Ticket ID</Th>
                  <Th>Task</Th>
                  <Th>Employee</Th>
                  <Th>Round</Th>
                  <Th>Decision</Th>
                  <Th>Reviewed by</Th>
                  <Th>Decided</Th>
                  <Th>Turnaround</Th>
                  <Th>Remarks</Th>
                </tr>
              </thead>
              <tbody>
                {historyRows.map(({ t, s: sub }) => (
                  <tr key={sub.id} className="cursor-pointer hover:bg-ivory-50" onClick={() => go(paths.ticket(t.id))}>
                    <Td className="whitespace-nowrap font-mono text-[12px] text-ink-500">{t.ticketNo}</Td>
                    <Td className="max-w-[220px]">
                      <span className="block truncate">{t.title}</span>
                    </Td>
                    <Td className="whitespace-nowrap">{lk.userName(t.assigneeId)}</Td>
                    <Td className="tabular">{sub.round}</Td>
                    <Td>
                      {sub.decision === 'approved' ? (
                        <span className="inline-flex items-center gap-1 text-emerald-700">
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          Approved
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-red-700">
                          <XCircle className="h-3.5 w-3.5" />
                          Rejected
                        </span>
                      )}
                    </Td>
                    <Td className="whitespace-nowrap">{lk.userName(sub.decidedBy)}</Td>
                    <Td className="whitespace-nowrap tabular">{fmtDateTime(sub.decidedAt)}</Td>
                    <Td className="whitespace-nowrap tabular">{formatHours(hoursBetween(sub.submittedAt, sub.decidedAt))}</Td>
                    <Td className="max-w-[240px]">
                      <span className="line-clamp-2 text-ink-700">{sub.remarks || '—'}</span>
                    </Td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
      {reviewId && <ReviewModal ticketId={reviewId} onClose={() => setReviewId(null)} />}
    </div>
  );
}
