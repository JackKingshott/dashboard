'use client'

import { useMemo, useState } from 'react'
import Link from 'next/link'
import { format, parseISO } from 'date-fns'
import { Settings2 } from 'lucide-react'
import { Card, CardHeader, PageHeader, Segmented, Stat } from '@/components/ui'
import { StackedDaily } from '@/components/charts'
import { OutreachLogger } from '@/components/outreach-logger'
import { useRows } from '@/lib/db/hooks'
import { addDaysIso, monthStart, today, weekStart } from '@/lib/dates'
import { lastDays, outreachTotals } from '@/lib/metrics'
import { pct } from '@/lib/money'
import { useChannels } from '@/lib/settings'

type Period = 'week' | 'month' | '30' | '90'

export default function OutreachPage() {
  const [channels] = useChannels()
  const [period, setPeriod] = useState<Period>('30')
  const from = { week: weekStart(), month: monthStart(), '30': addDaysIso(today(), -29), '90': addDaysIso(today(), -89) }[period]
  const prevFrom = { week: addDaysIso(weekStart(), -7), month: addDaysIso(monthStart(), -30), '30': addDaysIso(today(), -59), '90': addDaysIso(today(), -179) }[period]

  const { data: allLogs } = useRows('outreach_logs', { filters: [{ col: 'date', op: 'gte', value: addDaysIso(today(), -180) }] })
  const { data: leads } = useRows('leads')
  const logs = allLogs.filter((l) => l.date >= from && l.date <= today())
  const prev = allLogs.filter((l) => l.date >= prevFrom && l.date < from)
  const t = outreachTotals(logs)
  const p = outreachTotals(prev)

  const leadsIn = leads.filter((l) => (l.created_at ?? '').slice(0, 10) >= from)
  const won = leads.filter((l) => l.stage === 'won' && l.stage_changed_at.slice(0, 10) >= from)
  const delta = (a: number, b: number) => (b ? { value: `${a >= b ? '+' : ''}${pct((a - b) / b)}`, good: a >= b } : null)

  const days = period === '90' ? 90 : period === 'month' ? new Date().getDate() : period === 'week' ? ((new Date().getDay() + 6) % 7) + 1 : 30
  const chart = useMemo(() => lastDays(Math.max(days, 7)).map((d) => {
    const row: Record<string, number | string> = { label: format(parseISO(d), days > 31 ? 'd MMM' : 'd'), title: format(parseISO(d), 'EEE d MMM') }
    for (const c of channels) row[c.id] = allLogs.filter((l) => l.date === d && l.channel === c.id).reduce((s, l) => s + l.sent, 0)
    return row
  }), [allLogs, channels, days])

  const funnel = [
    { label: 'Sent', value: t.sent },
    { label: 'Replies', value: t.replies },
    { label: 'Calls booked', value: t.calls },
    { label: 'New leads', value: leadsIn.length },
    { label: 'Won', value: won.length },
  ]

  return (
    <div>
      <PageHeader title="Outreach" sub="Volume in, conversations out. Track it daily, fix the leaks weekly."
        actions={<Segmented size="sm" value={period} onChange={setPeriod} options={[
          { value: 'week', label: 'Week' }, { value: 'month', label: 'Month' }, { value: '30', label: '30d' }, { value: '90', label: '90d' },
        ]} />} />

      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Messages sent" value={t.sent.toLocaleString()} delta={delta(t.sent, p.sent)} sub="vs previous period" />
        <Stat label="Replies" value={t.replies} sub={`${pct(t.replyRate, 1)} reply rate`} />
        <Stat label="Calls booked" value={t.calls} sub={`${pct(t.callRate)} of replies`} />
        <Stat label="Deals won" value={won.length} sub={`${leadsIn.length} new leads`} />
      </div>

      <div className="grid gap-6 lg:grid-cols-[1fr_380px]">
        <div className="flex flex-col gap-6">
          <Card>
            <CardHeader title="Messages sent per day" sub="By channel" />
            <div className="px-5 pb-5"><StackedDaily data={chart} series={channels.map((c) => ({ key: c.id, label: c.label }))} /></div>
          </Card>

          <Card>
            <CardHeader title="By channel" action={<Link href="/settings#outreach" className="flex items-center gap-1 text-xs text-muted hover:text-fg"><Settings2 className="size-3.5" />Channels & targets</Link>} />
            <div className="overflow-x-auto px-5 pb-4">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-xs text-muted">
                    <th className="py-2 font-medium">Channel</th>
                    <th className="py-2 text-right font-medium">Sent</th>
                    <th className="py-2 text-right font-medium">Replies</th>
                    <th className="py-2 text-right font-medium">Rate</th>
                    <th className="py-2 text-right font-medium">Calls</th>
                    <th className="py-2 text-right font-medium">Won</th>
                  </tr>
                </thead>
                <tbody className="num divide-y divide-line">
                  {channels.map((c) => {
                    const ct = outreachTotals(logs.filter((l) => l.channel === c.id))
                    return (
                      <tr key={c.id}>
                        <td className="py-2.5">{c.label}</td>
                        <td className="py-2.5 text-right">{ct.sent.toLocaleString()}</td>
                        <td className="py-2.5 text-right">{ct.replies}</td>
                        <td className="py-2.5 text-right text-muted">{pct(ct.replyRate, 1)}</td>
                        <td className="py-2.5 text-right">{ct.calls}</td>
                        <td className="py-2.5 text-right">{won.filter((l) => l.source === c.id).length}</td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          </Card>
        </div>

        <div className="flex flex-col gap-6">
          <Card>
            <CardHeader title="Log today" sub="Saves as you tap" />
            <div className="px-4 pb-4"><OutreachLogger date={today()} /></div>
          </Card>
          <Card>
            <CardHeader title="Funnel" sub="Where conversations drop off" />
            <ul className="flex flex-col gap-3 px-5 pb-5">
              {funnel.map((f, i) => (
                <li key={f.label}>
                  <div className="mb-1 flex justify-between text-[13px]">
                    <span>{f.label}</span>
                    <span className="num">
                      <span className="font-medium">{f.value.toLocaleString()}</span>
                      {i > 0 && funnel[i - 1].value > 0 && <span className="ml-2 text-xs text-faint">{pct(f.value / funnel[i - 1].value, 1)}</span>}
                    </span>
                  </div>
                  <div className="h-1.5 rounded-full bg-surface-2">
                    <div className="h-full rounded-full bg-[var(--series-1)]" style={{ width: `${Math.max(f.value ? 1.5 : 0, (f.value / Math.max(1, funnel[0].value)) * 100)}%` }} />
                  </div>
                </li>
              ))}
            </ul>
          </Card>
        </div>
      </div>
    </div>
  )
}
