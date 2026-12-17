// Ticket detail — header, lifecycle stepper, actions by role/status, submissions, files, comments, history.
import { useState, type ComponentType, type ReactNode } from 'react';
import { useParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCheck,
  CheckCircle2,
  Circle,
  Clock,
  Copy,
  FilePlus,
  Lock,
  MessageSquare,
  Paperclip,
  Pencil,
  Play,
  PlayCircle,
  RotateCcw,
  Send,
  TrendingUp,
  Upload,
  UserCheck,
  XCircle,
  type LucideProps,
} from 'lucide-react';
import {
  canApproveTicket,
  canEditTicket,
  canParticipate,
  daysUntilDue,
  isAssignee,
  isOverdue,
  type Activity,
  type ActivityType,
  type Ticket,
} from '@vfi/shared';
import { api, ApiError } from '@/api/client';
import { useLookup, useTicket, useTickets, useUsers } from '@/api/hooks';
import { useMe } from '@/auth/AuthContext';
import { ApproveModal, EditTicketModal, ProgressModal, RejectModal, SubmitModal, UploadModal } from '@/components/TicketActions';
import { Avatar, Button, Card, ConfirmDialog, EmptyState, FileList, PriorityBadge, Progress, Spinner, StatusBadge, Textarea } from '@/components/ui';
import { useRun, useToast } from '@/components/ui/toast';
import { cx, fmtDate, fmtDateTime, timeAgo } from '@/lib/format';
import { paths, useGo } from '@/lib/nav';

const ACTIVITY_ICON: Record<ActivityType, ComponentType<LucideProps>> = {
  created: FilePlus,
  assigned: UserCheck,
  started: PlayCircle,
  progress: TrendingUp,
  comment: MessageSquare,
  attachment: Paperclip,
  submitted: Send,
  resubmitted: RotateCcw,
  approved: CheckCircle2,
  rejected: XCircle,
  edited: Pencil,
  overdue: AlertTriangle,
};

const ACTIVITY_TONE: Partial<Record<ActivityType, string>> = {
  approved: 'text-emerald-700 bg-emerald-50',
  rejected: 'text-red-700 bg-red-50',
  overdue: 'text-red-700 bg-red-50',
  submitted: 'text-indigo-700 bg-indigo-50',
  resubmitted: 'text-indigo-700 bg-indigo-50',
};

/** Lifecycle stepper (prototype `hte`). */
function Stepper({ t }: { t: Ticket }) {
  const { userName } = useLookup();
  const first = (type: ActivityType) => t.activity.find((a) => a.type === type);
  const last = (...types: ActivityType[]) => [...t.activity].reverse().find((a) => types.includes(a.type));
  const created = first('created');
  const assigned = first('assigned');
  const started = first('started');
  const progress = last('progress') || (t.status !== 'new' ? started : undefined);
  const submitted = last('submitted', 'resubmitted');
  const decided = last('approved', 'rejected');
  const revision = t.status === 'revision_required';
  const steps: { label: string; a?: Activity; done: boolean; current?: boolean; sub?: string; tone?: 'green' | 'red' }[] = [
    { label: 'Task created', a: created, done: !!created },
    { label: 'Assigned', a: assigned, done: !!assigned },
    { label: 'Started', a: started, done: !!started },
    { label: 'In progress', a: progress, done: t.status !== 'new', sub: t.status !== 'new' ? `${t.progress}%` : undefined },
    { label: 'Submitted', a: submitted, done: !!submitted, current: t.status === 'awaiting_approval' },
    {
      label: t.status === 'completed' ? 'Approved' : revision ? 'Rejected' : 'Approved / Rejected',
      a: t.status === 'completed' || revision ? decided : undefined,
      done: t.status === 'completed' || revision,
      tone: t.status === 'completed' ? 'green' : revision ? 'red' : undefined,
    },
  ];
  return (
    <div className="scroll-thin overflow-x-auto">
      <ol className="flex min-w-[640px]">
        {steps.map((s, i) => {
          const dot =
            s.tone === 'green'
              ? 'bg-emerald-600 border-emerald-600'
              : s.tone === 'red'
                ? 'bg-red-600 border-red-600'
                : s.done
                  ? 'bg-ink border-ink'
                  : s.current
                    ? 'bg-white border-indigo-500'
                    : 'bg-white border-ink-300';
          return (
            <li key={i} className="relative flex-1 pr-2">
              {i < steps.length - 1 && <span className={cx('absolute left-[9px] right-0 top-[9px] h-[2px]', steps[i + 1].done ? 'bg-ink' : 'bg-stone-line')} />}
              <span className={cx('relative z-10 flex h-[20px] w-[20px] items-center justify-center rounded-full border-2', dot)}>
                {s.done && (s.tone === 'red' ? <XCircle className="h-3 w-3 text-white" /> : <CheckCheck className="h-3 w-3 text-white" />)}
              </span>
              <div className="mt-2 pr-2">
                <div
                  className={cx(
                    'text-[12.5px] font-medium',
                    s.done ? 'text-ink' : 'text-ink-400',
                    s.tone === 'red' && 'text-red-700',
                    s.tone === 'green' && 'text-emerald-700',
                  )}
                >
                  {s.label}
                  {s.sub && <span className="ml-1 font-normal text-ink-500">{s.sub}</span>}
                </div>
                {s.a ? (
                  <>
                    <div className="text-[11.5px] text-ink-500 tabular">{fmtDateTime(s.a.createdAt)}</div>
                    <div className="truncate text-[11.5px] text-ink-400">{userName(s.a.userId)}</div>
                  </>
                ) : (
                  <div className="text-[11.5px] text-ink-400">Pending</div>
                )}
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-[112px_1fr] gap-3 border-b border-stone-line/60 py-2 text-[13px] last:border-0">
      <dt className="text-ink-500">{label}</dt>
      <dd className="min-w-0 text-ink">{children}</dd>
    </div>
  );
}

type Dialog = 'start' | 'progress' | 'submit' | 'approve' | 'reject' | 'upload' | 'edit' | null;

export default function TicketDetail() {
  const { id = '' } = useParams();
  const me = useMe();
  const go = useGo();
  const run = useRun();
  const toast = useToast();
  const lk = useLookup();
  const users = useUsers();
  const { tickets } = useTickets();
  const q = useTicket(id);
  const [dialog, setDialog] = useState<Dialog>(null);
  const [comment, setComment] = useState('');
  const [posting, setPosting] = useState(false);

  const backTo = me.role === 'employee' ? paths.myTasks : paths.tickets;

  if (q.isLoading) return <Spinner />;
  if (q.isError || !q.data) {
    const status = q.error instanceof ApiError ? q.error.status : 404;
    if (status === 403)
      return (
        <EmptyState
          icon={Lock}
          title="You don't have access to this ticket"
          body="Tickets are visible to the assignee, the managers of its department and Super Admin."
          action={<Button onClick={() => go(paths.overview)}>Go to overview</Button>}
        />
      );
    return (
      <EmptyState
        title="Ticket not found"
        body={status === 404 ? 'It may have been removed, or the link is incorrect.' : (q.error as Error)?.message}
        action={<Button onClick={() => go(paths.overview)}>Go to overview</Button>}
      />
    );
  }

  const t = q.data;
  const mine = isAssignee(me, t);
  const reviewer = canApproveTicket(me, t);
  const participant = canParticipate(me, t);
  const late = isOverdue(t);
  const days = daysUntilDue(t);
  const deptManagers = users.filter((u) => u.role === 'manager' && u.managedDeptIds?.includes(t.departmentId));
  const lastRejected = [...t.submissions].reverse().find((s) => s.decision === 'rejected');
  const related = t.groupId ? tickets.filter((x) => x.groupId === t.groupId && x.id !== t.id) : [];
  const history = [...t.activity].sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  const postComment = async () => {
    if (!comment.trim() || posting) return;
    setPosting(true);
    const ok = await run(() => api.post(`/tickets/${t.id}/comments`, { text: comment }), { title: 'Comment added' });
    setPosting(false);
    if (ok) setComment('');
  };

  const copyNo = async () => {
    try {
      await navigator.clipboard.writeText(t.ticketNo);
      toast({ kind: 'success', title: 'Ticket number copied' });
    } catch {
      /* clipboard unavailable */
    }
  };

  const close = () => setDialog(null);

  return (
    <div className="animate-fade">
      <button onClick={() => go(backTo)} className="mb-3 inline-flex items-center gap-1.5 text-[12.5px] text-ink-500 hover:text-ink">
        <ArrowLeft className="h-3.5 w-3.5" /> Back to {me.role === 'employee' ? 'My Tasks' : 'tickets'}
      </button>

      <div className="mb-5 flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <div className="mb-1.5 flex flex-wrap items-center gap-2">
            <button onClick={copyNo} className="inline-flex items-center gap-1 font-mono text-[12.5px] text-ink-500 hover:text-ink" title="Copy ticket number">
              {t.ticketNo}
              <Copy className="h-3 w-3" />
            </button>
            <StatusBadge status={t.status} ticket={t} />
            <PriorityBadge p={t.priority} />
          </div>
          <h1 className="text-[22px] font-semibold leading-snug tracking-tight">{t.title}</h1>
          <p className="mt-1 text-[13px] text-ink-500">
            {t.category} · {lk.deptName(t.departmentId)} · assigned by {lk.userName(t.assignedById)} {timeAgo(t.createdAt)}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {mine && t.status === 'new' && (
            <Button variant="primary" icon={Play} onClick={() => setDialog('start')}>
              Start task
            </Button>
          )}
          {mine && (t.status === 'in_progress' || t.status === 'revision_required') && (
            <>
              <Button icon={TrendingUp} onClick={() => setDialog('progress')}>
                Update progress
              </Button>
              <Button icon={Upload} onClick={() => setDialog('upload')}>
                Upload file
              </Button>
              <Button variant="primary" icon={CheckCheck} onClick={() => setDialog('submit')}>
                {t.status === 'revision_required' ? 'Resubmit' : 'Mark as done'}
              </Button>
            </>
          )}
          {mine && t.status === 'awaiting_approval' && (
            <span className="inline-flex h-9 items-center gap-1.5 rounded-md bg-indigo-50 px-3 text-[13px] text-indigo-800 ring-1 ring-inset ring-indigo-200">
              <Clock className="h-4 w-4" />
              Waiting for manager review
            </span>
          )}
          {reviewer && t.status === 'awaiting_approval' && (
            <>
              <Button variant="danger" icon={XCircle} onClick={() => setDialog('reject')}>
                Reject
              </Button>
              <Button variant="success" icon={CheckCircle2} onClick={() => setDialog('approve')}>
                Approve
              </Button>
            </>
          )}
          {!mine && participant && t.status !== 'completed' && (
            <Button icon={Upload} onClick={() => setDialog('upload')}>
              Upload file
            </Button>
          )}
          {canEditTicket(me, t) && (
            <Button variant="ghost" icon={Pencil} onClick={() => setDialog('edit')}>
              Edit
            </Button>
          )}
        </div>
      </div>

      <Card className="mb-5">
        <Stepper t={t} />
      </Card>

      {t.status === 'revision_required' && lastRejected && (
        <div className="mb-5 rounded-lg border border-orange-200 bg-orange-50 px-4 py-3.5">
          <div className="flex items-center gap-2 text-[13.5px] font-semibold text-orange-900">
            <RotateCcw className="h-4 w-4" />
            Revision requested by {lk.userName(lastRejected.decidedBy)} · {fmtDateTime(lastRejected.decidedAt)}
          </div>
          <p className="mt-1.5 text-[13.5px] text-orange-950">
            <span className="font-medium">Reason:</span> {lastRejected.remarks}
          </p>
          {lastRejected.revisionInstructions && (
            <p className="mt-1 text-[13.5px] text-orange-950">
              <span className="font-medium">Instructions:</span> {lastRejected.revisionInstructions}
            </p>
          )}
        </div>
      )}

      {reviewer && t.status === 'awaiting_approval' && (
        <div className="mb-5 flex flex-wrap items-center gap-2 rounded-lg border border-indigo-200 bg-indigo-50/70 px-4 py-3 text-[13.5px] text-indigo-950">
          <CheckCheck className="h-4 w-4 text-indigo-700" /> Submitted by {lk.userName(t.assigneeId)} {t.submittedAt ? timeAgo(t.submittedAt) : ''} — review
          the completion note and deliverables below, then approve or reject.
        </div>
      )}

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="min-w-0 space-y-5">
          <Card title="Description">
            <p className="whitespace-pre-wrap text-[14px] leading-relaxed text-ink-700">{t.description}</p>
            {t.instructions && (
              <div className="mt-4 rounded-md bg-ivory-100 px-3.5 py-3">
                <div className="mb-1 text-[12px] font-medium text-ink-500">Additional instructions</div>
                <p className="whitespace-pre-wrap text-[13.5px] text-ink-700">{t.instructions}</p>
              </div>
            )}
          </Card>

          {t.submissions.length > 0 && (
            <Card
              title="Submissions & reviews"
              sub={`${t.submissions.length} round${t.submissions.length > 1 ? 's' : ''} — full approval and revision history`}
            >
              <ol className="space-y-4">
                {[...t.submissions].reverse().map((s) => (
                  <li key={s.id} className="rounded-lg border border-stone-line">
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-t-lg border-b border-stone-line bg-ivory-50 px-4 py-2.5">
                      <span className="text-[13px] font-medium">
                        Round {s.round} · submitted by {lk.userName(s.submittedBy)}
                      </span>
                      <span className="text-[12px] text-ink-500 tabular">{fmtDateTime(s.submittedAt)}</span>
                    </div>
                    <div className="space-y-3 px-4 py-3">
                      <div>
                        <div className="mb-1 text-[12px] font-medium text-ink-500">Completion note</div>
                        <p className="whitespace-pre-wrap text-[13.5px]">{s.note}</p>
                      </div>
                      <div>
                        <div className="mb-1.5 text-[12px] font-medium text-ink-500">Deliverables</div>
                        <FileList ticketId={t.id} files={s.attachments} empty="No files attached to this submission" />
                      </div>
                      {s.decision ? (
                        <div className={cx('rounded-md px-3 py-2.5 text-[13px]', s.decision === 'approved' ? 'bg-emerald-50 text-emerald-950' : 'bg-red-50 text-red-950')}>
                          <div className="flex items-center gap-1.5 font-medium">
                            {s.decision === 'approved' ? <CheckCircle2 className="h-4 w-4 text-emerald-700" /> : <XCircle className="h-4 w-4 text-red-700" />}
                            {s.decision === 'approved' ? 'Approved' : 'Rejected'} by {lk.userName(s.decidedBy)} · {fmtDateTime(s.decidedAt)}
                          </div>
                          {s.remarks && (
                            <p className="mt-1">
                              {s.decision === 'rejected' ? 'Reason: ' : ''}
                              {s.remarks}
                            </p>
                          )}
                          {s.revisionInstructions && <p className="mt-0.5">Instructions: {s.revisionInstructions}</p>}
                        </div>
                      ) : (
                        <div className="text-[12.5px] text-indigo-800">Awaiting review</div>
                      )}
                    </div>
                  </li>
                ))}
              </ol>
            </Card>
          )}

          <Card
            title="Attachments"
            sub="Brief and working files"
            action={
              participant && t.status !== 'completed' ? (
                <Button size="sm" icon={Upload} onClick={() => setDialog('upload')}>
                  Upload
                </Button>
              ) : undefined
            }
          >
            <FileList ticketId={t.id} files={t.attachments} empty="No attachments yet" />
          </Card>

          <Card title={`Comments (${t.comments.length})`}>
            <ul className="space-y-4">
              {t.comments.length === 0 && <li className="text-[13px] text-ink-500">No comments yet.</li>}
              {t.comments.map((c) => (
                <li key={c.id} className="flex gap-3">
                  <Avatar user={lk.user(c.userId)} size={28} />
                  <div className="min-w-0 flex-1">
                    <div className="text-[12.5px]">
                      <span className="font-medium text-ink">{lk.userName(c.userId)}</span> <span className="text-ink-400">· {timeAgo(c.createdAt)}</span>
                    </div>
                    <p className="mt-0.5 whitespace-pre-wrap text-[13.5px] text-ink-700">{c.text}</p>
                  </div>
                </li>
              ))}
            </ul>
            {participant && (
              <div className="mt-4 flex gap-3">
                <Avatar user={me} size={28} />
                <div className="flex-1">
                  <Textarea
                    value={comment}
                    onChange={(e) => setComment(e.target.value)}
                    placeholder="Write a comment…"
                    className="min-h-[64px]"
                    onKeyDown={(e) => {
                      if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') void postComment();
                    }}
                    aria-label="Comment"
                  />
                  <div className="mt-2 flex items-center justify-between">
                    <span className="text-[11.5px] text-ink-400">Ctrl + Enter to post</span>
                    <Button size="sm" variant="primary" icon={MessageSquare} onClick={() => void postComment()} disabled={!comment.trim()} loading={posting}>
                      Add comment
                    </Button>
                  </div>
                </div>
              </div>
            )}
          </Card>

          <Card title="Activity history" sub="Every action, with time and the person responsible">
            <ol className="relative">
              {history.map((a, i) => {
                const I = ACTIVITY_ICON[a.type] || Circle;
                return (
                  <li key={a.id} className="relative flex gap-3 pb-4 last:pb-0">
                    {i < history.length - 1 && <span className="absolute bottom-0 left-[13px] top-7 w-px bg-stone-line" />}
                    <span className={cx('relative z-10 flex h-7 w-7 shrink-0 items-center justify-center rounded-full', ACTIVITY_TONE[a.type] || 'bg-stone-soft text-ink-500')}>
                      <I className="h-3.5 w-3.5" />
                    </span>
                    <div className="min-w-0 pt-0.5">
                      <p className="text-[13px] text-ink">
                        <span className="font-medium">{lk.userName(a.userId)}</span> · {a.message}
                      </p>
                      <p className="text-[11.5px] text-ink-400 tabular">{fmtDateTime(a.createdAt)}</p>
                    </div>
                  </li>
                );
              })}
            </ol>
          </Card>
        </div>

        <aside className="space-y-5">
          <Card title="Details">
            <div className="mb-3">
              <div className="mb-1.5 flex items-center justify-between text-[12.5px]">
                <span className="text-ink-500">Progress</span>
                <span className="font-medium tabular">{t.progress}%</span>
              </div>
              <Progress value={t.progress} />
            </div>
            <dl>
              <Row label="Status">
                <StatusBadge status={t.status} ticket={t} />
              </Row>
              <Row label="Assignee">
                <button
                  onClick={() => me.role !== 'employee' && go(paths.employee(t.assigneeId))}
                  className={cx('inline-flex items-center gap-2', me.role !== 'employee' && 'hover:underline')}
                >
                  <Avatar user={lk.user(t.assigneeId)} size={20} />
                  {lk.userName(t.assigneeId)}
                </button>
              </Row>
              <Row label="Assigned by">
                <span className="inline-flex items-center gap-2">
                  <Avatar user={lk.user(t.assignedById)} size={20} />
                  {lk.userName(t.assignedById)}
                </span>
              </Row>
              <Row label="Reviewer">{deptManagers.map((u) => u.name).join(', ') || 'Super Admin'}</Row>
              <Row label="Department">{lk.deptName(t.departmentId)}</Row>
              <Row label="Priority">
                <PriorityBadge p={t.priority} />
              </Row>
              <Row label="Category">{t.category}</Row>
              <Row label="Created">{fmtDateTime(t.createdAt)}</Row>
              <Row label="Start date">{fmtDate(t.startDate)}</Row>
              <Row label="Deadline">
                <span className={cx(late && 'font-medium text-red-700')}>{fmtDate(t.dueDate)}</span>
                {t.status !== 'completed' && (
                  <span className={cx('block text-[12px]', late ? 'text-red-600' : days <= 1 ? 'text-orange-700' : 'text-ink-500')}>
                    {late
                      ? `${Math.abs(days)} day${Math.abs(days) === 1 ? '' : 's'} overdue`
                      : days === 0
                        ? 'Due today'
                        : `${days} day${days === 1 ? '' : 's'} left`}
                  </span>
                )}
              </Row>
              {t.startedAt && <Row label="Started">{fmtDateTime(t.startedAt)}</Row>}
              {t.submittedAt && <Row label="Last submitted">{fmtDateTime(t.submittedAt)}</Row>}
              {t.completedAt && (
                <Row label="Completed">
                  {fmtDateTime(t.completedAt)}
                  <span className="block text-[12px] text-ink-500">Approved by {lk.userName(t.approvedById)}</span>
                </Row>
              )}
              <Row label="Last updated">{timeAgo(t.updatedAt)}</Row>
            </dl>
          </Card>

          {related.length > 0 && (
            <Card title="Related tickets" sub="Same task, assigned to several people — each tracked separately">
              <ul className="space-y-2">
                {related.map((r) => (
                  <li key={r.id}>
                    <button onClick={() => go(paths.ticket(r.id))} className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left hover:bg-ivory-100">
                      <Avatar user={lk.user(r.assigneeId)} size={22} />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[12.5px]">{lk.userName(r.assigneeId)}</span>
                        <span className="block font-mono text-[11px] text-ink-500">{r.ticketNo}</span>
                      </span>
                      <StatusBadge status={r.status} />
                    </button>
                  </li>
                ))}
              </ul>
            </Card>
          )}
        </aside>
      </div>

      <ConfirmDialog
        open={dialog === 'start'}
        onClose={close}
        title="Start this task?"
        confirmLabel="Start task"
        body={
          <>
            Status will change from <b>New</b> to <b>In Progress</b> and the start time will be recorded.
          </>
        }
        onConfirm={() => void run(() => api.post(`/tickets/${t.id}/start`), { title: 'Task started', body: `${t.ticketNo} is now In Progress` })}
      />
      {dialog === 'progress' && <ProgressModal ticket={t} progress={t.progress} open onClose={close} />}
      {dialog === 'submit' && <SubmitModal ticket={t} open onClose={close} />}
      {dialog === 'approve' && <ApproveModal ticket={t} open onClose={close} />}
      {dialog === 'reject' && <RejectModal ticket={t} open onClose={close} />}
      {dialog === 'upload' && <UploadModal ticket={t} open onClose={close} />}
      {dialog === 'edit' && <EditTicketModal ticket={t} open onClose={close} />}
    </div>
  );
}
