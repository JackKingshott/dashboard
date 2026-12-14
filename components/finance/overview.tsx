'use client'

import { useMemo } from 'react'
import Link from 'next/link'
import { AlertCircle } from 'lucide-react'
import { Card, CardHeader, Empty, Progress, Stat } from '@/components/ui'
import { InOutChart, RankBars } from '@/components/charts'
import { useRows } from '@/lib/db/hooks'
import type { Scope } from '@/lib/db/types'
import { byCategory, flows, inRange, monthly } from '@/lib/metrics'
import { monthEnd, monthStart, taxYear, iso } from '@/lib/dates'
import { money, pct, sum } from '@/lib/money'
import { estimateTax } from '@/lib/tax'
import { useTaxSettings } from '@/lib/settings'
import { subMonths } from 'date-fns'
import { useBooks } from './shared'

export function Overview({ scope, onReview }: { scope: Scope; onReview: () => void }) {
  const { txs, cats, byId } = useBooks(scope)
  const { data: clients } = useRows('clients')
  const { data: subs } = useRows('subscriptions')
  const [tax] = useTaxSettings()

  const d = useMemo(() => {
    const now = new Date(), last = subMonths(now, 1)
    const thisM = flows(inRange(txs, monthStart(), monthEnd()), cats)
    const lastM = flows(inRange(txs, monthStart(last), monthEnd(last)), cats)
    const ty = taxYear()
    const ytd = flows(inRange(txs, ty.start, ty.end), cats)
    const months = monthly(txs, cats, 12)
    const avg = months.slice(-4, -1)
    const avgOut = avg.length ? sum(avg.map((m) => m.out)) / avg.length : 0
    const spend = byCategory(inRange(txs, monthStart(), monthEnd()), cats, 'expense')
    const clientIncome = new Map<string, number>()
    for (const t of inRange(txs, ty.start, ty.end)) if (t.client_id && t.amount > 0) clientIncome.set(t.client_id, (clientIncome.get(t.client_id) ?? 0) + Number(t.amount))
    const uncategorised = txs.filter((t) => !t.category_id && t.date >= iso(subMonths(now, 3))).length
    return { thisM, lastM, ytd, months, avgOut, spend, clientIncome, uncategorised, ty }
  }, [txs, cats])

  const est = estimateTax(d.ytd.net, tax.otherIncome)
  const monthlySubs = sum(subs.filter((s) => s.scope === scope && s.active).map((s) => (s.cycle === 'monthly' ? s.amount : s.cycle === 'yearly' ? s.amount / 12 : (s.amount * 52) / 12)))
  const savingsRate = d.thisM.in ? d.thisM.net / d.thisM.in : 0
  const delta = (a: number, b: number, upGood = true) => (b ? { value: `${a >= b ? '+' : ''}${pct((a - b) / b)}`, good: upGood ? a >= b : a <= b } : null)

  if (!txs.length) {
    return (
      <Card><Empty title={`No ${scope} transactions yet`} className="py-16"
        action={<Link href="/finance/import" className="text-sm font-medium text-accent hover:underline">Import your Starling statement →</Link>}>
        Add money in/out with Quick add (press N), or import a bank statement.
      </Empty></Card>
    )
  }

  return (
    <div className="flex flex-col gap-6">
      {d.uncategorised > 0 && (
        <button onClick={onReview} className="flex items-center gap-3 rounded-xl border border-warn/30 bg-warn-soft px-4 py-3 text-left text-sm">
          <AlertCircle className="size-4 shrink-0 text-warn" />
          <span className="flex-1"><b>{d.uncategorised}</b> transaction{d.uncategorised > 1 ? 's need' : ' needs'} a category. Takes about a minute.</span>
          <span className="font-medium">Review →</span>
        </button>
      )}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {scope === 'business' ? (
          <>
            <Stat label="Cash collected this month" value={money(d.thisM.in, { whole: true })} delta={delta(d.thisM.in, d.lastM.in)} sub="vs last month" />
            <Stat label="Expenses this month" value={money(d.thisM.out, { whole: true })} delta={delta(d.thisM.out, d.lastM.out, false)} sub="vs last month" />
            <Stat label="Profit this month" value={money(d.thisM.net, { whole: true })} sub={d.thisM.in ? `${pct(savingsRate)} margin` : undefined} />
            <Stat label={`Set aside for tax (${d.ty.label})`} value={money(est.total, { whole: true })} sub={`on ${money(d.ytd.net, { whole: true })} profit so far`} />
          </>
        ) : (
          <>
            <Stat label="In this month" value={money(d.thisM.in, { whole: true })} delta={delta(d.thisM.in, d.lastM.in)} sub="vs last month" />
            <Stat label="Spent this month" value={money(d.thisM.out, { whole: true })} sub={`avg ${money(d.avgOut, { whole: true })}/mo`} />
            <Stat label="Left over" value={money(d.thisM.net, { whole: true })} sub={d.thisM.in ? `${pct(savingsRate)} savings rate` : undefined} />
            <Stat label="Subscriptions" value={`${money(monthlySubs, { whole: true })}/mo`} sub={`${money(monthlySubs * 12, { whole: true })} a year`} />
          </>
        )}
      </div>

      <div className="grid gap-6 lg:grid-cols-[1.5fr_1fr]">
        <Card>
          <CardHeader title="Last 12 months" sub={scope === 'business' ? 'Cash in vs costs. Transfers to yourself and tax payments are excluded.' : 'Money in vs spending. Transfers and savings are excluded.'} />
          <div className="px-5 pb-5"><InOutChart data={d.months} inLabel={scope === 'business' ? 'Cash in' : 'In'} outLabel={scope === 'business' ? 'Costs' : 'Spent'} /></div>
        </Card>
        <Card>
          <CardHeader title="Spending this month" sub="By category" />
          <div className="px-5 pb-5">
            {d.spend.length ? (
              <RankBars rows={d.spend.slice(0, 8).map((s) => {
                const c = byId.get(s.id)
                return { id: s.id, label: c?.name ?? 'Uncategorised', value: s.total, color: c?.color }
              })} />
            ) : <p className="py-6 text-center text-sm text-faint">No spending yet this month.</p>}
          </div>
        </Card>
      </div>

      {scope === 'business' && (
        <Card>
          <CardHeader title={`Cash collected by client · ${d.ty.label} tax year`} sub={`${money(d.ytd.in, { whole: true })} total this tax year`} />
          <div className="px-5 pb-5">
            {d.clientIncome.size ? (
              <RankBars rows={[...d.clientIncome.entries()].sort((a, b) => b[1] - a[1]).map(([id, v]) => {
                const c = clients.find((x) => x.id === id)
                return { id, label: c?.company || c?.name || 'Unknown', value: v, sub: d.ytd.in ? pct(v / d.ytd.in) : undefined }
              })} />
            ) : <p className="py-4 text-sm text-faint">Link payments to clients (or set their bank name) to see this.</p>}
            {d.clientIncome.size > 0 && (() => {
              const top = Math.max(...d.clientIncome.values())
              const share = d.ytd.in ? top / d.ytd.in : 0
              return share > 0.4 ? (
                <div className="mt-4">
                  <p className="mb-1.5 text-xs text-warn">Concentration risk: your biggest client is {pct(share)} of revenue.</p>
                  <Progress value={share} tone="warn" />
                </div>
              ) : null
            })()}
          </div>
        </Card>
      )}
    </div>
  )
}
