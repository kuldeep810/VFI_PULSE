import { useState, type FormEvent } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ArrowRight, Bell, Building2, Check, Flag, Hash, Info, Landmark, Plus, ShieldCheck, Tags, User as UserIcon, Users, X } from 'lucide-react';
import {
  formatTicketNo,
  NOTIFICATION_CHANNELS,
  NOTIFICATION_TYPES,
  PERMISSION_LABELS,
  PERMISSIONS,
  PRIORITIES,
  ROLE_LABELS,
  type NotificationType,
  type Permission,
  type PrioritySetting,
  type Role,
  type Settings as SettingsT,
  type User,
} from '@vfi/shared';
import { api } from '@/api/client';
import { useDepartments, useLookup, useSettings, useTickets, useUsers } from '@/api/hooks';
import { useAuth, useMe } from '@/auth/AuthContext';
import { Avatar, Button, Card, Field, Input, Modal, PageHeader, PriorityBadge, Select, Td, Th } from '@/components/ui';
import { useRun } from '@/components/ui/toast';
import { cx } from '@/lib/format';
import { paths, useGo } from '@/lib/nav';
import { PasswordForm } from '@/pages/ChangePassword';

const ROLES: Role[] = ['super_admin', 'manager', 'employee'];
const TIMEZONES = ['Asia/Kolkata', 'Asia/Dubai', 'Europe/London', 'Europe/Berlin', 'America/New_York', 'Asia/Singapore'];

const SECTIONS = [
  { key: 'profile', label: 'My profile', icon: UserIcon },
  { key: 'notifications', label: 'Notification preferences', icon: Bell },
  { key: 'users', label: 'User management', icon: Users, admin: true },
  { key: 'roles', label: 'Roles & permissions', icon: ShieldCheck },
  { key: 'departments', label: 'Department settings', icon: Building2, admin: true },
  { key: 'categories', label: 'Task categories', icon: Tags, admin: true },
  { key: 'priorities', label: 'Priority settings', icon: Flag, admin: true },
  { key: 'ticket', label: 'Ticket number configuration', icon: Hash, admin: true },
  { key: 'org', label: 'Organisation profile', icon: Landmark, admin: true },
] as const;

type SectionKey = (typeof SECTIONS)[number]['key'];

function Toggle({ on, onChange, disabled, label }: { on: boolean; onChange?: (v: boolean) => void; disabled?: boolean; label: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange?.(!on)}
      className={cx('relative h-5 w-9 shrink-0 rounded-full transition', on ? 'bg-accent' : 'bg-ink-300/60', disabled && 'cursor-not-allowed opacity-40')}
    >
      <span className={cx('absolute top-0.5 h-4 w-4 rounded-full bg-white shadow transition-all', on ? 'left-[18px]' : 'left-0.5')} />
    </button>
  );
}

/** Saves a partial settings patch; the server's validation message is shown on failure. */
function useSaveSettings() {
  const run = useRun();
  return (patch: Partial<SettingsT>, title: string, body?: string) =>
    run(() => api.patch<{ settings: SettingsT }>('/settings', patch), { title, body }, [['settings']]);
}

// ---------------------------------------------------------------- My profile
function ProfileEditModal({ me, onClose }: { me: User; onClose: () => void }) {
  const { setUser } = useAuth();
  const run = useRun();
  const [name, setName] = useState(me.name);
  const [phone, setPhone] = useState(me.phone ?? '');
  const [busy, setBusy] = useState(false);
  const save = async () => {
    setBusy(true);
    const r = await run(() => api.patch<{ user: User }>('/auth/me', { name, phone }), { title: 'Profile updated' }, [['users']]);
    setBusy(false);
    if (r) {
      setUser({ ...me, ...r.user });
      onClose();
    }
  };
  return (
    <Modal
      open
      onClose={onClose}
      title="Edit profile"
      width="max-w-md"
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" onClick={save} loading={busy} disabled={!name.trim()}>
            Save changes
          </Button>
        </>
      }
    >
      <div className="grid gap-4">
        <Field label="Full name" required error={!name.trim() ? 'Name is required' : undefined}>
          <Input value={name} onChange={(e) => setName(e.target.value)} invalid={!name.trim()} />
        </Field>
        <Field label="Phone">
          <Input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+91 …" />
        </Field>
        <p className="flex gap-1.5 text-[12px] text-ink-500">
          <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          Email, department, role and designation are managed by your Super Admin.
        </p>
      </div>
    </Modal>
  );
}

function ProfileSection({ isAdmin }: { isAdmin: boolean }) {
  const me = useMe();
  const lk = useLookup();
  const [editing, setEditing] = useState(false);
  return (
    <>
      <Card
        title="My profile"
        action={
          <Button size="sm" onClick={() => setEditing(true)}>
            Edit profile
          </Button>
        }
      >
        <div className="flex items-center gap-4">
          <Avatar user={me} size={56} />
          <div>
            <div className="text-[16px] font-semibold">{me.name}</div>
            <div className="text-[13px] text-ink-500">
              {me.designation} · {ROLE_LABELS[me.role]}
            </div>
          </div>
        </div>
        <dl className="mt-5 grid gap-x-6 gap-y-3 text-[13px] sm:grid-cols-2">
          {[
            ['Employee ID', me.empCode],
            ['Email', me.email],
            ['Phone', me.phone || '—'],
            ['Department', lk.deptName(me.departmentId)],
            ['Reporting manager', lk.userName(me.managerId)],
            ['Account status', me.status === 'active' ? 'Active' : 'Inactive'],
          ].map(([k, v]) => (
            <div key={k}>
              <dt className="text-ink-500">{k}</dt>
              <dd className="mt-0.5">{v}</dd>
            </div>
          ))}
        </dl>
        {!isAdmin && (
          <p className="mt-5 flex gap-1.5 text-[12px] text-ink-500">
            <Info className="mt-0.5 h-3.5 w-3.5" />
            Department, role and designation are managed by your Super Admin.
          </p>
        )}
      </Card>
      <Card title="Password" sub="Changing your password signs you out on other devices">
        <div className="max-w-sm">
          <PasswordForm />
        </div>
      </Card>
      {editing && <ProfileEditModal me={me} onClose={() => setEditing(false)} />}
    </>
  );
}

// ---------------------------------------------------------------- Notifications
function NotificationsSection() {
  const me = useMe();
  const { setUser } = useAuth();
  const run = useRun();
  const prefs = me.notificationPrefs ?? {};
  const toggle = async (type: NotificationType, enabled: boolean, label: string) => {
    const r = await run(
      () => api.patch<{ user: User }>('/auth/me/notification-prefs', { type, enabled }),
      { title: enabled ? 'Notifications on' : 'Notifications off', body: label },
      [],
    );
    if (r) setUser({ ...me, ...r.user });
  };
  return (
    <>
      <Card title="Delivery channels" sub="How notifications reach you">
        <ul className="divide-y divide-stone-line">
          {NOTIFICATION_CHANNELS.map((c) => (
            <li key={c.key} className="flex items-center gap-3 py-2.5">
              <div className="flex-1">
                <div className="text-[13.5px] font-medium">{c.label}</div>
                <div className="text-[12px] text-ink-500">{c.note}</div>
              </div>
              <Toggle on={c.enabled} disabled={!c.enabled || c.key === 'in_app'} label={c.label} />
            </li>
          ))}
        </ul>
      </Card>
      <Card title="In-app notifications" sub="Choose which events notify you">
        <ul className="divide-y divide-stone-line">
          {NOTIFICATION_TYPES.map((n) => (
            <li key={n.key} className="flex items-center gap-3 py-2.5">
              <div className="flex-1">
                <div className="text-[13.5px]">{n.label}</div>
                <div className="text-[12px] text-ink-500">{n.desc}</div>
              </div>
              <Toggle on={prefs[n.key] !== false} onChange={(v) => void toggle(n.key, v, n.label)} label={n.label} />
            </li>
          ))}
        </ul>
      </Card>
    </>
  );
}

// ---------------------------------------------------------------- Users
function UsersSection() {
  const me = useMe();
  const users = useUsers();
  const lk = useLookup();
  const go = useGo();
  const run = useRun();
  const changeRole = (u: User, role: Role) => {
    const managedDeptIds = role === 'manager' ? (u.managedDeptIds.length ? u.managedDeptIds : [u.departmentId]) : [];
    void run(() => api.patch(`/users/${u.id}`, { role, managedDeptIds }), { title: 'Role updated', body: `${u.name} → ${ROLE_LABELS[role]}` }, [['users']]);
  };
  return (
    <Card
      title="User management"
      sub="Change roles here; full editing, password resets and new accounts in Employees"
      pad={false}
      action={
        <Button size="sm" onClick={() => go(paths.employees)}>
          Open employees <ArrowRight className="h-3.5 w-3.5" />
        </Button>
      }
    >
      <div className="scroll-thin overflow-x-auto">
        <table className="w-full min-w-[640px]">
          <thead>
            <tr>
              <Th>User</Th>
              <Th>Department</Th>
              <Th>Role</Th>
              <Th>Authorised scope</Th>
              <Th>Status</Th>
            </tr>
          </thead>
          <tbody>
            {users.map((u) => (
              <tr key={u.id}>
                <Td>
                  <span className="inline-flex items-center gap-2">
                    <Avatar user={u} size={24} />
                    {u.name}
                  </span>
                </Td>
                <Td>{lk.deptName(u.departmentId)}</Td>
                <Td>
                  <div className="w-36">
                    <Select value={u.role} disabled={u.id === me.id} onChange={(e) => changeRole(u, e.target.value as Role)} aria-label={`Role for ${u.name}`}>
                      {(['employee', 'manager', 'super_admin'] as Role[]).map((r) => (
                        <option key={r} value={r}>
                          {ROLE_LABELS[r]}
                        </option>
                      ))}
                    </Select>
                  </div>
                </Td>
                <Td className="text-ink-700">
                  {u.role === 'super_admin' ? 'All departments' : u.role === 'manager' ? u.managedDeptIds.map((d) => lk.dept(d)?.code).join(', ') : 'Own tasks'}
                </Td>
                <Td>{u.status === 'active' ? 'Active' : 'Inactive'}</Td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  );
}

// ---------------------------------------------------------------- Roles
function RolesSection() {
  return (
    <Card title="Roles & permissions" sub="Enforced in the UI and on the server for every change" pad={false}>
      <div className="scroll-thin overflow-x-auto">
        <table className="w-full min-w-[560px]">
          <thead>
            <tr>
              <Th>Permission</Th>
              {ROLES.map((r) => (
                <Th key={r} className="text-center">
                  {ROLE_LABELS[r]}
                </Th>
              ))}
            </tr>
          </thead>
          <tbody>
            {(Object.keys(PERMISSION_LABELS) as Permission[]).map((p) => (
              <tr key={p}>
                <Td>{PERMISSION_LABELS[p]}</Td>
                {ROLES.map((r) => (
                  <Td key={r} className="text-center">
                    {PERMISSIONS[r].includes(p) ? <Check className="mx-auto h-4 w-4 text-emerald-700" /> : <X className="mx-auto h-4 w-4 text-ink-300" />}
                  </Td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="border-t border-stone-line px-4 py-3 text-[12px] text-ink-500">
        Managers act only within their authorised departments. No one can approve their own submission. Employees cannot set a ticket to Completed.
      </p>
    </Card>
  );
}

// ---------------------------------------------------------------- Departments
function DepartmentsSection() {
  const departments = useDepartments();
  const users = useUsers();
  const lk = useLookup();
  const go = useGo();
  return (
    <Card
      title="Department settings"
      pad={false}
      action={
        <Button size="sm" onClick={() => go(paths.departments)}>
          Manage departments <ArrowRight className="h-3.5 w-3.5" />
        </Button>
      }
    >
      <div className="scroll-thin overflow-x-auto">
        <table className="w-full">
          <thead>
            <tr>
              <Th>Code</Th>
              <Th>Department</Th>
              <Th>Head</Th>
              <Th>Authorised managers</Th>
            </tr>
          </thead>
          <tbody>
            {departments.map((d) => (
              <tr key={d.id}>
                <Td className="font-mono text-[12px]">{d.code}</Td>
                <Td>{d.name}</Td>
                <Td>{lk.userName(d.headId)}</Td>
                <Td className="text-ink-700">
                  {users
                    .filter((u) => u.role === 'manager' && u.managedDeptIds.includes(d.id))
                    .map((u) => u.name)
                    .join(', ') || 'Super Admin only'}
                </Td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  );
}

// ---------------------------------------------------------------- Categories
function CategoriesSection({ settings }: { settings: SettingsT }) {
  const save = useSaveSettings();
  const [name, setName] = useState('');
  const add = async (e: FormEvent) => {
    e.preventDefault();
    const n = name.trim();
    if (!n || settings.categories.some((c) => c.toLowerCase() === n.toLowerCase())) return;
    if (await save({ categories: [...settings.categories, n] }, 'Category added', n)) setName('');
  };
  return (
    <Card title="Task categories" sub="Shown in Create Task. Existing tickets keep their category.">
      <div className="flex flex-wrap gap-2">
        {settings.categories.map((c) => (
          <span key={c} className="inline-flex items-center gap-1.5 rounded-full border border-stone-line bg-ivory-50 py-1 pl-3 pr-1.5 text-[13px]">
            {c}
            <button
              onClick={() => settings.categories.length > 1 && void save({ categories: settings.categories.filter((x) => x !== c) }, 'Category removed', c)}
              disabled={settings.categories.length <= 1}
              title={settings.categories.length <= 1 ? 'Keep at least one category' : undefined}
              className="rounded-full p-0.5 text-ink-400 hover:bg-stone-soft hover:text-red-600 disabled:cursor-not-allowed disabled:opacity-40"
              aria-label={`Remove ${c}`}
            >
              <X className="h-3 w-3" />
            </button>
          </span>
        ))}
      </div>
      <form className="mt-4 flex gap-2" onSubmit={add}>
        <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="New category name" className="max-w-xs" maxLength={60} />
        <Button variant="primary" icon={Plus} type="submit">
          Add
        </Button>
      </form>
    </Card>
  );
}

// ---------------------------------------------------------------- Priorities
function PrioritiesSection({ settings }: { settings: SettingsT }) {
  const save = useSaveSettings();
  const [list, setList] = useState<PrioritySetting[]>(settings.priorities);
  return (
    <Card
      title="Priority settings"
      sub="Target turnaround pre-fills the due date when creating a task"
      action={
        <Button size="sm" variant="primary" onClick={() => void save({ priorities: list }, 'Priority settings saved')}>
          Save
        </Button>
      }
    >
      <ul className="divide-y divide-stone-line">
        {PRIORITIES.map((p) => {
          const s = list.find((x) => x.key === p);
          if (!s) return null;
          return (
            <li key={p} className="flex flex-wrap items-center gap-4 py-3">
              <span className="w-24">
                <PriorityBadge p={p} />
              </span>
              <label className="flex items-center gap-2 text-[13px] text-ink-700">
                Target
                <Input
                  type="number"
                  min={1}
                  max={60}
                  value={s.targetDays}
                  onChange={(e) => setList(list.map((x) => (x.key === p ? { ...x, targetDays: Math.max(1, Math.min(60, Number(e.target.value) || 1)) } : x)))}
                  className="w-20"
                />
                days
              </label>
            </li>
          );
        })}
      </ul>
    </Card>
  );
}

// ---------------------------------------------------------------- Ticket numbering
function TicketSection({ settings }: { settings: SettingsT }) {
  const save = useSaveSettings();
  const { tickets } = useTickets();
  const [v, setV] = useState({ prefix: settings.ticketPrefix, pad: settings.ticketPadding, next: settings.nextSeq });
  return (
    <Card
      title="Ticket number configuration"
      action={
        <Button size="sm" variant="primary" onClick={() => void save({ ticketPrefix: v.prefix, ticketPadding: v.pad, nextSeq: v.next }, 'Ticket numbering saved')}>
          Save
        </Button>
      }
    >
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label="Prefix" hint="2–16 capital letters, digits or hyphens.">
          <Input value={v.prefix} onChange={(e) => setV({ ...v, prefix: e.target.value.toUpperCase() })} maxLength={16} />
        </Field>
        <Field label="Digits">
          <Input type="number" min={3} max={8} value={v.pad} onChange={(e) => setV({ ...v, pad: Number(e.target.value) })} />
        </Field>
        <Field label="Next sequence number" hint="Can only move forward — numbers are never reused.">
          <Input type="number" min={settings.nextSeq} value={v.next} onChange={(e) => setV({ ...v, next: Number(e.target.value) })} />
        </Field>
      </div>
      <div className="mt-4 rounded-md bg-ivory-100 px-4 py-3">
        <div className="text-[12px] text-ink-500">Next ticket will be</div>
        <div className="font-mono text-[18px] font-semibold">
          {formatTicketNo(v.prefix || 'VFI-TKT', new Date().getFullYear(), v.next || 1, Math.max(1, Math.min(8, v.pad || 4)))}
        </div>
        <div className="mt-1 text-[12px] text-ink-500">Format: PREFIX-YEAR-SEQUENCE. {tickets.length} tickets issued so far.</div>
      </div>
    </Card>
  );
}

// ---------------------------------------------------------------- Organisation
function OrgSection({ settings }: { settings: SettingsT }) {
  const save = useSaveSettings();
  const [o, setO] = useState({
    orgName: settings.orgName,
    orgShortName: settings.orgShortName,
    orgEmail: settings.orgEmail,
    orgAddress: settings.orgAddress,
    timezone: settings.timezone,
    dueSoonHours: settings.dueSoonHours,
  });
  const zones = TIMEZONES.includes(o.timezone) ? TIMEZONES : [o.timezone, ...TIMEZONES];
  return (
    <Card
      title="Organisation profile"
      action={
        <Button size="sm" variant="primary" onClick={() => void save(o, 'Organisation profile saved')}>
          Save
        </Button>
      }
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Organisation name">
          <Input value={o.orgName} onChange={(e) => setO({ ...o, orgName: e.target.value })} />
        </Field>
        <Field label="Short name">
          <Input value={o.orgShortName} onChange={(e) => setO({ ...o, orgShortName: e.target.value })} />
        </Field>
        <Field label="Contact email">
          <Input type="email" value={o.orgEmail} onChange={(e) => setO({ ...o, orgEmail: e.target.value })} />
        </Field>
        <Field label="Time zone" hint="Used for due dates and the daily overdue check. The server's TZ setting must match.">
          <Select value={o.timezone} onChange={(e) => setO({ ...o, timezone: e.target.value })}>
            {zones.map((z) => (
              <option key={z}>{z}</option>
            ))}
          </Select>
        </Field>
        <Field label="Address" className="sm:col-span-2">
          <Input value={o.orgAddress} onChange={(e) => setO({ ...o, orgAddress: e.target.value })} />
        </Field>
        <Field label="Deadline alert window (hours)" hint="Employees get a 'deadline approaching' notification this long before the due date ends.">
          <Input type="number" min={1} max={168} value={o.dueSoonHours} onChange={(e) => setO({ ...o, dueSoonHours: Math.max(1, Number(e.target.value) || 24) })} />
        </Field>
      </div>
    </Card>
  );
}

// ---------------------------------------------------------------- Page
export default function Settings() {
  const me = useMe();
  const settings = useSettings();
  const [params, setParams] = useSearchParams();
  const isAdmin = me.role === 'super_admin';
  const visible = SECTIONS.filter((s) => !('admin' in s) || isAdmin);
  const requested = params.get('section') as SectionKey | null;
  const section: SectionKey = visible.some((s) => s.key === requested) ? requested! : 'profile';
  const setSection = (k: SectionKey) => setParams(k === 'profile' ? {} : { section: k }, { replace: true });
  // Remount editable sections when the server copy changes so forms show saved values.
  const settingsKey = JSON.stringify(settings);

  return (
    <div className="animate-fade">
      <PageHeader title="Settings" sub={isAdmin ? 'System configuration and your preferences' : 'Your profile and preferences'} />
      <div className="grid gap-5 lg:grid-cols-[240px_minmax(0,1fr)]">
        <nav className="scroll-thin flex gap-1 overflow-x-auto lg:flex-col lg:overflow-visible" aria-label="Settings sections">
          {visible.map((s) => (
            <button
              key={s.key}
              onClick={() => setSection(s.key)}
              className={cx(
                'flex shrink-0 items-center gap-2.5 rounded-md px-3 py-2 text-left text-[13px]',
                section === s.key ? 'bg-white font-medium shadow-card ring-1 ring-stone-line' : 'text-ink-700 hover:bg-white/60',
              )}
            >
              <s.icon className={cx('h-4 w-4', section === s.key ? 'text-accent' : 'text-ink-400')} />
              {s.label}
            </button>
          ))}
        </nav>
        <div className="min-w-0 space-y-5">
          {section === 'profile' && <ProfileSection isAdmin={isAdmin} />}
          {section === 'notifications' && <NotificationsSection />}
          {section === 'users' && isAdmin && <UsersSection />}
          {section === 'roles' && <RolesSection />}
          {section === 'departments' && isAdmin && <DepartmentsSection />}
          {section === 'categories' && isAdmin && <CategoriesSection settings={settings} />}
          {section === 'priorities' && isAdmin && <PrioritiesSection key={settingsKey} settings={settings} />}
          {section === 'ticket' && isAdmin && <TicketSection key={settingsKey} settings={settings} />}
          {section === 'org' && isAdmin && <OrgSection key={settingsKey} settings={settings} />}
        </div>
      </div>
    </div>
  );
}
