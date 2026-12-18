import { Fragment, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Link, useLocation } from 'react-router-dom';
import {
  AlertTriangle,
  Bell,
  BarChart3,
  ChevronDown,
  ChevronRight,
  LayoutDashboard,
  ListChecks,
  LogOut,
  Menu,
  MessageSquare,
  PlusSquare,
  Search,
  Settings as SettingsIcon,
  ShieldCheck,
  Ticket as TicketIcon,
  User as UserIcon,
  Users,
  X,
} from 'lucide-react';
import { can, canApproveTicket, ROLE_LABELS, visiblePeople } from '@vfi/shared';
import { api } from '@/api/client';
import { useConversations, useLookup, useNotifications, useTickets, useUsers } from '@/api/hooks';
import { useAuth, useMe } from '@/auth/AuthContext';
import { Avatar, Button } from '@/components/ui';
import { useRun } from '@/components/ui/toast';
import { cx, timeAgo } from '@/lib/format';
import { paths, useGo } from '@/lib/nav';
import { useTicketsPath } from '@/lib/ticket-filters';

export function Logo({ inverted }: { inverted?: boolean }) {
  return (
    <svg width="28" height="28" viewBox="0 0 28 28" aria-hidden="true">
      <rect width="28" height="28" rx="6" fill={inverted ? '#FAF8F4' : '#1F1E1C'} />
      <path d="M5 15h4l2.5-6 4 11 2.5-5H23" stroke={inverted ? '#1F1E1C' : '#FAF8F4'} strokeWidth="1.8" fill="none" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function Brand() {
  return (
    <div className="flex items-center gap-2.5">
      <Logo />
      <div className="leading-tight">
        <div className="text-[14px] font-semibold tracking-tight text-ink">VFI Pulse</div>
        <div className="text-[11px] text-ink-500">VFI Group · Tasks &amp; Tickets</div>
      </div>
    </div>
  );
}

/** Sidebar items for the current role, with live badges (prototype `TE`). */
function useNavItems() {
  const me = useMe();
  const { tickets } = useTickets();
  const notifications = useNotifications();
  const { conversations } = useConversations();
  const ticketsPath = useTicketsPath();
  return useMemo(() => {
    const unreadMessages = conversations.reduce((n, c) => n + c.unread, 0);
    const unread = notifications.filter((n) => !n.read).length;
    const pending = tickets.filter((t) => t.status === 'awaiting_approval' && canApproveTicket(me, t)).length;
    const mine = tickets.filter((t) => t.assigneeId === me.id && (t.status === 'new' || t.status === 'revision_required')).length;
    return [
      { key: 'overview', to: paths.overview, label: 'Overview', icon: LayoutDashboard },
      can(me, 'view_team_tickets') && { key: 'tickets', to: ticketsPath, label: 'All Tickets', icon: TicketIcon },
      can(me, 'has_own_tasks') && { key: 'my-tasks', to: paths.myTasks, label: 'My Tasks', icon: ListChecks, badge: mine },
      can(me, 'create_task') && { key: 'create', to: paths.create, label: 'Create Task', icon: PlusSquare },
      can(me, 'approve') && { key: 'approvals', to: paths.approvals, label: 'Approvals', icon: ShieldCheck, badge: pending },
      me.role !== 'employee' && { key: 'employees', to: paths.employees, label: 'Employees', icon: Users },
      can(me, 'view_reports') && { key: 'reports', to: paths.reports, label: 'Reports & Analytics', icon: BarChart3 },
      { key: 'messages', to: paths.messages, label: 'Messages', icon: MessageSquare, badge: unreadMessages },
      { key: 'notifications', to: paths.notifications, label: 'Notifications', icon: Bell, badge: unread },
      { key: 'settings', to: paths.settings, label: 'Settings', icon: SettingsIcon },
    ].filter(Boolean) as { key: string; to: string; label: string; icon: typeof Bell; badge?: number }[];
  }, [me, tickets, notifications, conversations, ticketsPath]);
}

function useActiveKey() {
  const { pathname } = useLocation();
  const me = useMe();
  const seg = pathname.split('/')[1] || 'overview';
  if (seg === 'tickets' && pathname.split('/')[2]) return me.role === 'employee' ? 'my-tasks' : 'tickets';
  return seg;
}

function Sidebar({ onNavigate }: { onNavigate?: () => void }) {
  const me = useMe();
  const { logout } = useAuth();
  const items = useNavItems();
  const active = useActiveKey();
  const go = useGo();
  return (
    <div className="flex h-full flex-col">
      <div className="px-4 pb-5 pt-4">
        <Brand />
      </div>
      <nav className="scroll-thin flex-1 space-y-0.5 overflow-y-auto px-2.5" aria-label="Main">
        {items.map((it) => (
          <Link
            key={it.key}
            to={it.to}
            onClick={onNavigate}
            className={cx(
              'group flex w-full items-center gap-2.5 rounded-md px-2.5 py-[7px] text-[13.5px] transition-colors',
              active === it.key ? 'bg-white font-medium text-ink shadow-card ring-1 ring-stone-line' : 'text-ink-700 hover:bg-white/60 hover:text-ink',
            )}
            aria-current={active === it.key ? 'page' : undefined}
          >
            <it.icon className={cx('h-4 w-4', active === it.key ? 'text-accent' : 'text-ink-400 group-hover:text-ink-500')} strokeWidth={1.9} />
            <span className="flex-1 text-left">{it.label}</span>
            {!!it.badge && (
              <span className={cx('rounded-full px-1.5 text-[11px] leading-[18px] tabular', it.key === 'notifications' || it.key === 'messages' ? 'bg-accent text-white' : 'bg-ink/[0.07] text-ink-700')}>
                {it.badge}
              </span>
            )}
          </Link>
        ))}
      </nav>
      <div className="border-t border-stone-line p-3">
        <div className="flex items-center gap-2.5 rounded-md px-1.5 py-1.5">
          <Avatar user={me} size={32} />
          <div className="min-w-0 flex-1">
            <div className="truncate text-[13px] font-medium text-ink">{me.name}</div>
            <div className="truncate text-[11.5px] text-ink-500">
              {[ROLE_LABELS[me.role], me.designation].filter(Boolean).join(' · ')}
            </div>
          </div>
        </div>
        <div className="mt-1.5 grid grid-cols-2 gap-1">
          <button
            onClick={() => {
              go(paths.settings);
              onNavigate?.();
            }}
            className="flex items-center justify-center gap-1.5 rounded-md py-1.5 text-[12.5px] text-ink-700 hover:bg-white/70"
          >
            <UserIcon className="h-3.5 w-3.5" />
            Profile
          </button>
          <button onClick={() => void logout()} className="flex items-center justify-center gap-1.5 rounded-md py-1.5 text-[12.5px] text-ink-700 hover:bg-white/70">
            <LogOut className="h-3.5 w-3.5" />
            Log out
          </button>
        </div>
      </div>
    </div>
  );
}

const PAGE_LABELS: Record<string, string> = {
  overview: 'Overview',
  tickets: 'All Tickets',
  'my-tasks': 'My Tasks',
  create: 'Create Task',
  approvals: 'Approvals',
  employees: 'Employees',
  reports: 'Reports & Analytics',
  messages: 'Messages',
  notifications: 'Notifications',
  settings: 'Settings',
};

function useBreadcrumbs() {
  const { pathname } = useLocation();
  const me = useMe();
  const { tickets } = useTickets();
  const lk = useLookup();
  const [, seg = '', id] = pathname.split('/');
  const home = { label: 'VFI Pulse', to: paths.overview };
  if (seg === 'tickets' && id) {
    const t = tickets.find((x) => x.id === id || x.ticketNo === id);
    const parent = me.role === 'employee' ? { label: 'My Tasks', to: paths.myTasks } : { label: 'All Tickets', to: paths.tickets };
    return [home, parent, { label: t?.ticketNo || 'Ticket' }];
  }
  if (seg === 'employees' && id) return [home, { label: 'Employees', to: paths.employees }, { label: lk.userName(id) }];
  if (seg === 'messages' && id) return [home, { label: 'Messages', to: paths.messages }, { label: lk.userName(id) }];
  const label = PAGE_LABELS[seg || 'overview'] ?? 'VFI Pulse';
  return [home, { label }];
}

function GlobalSearch() {
  const me = useMe();
  const { tickets } = useTickets();
  const users = useUsers();
  const lk = useLookup();
  const go = useGo();
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const click = (e: MouseEvent) => box.current && !box.current.contains(e.target as Node) && setOpen(false);
    const key = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        input.current?.focus();
        setOpen(true);
      }
    };
    document.addEventListener('mousedown', click);
    window.addEventListener('keydown', key);
    return () => {
      document.removeEventListener('mousedown', click);
      window.removeEventListener('keydown', key);
    };
  }, []);
  const res = useMemo(() => {
    if (q.trim().length < 2) return { tickets: [], people: [] };
    const s = q.toLowerCase();
    return {
      tickets: tickets.filter((t) => t.ticketNo.toLowerCase().includes(s) || t.title.toLowerCase().includes(s)).slice(0, 6),
      people: me.role === 'employee' ? [] : visiblePeople(me, users).filter((u) => `${u.name} ${u.empCode}`.toLowerCase().includes(s)).slice(0, 4),
    };
  }, [q, me, tickets, users]);
  const any = res.tickets.length + res.people.length > 0;
  const pick = (to: string) => {
    go(to);
    setOpen(false);
    setQ('');
  };
  return (
    <div ref={box} className="relative w-full max-w-md">
      <Search className="absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-400" />
      <input
        ref={input}
        value={q}
        onChange={(e) => {
          setQ(e.target.value);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        placeholder="Search tickets, titles, people…"
        className="h-9 w-full rounded-md border border-stone-line bg-ivory-50 pl-8 pr-14 text-[13.5px] placeholder:text-ink-400 focus:border-accent/50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-accent/15"
        aria-label="Global search"
      />
      <kbd className="absolute right-2 top-1/2 hidden -translate-y-1/2 rounded border border-stone-line bg-white px-1.5 text-[10.5px] text-ink-400 md:block">Ctrl K</kbd>
      {open && q.trim().length >= 2 && (
        <div className="absolute z-40 mt-1 w-full animate-fade overflow-hidden rounded-lg border border-stone-line bg-white shadow-pop">
          {!any && <div className="px-3 py-4 text-[13px] text-ink-500">No results for “{q}”</div>}
          {res.tickets.length > 0 && <div className="px-3 pb-1 pt-2.5 text-[11px] font-medium uppercase tracking-wide text-ink-400">Tickets</div>}
          {res.tickets.map((t) => (
            <button key={t.id} onClick={() => pick(paths.ticket(t.id))} className="flex w-full items-center gap-3 px-3 py-2 text-left hover:bg-ivory-100">
              <span className="shrink-0 font-mono text-[11.5px] text-ink-500">{t.ticketNo}</span>
              <span className="flex-1 truncate text-[13px]">{t.title}</span>
              <span className="hidden shrink-0 text-[12px] text-ink-500 sm:block">{lk.userName(t.assigneeId)}</span>
            </button>
          ))}
          {res.people.length > 0 && <div className="px-3 pb-1 pt-2.5 text-[11px] font-medium uppercase tracking-wide text-ink-400">People</div>}
          {res.people.map((u) => (
            <button key={u.id} onClick={() => pick(paths.employee(u.id))} className="flex w-full items-center gap-2.5 px-3 py-2 text-left hover:bg-ivory-100">
              <Avatar user={u} size={22} />
              <span className="flex-1 truncate text-[13px]">{u.name}</span>
              <span className="text-[12px] text-ink-500">{u.empCode}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function NotificationBell() {
  const notifications = useNotifications();
  const go = useGo();
  const run = useRun();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const h = (e: MouseEvent) => ref.current && !ref.current.contains(e.target as Node) && setOpen(false);
    document.addEventListener('mousedown', h);
    return () => document.removeEventListener('mousedown', h);
  }, []);
  const unread = notifications.filter((n) => !n.read).length;
  return (
    <div ref={ref} className="relative">
      <button onClick={() => setOpen((o) => !o)} className="relative flex h-9 w-9 items-center justify-center rounded-md text-ink-700 hover:bg-stone-soft" aria-label={`Notifications, ${unread} unread`}>
        <Bell className="h-[18px] w-[18px]" strokeWidth={1.9} />
        {unread > 0 && (
          <span className="absolute -right-0.5 -top-0.5 min-w-[18px] rounded-full bg-accent px-1 text-center text-[10.5px] font-semibold leading-[18px] text-white tabular">
            {unread > 99 ? '99+' : unread}
          </span>
        )}
      </button>
      {open && (
        <div className="absolute right-0 z-40 mt-1 w-[min(360px,calc(100vw-1.5rem))] animate-fade rounded-lg border border-stone-line bg-white shadow-pop">
          <div className="flex items-center justify-between border-b border-stone-line px-4 py-2.5">
            <span className="text-[13.5px] font-semibold">Notifications</span>
            <span className="text-[12px] text-ink-500">{unread} unread</span>
          </div>
          <ul className="scroll-thin max-h-[360px] overflow-y-auto">
            {notifications.length === 0 && <li className="px-4 py-6 text-center text-[13px] text-ink-500">You're all caught up</li>}
            {notifications.slice(0, 8).map((n) => (
              <li key={n.id}>
                <button
                  onClick={() => {
                    if (!n.read) void run(() => api.post(`/notifications/${n.id}/read`), undefined, [['notifications']]);
                    if (n.ticketId) go(paths.ticket(n.ticketId));
                    setOpen(false);
                  }}
                  className={cx('flex w-full gap-2.5 border-b border-stone-line/60 px-4 py-2.5 text-left hover:bg-ivory-100', !n.read && 'bg-accent-50/40')}
                >
                  <span className={cx('mt-1.5 h-2 w-2 shrink-0 rounded-full', n.read ? 'bg-transparent' : 'bg-accent')} />
                  <span className="min-w-0 flex-1">
                    <span className="block text-[13px] font-medium text-ink">{n.title}</span>
                    <span className="block truncate text-[12.5px] text-ink-500">{n.message}</span>
                    <span className="mt-0.5 block text-[11.5px] text-ink-400">{timeAgo(n.createdAt)}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
          <button
            onClick={() => {
              go(paths.notifications);
              setOpen(false);
            }}
            className="w-full rounded-b-lg px-4 py-2.5 text-center text-[13px] font-medium text-accent hover:bg-ivory-100"
          >
            View all notifications
          </button>
        </div>
      )}
    </div>
  );
}

function AccountMenu() {
  const me = useMe();
  const { logout } = useAuth();
  const go = useGo();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const h = (e: MouseEvent) => ref.current && !ref.current.contains(e.target as Node) && setOpen(false);
    document.addEventListener('mousedown', h);
    return () => document.removeEventListener('mousedown', h);
  }, []);
  return (
    <div ref={ref} className="relative">
      <button onClick={() => setOpen((o) => !o)} className="flex items-center gap-2 rounded-md py-1 pl-1 pr-2 hover:bg-stone-soft" aria-label="Account menu">
        <Avatar user={me} size={28} />
        <span className="hidden text-left leading-tight lg:block">
          <span className="block text-[12.5px] font-medium">{me.name.split(' ')[0]}</span>
          <span className="block text-[11px] text-ink-500">{ROLE_LABELS[me.role]}</span>
        </span>
        <ChevronDown className="h-3.5 w-3.5 text-ink-400" />
      </button>
      {open && (
        <div className="absolute right-0 z-40 mt-1 w-72 animate-fade rounded-lg border border-stone-line bg-white shadow-pop">
          <div className="flex items-center gap-3 border-b border-stone-line px-3.5 py-3">
            <Avatar user={me} size={34} />
            <div className="min-w-0">
              <div className="truncate text-[13px] font-medium">{me.name}</div>
              <div className="truncate text-[12px] text-ink-500">{me.email}</div>
              <div className="truncate text-[11.5px] text-ink-400">
                {[ROLE_LABELS[me.role], me.designation].filter(Boolean).join(' · ')}
              </div>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-1 p-1.5">
            <button
              onClick={() => {
                go(paths.settings);
                setOpen(false);
              }}
              className="rounded-md py-1.5 text-[12.5px] hover:bg-ivory-100"
            >
              Profile settings
            </button>
            <button onClick={() => void logout()} className="rounded-md py-1.5 text-[12.5px] hover:bg-ivory-100">
              Log out
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  const me = useMe();
  const go = useGo();
  const crumbs = useBreadcrumbs();
  const { pathname } = useLocation();
  const [menu, setMenu] = useState(false);
  const [offline, setOffline] = useState(!navigator.onLine);
  useEffect(() => setMenu(false), [pathname]);
  useEffect(() => {
    const on = () => setOffline(false);
    const off = () => setOffline(true);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    return () => {
      window.removeEventListener('online', on);
      window.removeEventListener('offline', off);
    };
  }, []);
  return (
    <div className="flex h-full">
      <aside className="hidden w-[244px] shrink-0 border-r border-stone-line bg-ivory-100/70 md:block">
        <Sidebar />
      </aside>
      {menu && (
        <div className="fixed inset-0 z-50 md:hidden">
          <div className="absolute inset-0 bg-ink/30" onClick={() => setMenu(false)} />
          <aside className="absolute inset-y-0 left-0 w-[272px] animate-fade bg-ivory-100 shadow-pop">
            <button onClick={() => setMenu(false)} className="absolute right-3 top-4 p-1 text-ink-500" aria-label="Close menu">
              <X className="h-4 w-4" />
            </button>
            <Sidebar onNavigate={() => setMenu(false)} />
          </aside>
        </div>
      )}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 border-b border-stone-line bg-ivory/90 backdrop-blur">
          <div className="flex h-14 items-center gap-3 px-4 md:px-6">
            <button className="-ml-1.5 p-1.5 text-ink-700 md:hidden" onClick={() => setMenu(true)} aria-label="Open menu">
              <Menu className="h-5 w-5" />
            </button>
            <div className="hidden w-[320px] min-w-0 shrink-0 lg:block">
              <nav className="flex items-center gap-1 text-[12px] text-ink-500" aria-label="Breadcrumb">
                {crumbs.map((c, i) => (
                  <Fragment key={i}>
                    {i > 0 && <ChevronRight className="h-3 w-3 text-ink-300" />}
                    {'to' in c && c.to ? (
                      <button onClick={() => go(c.to!)} className="whitespace-nowrap hover:text-ink">
                        {c.label}
                      </button>
                    ) : (
                      <span className="truncate text-ink-700">{c.label}</span>
                    )}
                  </Fragment>
                ))}
              </nav>
              <div className="truncate text-[14px] font-semibold leading-tight">{crumbs[crumbs.length - 1].label}</div>
            </div>
            <div className="flex flex-1 justify-center">
              <GlobalSearch />
            </div>
            <div className="flex items-center gap-1.5">
              {can(me, 'create_task') && (
                <>
                  <Button variant="primary" icon={PlusSquare} onClick={() => go(paths.create)} className="hidden sm:inline-flex">
                    New task
                  </Button>
                  <button onClick={() => go(paths.create)} className="flex h-9 w-9 items-center justify-center rounded-md bg-accent text-white sm:hidden" aria-label="New task">
                    <PlusSquare className="h-4 w-4" />
                  </button>
                </>
              )}
              <NotificationBell />
              <AccountMenu />
            </div>
          </div>
        </header>
        {offline && (
          <div className="flex items-center gap-2 border-b border-amber-200 bg-amber-50 px-6 py-2 text-[12.5px] text-amber-900">
            <AlertTriangle className="h-4 w-4" />
            You're offline — changes can't be saved until the connection is back.
          </div>
        )}
        <main id="main-scroll" className="scroll-thin flex-1 overflow-y-auto">
          <div className="mx-auto max-w-[1360px] px-4 py-6 md:px-6 md:py-7">{children}</div>
        </main>
      </div>
    </div>
  );
}

