// Display helpers — same output as the prototype.
import { parseYMD } from '@vfi/shared';

/** Join class names, skipping falsy values. */
export const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(' ');

/** "05 Dec 2026" from a YYYY-MM-DD date or ISO timestamp. */
export const fmtDate = (v?: string | null) =>
  v ? (v.length === 10 ? parseYMD(v) : new Date(v)).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) : '—';

/** "05 Dec 2026, 14:32" */
export const fmtDateTime = (v?: string | null) => {
  if (!v) return '—';
  const d = new Date(v);
  return `${d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })}, ${d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}`;
};

/** "just now", "5m ago", "3h ago", "2d ago", then a date. */
export const timeAgo = (v: string) => {
  const s = Math.round((Date.now() - new Date(v).getTime()) / 1000);
  if (s < 45) return 'just now';
  const m = Math.round(s / 60);
  if (m < 60) return `${m}m ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h}h ago`;
  const d = Math.round(h / 24);
  return d < 30 ? `${d}d ago` : fmtDate(v);
};

export const fmtBytes = (n: number) => (n < 1024 ? `${n} B` : n < 1024 * 1024 ? `${(n / 1024).toFixed(0)} KB` : `${(n / 1024 / 1024).toFixed(1)} MB`);

export const initials = (name: string) =>
  name
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0])
    .join('')
    .toUpperCase();

export const greeting = () => {
  const h = new Date().getHours();
  return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
};

/** CSV text from an array of flat objects (Excel-friendly quoting). */
export function toCsv(rows: Record<string, unknown>[]) {
  if (!rows.length) return '';
  const esc = (v: unknown) => {
    const s = v == null ? '' : String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const keys = Object.keys(rows[0]);
  return [keys.map(esc).join(','), ...rows.map((r) => keys.map((k) => esc(r[k])).join(','))].join('\n');
}
