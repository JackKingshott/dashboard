'use client'

import { Area, AreaChart, Bar, BarChart, CartesianGrid, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { money, moneyShort } from '@/lib/money'

const axis = { fontSize: 11, fill: 'var(--faint)' }

function TipBox({ title, rows }: { title: string; rows: { label: string; value: string; color?: string }[] }) {
  return (
    <div className="min-w-36 rounded-lg border border-line bg-surface px-3 py-2 text-xs shadow-pop">
      <p className="mb-1 font-medium">{title}</p>
      {rows.map((r) => (
        <div key={r.label} className="flex items-center justify-between gap-4 text-muted">
          <span className="flex items-center gap-1.5">{r.color && <span className="size-2 rounded-sm" style={{ background: r.color }} />}{r.label}</span>
          <span className="num font-medium text-fg">{r.value}</span>
        </div>
      ))}
    </div>
  )
}

export function Legend({ items }: { items: { label: string; color: string }[] }) {
  return (
    <div className="flex flex-wrap items-center gap-3 text-xs text-muted">
      {items.map((i) => (
        <span key={i.label} className="flex items-center gap-1.5"><span className="size-2.5 rounded-sm" style={{ background: i.color }} />{i.label}</span>
      ))}
    </div>
  )
}

/** Money in vs money out by month: two series, so it carries a legend. */
export function InOutChart({ data, height = 220, inLabel = 'In', outLabel = 'Out' }: {
  data: { label: string; in: number; out: number; key: string }[]; height?: number; inLabel?: string; outLabel?: string
}) {
  return (
    <div>
      <Legend items={[{ label: inLabel, color: 'var(--series-1)' }, { label: outLabel, color: 'var(--series-2)' }]} />
      <div style={{ height }} className="mt-3 -ml-2">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} barGap={2} barCategoryGap="28%">
            <CartesianGrid vertical={false} stroke="var(--grid)" />
            <XAxis dataKey="label" tickLine={false} axisLine={{ stroke: 'var(--grid)' }} tick={axis} />
            <YAxis tickLine={false} axisLine={false} tick={axis} width={44} tickFormatter={(v) => moneyShort(v)} />
            <Tooltip cursor={{ fill: 'var(--surface-2)' }} content={({ active, payload }) => {
              if (!active || !payload?.length) return null
              const p = payload[0].payload as { label: string; in: number; out: number; key: string }
              return <TipBox title={p.key} rows={[
                { label: inLabel, value: money(p.in), color: 'var(--series-1)' },
                { label: outLabel, value: money(p.out), color: 'var(--series-2)' },
                { label: 'Net', value: money(p.in - p.out, { sign: true }) },
              ]} />
            }} />
            <Bar dataKey="in" fill="var(--series-1)" radius={[4, 4, 0, 0]} maxBarSize={24} />
            <Bar dataKey="out" fill="var(--series-2)" radius={[4, 4, 0, 0]} maxBarSize={24} />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  )
}

/** Single-series area over time, e.g. net worth or messages sent. */
export function TrendArea({ data, height = 180, format = (v: number) => String(v), name, target }: {
  data: { label: string; value: number; title?: string }[]; height?: number; format?: (v: number) => string; name: string; target?: number
}) {
  return (
    <div style={{ height }} className="-ml-2">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{ top: 8, right: 8 }}>
          <defs>
            <linearGradient id="ss-area" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--series-1)" stopOpacity={0.18} />
              <stop offset="100%" stopColor="var(--series-1)" stopOpacity={0} />
            </linearGradient>
          </defs>
          <CartesianGrid vertical={false} stroke="var(--grid)" />
          <XAxis dataKey="label" tickLine={false} axisLine={{ stroke: 'var(--grid)' }} tick={axis} minTickGap={24} />
          <YAxis tickLine={false} axisLine={false} tick={axis} width={44} tickFormatter={format} />
          {target != null && (
            <ReferenceLine y={target} stroke="var(--muted)" strokeDasharray="6 4" strokeWidth={1.5}
              label={{ value: `Target ${format(target)}`, position: 'insideTopRight', fill: 'var(--muted)', fontSize: 11 }} />
          )}
          <Tooltip cursor={{ stroke: 'var(--border-strong)' }} content={({ active, payload }) => {
            if (!active || !payload?.length) return null
            const p = payload[0].payload as { label: string; value: number; title?: string }
            return <TipBox title={p.title ?? p.label} rows={[{ label: name, value: format(p.value), color: 'var(--series-1)' }]} />
          }} />
          <Area type="monotone" dataKey="value" stroke="var(--series-1)" strokeWidth={2} fill="url(#ss-area)"
            activeDot={{ r: 4, stroke: 'var(--surface)', strokeWidth: 2 }} />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  )
}

/** Stacked daily columns per outreach channel (≤3 series, validated palette). */
export function StackedDaily({ data, series, height = 200 }: {
  data: Record<string, number | string>[]; series: { key: string; label: string }[]; height?: number
}) {
  const colors = ['var(--series-1)', 'var(--series-2)', 'var(--series-3)']
  const s = series.slice(0, 3)
  return (
    <div>
      <Legend items={s.map((x, i) => ({ label: x.label, color: colors[i] }))} />
      <div style={{ height }} className="mt-3 -ml-2">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} barCategoryGap="20%">
            <CartesianGrid vertical={false} stroke="var(--grid)" />
            <XAxis dataKey="label" tickLine={false} axisLine={{ stroke: 'var(--grid)' }} tick={axis} minTickGap={16} />
            <YAxis tickLine={false} axisLine={false} tick={axis} width={36} allowDecimals={false} />
            <Tooltip cursor={{ fill: 'var(--surface-2)' }} content={({ active, payload }) => {
              if (!active || !payload?.length) return null
              const p = payload[0].payload as Record<string, number | string>
              return <TipBox title={String(p.title ?? p.label)} rows={s.map((x, i) => ({ label: x.label, value: String(p[x.key] ?? 0), color: colors[i] }))} />
            }} />
            {s.map((x, i) => (
              <Bar key={x.key} dataKey={x.key} stackId="a" fill={colors[i]} maxBarSize={18}
                stroke="var(--surface)" strokeWidth={1}
                radius={i === s.length - 1 ? [4, 4, 0, 0] : [0, 0, 0, 0]} />
            ))}
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  )
}

/** Horizontal magnitude bars with the value at the tip (one series, no legend). */
export function RankBars({ rows, format = money, max }: {
  rows: { id: string; label: string; value: number; color?: string | null; sub?: string }[]; format?: (n: number) => string; max?: number
}) {
  const top = max ?? Math.max(1, ...rows.map((r) => r.value))
  return (
    <ul className="flex flex-col gap-3">
      {rows.map((r) => (
        <li key={r.id} className="group" title={`${r.label}: ${format(r.value)}`}>
          <div className="mb-1 flex items-center justify-between gap-3 text-[13px]">
            <span className="flex min-w-0 items-center gap-2">
              {r.color && <span className="size-2 shrink-0 rounded-full" style={{ background: r.color }} />}
              <span className="truncate">{r.label}</span>
              {r.sub && <span className="shrink-0 text-xs text-faint">{r.sub}</span>}
            </span>
            <span className="num shrink-0 font-medium">{format(r.value)}</span>
          </div>
          <div className="h-1.5 rounded-full bg-surface-2">
            <div className="h-full rounded-full bg-[var(--series-1)] transition-[width] duration-500" style={{ width: `${Math.max(1.5, (r.value / top) * 100)}%` }} />
          </div>
        </li>
      ))}
    </ul>
  )
}
