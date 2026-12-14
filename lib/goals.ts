'use client'

import { useMemo } from 'react'
import { useRows } from '@/lib/db/hooks'
import type { Goal } from '@/lib/db/types'
import { flows, inRange, mrr } from '@/lib/metrics'
import { channelStats } from '@/lib/outreach'
import { useChannels } from '@/lib/settings'
import { monthEnd, monthStart, taxYear, today, weekStart } from '@/lib/dates'
import { money, sum } from '@/lib/money'
import { useSession } from '@/components/shell/session'

/** Automatic goal metrics: the number updates itself from your data. */
export const METRICS: { id: string; label: string; money: boolean; owner?: boolean }[] = [
  { id: 'manual', label: 'I’ll update it myself', money: false },
  { id: 'mrr', label: 'Monthly recurring revenue (MRR)', money: true, owner: true },
  { id: 'cash_month', label: 'Cash collected this month', money: true, owner: true },
  { id: 'cash_ytd', label: 'Cash collected this tax year', money: true, owner: true },
  { id: 'profit_month', label: 'Business profit this month', money: true, owner: true },
  { id: 'clients', label: 'Active clients', money: false },
  { id: 'outreach_week', label: 'Outreach sent this week', money: false },
  { id: 'calls_month', label: 'Calls booked this month', money: false },
  { id: 'net_worth', label: 'Net worth', money: true, owner: true },
  { id: 'savings', label: 'Total in savings goals', money: true, owner: true },
]

export function useGoalValues() {
  const { isOwner } = useSession()
  const { data: clients } = useRows('clients')
  const { data: txs } = useRows('transactions', undefined, { enabled: isOwner })
  const { data: cats } = useRows('categories', undefined, { enabled: isOwner })
  const { data: logs } = useRows('outreach_logs')
  const { data: leads } = useRows('leads')
  const [channels] = useChannels()
  const { data: nw } = useRows('net_worth_items', undefined, { enabled: isOwner })
  const { data: savings } = useRows('savings_goals', undefined, { enabled: isOwner })

  return useMemo(() => {
    const biz = txs.filter((t) => t.scope === 'business')
    const ty = taxYear()
    const month = inRange(biz, monthStart(), monthEnd())
    const v: Record<string, number> = {
      mrr: mrr(clients),
      cash_month: flows(month, cats).in,
      cash_ytd: flows(inRange(biz, ty.start, ty.end), cats).in,
      profit_month: flows(month, cats).net,
      clients: clients.filter((c) => c.status === 'active').length,
      outreach_week: channelStats(channels, leads, logs, weekStart(), today()).sent,
      calls_month: channelStats(channels, leads, logs, monthStart(), today()).calls,
      net_worth: sum(nw.map((i) => (i.kind === 'asset' ? Number(i.balance) : -Number(i.balance)))),
      savings: sum(savings.map((s) => s.saved)),
    }
    return (g: Goal) => (g.metric === 'manual' ? Number(g.current) : v[g.metric] ?? 0)
  }, [clients, txs, cats, logs, nw, savings, leads, channels])
}

export function formatGoal(g: Goal, n: number) {
  const m = METRICS.find((x) => x.id === g.metric)
  if (m?.money || g.unit === '£') return money(n, { whole: true })
  return `${Math.round(n * 100) / 100}${g.unit && g.unit !== '£' ? ` ${g.unit}` : ''}`
}
