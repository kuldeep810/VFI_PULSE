import { lazy, Suspense, type ReactNode } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { ShieldAlert } from 'lucide-react';
import { can, type Permission, type User } from '@vfi/shared';
import { useRealtime } from '@/api/realtime';
import { useAuth, useMe } from '@/auth/AuthContext';
import { Button, EmptyState, Spinner } from '@/components/ui';
import { Toasts } from '@/components/ui/toast';
import { AppShell } from '@/layout/AppShell';
import { paths, useGo } from '@/lib/nav';
import ChangePassword from '@/pages/ChangePassword';
import Login from '@/pages/Login';

const Overview = lazy(() => import('@/pages/overview/Overview'));
const Tickets = lazy(() => import('@/pages/Tickets'));
const TicketDetail = lazy(() => import('@/pages/TicketDetail'));
const MyTasks = lazy(() => import('@/pages/MyTasks'));
const CreateTask = lazy(() => import('@/pages/CreateTask'));
const Approvals = lazy(() => import('@/pages/Approvals'));
const Employees = lazy(() => import('@/pages/Employees'));
const EmployeeProfile = lazy(() => import('@/pages/EmployeeProfile'));
const Departments = lazy(() => import('@/pages/Departments'));
const Reports = lazy(() => import('@/pages/reports/Reports'));
const Notifications = lazy(() => import('@/pages/Notifications'));
const Settings = lazy(() => import('@/pages/settings/Settings'));

export function NoAccess() {
  const go = useGo();
  return (
    <EmptyState
      icon={ShieldAlert}
      title="You don't have access to this page"
      body="Your role does not include this module."
      action={<Button onClick={() => go(paths.overview)}>Go to overview</Button>}
    />
  );
}

/** Route guard by permission (or custom check). */
function Allow({ perm, when, children }: { perm?: Permission; when?: (u: User) => boolean; children: ReactNode }) {
  const me = useMe();
  const ok = (perm ? can(me, perm) : true) && (when ? when(me) : true);
  return ok ? <>{children}</> : <NoAccess />;
}

function AuthedApp() {
  useRealtime();
  return (
    <AppShell>
      <Suspense fallback={<Spinner />}>
        <Routes>
          <Route path="/" element={<Overview />} />
          <Route path="/tickets" element={<Allow perm="view_team_tickets"><Tickets /></Allow>} />
          <Route path="/tickets/:id" element={<TicketDetail />} />
          <Route path="/my-tasks" element={<Allow perm="has_own_tasks"><MyTasks /></Allow>} />
          <Route path="/create" element={<Allow perm="create_task"><CreateTask /></Allow>} />
          <Route path="/approvals" element={<Allow perm="approve"><Approvals /></Allow>} />
          <Route path="/employees" element={<Allow when={(u) => u.role !== 'employee'}><Employees /></Allow>} />
          <Route path="/employees/:id" element={<Allow when={(u) => u.role !== 'employee'}><EmployeeProfile /></Allow>} />
          <Route path="/departments" element={<Allow when={(u) => u.role !== 'employee'}><Departments /></Allow>} />
          <Route path="/reports" element={<Allow perm="view_reports"><Reports /></Allow>} />
          <Route path="/notifications" element={<Notifications />} />
          <Route path="/settings" element={<Settings />} />
          <Route path="/login" element={<Navigate to="/" replace />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Suspense>
    </AppShell>
  );
}

export default function App() {
  const { user, loading } = useAuth();
  let content: ReactNode;
  if (loading) content = <Spinner label="Loading VFI Pulse…" />;
  else if (!user) content = <Login />;
  else if (user.mustChangePassword) content = <ChangePassword />;
  else content = <AuthedApp />;
  return (
    <>
      {content}
      <Toasts />
    </>
  );
}
