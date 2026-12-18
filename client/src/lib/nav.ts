import { useCallback } from 'react';
import { useNavigate } from 'react-router-dom';

/** App routes (the prototype's hash routes, as real URLs). */
export const paths = {
  overview: '/',
  tickets: '/tickets',
  myTasks: '/my-tasks',
  create: '/create',
  approvals: '/approvals',
  employees: '/employees',
  reports: '/reports',
  messages: '/messages',
  messagesWith: (userId: string) => `/messages/${userId}`,
  notifications: '/notifications',
  settings: '/settings',
  ticket: (id: string) => `/tickets/${id}`,
  employee: (id: string) => `/employees/${id}`,
  createFromDraft: (draftId: string) => `/create?draft=${draftId}`,
};

/** Navigate and scroll the main pane to the top, like the prototype's `go`. */
export function useGo() {
  const navigate = useNavigate();
  return useCallback(
    (to: string) => {
      navigate(to);
      document.getElementById('main-scroll')?.scrollTo({ top: 0 });
    },
    [navigate],
  );
}
