import { useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, CheckCircle2, FileText, Info, Plus, Save, Send, Trash2 } from 'lucide-react';
import {
  addDays,
  assignableUsers,
  flattenZod,
  formatTicketNo,
  PRIORITIES,
  scopeDeptIds,
  taskFormSchema,
  todayYMD,
  toYMD,
  type Draft,
  type Priority,
  type TaskForm,
  type Ticket,
} from '@vfi/shared';
import { api, formData } from '@/api/client';
import { qk, useDepartments, useDrafts, useLookup, useSettings, useUsers } from '@/api/hooks';
import { useMe } from '@/auth/AuthContext';
import { Avatar, Button, Card, Field, FileDrop, Input, PageHeader, PeoplePicker, PriorityBadge, Select, Spinner, Textarea } from '@/components/ui';
import { useRun, useToast } from '@/components/ui/toast';
import { cx, timeAgo } from '@/lib/format';
import { paths, useGo } from '@/lib/nav';

const emptyForm = (departmentId: string, targetDays: number): TaskForm => ({
  title: '',
  description: '',
  departmentId,
  assigneeIds: [],
  priority: 'medium',
  startDate: todayYMD(),
  dueDate: toYMD(addDays(new Date(), targetDays)),
  category: '',
  instructions: '',
});

export default function CreateTask() {
  const [params] = useSearchParams();
  const draftId = params.get('draft') ?? undefined;
  // Wait for drafts to load before opening a saved draft.
  const draftsQ = useQuery({
    queryKey: qk.drafts,
    queryFn: () => api.get<{ drafts: Draft[] }>('/drafts').then((r) => r.drafts),
    enabled: !!draftId,
  });
  if (draftId && draftsQ.isLoading) return <Spinner />;
  const draft = draftId ? draftsQ.data?.find((d) => d.id === draftId) : undefined;
  return <CreateTaskForm key={draft?.id ?? 'new'} draft={draft} presetAssignee={params.get('assignee') ?? undefined} />;
}

function CreateTaskForm({ draft, presetAssignee }: { draft?: Draft; presetAssignee?: string }) {
  const me = useMe();
  const go = useGo();
  const lk = useLookup();
  const run = useRun();
  const toast = useToast();
  const users = useUsers();
  const departments = useDepartments();
  const settings = useSettings();
  const drafts = useDrafts();
  const [, setParams] = useSearchParams();

  const myDepts = useMemo(() => {
    const ids = scopeDeptIds(me, departments.map((d) => d.id));
    return departments.filter((d) => ids.includes(d.id));
  }, [me, departments]);
  const targetDays = (p: Priority) => settings.priorities.find((x) => x.key === p)?.targetDays ?? 7;
  const defaultDept = myDepts.length === 1 ? myDepts[0].id : '';

  const [form, setForm] = useState<TaskForm>(() => (draft?.form ? { ...emptyForm('', 7), ...draft.form } : emptyForm(defaultDept, targetDays('medium'))));
  const [files, setFiles] = useState<File[]>([]);
  const [draftId, setDraftId] = useState<string | undefined>(draft?.id);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [dueTouched, setDueTouched] = useState(!!draft);
  const [allDepts, setAllDepts] = useState(false);
  const [created, setCreated] = useState<Ticket[] | null>(null);
  const [busy, setBusy] = useState(false);

  const assignable = useMemo(() => assignableUsers(me, users), [me, users]);
  const pickable = allDepts || !form.departmentId ? assignable : assignable.filter((u) => u.departmentId === form.departmentId);

  // Fill defaults once reference data arrives (department for single-dept managers, preset assignee).
  const initialised = useRef(false);
  useEffect(() => {
    if (initialised.current || draft || !departments.length || !users.length) return;
    initialised.current = true;
    const preset = presetAssignee ? assignable.find((u) => u.id === presetAssignee) : undefined;
    setForm((f) => ({
      ...f,
      departmentId: preset?.departmentId ?? (f.departmentId || defaultDept),
      assigneeIds: preset ? [preset.id] : f.assigneeIds,
    }));
  }, [draft, departments.length, users.length, presetAssignee, assignable, defaultDept]);

  const set = <K extends keyof TaskForm>(k: K, v: TaskForm[K]) => {
    setForm((f) => ({ ...f, [k]: v }));
    if (errors[k]) setErrors(({ [k]: _drop, ...rest }) => rest);
  };

  const setPriority = (p: Priority) => {
    set('priority', p);
    if (!dueTouched) {
      const start = form.startDate ? new Date(`${form.startDate}T00:00:00`) : new Date();
      set('dueDate', toYMD(addDays(start, targetDays(p))));
    }
  };

  const setDept = (id: string) => {
    setForm((f) => ({
      ...f,
      departmentId: id,
      assigneeIds: allDepts ? f.assigneeIds : f.assigneeIds.filter((a) => assignable.find((u) => u.id === a)?.departmentId === id),
    }));
    setErrors(({ departmentId: _d, ...rest }) => rest);
  };

  const preview = useMemo(() => {
    const year = new Date().getFullYear();
    const n = Math.max(1, form.assigneeIds.length);
    return Array.from({ length: n }, (_, i) => formatTicketNo(settings.ticketPrefix, year, settings.nextSeq + i, settings.ticketPadding));
  }, [form.assigneeIds.length, settings]);

  const publish = async () => {
    if (busy) return;
    const parsed = taskFormSchema.safeParse(form);
    if (!parsed.success) {
      setErrors(flattenZod(parsed.error).details);
      document.getElementById('main-scroll')?.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    setErrors({});
    setBusy(true);
    const res = await run(
      () => api.post<{ tickets: Ticket[] }>('/tickets', formData({ form, draftId }, files)),
      undefined,
      [['tickets'], ['activity'], ['drafts'], ['settings']],
    );
    setBusy(false);
    if (res?.tickets?.length) {
      const t = res.tickets;
      toast({
        kind: 'success',
        title: t.length > 1 ? `${t.length} tickets created` : 'Ticket created',
        body: `${t[0].ticketNo}${t.length > 1 ? ` – ${t[t.length - 1].ticketNo}` : ''} · assignee notified`,
      });
      setCreated(t);
    }
  };

  const saveDraft = async () => {
    if (!form.title.trim()) {
      setErrors((e) => ({ ...e, title: 'Add a title before saving a draft' }));
      toast({ kind: 'error', title: 'Action not completed', body: 'Add a title before saving a draft' });
      return;
    }
    const res = await run(
      () => api.post<{ draft: Draft }>('/drafts', { form, id: draftId }),
      { title: 'Draft saved', body: 'No ticket number is used until you publish. Attachments are not saved with drafts.' },
      [['drafts']],
    );
    if (res?.draft) setDraftId(res.draft.id);
  };

  const deleteDraft = async (id: string) => {
    await run(() => api.del(`/drafts/${id}`), { title: 'Draft deleted' }, [['drafts']]);
    if (id === draftId) setDraftId(undefined);
  };

  const createAnother = () => {
    setCreated(null);
    setForm(emptyForm(defaultDept, targetDays('medium')));
    setFiles([]);
    setDraftId(undefined);
    setDueTouched(false);
    setErrors({});
    setParams({}, { replace: true });
    go(paths.create);
  };

  if (created) {
    return (
      <div className="mx-auto max-w-2xl animate-rise">
        <Card>
          <div className="py-4 text-center">
            <div className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-full bg-emerald-50">
              <CheckCircle2 className="h-6 w-6 text-emerald-700" />
            </div>
            <h2 className="text-[18px] font-semibold">{created.length > 1 ? `${created.length} tickets created` : 'Ticket created'}</h2>
            <p className="mt-1 text-[13.5px] text-ink-500">Each assignee has been notified in-app and the task is in their My Tasks list.</p>
          </div>
          <ul className="mt-3 divide-y divide-stone-line rounded-lg border border-stone-line">
            {created.map((t) => (
              <li key={t.id} className="flex items-center gap-3 px-4 py-3">
                <span className="font-mono text-[13px] font-medium">{t.ticketNo}</span>
                <span className="inline-flex min-w-0 flex-1 items-center gap-2 text-[13px] text-ink-700">
                  <Avatar user={lk.user(t.assigneeId)} size={22} />
                  <span className="truncate">{lk.userName(t.assigneeId)}</span>
                </span>
                <Button size="sm" onClick={() => go(paths.ticket(t.id))}>
                  View <ArrowRight className="h-3.5 w-3.5" />
                </Button>
              </li>
            ))}
          </ul>
          <div className="mt-5 flex justify-center gap-2">
            <Button onClick={() => go(paths.tickets)}>Go to tickets</Button>
            <Button variant="primary" icon={Plus} onClick={createAnother}>
              Create another task
            </Button>
          </div>
        </Card>
      </div>
    );
  }

  const errorCount = Object.values(errors).filter(Boolean).length;

  return (
    <div className="animate-fade">
      <PageHeader title="Create Task" sub="Each assignee gets their own ticket number, notification and history." />
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="space-y-5">
          {errorCount > 0 && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-[13px] text-red-800">Please fix {errorCount} field(s) before publishing.</div>
          )}
          <Card title="Task details">
            <div className="grid gap-4">
              <Field label="Task title" required error={errors.title}>
                <Input
                  value={form.title}
                  onChange={(e) => set('title', e.target.value)}
                  placeholder="e.g. Prepare monthly sales report – December"
                  invalid={!!errors.title}
                  maxLength={140}
                />
              </Field>
              <Field label="Detailed description" required error={errors.description}>
                <Textarea
                  value={form.description}
                  onChange={(e) => set('description', e.target.value)}
                  placeholder="What needs to be done, the expected output and any context."
                  invalid={!!errors.description}
                  className="min-h-[120px]"
                />
              </Field>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Department" required error={errors.departmentId}>
                  <Select value={form.departmentId} onChange={(e) => setDept(e.target.value)} invalid={!!errors.departmentId}>
                    <option value="">Select department</option>
                    {myDepts.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.name}
                      </option>
                    ))}
                  </Select>
                </Field>
                <Field label="Task category" required error={errors.category}>
                  <Select value={form.category} onChange={(e) => set('category', e.target.value)} invalid={!!errors.category}>
                    <option value="">Select category</option>
                    {settings.categories.map((c) => (
                      <option key={c}>{c}</option>
                    ))}
                  </Select>
                </Field>
              </div>
              <Field
                label="Assigned employee(s)"
                required
                error={errors.assigneeIds}
                hint={
                  form.assigneeIds.length > 1
                    ? `${form.assigneeIds.length} individual tickets will be created`
                    : 'Pick one or more. Each person gets an individually trackable ticket.'
                }
              >
                <PeoplePicker
                  users={pickable}
                  value={form.assigneeIds}
                  onChange={(ids) => set('assigneeIds', ids)}
                  multi
                  invalid={!!errors.assigneeIds}
                  subtitle={(u) => `${u.designation} · ${lk.deptName(u.departmentId)}`}
                  placeholder={form.departmentId || allDepts ? 'Search by name or employee ID…' : 'Select a department first, or search all'}
                />
              </Field>
              {myDepts.length > 1 && (
                <label className="-mt-2 inline-flex items-center gap-2 text-[12.5px] text-ink-700">
                  <input type="checkbox" checked={allDepts} onChange={(e) => setAllDepts(e.target.checked)} className="accent-[#2F56A6]" />
                  Show employees from all my departments
                </label>
              )}
              <Field label="Assigned by">
                <div className="flex h-9 items-center gap-2 rounded-md border border-stone-line bg-ivory-100 px-3 text-[13.5px] text-ink-700">
                  <Avatar user={me} size={20} />
                  {me.name} <span className="text-ink-400">· set automatically</span>
                </div>
              </Field>
            </div>
          </Card>

          <Card title="Priority & schedule">
            <div className="grid gap-4">
              <Field label="Priority" required>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  {PRIORITIES.map((p) => (
                    <button
                      key={p}
                      type="button"
                      onClick={() => setPriority(p)}
                      className={cx(
                        'rounded-md border px-3 py-2 text-left transition',
                        form.priority === p ? 'border-accent bg-accent-50/40 ring-2 ring-accent/15' : 'border-stone-line hover:border-ink-300',
                      )}
                    >
                      <PriorityBadge p={p} />
                      <span className="mt-1 block text-[11.5px] text-ink-500">
                        Target {targetDays(p)} day{targetDays(p) === 1 ? '' : 's'}
                      </span>
                    </button>
                  ))}
                </div>
              </Field>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Start date" required error={errors.startDate}>
                  <Input type="date" value={form.startDate} onChange={(e) => set('startDate', e.target.value)} invalid={!!errors.startDate} />
                </Field>
                <Field label="Due date" required error={errors.dueDate} hint={dueTouched ? undefined : 'Suggested from priority — change if needed'}>
                  <Input
                    type="date"
                    value={form.dueDate}
                    min={form.startDate}
                    onChange={(e) => {
                      setDueTouched(true);
                      set('dueDate', e.target.value);
                    }}
                    invalid={!!errors.dueDate}
                  />
                </Field>
              </div>
            </div>
          </Card>

          <Card title="Attachments & instructions">
            <div className="grid gap-4">
              <Field label="Attachments" hint="Briefs, templates or reference files. Up to 10 files, 25 MB each. Attachments are not saved with drafts.">
                <FileDrop files={files} onChange={setFiles} />
              </Field>
              <Field label="Additional instructions">
                <Textarea value={form.instructions} onChange={(e) => set('instructions', e.target.value)} placeholder="Format, approvals needed, who to contact…" />
              </Field>
            </div>
          </Card>

          <div className="sticky bottom-0 -mx-4 flex flex-wrap items-center justify-end gap-2 border-t border-stone-line bg-white/95 px-4 py-3 shadow-card backdrop-blur md:mx-0 md:rounded-lg md:border">
            <span className="mr-auto hidden text-[12.5px] text-ink-500 sm:block">{draftId ? 'Editing a saved draft' : 'Not saved yet'}</span>
            <Button onClick={() => go(paths.tickets)}>Cancel</Button>
            <Button icon={Save} onClick={saveDraft}>
              Save draft
            </Button>
            <Button variant="primary" icon={Send} onClick={publish} loading={busy}>
              Create task
            </Button>
          </div>
        </div>

        <aside className="space-y-5">
          <Card title="Ticket number">
            <div className="space-y-1">
              {preview.map((n) => (
                <div key={n} className="font-mono text-[15px] font-semibold tracking-tight">
                  {n}
                </div>
              ))}
            </div>
            <p className="mt-2 flex gap-1.5 text-[12px] text-ink-500">
              <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              Next in sequence. Numbers are assigned when you publish and are never reused.
            </p>
          </Card>
          <Card title="What happens next">
            <ol className="space-y-2.5 text-[13px] text-ink-700">
              {['Unique ticket generated per assignee', 'Assignee notified in-app', 'Task appears in their My Tasks', 'Dashboards and reports update'].map((s, i) => (
                <li key={i} className="flex gap-2.5">
                  <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-stone-soft text-[11px] font-medium">{i + 1}</span>
                  {s}
                </li>
              ))}
            </ol>
          </Card>
          <Card title={`My drafts (${drafts.length})`} pad={false}>
            {drafts.length === 0 ? (
              <p className="px-4 py-4 text-[13px] text-ink-500">Saved drafts appear here.</p>
            ) : (
              <ul className="divide-y divide-stone-line">
                {drafts.map((d) => (
                  <li key={d.id} className={cx('flex items-center gap-2 px-4 py-2.5', d.id === draftId && 'bg-accent-50/50')}>
                    <FileText className="h-4 w-4 shrink-0 text-ink-400" />
                    <button className="min-w-0 flex-1 text-left" onClick={() => go(paths.createFromDraft(d.id))}>
                      <span className="block truncate text-[13px]">{d.form.title}</span>
                      <span className="block text-[11.5px] text-ink-500">Saved {timeAgo(d.savedAt)}</span>
                    </button>
                    <button onClick={() => void deleteDraft(d.id)} className="p-1 text-ink-400 hover:text-red-600" aria-label="Delete draft">
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </aside>
      </div>
    </div>
  );
}
