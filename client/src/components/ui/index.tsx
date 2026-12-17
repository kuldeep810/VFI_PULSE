// Design-system components — markup and classes ported from the prototype.
import {
  forwardRef,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type ComponentType,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
} from 'react';
import {
  AlertTriangle,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  FileText,
  Inbox,
  Paperclip,
  Search,
  Upload,
  X,
  type LucideProps,
} from 'lucide-react';
import {
  ALLOWED_FILE_EXTENSIONS,
  daysUntilDue,
  isOverdue,
  MAX_FILE_BYTES,
  type Attachment,
  type Priority,
  type Ticket,
  type TicketStatus,
  type User,
} from '@vfi/shared';
import { fileUrl } from '@/api/client';
import { cx, fmtBytes, fmtDate, initials } from '@/lib/format';
import { PRIORITY_UI, STATUS_UI } from '@/lib/ui-meta';
import { useToast } from './toast';

type Icon = ComponentType<LucideProps>;

// ---------------------------------------------------------------- Button
const BTN = {
  primary: 'bg-accent text-white hover:bg-accent-600 shadow-sm',
  secondary: 'bg-white text-ink ring-1 ring-inset ring-stone-line hover:bg-ivory-100',
  ghost: 'text-ink-700 hover:bg-stone-soft',
  danger: 'bg-white text-red-700 ring-1 ring-inset ring-red-200 hover:bg-red-50',
  success: 'bg-emerald-700 text-white hover:bg-emerald-800 shadow-sm',
};

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: keyof typeof BTN;
  size?: 'sm' | 'md';
  icon?: Icon;
  loading?: boolean;
}

export function Button({ variant = 'secondary', size = 'md', icon: I, className, children, loading, disabled, ...rest }: ButtonProps) {
  return (
    <button
      type="button"
      {...rest}
      disabled={disabled || loading}
      className={cx(
        'inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-md font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/40 disabled:cursor-not-allowed disabled:opacity-50',
        size === 'sm' ? 'h-8 px-2.5 text-[13px]' : 'h-9 px-3.5 text-[13.5px]',
        BTN[variant],
        className,
      )}
    >
      {loading ? (
        <span className={cx('animate-spin rounded-full border-2 border-current border-t-transparent', size === 'sm' ? 'h-3.5 w-3.5' : 'h-4 w-4')} />
      ) : (
        I && <I className={size === 'sm' ? 'h-3.5 w-3.5' : 'h-4 w-4'} strokeWidth={2} />
      )}
      {children}
    </button>
  );
}

// ---------------------------------------------------------------- Badges
export function StatusBadge({ status, ticket }: { status: TicketStatus; ticket?: Pick<Ticket, 'status' | 'dueDate'> }) {
  const m = STATUS_UI[status];
  const late = ticket && isOverdue(ticket);
  return (
    <span className="inline-flex flex-wrap items-center gap-1.5">
      <span className={cx('inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2 py-0.5 text-[12px] font-medium ring-1 ring-inset', m.badge)}>
        <span className={cx('h-1.5 w-1.5 rounded-full', m.dot)} />
        {m.label}
      </span>
      {late && <span className={cx('inline-flex items-center rounded-full px-2 py-0.5 text-[12px] font-medium ring-1 ring-inset', STATUS_UI.overdue.badge)}>Overdue</span>}
    </span>
  );
}

export function PriorityBadge({ p }: { p: Priority }) {
  const m = PRIORITY_UI[p];
  return (
    <span className={cx('inline-flex items-center gap-1 whitespace-nowrap rounded px-1.5 py-0.5 text-[12px] font-medium ring-1 ring-inset', m.cls)}>
      <span className="flex h-2.5 items-end gap-[2px]">
        {[0, 1, 2, 3].map((i) => (
          <span key={i} className={cx('w-[3px] rounded-sm', i <= m.rank ? m.bar : 'bg-ink-300/40')} style={{ height: `${4 + i * 2}px` }} />
        ))}
      </span>
      {m.label}
    </span>
  );
}

export function Avatar({ user, size = 28 }: { user?: Pick<User, 'name' | 'avatarColor'> | null; size?: number }) {
  if (!user) return <span className="inline-block rounded-full bg-stone-soft" style={{ width: size, height: size }} />;
  return (
    <span
      title={user.name}
      className="inline-flex shrink-0 select-none items-center justify-center rounded-full font-semibold text-white"
      style={{ width: size, height: size, background: user.avatarColor, fontSize: Math.max(10, size * 0.38) }}
    >
      {initials(user.name)}
    </span>
  );
}

export function Progress({ value, className }: { value: number; className?: string }) {
  return (
    <div className={cx('h-1.5 w-full overflow-hidden rounded-full bg-stone-soft', className)}>
      <div className={cx('h-full rounded-full transition-all', value >= 100 ? 'bg-emerald-600' : 'bg-accent')} style={{ width: `${Math.max(0, Math.min(100, value))}%` }} />
    </div>
  );
}

/** "3d overdue" / "Due today" / "Tomorrow" / date (prototype `px`). */
export function DueLabel({ t }: { t: Pick<Ticket, 'status' | 'dueDate'> }) {
  const d = daysUntilDue(t);
  const late = isOverdue(t);
  return (
    <span className={cx('whitespace-nowrap text-[12px] tabular', late ? 'font-medium text-red-700' : d <= 1 ? 'text-orange-700' : 'text-ink-500')}>
      {late ? `${Math.abs(d)}d overdue` : d === 0 ? 'Due today' : d === 1 ? 'Tomorrow' : fmtDate(t.dueDate)}
    </span>
  );
}

// ---------------------------------------------------------------- Layout blocks
export function Card({
  title,
  action,
  children,
  className,
  pad = true,
  sub,
}: {
  title?: ReactNode;
  action?: ReactNode;
  children?: ReactNode;
  className?: string;
  pad?: boolean;
  sub?: ReactNode;
}) {
  return (
    <section className={cx('min-w-0 rounded-lg border border-stone-line bg-white shadow-card', className)}>
      {(title || action) && (
        <header className="flex items-center justify-between gap-3 border-b border-stone-line px-4 py-3">
          <div className="min-w-0">
            {title && <h3 className="text-[13.5px] font-semibold text-ink">{title}</h3>}
            {sub && <p className="mt-0.5 text-[12px] text-ink-500">{sub}</p>}
          </div>
          {action}
        </header>
      )}
      <div className={pad ? 'p-4' : ''}>{children}</div>
    </section>
  );
}

const TONES = {
  default: 'bg-ink-400',
  blue: 'bg-sky-500',
  amber: 'bg-amber-500',
  red: 'bg-red-600',
  green: 'bg-emerald-600',
  indigo: 'bg-indigo-500',
  orange: 'bg-orange-600',
};

export function StatCard({
  label,
  value,
  hint,
  tone = 'default',
  onClick,
  icon: I,
}: {
  label: string;
  value: ReactNode;
  hint?: ReactNode;
  tone?: keyof typeof TONES;
  onClick?: () => void;
  icon?: Icon;
}) {
  const Tag = onClick ? 'button' : 'div';
  return (
    <Tag
      onClick={onClick}
      className={cx(
        'group rounded-lg border border-stone-line bg-white px-4 py-3.5 text-left shadow-card transition',
        onClick && 'cursor-pointer hover:border-ink-300 hover:shadow-pop/40',
      )}
    >
      <div className="flex items-center gap-2 text-[12.5px] text-ink-500">
        <span className={cx('h-1.5 w-1.5 rounded-full', TONES[tone])} />
        <span className="truncate">{label}</span>
        {I && <I className="ml-auto h-3.5 w-3.5 text-ink-300 group-hover:text-ink-500" />}
      </div>
      <div className="mt-1.5 text-[26px] font-semibold leading-none tracking-tight text-ink tabular">{value}</div>
      {hint && <div className="mt-1.5 truncate text-[12px] text-ink-500">{hint}</div>}
    </Tag>
  );
}

export function EmptyState({ title, body, action, icon: I = Inbox }: { title: string; body?: ReactNode; action?: ReactNode; icon?: Icon }) {
  return (
    <div className="flex flex-col items-center justify-center px-6 py-12 text-center">
      <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-full bg-stone-soft">
        <I className="h-5 w-5 text-ink-400" />
      </div>
      <p className="font-medium text-ink">{title}</p>
      {body && <p className="mt-1 max-w-sm text-[13px] text-ink-500">{body}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function PageHeader({ title, sub, actions }: { title: ReactNode; sub?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div className="min-w-0">
        <h1 className="text-[22px] font-semibold tracking-tight text-ink">{title}</h1>
        {sub && <p className="mt-1 text-[13.5px] text-ink-500">{sub}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function Tabs<K extends string>({
  tabs,
  value,
  onChange,
}: {
  tabs: { key: K; label: string; count?: number }[];
  value: K;
  onChange: (k: K) => void;
}) {
  return (
    <div className="scroll-thin -mb-px flex gap-1 overflow-x-auto border-b border-stone-line" role="tablist">
      {tabs.map((t) => (
        <button
          key={t.key}
          role="tab"
          aria-selected={value === t.key}
          onClick={() => onChange(t.key)}
          className={cx('relative shrink-0 px-3 py-2.5 text-[13px] font-medium transition-colors', value === t.key ? 'text-ink' : 'text-ink-500 hover:text-ink')}
        >
          {t.label}
          {t.count != null && (
            <span className={cx('ml-1.5 rounded-full px-1.5 py-px text-[11px] tabular', value === t.key ? 'bg-ink text-white' : 'bg-stone-soft text-ink-500')}>{t.count}</span>
          )}
          {value === t.key && <span className="absolute inset-x-2 -bottom-px h-[2px] rounded bg-ink" />}
        </button>
      ))}
    </div>
  );
}

export function Pagination({ page, pages, total, onPage, pageSize }: { page: number; pages: number; total: number; onPage: (p: number) => void; pageSize: number }) {
  const from = total ? (page - 1) * pageSize + 1 : 0;
  const to = Math.min(total, page * pageSize);
  return (
    <div className="flex items-center justify-between gap-3 border-t border-stone-line px-4 py-3 text-[12.5px] text-ink-500">
      <span className="tabular">
        {from}–{to} of {total}
      </span>
      <div className="flex items-center gap-1">
        <Button size="sm" variant="ghost" icon={ChevronLeft} disabled={page <= 1} onClick={() => onPage(page - 1)} aria-label="Previous page" />
        <span className="px-2 tabular">
          Page {page} / {Math.max(1, pages)}
        </span>
        <Button size="sm" variant="ghost" icon={ChevronRight} disabled={page >= pages} onClick={() => onPage(page + 1)} aria-label="Next page" />
      </div>
    </div>
  );
}

export function Th({ children, className, onClick, active }: { children?: ReactNode; className?: string; onClick?: () => void; active?: boolean }) {
  return (
    <th
      onClick={onClick}
      className={cx(
        'whitespace-nowrap border-b border-stone-line bg-ivory-50 px-3 py-2.5 text-left text-[11.5px] font-medium uppercase tracking-[0.04em] text-ink-500',
        onClick && 'cursor-pointer select-none hover:text-ink',
        active && 'text-ink',
        className,
      )}
    >
      {children}
    </th>
  );
}

export function Td({ children, className }: { children?: ReactNode; className?: string }) {
  return <td className={cx('border-b border-stone-line/70 px-3 py-2.5 align-middle text-[13px]', className)}>{children}</td>;
}

// ---------------------------------------------------------------- Form controls
export function Field({
  label,
  required,
  error,
  hint,
  children,
  className,
}: {
  label: ReactNode;
  required?: boolean;
  error?: string;
  hint?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <label className={cx('block', className)}>
      <span className="mb-1.5 block text-[12.5px] font-medium text-ink-700">
        {label} {required && <span className="text-red-600">*</span>}
      </span>
      {children}
      {error ? <span className="mt-1 block text-[12px] text-red-600">{error}</span> : hint ? <span className="mt-1 block text-[12px] text-ink-500">{hint}</span> : null}
    </label>
  );
}

const control = (invalid?: boolean) =>
  cx(
    'w-full rounded-md border bg-white px-3 text-[14px] text-ink transition placeholder:text-ink-400 focus:outline-none focus:ring-2',
    invalid ? 'border-red-300 focus:ring-red-200' : 'border-stone-line focus:border-accent/60 focus:ring-accent/15',
  );

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement> & { invalid?: boolean }>(({ invalid, className, ...rest }, ref) => (
  <input ref={ref} {...rest} className={cx(control(invalid), 'h-9', className)} />
));
Input.displayName = 'Input';

export function Textarea({ invalid, className, ...rest }: TextareaHTMLAttributes<HTMLTextAreaElement> & { invalid?: boolean }) {
  return <textarea {...rest} className={cx(control(invalid), 'min-h-[84px] resize-y py-2 leading-relaxed', className)} />;
}

export function Select({ invalid, className, children, ...rest }: SelectHTMLAttributes<HTMLSelectElement> & { invalid?: boolean }) {
  return (
    <div className="relative">
      <select {...rest} className={cx(control(invalid), 'h-9 appearance-none pr-8', className)}>
        {children}
      </select>
      <ChevronDown className="pointer-events-none absolute right-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-400" />
    </div>
  );
}

export function SearchInput({ value, onChange, placeholder, className }: { value: string; onChange: (v: string) => void; placeholder?: string; className?: string }) {
  return (
    <div className={cx('relative', className)}>
      <Search className="absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-400" />
      <input value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} className={cx(control(), 'h-9 pl-8')} />
      {value && (
        <button onClick={() => onChange('')} className="absolute right-2 top-1/2 -translate-y-1/2 text-ink-400 hover:text-ink" aria-label="Clear search">
          <X className="h-3.5 w-3.5" />
        </button>
      )}
    </div>
  );
}

/** Searchable single/multi employee picker (prototype `NE`). */
export function PeoplePicker({
  users,
  value,
  onChange,
  multi,
  invalid,
  placeholder = 'Search employees…',
  subtitle,
}: {
  users: User[];
  value: string[];
  onChange: (ids: string[]) => void;
  multi?: boolean;
  invalid?: boolean;
  placeholder?: string;
  subtitle?: (u: User) => ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const h = (e: MouseEvent) => ref.current && !ref.current.contains(e.target as Node) && setOpen(false);
    document.addEventListener('mousedown', h);
    return () => document.removeEventListener('mousedown', h);
  }, []);
  const matches = useMemo(() => users.filter((u) => `${u.name} ${u.empCode} ${u.designation}`.toLowerCase().includes(q.toLowerCase())), [users, q]);
  const selected = value.map((id) => users.find((u) => u.id === id)).filter(Boolean) as User[];
  const pick = (id: string) => {
    if (multi) onChange(value.includes(id) ? value.filter((x) => x !== id) : [...value, id]);
    else {
      onChange([id]);
      setOpen(false);
    }
    setQ('');
  };
  return (
    <div ref={ref} className="relative">
      <div onClick={() => setOpen(true)} className={cx(control(invalid), 'flex min-h-9 cursor-text flex-wrap items-center gap-1 py-1')}>
        {selected.map((u) => (
          <span key={u.id} className="inline-flex items-center gap-1 rounded bg-stone-soft py-0.5 pl-1 pr-1.5 text-[12.5px]">
            <Avatar user={u} size={18} /> {u.name}
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onChange(value.filter((x) => x !== u.id));
              }}
              className="text-ink-400 hover:text-ink"
              aria-label={`Remove ${u.name}`}
            >
              <X className="h-3 w-3" />
            </button>
          </span>
        ))}
        <input
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && matches[0]) {
              e.preventDefault();
              pick(matches[0].id);
            }
            if (e.key === 'Escape') setOpen(false);
          }}
          placeholder={selected.length ? (multi ? 'Add another…' : '') : placeholder}
          className="h-7 min-w-[120px] flex-1 bg-transparent text-[14px] outline-none"
          aria-label="Search employees"
        />
      </div>
      {open && (
        <div className="scroll-thin absolute z-30 mt-1 max-h-64 w-full animate-fade overflow-auto rounded-md border border-stone-line bg-white shadow-pop">
          {matches.length === 0 && <div className="px-3 py-3 text-[13px] text-ink-500">No matching employees</div>}
          {matches.map((u) => (
            <button key={u.id} type="button" onClick={() => pick(u.id)} className="flex w-full items-center gap-2.5 px-3 py-2 text-left hover:bg-ivory-100">
              <Avatar user={u} size={26} />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[13.5px] text-ink">{u.name}</span>
                <span className="block truncate text-[12px] text-ink-500">{subtitle ? subtitle(u) : u.designation}</span>
              </span>
              {value.includes(u.id) && <Check className="h-4 w-4 text-accent" />}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- Files
/** Drag-and-drop file chooser holding real File objects until the form is sent. */
export function FileDrop({ files, onChange, compact }: { files: File[]; onChange: (f: File[]) => void; compact?: boolean }) {
  const toast = useToast();
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const add = (list: FileList | null) => {
    if (!list?.length) return;
    const ok: File[] = [];
    const skipped: string[] = [];
    for (const f of Array.from(list)) {
      const ext = f.name.split('.').pop()?.toLowerCase() ?? '';
      if (f.size > MAX_FILE_BYTES) skipped.push(`${f.name} (over 25 MB)`);
      else if (!ALLOWED_FILE_EXTENSIONS.includes(ext)) skipped.push(`${f.name} (file type not allowed)`);
      else ok.push(f);
    }
    if (skipped.length) toast({ kind: 'error', title: 'Some files were skipped', body: skipped.join(', ') });
    const merged = [...files, ...ok];
    if (merged.length > 10) toast({ kind: 'error', title: 'Too many files', body: 'Attach at most 10 files at a time.' });
    onChange(merged.slice(0, 10));
  };
  return (
    <div>
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setOver(false);
          add(e.dataTransfer.files);
        }}
        onClick={() => input.current?.click()}
        className={cx(
          'flex cursor-pointer items-center justify-center gap-2 rounded-md border border-dashed text-[13px] transition',
          compact ? 'py-3' : 'py-5',
          over ? 'border-accent bg-accent-50 text-accent' : 'border-ink-300/70 text-ink-500 hover:bg-ivory-100',
        )}
      >
        <Upload className="h-4 w-4" />
        <span>
          Drop files here or <span className="font-medium text-accent">browse</span>
        </span>
        <input
          ref={input}
          type="file"
          multiple
          className="hidden"
          accept={ALLOWED_FILE_EXTENSIONS.map((e) => `.${e}`).join(',')}
          onChange={(e) => {
            add(e.target.files);
            e.target.value = '';
          }}
        />
      </div>
      {files.length > 0 && (
        <ul className="mt-2 space-y-1.5">
          {files.map((f, i) => (
            <li key={`${f.name}-${i}`} className="flex items-center gap-2 rounded-md border border-stone-line bg-ivory-50 px-2.5 py-1.5 text-[13px]">
              <Paperclip className="h-3.5 w-3.5 text-ink-400" />
              <span className="flex-1 truncate">{f.name}</span>
              <span className="text-[12px] text-ink-500 tabular">{fmtBytes(f.size)}</span>
              <button type="button" onClick={() => onChange(files.filter((_, j) => j !== i))} className="text-ink-400 hover:text-red-600" aria-label={`Remove ${f.name}`}>
                <X className="h-3.5 w-3.5" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** Stored attachments with download links (served from S3 via a short-lived signed URL). */
export function FileList({ ticketId, files, empty = 'No files' }: { ticketId: string; files: Attachment[]; empty?: string }) {
  if (!files.length) return <p className="text-[13px] text-ink-500">{empty}</p>;
  return (
    <ul className="grid gap-2 sm:grid-cols-2">
      {files.map((f) => (
        <li key={f.id} className="flex items-center gap-2.5 rounded-md border border-stone-line bg-white px-3 py-2">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded bg-stone-soft">
            <FileText className="h-4 w-4 text-ink-500" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[13px] text-ink">{f.name}</span>
            <span className="block text-[11.5px] text-ink-500">{fmtBytes(f.size)}</span>
          </span>
          <a href={fileUrl(ticketId, f.id)} className="text-ink-400 hover:text-ink" title="Download" aria-label={`Download ${f.name}`} rel="noopener">
            <Download className="h-4 w-4" />
          </a>
        </li>
      ))}
    </ul>
  );
}

// ---------------------------------------------------------------- Modals
export function Modal({
  open,
  onClose,
  title,
  sub,
  children,
  footer,
  width = 'max-w-lg',
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  sub?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  width?: string;
}) {
  useEffect(() => {
    if (!open) return;
    const h = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center p-0 sm:items-center sm:p-4" role="dialog" aria-modal="true" aria-label={title}>
      <div className="absolute inset-0 animate-fade bg-ink/30 backdrop-blur-[1px]" onClick={onClose} />
      <div className={cx('relative flex max-h-[92vh] w-full animate-rise flex-col rounded-t-xl bg-white shadow-pop sm:rounded-xl', width)}>
        <header className="flex items-start justify-between gap-4 border-b border-stone-line px-5 py-4">
          <div>
            <h2 className="text-[15px] font-semibold text-ink">{title}</h2>
            {sub && <p className="mt-0.5 text-[12.5px] text-ink-500">{sub}</p>}
          </div>
          <button onClick={onClose} className="rounded p-1 text-ink-400 hover:bg-stone-soft hover:text-ink" aria-label="Close">
            <X className="h-4 w-4" />
          </button>
        </header>
        <div className="scroll-thin overflow-y-auto px-5 py-4">{children}</div>
        {footer && <footer className="flex flex-wrap justify-end gap-2 rounded-b-xl border-t border-stone-line bg-ivory-50 px-5 py-3">{footer}</footer>}
      </div>
    </div>
  );
}

export function ConfirmDialog({
  open,
  onClose,
  onConfirm,
  title,
  body,
  confirmLabel = 'Confirm',
  danger,
}: {
  open: boolean;
  onClose: () => void;
  onConfirm: () => void;
  title: string;
  body: ReactNode;
  confirmLabel?: string;
  danger?: boolean;
}) {
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={title}
      width="max-w-md"
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button
            variant={danger ? 'danger' : 'primary'}
            onClick={() => {
              onConfirm();
              onClose();
            }}
          >
            {confirmLabel}
          </Button>
        </>
      }
    >
      <div className="flex gap-3">
        {danger && <AlertTriangle className="h-5 w-5 shrink-0 text-red-600" />}
        <div className="text-[13.5px] text-ink-700">{body}</div>
      </div>
    </Modal>
  );
}

/** CSV preview with download and copy (prototype `T_`). */
export function CsvExportModal({ open, onClose, filename, csv, rows }: { open: boolean; onClose: () => void; filename: string; csv: string; rows: number }) {
  const toast = useToast();
  const download = () => {
    const blob = new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
    toast({ kind: 'success', title: 'CSV exported', body: `${filename} · ${rows} rows` });
  };
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(csv);
      toast({ kind: 'success', title: 'CSV copied', body: 'Paste it into Excel or Google Sheets.' });
    } catch {
      toast({ kind: 'error', title: 'Clipboard not available', body: 'Select the text below and copy it manually.' });
    }
  };
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Export to CSV"
      sub={`${filename} · ${rows} rows`}
      width="max-w-2xl"
      footer={
        <>
          <Button icon={Copy} onClick={copy}>
            Copy CSV
          </Button>
          <Button variant="primary" icon={Download} onClick={download}>
            Download .csv
          </Button>
        </>
      }
    >
      <p className="mb-2 text-[12.5px] text-ink-500">Preview of the export. Open the downloaded file in Excel or Google Sheets.</p>
      <textarea
        readOnly
        value={csv}
        className="h-64 w-full rounded-md border border-stone-line bg-ivory-50 p-2 font-mono text-[11.5px] leading-snug"
        onFocus={(e) => e.currentTarget.select()}
      />
    </Modal>
  );
}

export function Spinner({ label = 'Loading…' }: { label?: string }) {
  return (
    <div className="flex items-center justify-center gap-2 py-16 text-[13px] text-ink-500">
      <span className="h-4 w-4 animate-spin rounded-full border-2 border-ink-300 border-t-transparent" />
      {label}
    </div>
  );
}
