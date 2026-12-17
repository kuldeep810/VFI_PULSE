// Server state via TanStack Query. Socket events (see realtime.ts) invalidate these keys live.
import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import type {
  ActivityFeedItem,
  AppNotification,
  Department,
  Draft,
  Settings,
  Ticket,
  TicketListItem,
  User,
} from '@vfi/shared';
import { DEFAULT_SETTINGS } from '@vfi/shared';
import { api } from './client';
import { useAuth } from '@/auth/AuthContext';

export const qk = {
  tickets: ['tickets'] as const,
  ticket: (id: string) => ['ticket', id] as const,
  activity: (p: object) => ['activity', p] as const,
  users: ['users'] as const,
  departments: ['departments'] as const,
  settings: ['settings'] as const,
  notifications: ['notifications'] as const,
  drafts: ['drafts'] as const,
};

/** All tickets the signed-in user can see (light rows). Dashboards, lists and reports derive from this. */
export function useTickets() {
  const { user } = useAuth();
  const q = useQuery({ queryKey: qk.tickets, queryFn: () => api.get<{ tickets: TicketListItem[] }>('/tickets').then((r) => r.tickets), enabled: !!user });
  return { tickets: q.data ?? [], isLoading: q.isLoading, error: q.error };
}

export function useTicket(id: string | undefined) {
  return useQuery({
    queryKey: qk.ticket(id ?? ''),
    queryFn: () => api.get<{ ticket: Ticket }>(`/tickets/${id}`).then((r) => r.ticket),
    enabled: !!id,
    retry: false,
  });
}

export function useActivity(params: { limit?: number; assigneeId?: string; mine?: boolean } = {}) {
  const { user } = useAuth();
  const qs = new URLSearchParams();
  qs.set('limit', String(params.limit ?? 8));
  if (params.assigneeId) qs.set('assigneeId', params.assigneeId);
  if (params.mine) qs.set('mine', '1');
  const q = useQuery({
    queryKey: qk.activity(params),
    queryFn: () => api.get<{ items: ActivityFeedItem[] }>(`/activity?${qs}`).then((r) => r.items),
    enabled: !!user,
  });
  return { items: q.data ?? [], isLoading: q.isLoading };
}

export function useUsers() {
  const { user } = useAuth();
  const q = useQuery({ queryKey: qk.users, queryFn: () => api.get<{ users: User[] }>('/users').then((r) => r.users), enabled: !!user, staleTime: 60_000 });
  return q.data ?? [];
}

export function useDepartments() {
  const { user } = useAuth();
  const q = useQuery({
    queryKey: qk.departments,
    queryFn: () => api.get<{ departments: Department[] }>('/departments').then((r) => r.departments),
    enabled: !!user,
    staleTime: 60_000,
  });
  return q.data ?? [];
}

export function useSettings(): Settings {
  const { user } = useAuth();
  const q = useQuery({
    queryKey: qk.settings,
    queryFn: () => api.get<{ settings: Settings }>('/settings').then((r) => r.settings),
    enabled: !!user,
    staleTime: 60_000,
  });
  return q.data ?? DEFAULT_SETTINGS;
}

export function useNotifications() {
  const { user } = useAuth();
  const q = useQuery({
    queryKey: qk.notifications,
    queryFn: () => api.get<{ notifications: AppNotification[] }>('/notifications').then((r) => r.notifications),
    enabled: !!user,
  });
  return q.data ?? [];
}

export function useDrafts() {
  const { user } = useAuth();
  const q = useQuery({
    queryKey: qk.drafts,
    queryFn: () => api.get<{ drafts: Draft[] }>('/drafts').then((r) => r.drafts),
    enabled: !!user && user.role !== 'employee',
  });
  return q.data ?? [];
}

/** Name/department lookups (prototype `Ke`). */
export function useLookup() {
  const users = useUsers();
  const departments = useDepartments();
  return useMemo(() => {
    const u = new Map(users.map((x) => [x.id, x]));
    const d = new Map(departments.map((x) => [x.id, x]));
    return {
      user: (id?: string | null) => (id ? u.get(id) : undefined),
      userName: (id?: string | null) => (id === 'system' ? 'System' : (id && u.get(id)?.name) || '—'),
      dept: (id?: string | null) => (id ? d.get(id) : undefined),
      deptName: (id?: string | null) => (id && d.get(id)?.name) || '—',
    };
  }, [users, departments]);
}
