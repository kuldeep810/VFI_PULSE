import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';
import { X } from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import { ApiError } from '@/api/client';
import { cx } from '@/lib/format';

export interface Toast {
  id: number;
  kind: 'success' | 'error' | 'info';
  title: string;
  body?: string;
}

interface ToastApi {
  toast: (t: Omit<Toast, 'id'>) => void;
  dismiss: (id: number) => void;
  toasts: Toast[];
}

const Ctx = createContext<ToastApi | null>(null);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const dismiss = useCallback((id: number) => setToasts((ts) => ts.filter((t) => t.id !== id)), []);
  const toast = useCallback((t: Omit<Toast, 'id'>) => {
    const id = Date.now() + Math.random();
    setToasts((ts) => [...ts.slice(-3), { ...t, id }]);
    setTimeout(() => setToasts((ts) => ts.filter((x) => x.id !== id)), t.kind === 'error' ? 6000 : 3800);
  }, []);
  const value = useMemo(() => ({ toast, dismiss, toasts }), [toast, dismiss, toasts]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useToast() {
  const c = useContext(Ctx);
  if (!c) throw new Error('useToast must be used inside ToastProvider');
  return c.toast;
}

export function Toasts() {
  const c = useContext(Ctx)!;
  return (
    <div className="pointer-events-none fixed left-1/2 top-[68px] z-[60] -translate-x-1/2 flex w-[min(380px,calc(100vw-2rem))] flex-col gap-2" aria-live="polite">
      {c.toasts.map((t) => (
        <div key={t.id} className="pointer-events-auto flex items-start gap-3 rounded-lg border border-stone-line bg-white px-4 py-3 shadow-pop animate-rise">
          <span className={cx('mt-1 h-2 w-2 shrink-0 rounded-full', t.kind === 'success' ? 'bg-emerald-600' : t.kind === 'error' ? 'bg-red-600' : 'bg-accent')} />
          <div className="min-w-0 flex-1">
            <p className="text-[13.5px] font-medium text-ink">{t.title}</p>
            {t.body && <p className="mt-0.5 break-words text-[12.5px] text-ink-500">{t.body}</p>}
          </div>
          <button onClick={() => c.dismiss(t.id)} className="text-ink-400 hover:text-ink" aria-label="Dismiss">
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      ))}
    </div>
  );
}

/**
 * Run a server action like the prototype's `run`: shows a success toast, or an
 * "Action not completed" toast with the server's message. Refreshes affected data.
 * Resolves to the result, or undefined when it failed.
 */
export function useRun() {
  const toast = useToast();
  const qc = useQueryClient();
  return useCallback(
    async <T,>(fn: () => Promise<T>, success?: { title: string; body?: string }, invalidate: string[][] = [['tickets'], ['ticket'], ['activity']]) => {
      try {
        const out = await fn();
        if (success) toast({ kind: 'success', ...success });
        await Promise.all(invalidate.map((k) => qc.invalidateQueries({ queryKey: k })));
        return out;
      } catch (e) {
        const msg = e instanceof ApiError ? e.message : 'Something went wrong. Please try again.';
        toast({ kind: 'error', title: 'Action not completed', body: msg });
        return undefined;
      }
    },
    [toast, qc],
  );
}
