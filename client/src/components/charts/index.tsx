// Chart components — same Recharts configuration as the prototype.
import { Bar, BarChart, CartesianGrid, Cell, Line, LineChart, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import type { Priority, TicketStatus } from '@vfi/shared';
import { cx } from '@/lib/format';
import { CHART, PRIORITY_UI, STATUS_UI } from '@/lib/ui-meta';

function ChartTooltip({ active, payload, label }: any) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-md border border-stone-line bg-white px-3 py-2 text-[12px] shadow-pop">
      {label && <div className="mb-1 font-medium text-ink">{label}</div>}
      {payload.map((p: any) => (
        <div key={p.name} className="flex items-center gap-2 text-ink-700">
          <span className="h-2 w-2 rounded-full" style={{ background: p.color }} />
          <span className="flex-1">{p.name}</span>
          <span className="font-medium text-ink tabular">{p.value}</span>
        </div>
      ))}
    </div>
  );
}

export function Legend({ items }: { items: { label: string; color: string }[] }) {
  return (
    <div className="flex flex-wrap gap-x-4 gap-y-1 text-[12px] text-ink-700">
      {items.map((i) => (
        <span key={i.label} className="inline-flex items-center gap-1.5">
          <span className="inline-block h-[3px] w-4 rounded" style={{ background: i.color }} />
          {i.label}
        </span>
      ))}
    </div>
  );
}

/** Daily created vs completed line chart. */
export function CreatedVsCompletedChart({ data, height = 240 }: { data: { label: string; created: number; completed: number }[]; height?: number }) {
  const interval = data.length > 20 ? Math.ceil(data.length / 8) - 1 : data.length > 10 ? 1 : 0;
  const dot = (fill: string) => (data.length <= 14 ? { r: 3, strokeWidth: 0, fill } : false);
  return (
    <div>
      <Legend items={[{ label: 'Created', color: CHART.blue }, { label: 'Completed', color: CHART.green }]} />
      <div style={{ height }} className="-ml-3 mt-2">
        <ResponsiveContainer>
          <LineChart data={data} margin={{ top: 8, right: 12, bottom: 0, left: 0 }}>
            <CartesianGrid stroke={CHART.grid} vertical={false} />
            <XAxis dataKey="label" tick={CHART.tick} tickLine={false} axisLine={{ stroke: CHART.grid }} interval={interval} />
            <YAxis allowDecimals={false} tick={CHART.tick} tickLine={false} axisLine={false} width={32} />
            <Tooltip content={<ChartTooltip />} cursor={{ stroke: '#B5B0A8', strokeDasharray: '3 3' }} />
            <Line isAnimationActive={false} type="monotone" dataKey="created" name="Created" stroke={CHART.blue} strokeWidth={2} dot={dot(CHART.blue)} activeDot={{ r: 4.5, stroke: '#fff', strokeWidth: 2 }} />
            <Line isAnimationActive={false} type="monotone" dataKey="completed" name="Completed" stroke={CHART.green} strokeWidth={2} dot={dot(CHART.green)} activeDot={{ r: 4.5, stroke: '#fff', strokeWidth: 2 }} />
          </LineChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

/** Status donut with legend and percentages. */
export function StatusDonut({ data, onSelect }: { data: { status: TicketStatus; value: number }[]; onSelect?: (s: TicketStatus) => void }) {
  const total = data.reduce((n, d) => n + d.value, 0);
  const nonZero = data.filter((d) => d.value > 0);
  return (
    <div className="flex flex-col items-center gap-4">
      <div className="relative h-[170px] w-[170px] shrink-0">
        <ResponsiveContainer>
          <PieChart>
            <Pie data={nonZero} dataKey="value" nameKey="status" innerRadius={56} outerRadius={80} stroke="#fff" strokeWidth={2} paddingAngle={0} isAnimationActive={false}>
              {nonZero.map((d) => (
                <Cell key={d.status} fill={STATUS_UI[d.status].chart} style={{ cursor: onSelect ? 'pointer' : 'default' }} onClick={() => onSelect?.(d.status)} />
              ))}
            </Pie>
            <Tooltip
              content={({ active, payload }: any) =>
                active && payload?.length ? (
                  <div className="rounded-md border border-stone-line bg-white px-3 py-2 text-[12px] shadow-pop">
                    {STATUS_UI[payload[0].name as TicketStatus].label}: <b className="tabular">{payload[0].value}</b>
                  </div>
                ) : null
              }
            />
          </PieChart>
        </ResponsiveContainer>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
          <span className="text-[24px] font-semibold leading-none tabular">{total}</span>
          <span className="mt-1 text-[11.5px] text-ink-500">tickets</span>
        </div>
      </div>
      <ul className="w-full space-y-1.5">
        {data.map((d) => (
          <li key={d.status}>
            <button onClick={() => onSelect?.(d.status)} className="flex w-full items-center gap-2.5 rounded px-1.5 py-1 text-[13px] hover:bg-ivory-100">
              <span className="h-2.5 w-2.5 rounded-sm" style={{ background: STATUS_UI[d.status].chart }} />
              <span className="flex-1 whitespace-nowrap text-left text-ink-700">{STATUS_UI[d.status].label}</span>
              <span className="font-medium tabular">{d.value}</span>
              <span className="w-10 text-right text-[12px] text-ink-500 tabular">{total ? Math.round((d.value / total) * 100) : 0}%</span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

export interface BarRow {
  key: string;
  label: string;
  value: number;
  danger?: number;
  sub?: string;
}

/** Horizontal bars with an optional red "danger" segment (prototype `Vv`). */
export function BarList({ rows, max, onSelect, suffix }: { rows: BarRow[]; max?: number; onSelect?: (key: string) => void; suffix?: string }) {
  const m = max ?? Math.max(1, ...rows.map((r) => r.value));
  return (
    <ul className="space-y-2.5">
      {rows.map((r) => (
        <li key={r.key}>
          <button onClick={() => onSelect?.(r.key)} className="group block w-full text-left" title={`${r.label}: ${r.value + (r.danger || 0)}${suffix || ''}`}>
            <div className="flex items-baseline justify-between gap-2 text-[12.5px]">
              <span className="truncate text-ink-700 group-hover:text-ink">{r.label}</span>
              <span className="shrink-0 font-medium text-ink tabular">
                {r.value + (r.danger || 0)}
                {suffix}
                {r.sub && <span className="ml-1.5 font-normal text-ink-500">{r.sub}</span>}
              </span>
            </div>
            <div className="mt-1 flex h-2 w-full gap-[2px] overflow-hidden rounded-full bg-stone-soft">
              <div className="h-full rounded-full bg-accent/85 transition-all group-hover:bg-accent" style={{ width: `${(r.value / m) * 100}%` }} />
              {!!r.danger && <div className="h-full rounded-full bg-red-600/80" style={{ width: `${(r.danger / m) * 100}%` }} />}
            </div>
          </button>
        </li>
      ))}
    </ul>
  );
}

/** Open vs completed bars per priority (prototype `Uee`). */
export function PriorityBars({ rows }: { rows: { priority: Priority; open: number; completed: number; total: number }[] }) {
  const m = Math.max(1, ...rows.map((r) => r.total));
  return (
    <ul className="space-y-3">
      {rows.map((r) => (
        <li key={r.priority}>
          <div className="flex items-baseline justify-between text-[12.5px]">
            <span className="text-ink-700">{PRIORITY_UI[r.priority].label}</span>
            <span className="text-ink-500 tabular">
              <b className="font-medium text-ink">{r.open}</b> open · {r.completed} done
            </span>
          </div>
          <div className="mt-1 flex h-2 w-full gap-[2px] overflow-hidden rounded-full bg-stone-soft" title={`${r.open} open, ${r.completed} completed`}>
            <div className="h-full rounded-full" style={{ width: `${(r.open / m) * 100}%`, background: PRIORITY_UI[r.priority].chart }} />
            <div className="h-full rounded-full bg-ink-300/60" style={{ width: `${(r.completed / m) * 100}%` }} />
          </div>
        </li>
      ))}
    </ul>
  );
}

/** Grouped completed vs open bars per employee (prototype `cx`). */
export function CompletedOpenChart({ data, height = 280 }: { data: { first: string; name: string; completed: number; open: number }[]; height?: number }) {
  return (
    <div>
      <Legend items={[{ label: 'Completed', color: CHART.green }, { label: 'Open', color: CHART.blue }]} />
      <div style={{ height }} className="-ml-3 mt-2">
        <ResponsiveContainer>
          <BarChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: 0 }} barGap={2} barCategoryGap="28%">
            <CartesianGrid stroke={CHART.grid} vertical={false} />
            <XAxis dataKey="first" tick={CHART.tick} tickLine={false} axisLine={{ stroke: CHART.grid }} interval={0} />
            <YAxis allowDecimals={false} tick={CHART.tick} tickLine={false} axisLine={false} width={28} />
            <Tooltip content={<ChartTooltip />} cursor={{ fill: 'rgba(31,30,28,0.04)' }} labelFormatter={(_: any, p: any) => p?.[0]?.payload?.name} />
            <Bar isAnimationActive={false} dataKey="completed" name="Completed" fill={CHART.green} radius={[4, 4, 0, 0]} maxBarSize={18} />
            <Bar isAnimationActive={false} dataKey="open" name="Open" fill={CHART.blue} radius={[4, 4, 0, 0]} maxBarSize={18} />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

/** Single-series vertical bar chart (prototype `yh`). */
export function SimpleBarChart({
  data,
  dataKey,
  nameKey,
  color = CHART.blue,
  height = 240,
  label,
  className,
}: {
  data: Record<string, unknown>[];
  dataKey: string;
  nameKey: string;
  color?: string;
  height?: number;
  label?: string;
  className?: string;
}) {
  return (
    <div style={{ height }} className={cx('-ml-3', className)}>
      <ResponsiveContainer>
        <BarChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
          <CartesianGrid stroke={CHART.grid} vertical={false} />
          <XAxis dataKey={nameKey} tick={CHART.tick} tickLine={false} axisLine={{ stroke: CHART.grid }} interval={0} />
          <YAxis allowDecimals={false} tick={CHART.tick} tickLine={false} axisLine={false} width={32} />
          <Tooltip content={<ChartTooltip />} cursor={{ fill: 'rgba(31,30,28,0.04)' }} />
          <Bar isAnimationActive={false} dataKey={dataKey} name={label} fill={color} radius={[4, 4, 0, 0]} maxBarSize={28} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
