import { useState, type FormEvent } from 'react';
import { ArrowRight, Eye, EyeOff, Lock } from 'lucide-react';
import { ApiError } from '@/api/client';
import { useAuth } from '@/auth/AuthContext';
import { Button, Field, Input } from '@/components/ui';
import { Logo } from '@/layout/AppShell';

/** Brand panel shared by sign-in and password screens. */
export function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="grid min-h-full lg:grid-cols-[1.05fr_1fr]">
      <div className="hidden flex-col justify-between bg-ink p-12 text-ivory lg:flex">
        <div className="flex items-center gap-2.5">
          <Logo inverted />
          <span className="text-[15px] font-semibold tracking-tight">VFI Pulse</span>
        </div>
        <div className="max-w-md">
          <h1 className="text-[40px] font-semibold leading-[1.08] tracking-tight">Every task, owned, tracked and signed off.</h1>
          <p className="mt-4 text-[15px] leading-relaxed text-ivory/70">
            The internal task and ticketing system for VFI Group — from assignment to approval, with a full audit trail for every ticket.
          </p>
          <ol className="mt-8 space-y-2.5 text-[13.5px] text-ivory/80">
            {[
              'Manager assigns a task → ticket number generated',
              'Employee starts, updates and submits the work',
              'Manager approves, or returns it with a reason',
              'Dashboards and reports update instantly',
            ].map((s, i) => (
              <li key={i} className="flex gap-3">
                <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-ivory/30 text-[11px]">{i + 1}</span>
                {s}
              </li>
            ))}
          </ol>
        </div>
        <p className="text-[12px] text-ivory/45">© {new Date().getFullYear()} VFI Group · Internal use</p>
      </div>
      <div className="flex items-center justify-center p-6 sm:p-10">
        <div className="w-full max-w-[400px]">
          <div className="mb-8 flex items-center gap-2.5 lg:hidden">
            <Logo />
            <span className="text-[15px] font-semibold tracking-tight">VFI Pulse</span>
          </div>
          {children}
        </div>
      </div>
    </div>
  );
}

export default function Login() {
  const { login } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    if (!email.trim() || !password) return setError('Enter your email and password');
    setBusy(true);
    try {
      await login(email.trim(), password);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not sign in. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthLayout>
      <h2 className="text-[22px] font-semibold tracking-tight">Sign in</h2>
      <p className="mt-1 text-[13.5px] text-ink-500">Use your VFI Group work email.</p>
      <form onSubmit={submit} className="mt-6 space-y-4" noValidate>
        <Field label="Email">
          <Input type="email" autoComplete="username" autoFocus value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@vfigroup.org" invalid={!!error} />
        </Field>
        <Field label="Password">
          <div className="relative">
            <Input
              type={show ? 'text' : 'password'}
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              invalid={!!error}
              className="pr-10"
            />
            <button type="button" onClick={() => setShow((s) => !s)} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-ink-400 hover:text-ink" aria-label={show ? 'Hide password' : 'Show password'}>
              {show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </div>
        </Field>
        {error && <p className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-[13px] text-red-700" role="alert">{error}</p>}
        <Button type="submit" variant="primary" className="h-10 w-full" loading={busy}>
          Sign in <ArrowRight className="h-4 w-4" />
        </Button>
      </form>
      <p className="mt-6 flex gap-2 text-[12px] text-ink-500">
        <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0" />
        Forgot your password? Ask your administrator to reset it from Settings → User management.
      </p>
    </AuthLayout>
  );
}
