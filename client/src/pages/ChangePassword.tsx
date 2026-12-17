import { useState, type FormEvent } from 'react';
import { passwordRule, type User } from '@vfi/shared';
import { api, ApiError } from '@/api/client';
import { useAuth } from '@/auth/AuthContext';
import { Button, Field, Input } from '@/components/ui';
import { useToast } from '@/components/ui/toast';
import { AuthLayout } from './Login';

/** Password form used at first sign-in (forced) and from Settings → My profile. */
export function PasswordForm({ onDone, submitLabel = 'Update password' }: { onDone?: () => void; submitLabel?: string }) {
  const { setUser } = useAuth();
  const toast = useToast();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const errs: Record<string, string> = {};
    if (!current) errs.currentPassword = 'Current password is required';
    const rule = passwordRule.safeParse(next);
    if (!rule.success) errs.newPassword = rule.error.issues[0].message;
    if (next !== confirm) errs.confirm = 'Passwords do not match';
    setErrors(errs);
    if (Object.keys(errs).length) return;
    setBusy(true);
    try {
      const r = await api.post<{ user: User }>('/auth/change-password', { currentPassword: current, newPassword: next });
      setUser(r.user);
      toast({ kind: 'success', title: 'Password updated', body: 'Other devices have been signed out.' });
      setCurrent('');
      setNext('');
      setConfirm('');
      onDone?.();
    } catch (err) {
      if (err instanceof ApiError) setErrors(err.details && Object.keys(err.details).length ? err.details : { _: err.message });
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="space-y-4" noValidate>
      <Field label="Current password" error={errors.currentPassword}>
        <Input type="password" autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} invalid={!!errors.currentPassword} />
      </Field>
      <Field label="New password" error={errors.newPassword} hint="At least 8 characters, with a letter and a number.">
        <Input type="password" autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} invalid={!!errors.newPassword} />
      </Field>
      <Field label="Confirm new password" error={errors.confirm}>
        <Input type="password" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} invalid={!!errors.confirm} />
      </Field>
      {errors._ && <p className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-[13px] text-red-700">{errors._}</p>}
      <Button type="submit" variant="primary" loading={busy}>
        {submitLabel}
      </Button>
    </form>
  );
}

export default function ChangePassword() {
  const { user, logout } = useAuth();
  return (
    <AuthLayout>
      <h2 className="text-[22px] font-semibold tracking-tight">Set a new password</h2>
      <p className="mt-1 text-[13.5px] text-ink-500">
        Welcome{user ? `, ${user.name.split(' ')[0]}` : ''}. You signed in with a temporary password — choose your own to continue.
      </p>
      <div className="mt-6">
        <PasswordForm submitLabel="Save and continue" />
      </div>
      <button onClick={() => void logout()} className="mt-6 text-[12.5px] text-ink-500 hover:text-ink">
        Sign out
      </button>
    </AuthLayout>
  );
}
