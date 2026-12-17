import type { Priority, TicketStatus } from '@vfi/shared';
import { PRIORITY_META, STATUS_CHART, STATUS_LABELS } from '@vfi/shared';

/** Tailwind classes per status — identical to the prototype. */
export const STATUS_UI: Record<TicketStatus | 'overdue', { label: string; dot: string; badge: string; chart: string }> = {
  new: { label: STATUS_LABELS.new, dot: 'bg-sky-500', badge: 'bg-sky-50 text-sky-800 ring-sky-200', chart: STATUS_CHART.new },
  in_progress: { label: STATUS_LABELS.in_progress, dot: 'bg-amber-500', badge: 'bg-amber-50 text-amber-800 ring-amber-200', chart: STATUS_CHART.in_progress },
  awaiting_approval: {
    label: STATUS_LABELS.awaiting_approval,
    dot: 'bg-indigo-500',
    badge: 'bg-indigo-50 text-indigo-800 ring-indigo-200',
    chart: STATUS_CHART.awaiting_approval,
  },
  revision_required: {
    label: STATUS_LABELS.revision_required,
    dot: 'bg-orange-600',
    badge: 'bg-orange-50 text-orange-800 ring-orange-200',
    chart: STATUS_CHART.revision_required,
  },
  completed: { label: STATUS_LABELS.completed, dot: 'bg-emerald-600', badge: 'bg-emerald-50 text-emerald-800 ring-emerald-200', chart: STATUS_CHART.completed },
  overdue: { label: STATUS_LABELS.overdue, dot: 'bg-red-600', badge: 'bg-red-50 text-red-700 ring-red-200', chart: STATUS_CHART.overdue },
};

export const PRIORITY_UI: Record<Priority, { label: string; cls: string; bar: string; rank: number; chart: string }> = {
  low: { ...PRIORITY_META.low, cls: 'text-ink-500 bg-stone-soft ring-stone-line', bar: 'bg-ink-300' },
  medium: { ...PRIORITY_META.medium, cls: 'text-sky-800 bg-sky-50 ring-sky-200', bar: 'bg-sky-500' },
  high: { ...PRIORITY_META.high, cls: 'text-orange-800 bg-orange-50 ring-orange-200', bar: 'bg-orange-500' },
  urgent: { ...PRIORITY_META.urgent, cls: 'text-red-700 bg-red-50 ring-red-200', bar: 'bg-red-600' },
};

/** Chart styling constants from the prototype. */
export const CHART = {
  tick: { fontSize: 11.5, fill: '#8E8A83' },
  grid: '#EEEAE3',
  blue: '#2F56A6',
  green: '#3E9A6B',
};
