import { useEffect } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { io } from 'socket.io-client';
import { useAuth } from '@/auth/AuthContext';
import { qk } from './hooks';

/** Keeps dashboards, lists, badges and open tickets live across users and tabs. */
export function useRealtime() {
  const { user, refresh } = useAuth();
  const qc = useQueryClient();
  const userId = user?.id;
  const ready = !!userId && !user?.mustChangePassword;

  useEffect(() => {
    if (!ready) return;
    const socket = io({ path: '/socket.io', withCredentials: true, transports: ['websocket', 'polling'] });
    let timer: ReturnType<typeof setTimeout> | null = null;
    const pending = new Set<string>();
    // Coalesce bursts (e.g. a task assigned to 10 people) into one refresh.
    const flush = () => {
      timer = null;
      void qc.invalidateQueries({ queryKey: qk.tickets });
      void qc.invalidateQueries({ queryKey: ['activity'] });
      for (const id of pending) void qc.invalidateQueries({ queryKey: qk.ticket(id) });
      pending.clear();
    };
    socket.on('ticket:changed', ({ id }: { id: string }) => {
      if (id) pending.add(id);
      if (!timer) timer = setTimeout(flush, 250);
    });
    socket.on('notification:new', () => void qc.invalidateQueries({ queryKey: qk.notifications }));
    socket.on('directory:changed', () => {
      void qc.invalidateQueries({ queryKey: qk.users });
      void qc.invalidateQueries({ queryKey: qk.departments });
      void qc.invalidateQueries({ queryKey: qk.settings });
      void refresh();
    });
    socket.on('session:revoked', () => void refresh());
    // After a reconnect, catch up on anything missed while offline.
    socket.io.on('reconnect', () => void qc.invalidateQueries());
    return () => {
      if (timer) clearTimeout(timer);
      socket.disconnect();
    };
  }, [ready, userId, qc, refresh]);
}
