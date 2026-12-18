// User forms shared by Employees, Employee profile and Settings.
import { useState } from 'react';
import { Check, Copy, KeyRound } from 'lucide-react';
import { flattenZod, ROLE_LABELS, userSchema, type Role, type User, type UserStatus } from '@vfi/shared';
import { api } from '@/api/client';
import { useSettings, useUsers } from '@/api/hooks';
import { useAuth } from '@/auth/AuthContext';
import { Button, ConfirmDialog, Field, Input, Modal, Select } from '@/components/ui';
import { useRun, useToast } from '@/components/ui/toast';
import { cx } from '@/lib/format';
import { useSaved } from '@/lib/saved';

const ROLES: Role[] = ['employee', 'super_admin'];

/** Next free VFI-E-1001 style ID. */
const nextEmpCode = (users: User[]) =>
  `VFI-E-${Math.max(1000, ...users.map((u) => Number(/^VFI-E-(\d{1,9})$/i.exec(u.empCode)?.[1] ?? 0))) + 1}`;

export interface SignInInfo {
  name: string;
  email: string;
  password: string;
  /** The server has also sent these details by email. */
  emailed: boolean;
}

/** One-time display of the password after creating a user or resetting one. */
export function TempPasswordModal({ info, onClose }: { info: SignInInfo | null; onClose: () => void }) {
  const toast = useToast();
  const [copied, setCopied] = useState(false);
  if (!info) return null;
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(info.password);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      toast({ kind: 'error', title: 'Clipboard not available', body: 'Select the password and copy it manually.' });
    }
  };
  return (
    <Modal
      open
      onClose={onClose}
      title="Sign-in details"
      sub={`${info.name} · ${info.email}`}
      width="max-w-md"
      footer={
        <Button variant="primary" onClick={onClose}>
          Done
        </Button>
      }
    >
      <p className="text-[13.5px] text-ink-700">
        {info.emailed
          ? `We are emailing this password to ${info.email}. You can also share it yourself.`
          : `Share this password with ${info.name.split(' ')[0]} securely. It was not emailed, because email is not set up yet.`}{' '}
        It is shown here only once.
      </p>
      <div className="mt-3 flex items-center gap-2 rounded-md border border-stone-line bg-ivory-100 px-3 py-2.5">
        <KeyRound className="h-4 w-4 shrink-0 text-ink-400" />
        <code className="flex-1 select-all break-all font-mono text-[15px] font-semibold">{info.password}</code>
        <Button size="sm" icon={copied ? Check : Copy} onClick={copy}>
          {copied ? 'Copied' : 'Copy'}
        </Button>
      </div>
      <p className="mt-3 text-[12.5px] text-ink-500">They can sign in straight away, and change the password any time in Settings → My profile.</p>
    </Modal>
  );
}

interface UserDraft {
  name: string;
  email: string;
  empCode: string;
  phone: string;
  role: Role;
  designation: string;
  status: UserStatus;
}

const EMPTY: UserDraft = { name: '', email: '', empCode: '', phone: '', role: 'employee', designation: '', status: 'active' };

/** Add / edit employee. Admin only — the server enforces it. */
export function UserFormModal({ user, onClose }: { user?: User; onClose: () => void }) {
  const users = useUsers();
  const settings = useSettings();
  const { user: me, setUser } = useAuth();
  const run = useRun();
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [temp, setTemp] = useState<SignInInfo | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);
  // A new employee's details are kept until saved; edits always start from the current record.
  const [draft, setDraft, clearNew] = useSaved<UserDraft>('employee.new', EMPTY);
  const [edit, setEdit] = useState<UserDraft>(() =>
    user
      ? { name: user.name, email: user.email ?? '', empCode: user.empCode, phone: user.phone ?? '', role: user.role, designation: user.designation ?? '', status: user.status }
      : EMPTY,
  );
  const [f, setF] = user ? [edit, setEdit] : [draft, setDraft];
  const suggestedCode = user ? user.empCode : nextEmpCode(users);

  const save = async () => {
    const body = {
      name: f.name,
      email: f.email,
      empCode: f.empCode || suggestedCode,
      role: f.role,
      designation: f.designation,
      phone: f.phone,
    };
    const check = userSchema.safeParse(body);
    if (!check.success) {
      setErrors(flattenZod(check.error).details);
      return;
    }
    setErrors({});
    setBusy(true);
    if (user) {
      const r = await run(
        async () => {
          const res = await api.patch<{ user: User }>(`/users/${user.id}`, body);
          if (f.status !== user.status) await api.patch(`/users/${user.id}/status`, { status: f.status });
          return res;
        },
        { title: 'Employee updated', body: f.name },
        [['users']],
      );
      setBusy(false);
      if (r) {
        if (me && r.user.id === me.id) setUser({ ...me, ...r.user });
        onClose();
      }
    } else {
      const r = await run(() => api.post<{ user: User; tempPassword: string; emailed: boolean }>('/users', body), { title: 'Employee added', body: f.name }, [['users']]);
      setBusy(false);
      if (r) clearNew();
      if (r) setTemp({ name: r.user.name, email: r.user.email, password: r.tempPassword, emailed: r.emailed });
    }
  };

  const resetPassword = async () => {
    if (!user) return;
    const r = await run(() => api.post<{ tempPassword: string; emailed: boolean }>(`/users/${user.id}/reset-password`), { title: 'Password reset', body: user.name }, [['users']]);
    if (r) setTemp({ name: user.name, email: user.email, password: r.tempPassword, emailed: r.emailed });
  };

  if (temp)
    return (
      <TempPasswordModal
        info={temp}
        onClose={() => {
          setTemp(null);
          onClose();
        }}
      />
    );

  return (
    <>
      <Modal
        open
        onClose={onClose}
        title={user ? 'Edit employee' : 'Add employee'}
        width="max-w-2xl"
        footer={
          <>
            {!user && !!(f.name || f.email || f.phone || f.designation) && (
              <Button variant="ghost" className="mr-auto" onClick={clearNew}>
                Clear form
              </Button>
            )}
            {user && me && user.id !== me.id && (
              <Button icon={KeyRound} className="mr-auto" onClick={() => setConfirmReset(true)}>
                Reset password
              </Button>
            )}
            <Button onClick={onClose}>Cancel</Button>
            <Button variant="primary" onClick={save} loading={busy}>
              {user ? 'Save changes' : 'Add employee'}
            </Button>
          </>
        }
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Full name" required error={errors.name}>
            <Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="e.g. Pooja Menon" invalid={!!errors.name} />
          </Field>
          <Field label="Employee ID" required error={errors.empCode}>
            <Input value={f.empCode} placeholder={suggestedCode} onChange={(e) => setF({ ...f, empCode: e.target.value })} invalid={!!errors.empCode} />
          </Field>
          <Field label="Email" required error={errors.email}>
            <Input type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} placeholder="name@vfigroup.org" invalid={!!errors.email} />
          </Field>
          <Field label="Phone" error={errors.phone}>
            <Input value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} />
          </Field>
          <Field label="Designation">
            <Input value={f.designation} onChange={(e) => setF({ ...f, designation: e.target.value })} placeholder="e.g. Accounts Executive" />
          </Field>
          <Field label="Role">
            <Select value={f.role} onChange={(e) => setF({ ...f, role: e.target.value as Role })} disabled={!!user && user.id === me?.id}>
              {ROLES.map((r) => (
                <option key={r} value={r}>
                  {ROLE_LABELS[r]}
                </option>
              ))}
            </Select>
          </Field>
          {user && (
            <Field label="Account status">
              <Select value={f.status} onChange={(e) => setF({ ...f, status: e.target.value as UserStatus })} disabled={user.id === me?.id}>
                <option value="active">Active</option>
                <option value="inactive">Inactive</option>
              </Select>
            </Field>
          )}
          {!user && (
            <p className="self-end text-[12px] text-ink-500 sm:col-span-2">
              A password is created for them{settings.emailEnabled ? ' and emailed to them with the sign-in link' : '. You can copy it after adding them'}.
            </p>
          )}
        </div>
      </Modal>
      <ConfirmDialog
        open={confirmReset}
        onClose={() => setConfirmReset(false)}
        onConfirm={() => void resetPassword()}
        title={`Reset password for ${user?.name}?`}
        confirmLabel="Reset password"
        danger
        body="A new password will be created and they will be signed out of all devices."
      />
    </>
  );
}

/** Active / Inactive pill. */
export function AccountStatusPill({ status }: { status: UserStatus }) {
  return (
    <span
      className={cx(
        'inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[12px] ring-1 ring-inset',
        status === 'active' ? 'bg-emerald-50 text-emerald-800 ring-emerald-200' : 'bg-stone-soft text-ink-500 ring-stone-line',
      )}
    >
      {status === 'active' ? 'Active' : 'Inactive'}
    </span>
  );
}
