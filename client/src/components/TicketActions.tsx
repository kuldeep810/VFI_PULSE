// Ticket action modals and the submission review drawer — ported from the prototype.
import { useState } from 'react';
import { CheckCheck, CheckCircle2, ExternalLink, X, XCircle } from 'lucide-react';
import { PRIORITIES, type Attachment, type Priority, type Ticket } from '@vfi/shared';
import { api, formData } from '@/api/client';
import { useLookup, useSettings, useTicket } from '@/api/hooks';
import { cx, fmtDate, fmtDateTime, timeAgo } from '@/lib/format';
import { paths, useGo } from '@/lib/nav';
import { PRIORITY_UI } from '@/lib/ui-meta';
import { Avatar, Button, Field, FileDrop, FileList, Input, Modal, PriorityBadge, Select, Spinner, StatusBadge, Textarea } from './ui';
import { useRun } from './ui/toast';

export type TicketLite = Pick<Ticket, 'id' | 'ticketNo' | 'title' | 'status'>;

interface ModalProps {
  ticket: TicketLite;
  open: boolean;
  onClose: () => void;
  /** Called after the action succeeded (in addition to onClose). */
  onDone?: () => void;
}

// ---------------------------------------------------------------- Update progress
export function ProgressModal({ ticket, open, onClose, progress }: ModalProps & { progress: number }) {
  const run = useRun();
  const [value, setValue] = useState(progress);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const save = async () => {
    setBusy(true);
    const ok = await run(() => api.post(`/tickets/${ticket.id}/progress`, { progress: value, note }), {
      title: 'Progress updated',
      body: `${ticket.ticketNo} · ${value}%`,
    });
    setBusy(false);
    if (ok) {
      setNote('');
      onClose();
    }
  };
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Update progress"
      sub={`${ticket.ticketNo} · ${ticket.title}`}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" onClick={save} loading={busy}>
            Save progress
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <div>
          <div className="mb-2 flex items-baseline justify-between">
            <span className="text-[12.5px] font-medium text-ink-700">Completion</span>
            <span className="text-[22px] font-semibold tabular">{value}%</span>
          </div>
          <input
            type="range"
            min={0}
            max={100}
            step={5}
            value={value}
            onChange={(e) => setValue(Number(e.target.value))}
            className="w-full accent-[#2F56A6]"
            aria-label="Progress percentage"
          />
          <div className="mt-2 flex gap-1.5">
            {[25, 50, 75, 90].map((v) => (
              <button key={v} onClick={() => setValue(v)} className="rounded border border-stone-line px-2 py-0.5 text-[12px] hover:bg-ivory-100">
                {v}%
              </button>
            ))}
          </div>
          <p className="mt-2 text-[12px] text-ink-500">Reaching 100% does not complete the ticket — use Mark as Done to submit it for approval.</p>
        </div>
        <Field label="Progress note" hint="Optional. Shown in comments and the activity history.">
          <Textarea value={note} onChange={(e) => setNote(e.target.value)} placeholder="What changed since the last update?" />
        </Field>
      </div>
    </Modal>
  );
}

// ---------------------------------------------------------------- Mark as done / resubmit
export function SubmitModal({ ticket, open, onClose, onDone }: ModalProps) {
  const run = useRun();
  const [note, setNote] = useState('');
  const [files, setFiles] = useState<File[]>([]);
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const resubmit = ticket.status === 'revision_required';
  const submit = async () => {
    if (busy) return;
    if (!note.trim()) return setError('A completion note is required');
    if (!confirmed) return setError('Please confirm the work is complete');
    setBusy(true);
    const ok = await run(() => api.post(`/tickets/${ticket.id}/submit`, formData({ note }, files)), {
      title: resubmit ? 'Resubmitted for approval' : 'Submitted for approval',
      body: `${ticket.ticketNo} is now Awaiting Approval`,
    });
    setBusy(false);
    if (ok) {
      setNote('');
      setFiles([]);
      setConfirmed(false);
      setError('');
      onClose();
      onDone?.();
    }
  };
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={resubmit ? 'Resubmit work' : 'Mark as done'}
      sub={`${ticket.ticketNo} · ${ticket.title}`}
      width="max-w-xl"
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" icon={CheckCheck} onClick={submit} loading={busy}>
            {resubmit ? 'Resubmit for approval' : 'Submit for approval'}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <Field label="Completion note" required error={error && !note.trim() ? error : undefined}>
          <Textarea
            value={note}
            onChange={(e) => {
              setNote(e.target.value);
              setError('');
            }}
            placeholder={resubmit ? 'Explain how the revision points were addressed…' : 'Summarise what was delivered…'}
            invalid={!!error && !note.trim()}
          />
        </Field>
        <Field label="Supporting files" hint="Deliverables, screenshots or evidence (optional, up to 25 MB each).">
          <FileDrop files={files} onChange={setFiles} compact />
        </Field>
        <label className="flex items-start gap-2.5 rounded-md border border-stone-line bg-ivory-50 px-3 py-2.5 text-[13px]">
          <input
            type="checkbox"
            checked={confirmed}
            onChange={(e) => {
              setConfirmed(e.target.checked);
              setError('');
            }}
            className="mt-0.5 accent-[#2F56A6]"
          />
          <span>I confirm this task is complete and ready for my manager's review. I won't be able to edit the submission while it is awaiting approval.</span>
        </label>
        {error && note.trim() && <p className="text-[12.5px] text-red-600">{error}</p>}
      </div>
    </Modal>
  );
}

// ---------------------------------------------------------------- Approve
export function ApproveModal({ ticket, open, onClose, onDone }: ModalProps) {
  const run = useRun();
  const [remarks, setRemarks] = useState('');
  const [busy, setBusy] = useState(false);
  const approve = async () => {
    setBusy(true);
    const ok = await run(() => api.post(`/tickets/${ticket.id}/approve`, { remarks }), {
      title: 'Ticket approved',
      body: `${ticket.ticketNo} marked Completed`,
    });
    setBusy(false);
    if (ok) {
      setRemarks('');
      onClose();
      onDone?.();
    }
  };
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Approve submission"
      sub={`${ticket.ticketNo} · ${ticket.title}`}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="success" icon={CheckCircle2} onClick={approve} loading={busy}>
            Approve &amp; complete
          </Button>
        </>
      }
    >
      <Field label="Approval remarks" hint="Optional. Shared with the employee.">
        <Textarea value={remarks} onChange={(e) => setRemarks(e.target.value)} placeholder="e.g. Well done — approved." />
      </Field>
    </Modal>
  );
}

// ---------------------------------------------------------------- Reject
export function RejectModal({ ticket, open, onClose, onDone }: ModalProps) {
  const run = useRun();
  const [reason, setReason] = useState('');
  const [instructions, setInstructions] = useState('');
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const short = reason.trim().length < 5;
  const reject = async () => {
    setTried(true);
    if (short) return;
    setBusy(true);
    const ok = await run(() => api.post(`/tickets/${ticket.id}/reject`, { reason, instructions }), {
      title: 'Returned for revision',
      body: `${ticket.ticketNo} sent back to the employee`,
    });
    setBusy(false);
    if (ok) {
      setReason('');
      setInstructions('');
      setTried(false);
      onClose();
      onDone?.();
    }
  };
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Reject submission"
      sub={`${ticket.ticketNo} · ${ticket.title}`}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="danger" icon={XCircle} onClick={reject} loading={busy}>
            Reject &amp; request revision
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <Field label="Reason for rejection" required error={tried && short ? 'A reason is required (at least 5 characters)' : undefined}>
          <Textarea value={reason} onChange={(e) => setReason(e.target.value)} invalid={tried && short} placeholder="What is wrong or missing?" />
        </Field>
        <Field label="Revision instructions" hint="Optional. Tell the employee exactly what to change.">
          <Textarea value={instructions} onChange={(e) => setInstructions(e.target.value)} placeholder="e.g. Re-pull the West zone data and resubmit." />
        </Field>
        <p className="text-[12px] text-ink-500">The current submission is kept in the ticket history. Status changes to Revision Required.</p>
      </div>
    </Modal>
  );
}

// ---------------------------------------------------------------- Upload files
export function UploadModal({ ticket, open, onClose }: ModalProps) {
  const run = useRun();
  const [files, setFiles] = useState<File[]>([]);
  const [busy, setBusy] = useState(false);
  const upload = async () => {
    setBusy(true);
    const n = files.length;
    const ok = await run(() => api.post(`/tickets/${ticket.id}/attachments`, formData({}, files)), {
      title: 'Files uploaded',
      body: `${n} file(s) added to ${ticket.ticketNo}`,
    });
    setBusy(false);
    if (ok) {
      setFiles([]);
      onClose();
    }
  };
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Upload files"
      sub={`${ticket.ticketNo} · ${ticket.title}`}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" onClick={upload} disabled={!files.length} loading={busy}>
            Upload {files.length ? `(${files.length})` : ''}
          </Button>
        </>
      }
    >
      <FileDrop files={files} onChange={setFiles} />
      <p className="mt-3 text-[12px] text-ink-500">Up to 10 files at a time, 25 MB each. Files are stored securely and available to everyone on this ticket.</p>
    </Modal>
  );
}

// ---------------------------------------------------------------- Edit ticket
export function EditTicketModal({ ticket, open, onClose }: { ticket: Ticket; open: boolean; onClose: () => void }) {
  const run = useRun();
  const settings = useSettings();
  const [busy, setBusy] = useState(false);
  const [f, setF] = useState({
    title: ticket.title,
    description: ticket.description,
    instructions: ticket.instructions ?? '',
    priority: ticket.priority,
    category: ticket.category,
    startDate: ticket.startDate,
    dueDate: ticket.dueDate,
  });
  const categories = settings.categories.includes(ticket.category) ? settings.categories : [ticket.category, ...settings.categories];
  const save = async () => {
    setBusy(true);
    const ok = await run(() => api.patch(`/tickets/${ticket.id}`, f), { title: 'Ticket updated', body: ticket.ticketNo });
    setBusy(false);
    if (ok) onClose();
  };
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Edit ticket"
      sub={ticket.ticketNo}
      width="max-w-xl"
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" onClick={save} loading={busy}>
            Save changes
          </Button>
        </>
      }
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Title" required className="sm:col-span-2">
          <Input value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} />
        </Field>
        <Field label="Description" className="sm:col-span-2">
          <Textarea value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} />
        </Field>
        <Field label="Additional instructions" className="sm:col-span-2">
          <Textarea value={f.instructions} onChange={(e) => setF({ ...f, instructions: e.target.value })} />
        </Field>
        <Field label="Priority">
          <Select value={f.priority} onChange={(e) => setF({ ...f, priority: e.target.value as Priority })}>
            {PRIORITIES.map((p) => (
              <option key={p} value={p}>
                {PRIORITY_UI[p].label}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Category">
          <Select value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })}>
            {categories.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </Select>
        </Field>
        <Field label="Start date">
          <Input type="date" value={f.startDate} onChange={(e) => setF({ ...f, startDate: e.target.value })} />
        </Field>
        <Field label="Due date">
          <Input type="date" value={f.dueDate} min={f.startDate} onChange={(e) => setF({ ...f, dueDate: e.target.value })} />
        </Field>
      </div>
    </Modal>
  );
}

// ---------------------------------------------------------------- Review drawer
/** Slide-over review of the latest submission (prototype `nte`). Fetches the full ticket. */
export function ReviewModal({ ticketId, onClose }: { ticketId: string | null; onClose: () => void }) {
  const q = useTicket(ticketId ?? undefined);
  const lk = useLookup();
  const go = useGo();
  const [action, setAction] = useState<'approve' | 'reject' | null>(null);
  if (!ticketId) return null;
  const t = q.data;
  const last = t?.submissions[t.submissions.length - 1];
  const previous = t ? t.submissions.slice(0, -1).filter((s) => s.decision === 'rejected') : [];
  const deliverables: Attachment[] = t ? [...(last?.attachments ?? []), ...t.attachments.filter((a) => a.context === 'general')] : [];
  return (
    <div className="fixed inset-0 z-50 flex justify-end" role="dialog" aria-modal="true" aria-label={`Review ${t?.ticketNo ?? 'ticket'}`}>
      <div className="absolute inset-0 animate-fade bg-ink/25" onClick={onClose} />
      <div className="relative flex h-full w-full max-w-[640px] animate-fade flex-col bg-white shadow-pop">
        {!t ? (
          <div className="flex flex-1 flex-col">
            <div className="flex justify-end p-4">
              <button onClick={onClose} className="p-1 text-ink-400 hover:text-ink" aria-label="Close">
                <X className="h-4 w-4" />
              </button>
            </div>
            {q.isError ? <p className="px-5 text-[13px] text-red-700">{(q.error as Error).message}</p> : <Spinner />}
          </div>
        ) : (
          <>
            <header className="flex items-start justify-between gap-3 border-b border-stone-line px-5 py-4">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-[12px] text-ink-500">{t.ticketNo}</span>
                  <PriorityBadge p={t.priority} />
                  <StatusBadge status={t.status} ticket={t} />
                </div>
                <h2 className="mt-1 text-[16px] font-semibold leading-snug">{t.title}</h2>
                <p className="text-[12.5px] text-ink-500">
                  {lk.userName(t.assigneeId)} · {lk.deptName(t.departmentId)} · round {last?.round}
                </p>
              </div>
              <button onClick={onClose} className="p-1 text-ink-400 hover:text-ink" aria-label="Close">
                <X className="h-4 w-4" />
              </button>
            </header>
            <div className="scroll-thin flex-1 space-y-5 overflow-y-auto px-5 py-4">
              <section>
                <h3 className="mb-1 text-[12px] font-medium text-ink-500">Original task description</h3>
                <p className="whitespace-pre-wrap text-[13.5px] text-ink-700">{t.description}</p>
              </section>
              <section className="rounded-lg border border-indigo-200 bg-indigo-50/50 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-[13px] font-semibold text-indigo-950">Employee's completion note</h3>
                  <span className="text-[12px] text-indigo-900/70 tabular">Submitted {fmtDateTime(last?.submittedAt)}</span>
                </div>
                <p className="mt-1.5 whitespace-pre-wrap text-[13.5px]">{last?.note}</p>
              </section>
              <section>
                <h3 className="mb-2 text-[12px] font-medium text-ink-500">Uploaded deliverables</h3>
                <FileList ticketId={t.id} files={deliverables} empty="No deliverables uploaded" />
              </section>
              {previous.length > 0 && (
                <section>
                  <h3 className="mb-2 text-[12px] font-medium text-ink-500">Previous reviews</h3>
                  <ul className="space-y-2">
                    {previous.map((s) => (
                      <li key={s.id} className="rounded-md bg-red-50 px-3 py-2 text-[13px] text-red-950">
                        Round {s.round} rejected by {lk.userName(s.decidedBy)} · {fmtDate(s.decidedAt)} — {s.remarks}
                      </li>
                    ))}
                  </ul>
                </section>
              )}
              <section>
                <h3 className="mb-2 text-[12px] font-medium text-ink-500">Comments ({t.comments.length})</h3>
                {t.comments.length === 0 ? (
                  <p className="text-[13px] text-ink-500">No comments</p>
                ) : (
                  <ul className="space-y-2.5">
                    {t.comments.slice(-4).map((c) => (
                      <li key={c.id} className="flex gap-2.5">
                        <Avatar user={lk.user(c.userId)} size={22} />
                        <div>
                          <div className="text-[12px] text-ink-500">
                            {lk.userName(c.userId)} · {timeAgo(c.createdAt)}
                          </div>
                          <p className="text-[13px]">{c.text}</p>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
              <section>
                <h3 className="mb-2 text-[12px] font-medium text-ink-500">Activity history</h3>
                <ul className="space-y-1.5">
                  {[...t.activity]
                    .reverse()
                    .slice(0, 8)
                    .map((a) => (
                      <li key={a.id} className="flex gap-2 text-[12.5px]">
                        <span className="w-[120px] shrink-0 text-ink-400 tabular">{fmtDateTime(a.createdAt)}</span>
                        <span className="text-ink-700">
                          <b className="font-medium">{lk.userName(a.userId)}</b> · {a.message}
                        </span>
                      </li>
                    ))}
                </ul>
              </section>
            </div>
            <footer className="flex flex-wrap items-center gap-2 border-t border-stone-line bg-ivory-50 px-5 py-3">
              <Button variant="ghost" icon={ExternalLink} onClick={() => go(paths.ticket(t.id))}>
                Open full ticket
              </Button>
              <span className="flex-1" />
              {t.status === 'awaiting_approval' ? (
                <>
                  <Button variant="danger" icon={XCircle} onClick={() => setAction('reject')}>
                    Reject
                  </Button>
                  <Button variant="success" icon={CheckCircle2} onClick={() => setAction('approve')}>
                    Approve
                  </Button>
                </>
              ) : (
                <span className={cx('text-[12.5px] text-ink-500')}>This submission has already been reviewed.</span>
              )}
            </footer>
            {action === 'approve' && <ApproveModal ticket={t} open onClose={() => setAction(null)} onDone={onClose} />}
            {action === 'reject' && <RejectModal ticket={t} open onClose={() => setAction(null)} onDone={onClose} />}
          </>
        )}
      </div>
    </div>
  );
}
