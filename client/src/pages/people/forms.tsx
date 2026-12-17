// User and department forms shared by Employees, Employee profile, Departments and Settings.
import { useState } from 'react';
import { Check, Copy, KeyRound } from 'lucide-react';
import { departmentSchema, flattenZod, ROLE_LABELS, userSchema, type Department, type Role, type User, type UserStatus } from '@vfi/shared';
import { api } from '@/api/client';
import { useDepartments, useUsers } from '@/api/hooks';
import { useAuth } from '@/auth/AuthContext';
import { Button, ConfirmDialog, Field, Input, Modal, Select, Textarea } from '@/components/ui';
import { useRun, useToast } from '@/components/ui/toast';
import { cx } from '@/lib/format';

const ROLES: Role[] = ['employee', 'manager', 'super_admin'];

/** One-time display of a temporary password after creating a user or resetting one. */
export function TempPasswordModal({ info, onClose }: { info: { name: string; email: string; password: string } | null; onClose: () => void }) {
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
      title="Temporary password"
      sub={`${info.name} · ${info.email}`}
      width="max-w-md"
      footer={
        <Button variant="primary" onClick={onClose}>
          Done
        </Button>
      }
    >
      <p className="text-[13.5px] text-ink-700">Share this password with {info.name.split(' ')[0]} securely. It is shown only once.</p>
      <div className="mt-3 flex items-center gap-2 rounded-md border border-stone-line bg-ivory-100 px-3 py-2.5">
        <KeyRound className="h-4 w-4 shrink-0 text-ink-400" />
        <code className="flex-1 select-all break-all font-mono text-[15px] font-semibold">{info.password}</code>
        <Button size="sm" icon={copied ? Check : Copy} onClick={copy}>
          {copied ? 'Copied' : 'Copy'}
        </Button>
      </div>
      <p className="mt-3 text-[12.5px] text-ink-500">They will be asked to choose a new password the first time they sign in.</p>
    </Modal>
  );
}

interface UserDraft {
  name: string;
  email: string;
  empCode: string;
  phone: string;
  role: Role;
  departmentId: string;
  designation: string;
  managerId: string;
  managedDeptIds: string[];
  status: UserStatus;
}

/** Add / edit employee (prototype `hx`). Super Admin only — the server enforces it. */
export function UserFormModal({ user, onClose }: { user?: User; onClose: () => void }) {
  const users = useUsers();
  const departments = useDepartments();
  const { user: me, setUser } = useAuth();
  const run = useRun();
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [temp, setTemp] = useState<{ name: string; email: string; password: string } | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);
  const [f, setF] = useState<UserDraft>(() =>
    user
      ? {
          name: user.name,
          email: user.email ?? '',
          empCode: user.empCode,
          phone: user.phone ?? '',
          role: user.role,
          departmentId: user.departmentId,
          designation: user.designation ?? '',
          managerId: user.managerId ?? '',
          managedDeptIds: user.managedDeptIds ?? [],
          status: user.status,
        }
      : {
          name: '',
          email: '',
          empCode: `VFI-E-${1000 + users.length + 1}`,
          phone: '',
          role: 'employee',
          departmentId: '',
          designation: '',
          managerId: '',
          managedDeptIds: [],
          status: 'active',
        },
  );
  const managers = users.filter((u) => (u.role === 'manager' || u.role === 'super_admin') && u.id !== user?.id && u.status === 'active');
  const defaultManager = (deptId: string) => users.find((u) => u.role === 'manager' && u.status === 'active' && u.managedDeptIds.includes(deptId))?.id || '';

  const save = async () => {
    const body = {
      name: f.name,
      email: f.email,
      empCode: f.empCode,
      role: f.role,
      departmentId: f.departmentId,
      designation: f.designation,
      managerId: f.managerId || null,
      managedDeptIds: f.role === 'manager' ? f.managedDeptIds : [],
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
      const r = await run(() => api.post<{ user: User; tempPassword: string }>('/users', body), { title: 'Employee added', body: f.name }, [['users']]);
      setBusy(false);
      if (r) setTemp({ name: r.user.name, email: r.user.email, password: r.tempPassword });
    }
  };

  const resetPassword = async () => {
    if (!user) return;
    const r = await run(() => api.post<{ tempPassword: string }>(`/users/${user.id}/reset-password`), { title: 'Password reset', body: user.name }, [['users']]);
    if (r) setTemp({ name: user.name, email: user.email, password: r.tempPassword });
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
            <Input value={f.empCode} onChange={(e) => setF({ ...f, empCode: e.target.value })} invalid={!!errors.empCode} />
          </Field>
          <Field label="Email" required error={errors.email}>
            <Input type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} placeholder="name@vfigroup.org" invalid={!!errors.email} />
          </Field>
          <Field label="Phone" error={errors.phone}>
            <Input value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} />
          </Field>
          <Field label="Department" required error={errors.departmentId}>
            <Select
              value={f.departmentId}
              invalid={!!errors.departmentId}
              onChange={(e) => setF({ ...f, departmentId: e.target.value, managerId: f.managerId || defaultManager(e.target.value) })}
            >
              <option value="">Select department</option>
              {departments.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </Select>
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
          <Field label="Reporting manager">
            <Select value={f.managerId} onChange={(e) => setF({ ...f, managerId: e.target.value })}>
              <option value="">None</option>
              {managers.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.name}
                </option>
              ))}
            </Select>
          </Field>
          {f.role === 'manager' && (
            <Field
              label="Authorised departments"
              required
              error={errors.managedDeptIds}
              hint="The manager can assign, view and approve tickets in these departments."
              className="sm:col-span-2"
            >
              <div className="flex flex-wrap gap-2">
                {departments.map((d) => {
                  const on = f.managedDeptIds.includes(d.id);
                  return (
                    <button
                      key={d.id}
                      type="button"
                      onClick={() => setF({ ...f, managedDeptIds: on ? f.managedDeptIds.filter((x) => x !== d.id) : [...f.managedDeptIds, d.id] })}
                      className={cx(
                        'rounded-full border px-3 py-1 text-[12.5px]',
                        on ? 'border-accent bg-accent-50 text-accent' : 'border-stone-line text-ink-700 hover:bg-ivory-100',
                      )}
                    >
                      {d.name}
                    </button>
                  );
                })}
              </div>
            </Field>
          )}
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
              A temporary password is generated when you add the employee. They must change it at first sign-in.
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
        body="A new temporary password will be generated and they will be signed out of all devices. They must choose a new password at their next sign-in."
      />
    </>
  );
}

/** New / edit department (prototype `ote`). */
export function DepartmentFormModal({ dept, onClose }: { dept?: Department; onClose: () => void }) {
  const users = useUsers();
  const run = useRun();
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [f, setF] = useState({ name: dept?.name ?? '', code: dept?.code ?? '', headId: dept?.headId ?? '', description: dept?.description ?? '' });
  const heads = users.filter((u) => u.role !== 'employee' && u.status === 'active');

  const save = async () => {
    const body = { ...f, headId: f.headId || null };
    const check = departmentSchema.safeParse(body);
    if (!check.success) {
      setErrors(flattenZod(check.error).details);
      return;
    }
    setErrors({});
    setBusy(true);
    const r = await run(
      () => (dept ? api.patch<{ department: Department }>(`/departments/${dept.id}`, body) : api.post<{ department: Department }>('/departments', body)),
      { title: dept ? 'Department updated' : 'Department created', body: f.name },
      [['departments']],
    );
    setBusy(false);
    if (r) onClose();
  };

  return (
    <Modal
      open
      onClose={onClose}
      title={dept ? 'Edit department' : 'New department'}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" onClick={save} loading={busy}>
            {dept ? 'Save changes' : 'Create department'}
          </Button>
        </>
      }
    >
      <div className="grid gap-4 sm:grid-cols-[1fr_120px]">
        <Field label="Department name" required error={errors.name}>
          <Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="e.g. Quality Assurance" invalid={!!errors.name} />
        </Field>
        <Field label="Code" required error={errors.code}>
          <Input value={f.code} onChange={(e) => setF({ ...f, code: e.target.value.toUpperCase().slice(0, 5) })} placeholder="QA" invalid={!!errors.code} />
        </Field>
        <Field
          label="Department head"
          className="sm:col-span-2"
          hint="Managers must also be authorised for this department (Employees → Edit) to approve its tickets."
        >
          <Select value={f.headId} onChange={(e) => setF({ ...f, headId: e.target.value })}>
            <option value="">Not assigned</option>
            {heads.map((u) => (
              <option key={u.id} value={u.id}>
                {u.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Description" className="sm:col-span-2">
          <Textarea value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} />
        </Field>
      </div>
    </Modal>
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
