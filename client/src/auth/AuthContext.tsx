import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import type { User } from '@vfi/shared';
import { api, setAuthErrorHandler } from '@/api/client';

interface AuthState {
  user: User | null;
  /** True until the first /auth/me check finishes. */
  loading: boolean;
  login: (email: string, password: string) => Promise<User>;
  logout: () => Promise<void>;
  setUser: (u: User | null) => void;
  refresh: () => Promise<void>;
}

const Ctx = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const qc = useQueryClient();

  const refresh = useCallback(async () => {
    try {
      const r = await api.get<{ user: User | null }>('/auth/me');
      setUser(r.user);
    } catch {
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  useEffect(() => {
    setAuthErrorHandler((err) => {
      if (err.status === 401) {
        setUser(null);
        qc.clear();
      } else if (err.code === 'PASSWORD_CHANGE_REQUIRED') {
        setUser((u) => (u ? { ...u, mustChangePassword: true } : u));
      }
    });
    return () => setAuthErrorHandler(null);
  }, [qc]);

  const login = useCallback(
    async (email: string, password: string) => {
      const r = await api.post<{ user: User }>('/auth/login', { email, password });
      qc.clear();
      setUser(r.user);
      return r.user;
    },
    [qc],
  );

  const logout = useCallback(async () => {
    await api.post('/auth/logout').catch(() => undefined);
    setUser(null);
    qc.clear();
  }, [qc]);

  const value = useMemo(() => ({ user, loading, login, logout, setUser, refresh }), [user, loading, login, logout, refresh]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAuth() {
  const c = useContext(Ctx);
  if (!c) throw new Error('useAuth must be used inside AuthProvider');
  return c;
}

/** The signed-in user (only call inside authenticated routes). */
export function useMe(): User {
  const { user } = useAuth();
  return user as User;
}
