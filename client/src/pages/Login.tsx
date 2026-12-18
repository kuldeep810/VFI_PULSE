import { useEffect, useState, type FormEvent } from 'react';
import { ArrowRight, Eye, EyeOff, Lock, Mail } from 'lucide-react';
import { api, ApiError } from '@/api/client';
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
              'Admin assigns a task → ticket number generated',
              'Employee starts, updates and submits the work',
              'Admin approves, or returns it with a reason',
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

const RESEND_SECONDS = 60;

export default function Login() {
  const { login, loginWithCode } = useAuth();
  const [mode, setMode] = useState<'password' | 'code'>('password');
  const [codeOn, setCodeOn] = useState(false); // the server can send emails
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [show, setShow] = useState(false);
  const [sentTo, setSentTo] = useState('');
  const [code, setCode] = useState('');
  const [wait, setWait] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    api
      .get<{ code: boolean }>('/auth/login/options')
      .then((r) => setCodeOn(r.code))
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    if (!wait) return;
    const t = setTimeout(() => setWait(wait - 1), 1000);
    return () => clearTimeout(t);
  }, [wait]);

  const attempt = async (action: () => Promise<unknown>) => {
    if (busy) return;
    setError('');
    setBusy(true);
    try {
      await action();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not sign in. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  const sendCode = () =>
    attempt(async () => {
      const to = email.trim();
      await api.post('/auth/login/code', { email: to });
      setSentTo(to);
      setCode('');
      setWait(RESEND_SECONDS);
    });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (mode === 'password') {
      if (!email.trim() || !password) return setError('Enter your email and password');
      void attempt(() => login(email.trim(), password));
    } else if (!sentTo) {
      if (!email.trim()) return setError('Enter your email');
      void sendCode();
    } else {
      if (code.length !== 6) return setError('Enter the 6-digit code from the email');
      void attempt(() => loginWithCode(sentTo, code));
    }
  };

  const switchTo = (m: 'password' | 'code') => {
    setMode(m);
    setSentTo('');
    setCode('');
    setError('');
  };

  return (
    <AuthLayout>
      <h2 className="text-[22px] font-semibold tracking-tight">Sign in</h2>
      <p className="mt-1 text-[13.5px] text-ink-500">
        {sentTo ? `If ${sentTo} has an account, a 6-digit code is on its way. It expires in 10 minutes.` : 'Use your VFI Group work email.'}
      </p>
      <form onSubmit={submit} className="mt-6 space-y-4" noValidate>
        {!sentTo && (
          <Field label="Email">
            <Input type="email" autoComplete="username" autoFocus value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@vfigroup.org" invalid={!!error} />
          </Field>
        )}
        {mode === 'password' && (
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
        )}
        {sentTo && (
          <Field label="Sign-in code">
            <Input
              inputMode="numeric"
              autoComplete="one-time-code"
              autoFocus
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
              placeholder="000000"
              invalid={!!error}
              className="font-mono text-[18px] tracking-[0.4em]"
            />
          </Field>
        )}
        {error && <p className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-[13px] text-red-700" role="alert">{error}</p>}
        <Button type="submit" variant="primary" className="h-10 w-full" loading={busy}>
          {mode === 'code' && !sentTo ? 'Email me a code' : 'Sign in'} <ArrowRight className="h-4 w-4" />
        </Button>
      </form>
      {sentTo && (
        <div className="mt-3 flex justify-between text-[12.5px]">
          <button type="button" className="text-accent hover:underline disabled:text-ink-400 disabled:no-underline" disabled={wait > 0 || busy} onClick={() => void sendCode()}>
            {wait > 0 ? `Send again in ${wait}s` : 'Send a new code'}
          </button>
          <button type="button" className="text-ink-500 hover:text-ink" onClick={() => switchTo('code')}>
            Use a different email
          </button>
        </div>
      )}
      {(codeOn || mode === 'code') && (
        <Button className="mt-3 h-10 w-full" icon={mode === 'password' ? Mail : Lock} onClick={() => switchTo(mode === 'password' ? 'code' : 'password')}>
          {mode === 'password' ? 'Sign in with an email code (OTP)' : 'Sign in with password'}
        </Button>
      )}
      <p className="mt-6 flex gap-2 text-[12px] text-ink-500">
        <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0" />
        Forgot your password? {codeOn ? 'Sign in with an email code, or ask' : 'Ask'} your Admin to reset it.
      </p>
    </AuthLayout>
  );
}
