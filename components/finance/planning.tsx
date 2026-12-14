'use client'

import { useEffect, useMemo, useState } from 'react'
import { addMonths, format, parseISO, subMonths } from 'date-fns'
import { ChevronLeft, ChevronRight, Info, Pencil, Plus, Repeat, Sparkles, Trash2 } from 'lucide-react'
import { Badge, Button, Card, CardHeader, Dialog, Empty, Field, Input, MoneyInput, Progress, Segmented, Select, Stat } from '@/components/ui'
import { TrendArea } from '@/components/charts'
import { useMutate, useRows } from '@/lib/db/hooks'
import type { NetWorthItem, SavingsGoal, Scope, Subscription } from '@/lib/db/types'
import { byCategory, flows, inRange } from '@/lib/metrics'
import { daysUntil, monthEnd, monthStart, nice, taxYear, today } from '@/lib/dates'
import { money, moneyShort, parseMoney, pct, sum } from '@/lib/money'
import { estimateTax, TAX } from '@/lib/tax'
import { useTaxSettings } from '@/lib/settings'
import { cn } from '@/lib/utils'
import { CatDot, useBooks } from './shared'

// ─── Tax (business) ─────────────────────────────────────────────────
export function Tax() {
  const { txs, cats } = useBooks('business')
  const [settings, setSettings] = useTaxSettings()
  const [otherDraft, setOther] = useState<string | null>(null)
  const other = otherDraft ?? (settings.otherIncome ? String(settings.otherIncome) : '')
  const [now] = useState(() => Date.now())
  const ty = taxYear()
  const ytd = flows(inRange(txs, ty.start, ty.end), cats)
  const est = estimateTax(ytd.net, settings.otherIncome)

  // Projection: average monthly profit so far x 12
  const monthsIn = Math.max(1, Math.min(12, Math.round((now - parseISO(ty.start).getTime()) / (30.44 * 864e5)) || 1))
  const projectedProfit = (ytd.net / monthsIn) * 12
  const proj = estimateTax(projectedProfit, settings.otherIncome)
  const nextJan = `${parseISO(ty.end).getFullYear()}-01-31`

  return (
    <div className="flex flex-col gap-6">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label={`Profit ${ty.label} so far`} value={money(ytd.net, { whole: true })} sub={`${money(ytd.in, { whole: true })} in · ${money(ytd.out, { whole: true })} costs`} />
        <Stat label="Tax on that profit" value={money(est.total, { whole: true })} sub={`${pct(est.effectiveRate, 1)} effective rate`} />
        <Stat label="Projected full year" value={money(proj.total, { whole: true })} sub={`if profit continues at ~${money(projectedProfit / 12, { whole: true })}/mo`} />
        <Stat label="Set aside from each payment" value={pct(proj.effectiveRate || est.effectiveRate)} sub="to cover your bill" />
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader title="Breakdown" sub={`UK self-assessment, sole trader, ${ty.label}`} />
          <dl className="num divide-y divide-line px-5 pb-3 text-sm">
            {[
              ['Business profit (so far)', money(ytd.net)],
              ['Personal allowance', money(est.personalAllowance)],
              ['Income tax', money(est.incomeTax)],
              ['Class 4 National Insurance', money(est.ni)],
            ].map(([k, v]) => <div key={k} className="flex justify-between py-2.5"><dt className="text-muted">{k}</dt><dd>{v}</dd></div>)}
            <div className="flex justify-between py-2.5 font-semibold"><dt>Estimated bill</dt><dd>{money(est.total)}</dd></div>
          </dl>
        </Card>
        <Card className="p-5">
          <h3 className="text-sm font-semibold">Settings</h3>
          <Field label="Other taxable income this year (salary, rental…)" hint="Pushes your profit into higher bands, so it's included in the estimate." className="mt-4">
            <div className="flex gap-2">
              <MoneyInput value={other} onChange={setOther} className="flex-1" />
              <Button onClick={() => setSettings({ ...settings, otherIncome: parseMoney(other) ?? 0 })}>Save</Button>
            </div>
          </Field>
          <div className="mt-5 flex gap-2 rounded-xl bg-surface-2 p-3 text-xs text-muted">
            <Info className="mt-0.5 size-3.5 shrink-0" />
            <p>
              An estimate, not tax advice. Uses {ty.label} rates: £{TAX.personalAllowance.toLocaleString()} allowance, 20/40/45% bands, Class 4 NI at 6% / 2%.
              Your balancing payment and first payment on account are due <b className="text-fg">{format(parseISO(nextJan), 'd MMM yyyy')}</b>.
              Categorise HMRC payments as “Tax paid (HMRC)” so they don’t count as a cost.
            </p>
          </div>
        </Card>
      </div>
    </div>
  )
}

// ─── Budgets (personal) ─────────────────────────────────────────────
export function Budgets() {
  const { txs, cats } = useBooks('personal')
  const m = useMutate('categories')
  const [month, setMonth] = useState(() => new Date())
  const [editing, setEditing] = useState<string | null>(null)
  const [val, setVal] = useState('')

  const spend = useMemo(() => new Map(byCategory(inRange(txs, monthStart(month), monthEnd(month)), cats, 'expense').map((s) => [s.id, s.total])), [txs, cats, month])
  const expenseCats = cats.filter((c) => c.kind === 'expense' && !c.archived)
  const budgeted = expenseCats.filter((c) => c.budget_monthly)
  const totalBudget = sum(budgeted.map((c) => c.budget_monthly))
  const totalSpent = sum(budgeted.map((c) => spend.get(c.id) ?? 0))
  const isThisMonth = format(month, 'yyyy-MM') === format(new Date(), 'yyyy-MM')
  const dayFrac = isThisMonth ? new Date().getDate() / new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate() : 1

  const save = async (id: string) => { await m.update(id, { budget_monthly: parseMoney(val) }); setEditing(null) }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center rounded-xl border border-line bg-surface-2">
          <Button variant="ghost" size="icon-sm" aria-label="Previous month" onClick={() => setMonth(subMonths(month, 1))}><ChevronLeft /></Button>
          <span className="w-24 text-center text-[13px] font-medium">{format(month, 'MMM yyyy')}</span>
          <Button variant="ghost" size="icon-sm" aria-label="Next month" onClick={() => setMonth(addMonths(month, 1))} disabled={isThisMonth}><ChevronRight /></Button>
        </div>
        <p className="num text-sm text-muted"><b className="text-fg">{money(totalSpent, { whole: true })}</b> of {money(totalBudget, { whole: true })} budgeted · {money(Math.max(0, totalBudget - totalSpent), { whole: true })} left</p>
      </div>
      <Card className="divide-y divide-line">
        {expenseCats.map((c) => {
          const spent = spend.get(c.id) ?? 0
          const b = Number(c.budget_monthly) || 0
          const ratio = b ? spent / b : 0
          const tone = !b ? 'accent' : ratio > 1 ? 'bad' : ratio > dayFrac + 0.1 ? 'warn' : 'good'
          return (
            <div key={c.id} className="px-5 py-3.5">
              <div className="mb-2 flex items-center gap-3">
                <CatDot cat={c} />
                <span className="flex-1 text-sm font-medium">{c.name}</span>
                {editing === c.id ? (
                  <form className="flex gap-1.5" onSubmit={(e) => { e.preventDefault(); save(c.id) }}>
                    <MoneyInput value={val} onChange={setVal} autoFocus className="w-28 [&_input]:h-8" />
                    <Button size="sm" type="submit" variant="primary">Save</Button>
                  </form>
                ) : (
                  <button className="num flex items-center gap-1.5 text-sm text-muted hover:text-fg" onClick={() => { setEditing(c.id); setVal(b ? String(b) : '') }}>
                    <span className={cn('font-medium', ratio > 1 ? 'text-bad' : 'text-fg')}>{money(spent, { whole: true })}</span>
                    {b ? <span>/ {money(b, { whole: true })}</span> : <span className="text-xs">set budget</span>}
                    <Pencil className="size-3" />
                  </button>
                )}
              </div>
              {b > 0 && <Progress value={ratio} tone={tone} />}
            </div>
          )
        })}
      </Card>
      {isThisMonth && <p className="text-xs text-faint">Amber means you’re spending faster than the month is passing. Red means over budget.</p>}
    </div>
  )
}

// ─── Subscriptions ──────────────────────────────────────────────────
const monthlyOf = (s: Pick<Subscription, 'amount' | 'cycle'>) => (s.cycle === 'monthly' ? Number(s.amount) : s.cycle === 'yearly' ? Number(s.amount) / 12 : (Number(s.amount) * 52) / 12)

function SubForm({ scope, initial, preset, onDone }: { scope: Scope; initial?: Subscription; preset?: Partial<Subscription>; onDone: () => void }) {
  const m = useMutate('subscriptions')
  const { cats } = useBooks(scope)
  const src = initial ?? preset
  const [name, setName] = useState(src?.name ?? '')
  const [amount, setAmount] = useState(src?.amount ? String(src.amount) : '')
  const [cycle, setCycle] = useState<Subscription['cycle']>(src?.cycle ?? 'monthly')
  const [next, setNext] = useState(src?.next_date ?? '')
  const [cat, setCat] = useState(src?.category_id ?? '')
  const save = async () => {
    const a = parseMoney(amount)
    if (!name.trim() || !a) return
    const row = { scope, name: name.trim(), amount: Math.abs(a), cycle, next_date: next || null, category_id: cat || null, active: initial?.active ?? true, notes: initial?.notes ?? null }
    if (initial) await m.update(initial.id, row)
    else await m.insert(row)
    onDone()
  }
  return (
    <form className="flex flex-col gap-4" onSubmit={(e) => { e.preventDefault(); save() }}>
      <Field label="Name"><Input autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="Netflix" /></Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Amount"><MoneyInput value={amount} onChange={setAmount} /></Field>
        <Field label="Every">
          <Select value={cycle} onChange={(e) => setCycle(e.target.value as Subscription['cycle'])}>
            <option value="weekly">Week</option><option value="monthly">Month</option><option value="yearly">Year</option>
          </Select>
        </Field>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Next payment"><Input type="date" value={next} onChange={(e) => setNext(e.target.value)} /></Field>
        <Field label="Category">
          <Select value={cat} onChange={(e) => setCat(e.target.value)}>
            <option value="">None</option>
            {cats.filter((c) => c.kind === 'expense' && !c.archived).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </Select>
        </Field>
      </div>
      <div className="flex justify-end"><Button type="submit" variant="primary">{initial ? 'Save' : 'Add subscription'}</Button></div>
    </form>
  )
}

export function Subscriptions({ scope }: { scope: Scope }) {
  const { data: all } = useRows('subscriptions', { order: [{ col: 'name' }] })
  const { txs } = useBooks(scope)
  const m = useMutate('subscriptions')
  const [form, setForm] = useState<{ initial?: Subscription; preset?: Partial<Subscription> } | null>(null)
  const subs = useMemo(() => all.filter((s) => s.scope === scope), [all, scope])
  const active = subs.filter((s) => s.active)
  const total = sum(active.map(monthlyOf))

  // Spot payees charging a similar amount in 3+ of the last 4 months.
  const suggestions = useMemo(() => {
    const since = format(subMonths(new Date(), 4), 'yyyy-MM-dd')
    const groups = new Map<string, { months: Set<string>; amounts: number[]; name: string }>()
    for (const t of txs) {
      if (t.amount >= 0 || t.date < since) continue
      const name = (t.counterparty || t.description || '').trim()
      if (!name) continue
      const k = name.toLowerCase()
      const g = groups.get(k) ?? { months: new Set(), amounts: [], name }
      g.months.add(t.date.slice(0, 7)); g.amounts.push(-t.amount); groups.set(k, g)
    }
    const known = subs.map((s) => s.name.toLowerCase())
    return [...groups.values()]
      .filter((g) => g.months.size >= 3 && Math.max(...g.amounts) - Math.min(...g.amounts) <= Math.max(2, Math.min(...g.amounts) * 0.1))
      .filter((g) => !known.some((k) => g.name.toLowerCase().includes(k) || k.includes(g.name.toLowerCase())))
      .map((g) => ({ name: g.name, amount: g.amounts[0] }))
      .slice(0, 6)
  }, [txs, subs])

  return (
    <div className="flex flex-col gap-6">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
        <Stat label="Per month" value={money(total)} sub={`${active.length} active`} />
        <Stat label="Per year" value={money(total * 12, { whole: true })} />
        <Stat label="Next to renew" value={(() => { const n = active.filter((s) => s.next_date && s.next_date >= today()).sort((a, b) => (a.next_date! < b.next_date! ? -1 : 1))[0]; return n ? n.name : 'n/a' })()}
          sub={(() => { const n = active.filter((s) => s.next_date && s.next_date >= today()).sort((a, b) => (a.next_date! < b.next_date! ? -1 : 1))[0]; return n ? `${nice(n.next_date)} · ${money(n.amount)}` : undefined })()} className="col-span-2 lg:col-span-1" />
      </div>

      {suggestions.length > 0 && (
        <Card className="p-4">
          <p className="mb-3 flex items-center gap-2 text-sm font-medium"><Sparkles className="size-4 text-accent" />Looks like a subscription</p>
          <div className="flex flex-wrap gap-2">
            {suggestions.map((s) => (
              <Button key={s.name} size="sm" variant="secondary" onClick={() => setForm({ preset: { name: s.name, amount: s.amount, cycle: 'monthly' } })}>
                <Plus />{s.name} · {money(s.amount)}
              </Button>
            ))}
          </div>
        </Card>
      )}

      <Card>
        <CardHeader title="Subscriptions" action={<Button size="sm" variant="primary" onClick={() => setForm({})}><Plus />Add</Button>} />
        {subs.length ? (
          <ul className="divide-y divide-line">
            {subs.map((s) => {
              const d = s.next_date ? daysUntil(s.next_date) : null
              return (
                <li key={s.id} className={cn('flex items-center gap-3 px-5 py-3', !s.active && 'opacity-50')}>
                  <Repeat className="size-4 text-faint" />
                  <button className="min-w-0 flex-1 text-left" onClick={() => setForm({ initial: s })}>
                    <p className="truncate text-sm font-medium">{s.name}</p>
                    <p className="text-xs text-muted">{money(s.amount)} / {s.cycle.replace('ly', '')}{s.next_date ? ` · next ${nice(s.next_date)}` : ''}</p>
                  </button>
                  {d != null && d >= 0 && d <= 3 && s.active && <Badge tone="warn">Soon</Badge>}
                  <span className="num w-20 text-right text-sm">{money(monthlyOf(s))}<span className="text-xs text-faint">/mo</span></span>
                  <Button size="sm" variant="ghost" onClick={() => m.update(s.id, { active: !s.active })}>{s.active ? 'Cancel' : 'Resume'}</Button>
                </li>
              )
            })}
          </ul>
        ) : <Empty title="No subscriptions tracked" className="py-10">Add the things that charge you every month.</Empty>}
      </Card>

      <Dialog open={!!form} onOpenChange={(o) => !o && setForm(null)} title={form?.initial ? 'Edit subscription' : 'New subscription'}>
        {form && <>
          <SubForm scope={scope} initial={form.initial} preset={form.preset} onDone={() => setForm(null)} />
          {form.initial && <button className="mt-4 flex items-center gap-1 text-xs text-bad hover:underline" onClick={async () => { await m.remove(form.initial!.id); setForm(null) }}><Trash2 className="size-3" />Delete</button>}
        </>}
      </Dialog>
    </div>
  )
}

// ─── Savings goals ──────────────────────────────────────────────────
export function Savings() {
  const { data: goals } = useRows('savings_goals', { order: [{ col: 'created_at' }] })
  const m = useMutate('savings_goals')
  const [form, setForm] = useState<SavingsGoal | 'new' | null>(null)
  const [adding, setAdding] = useState<SavingsGoal | null>(null)
  const [amt, setAmt] = useState('')
  const [f, setF] = useState({ name: '', target: '', saved: '', date: '' })
  const openForm = (g: SavingsGoal | 'new') => {
    setF(g === 'new' ? { name: '', target: '', saved: '', date: '' } : { name: g.name, target: String(g.target), saved: String(g.saved), date: g.target_date ?? '' })
    setForm(g)
  }

  const save = async () => {
    const row = { name: f.name.trim(), target: parseMoney(f.target) ?? 0, saved: parseMoney(f.saved) ?? 0, target_date: f.date || null, color: null }
    if (!row.name || !row.target) return
    if (form === 'new') await m.insert(row)
    else if (form) await m.update(form.id, row)
    setForm(null)
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex justify-between">
        <p className="num text-sm text-muted"><b className="text-fg">{money(sum(goals.map((g) => g.saved)), { whole: true })}</b> saved across {goals.length} goal{goals.length === 1 ? '' : 's'}</p>
        <Button size="sm" variant="primary" onClick={() => openForm('new')}><Plus />New goal</Button>
      </div>
      {goals.length ? (
        <div className="grid gap-4 md:grid-cols-2">
          {goals.map((g) => {
            const left = Math.max(0, g.target - g.saved)
            const months = g.target_date ? Math.max(1, Math.round(daysUntil(g.target_date) / 30.44)) : null
            return (
              <Card key={g.id} className="p-5">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="font-semibold">{g.name}</p>
                    <p className="num mt-0.5 text-sm text-muted">{money(g.saved, { whole: true })} of {money(g.target, { whole: true })}</p>
                  </div>
                  <Button variant="ghost" size="icon-sm" onClick={() => openForm(g)} aria-label="Edit"><Pencil /></Button>
                </div>
                <Progress value={g.saved / g.target} tone={g.saved >= g.target ? 'good' : 'accent'} className="mt-4 h-2" />
                <div className="mt-3 flex items-center justify-between gap-2 text-xs text-muted">
                  <span>{g.saved >= g.target ? '🎉 Reached!' : months ? `${money(left / months, { whole: true })}/mo to hit it by ${format(parseISO(g.target_date!), 'MMM yyyy')}` : `${money(left, { whole: true })} to go`}</span>
                  <Button size="sm" variant="secondary" onClick={() => { setAdding(g); setAmt('') }}><Plus />Add</Button>
                </div>
              </Card>
            )
          })}
        </div>
      ) : <Card><Empty title="No savings goals" className="py-14">House deposit, emergency fund, a new car…</Empty></Card>}

      <Dialog open={!!form} onOpenChange={(o) => !o && setForm(null)} title={form === 'new' ? 'New savings goal' : 'Edit goal'}>
        <form className="flex flex-col gap-4" onSubmit={(e) => { e.preventDefault(); save() }}>
          <Field label="Name"><Input autoFocus value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="Emergency fund" /></Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Target"><MoneyInput value={f.target} onChange={(v) => setF({ ...f, target: v })} /></Field>
            <Field label="Saved so far"><MoneyInput value={f.saved} onChange={(v) => setF({ ...f, saved: v })} /></Field>
          </div>
          <Field label="Target date (optional)"><Input type="date" value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} /></Field>
          <div className="flex items-center justify-between">
            {form && form !== 'new' ? <button type="button" className="text-xs text-bad hover:underline" onClick={async () => { await m.remove(form.id); setForm(null) }}>Delete</button> : <span />}
            <Button type="submit" variant="primary">Save</Button>
          </div>
        </form>
      </Dialog>
      <Dialog open={!!adding} onOpenChange={(o) => !o && setAdding(null)} title={`Add to ${adding?.name ?? ''}`}>
        <form className="flex gap-2" onSubmit={async (e) => { e.preventDefault(); const a = parseMoney(amt); if (adding && a) { await m.update(adding.id, { saved: Math.round((Number(adding.saved) + a) * 100) / 100 }); setAdding(null) } }}>
          <MoneyInput value={amt} onChange={setAmt} autoFocus className="flex-1" />
          <Button type="submit" variant="primary">Add</Button>
        </form>
        <p className="mt-2 text-xs text-faint">Use a negative amount to take money out.</p>
      </Dialog>
    </div>
  )
}

// ─── Net worth ──────────────────────────────────────────────────────
const GROUPS: Record<NetWorthItem['kind'], { id: string; label: string }[]> = {
  asset: [{ id: 'cash', label: 'Cash' }, { id: 'savings', label: 'Savings' }, { id: 'investments', label: 'Investments & pension' }, { id: 'property', label: 'Property' }, { id: 'other', label: 'Other' }],
  liability: [{ id: 'credit', label: 'Credit cards' }, { id: 'loans', label: 'Loans & finance' }, { id: 'mortgage', label: 'Mortgage' }, { id: 'other', label: 'Other' }],
}

export function NetWorth() {
  const { data: items } = useRows('net_worth_items', { order: [{ col: 'created_at' }] })
  const { data: snaps } = useRows('net_worth_snapshots', { order: [{ col: 'month' }] })
  const m = useMutate('net_worth_items')
  const snapM = useMutate('net_worth_snapshots')
  const [editing, setEditing] = useState<string | null>(null)
  const [val, setVal] = useState('')
  const [form, setForm] = useState<NetWorthItem | 'new' | null>(null)
  const [f, setF] = useState({ name: '', kind: 'asset' as NetWorthItem['kind'], grp: 'cash', balance: '' })

  const assets = sum(items.filter((i) => i.kind === 'asset').map((i) => i.balance))
  const debts = sum(items.filter((i) => i.kind === 'liability').map((i) => i.balance))
  const net = assets - debts
  const thisMonth = monthStart()

  // Keep this month's snapshot in step with the balances, so history builds itself.
  useEffect(() => {
    if (!items.length) return
    const cur = snaps.find((s) => s.month === thisMonth)
    if (cur && Number(cur.assets) === assets && Number(cur.liabilities) === debts) return
    const t = setTimeout(() => snapM.upsert({ month: thisMonth, assets, liabilities: debts }, 'user_id,month'), 800)
    return () => clearTimeout(t)
  }, [assets, debts, items.length, snaps, thisMonth, snapM])

  const history = snaps.map((s) => ({ label: format(parseISO(s.month), 'MMM yy'), title: format(parseISO(s.month), 'MMMM yyyy'), value: Number(s.assets) - Number(s.liabilities) }))
  const prev = snaps.filter((s) => s.month < thisMonth).at(-1)
  const change = prev ? net - (Number(prev.assets) - Number(prev.liabilities)) : null

  const openItem = (i: NetWorthItem | NetWorthItem['kind']) => {
    if (typeof i === 'string') { setF({ name: '', kind: i, grp: i === 'asset' ? 'cash' : 'credit', balance: '' }); setForm('new') }
    else { setF({ name: i.name, kind: i.kind, grp: i.grp, balance: String(i.balance) }); setForm(i) }
  }

  const saveItem = async () => {
    const row = { name: f.name.trim(), kind: f.kind, grp: f.grp, balance: Math.abs(parseMoney(f.balance) ?? 0) }
    if (!row.name) return
    if (form === 'new') await m.insert(row)
    else if (form) await m.update(form.id, row)
    setForm(null)
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Net worth" value={money(net, { whole: true })} delta={change != null ? { value: `${change >= 0 ? '+' : ''}${moneyShort(change)}`, good: change >= 0 } : null} sub={change != null ? 'vs last month' : undefined} className="col-span-2 lg:col-span-2" />
        <Stat label="Assets" value={money(assets, { whole: true })} />
        <Stat label="Debts" value={money(debts, { whole: true })} />
      </div>

      {history.length > 1 && (
        <Card>
          <CardHeader title="Net worth over time" sub="A snapshot is saved each month automatically when you update balances." />
          <div className="px-5 pb-5"><TrendArea data={history} name="Net worth" format={(v) => moneyShort(v)} /></div>
        </Card>
      )}

      <div className="grid gap-6 lg:grid-cols-2">
        {(['asset', 'liability'] as const).map((kind) => (
          <Card key={kind}>
            <CardHeader title={kind === 'asset' ? 'What you own' : 'What you owe'} sub="Tap a balance to update it (once a month is plenty)"
              action={<Button size="sm" variant="ghost" onClick={() => openItem(kind)}><Plus />Add</Button>} />
            <ul className="divide-y divide-line">
              {items.filter((i) => i.kind === kind).map((i) => (
                <li key={i.id} className="flex items-center gap-3 px-5 py-3">
                  <button className="min-w-0 flex-1 text-left" onClick={() => openItem(i)}>
                    <p className="truncate text-sm">{i.name}</p>
                    <p className="text-xs text-faint">{GROUPS[kind].find((g) => g.id === i.grp)?.label ?? i.grp}{i.updated_at ? ` · updated ${nice(i.updated_at.slice(0, 10))}` : ''}</p>
                  </button>
                  {editing === i.id ? (
                    <form className="flex gap-1.5" onSubmit={async (e) => { e.preventDefault(); await m.update(i.id, { balance: Math.abs(parseMoney(val) ?? 0) }); setEditing(null) }}>
                      <MoneyInput value={val} onChange={setVal} autoFocus className="w-32 [&_input]:h-8" />
                      <Button size="sm" type="submit" variant="primary">Save</Button>
                    </form>
                  ) : (
                    <button className="num text-sm font-medium hover:text-accent" onClick={() => { setEditing(i.id); setVal(String(i.balance)) }}>{money(i.balance, { whole: true })}</button>
                  )}
                </li>
              ))}
              {!items.some((i) => i.kind === kind) && <li className="px-5 py-6 text-center text-sm text-faint">Nothing added yet.</li>}
            </ul>
          </Card>
        ))}
      </div>

      <Dialog open={!!form} onOpenChange={(o) => !o && setForm(null)} title={form === 'new' ? 'Add account' : 'Edit account'}>
        <form className="flex flex-col gap-4" onSubmit={(e) => { e.preventDefault(); saveItem() }}>
          <Segmented value={f.kind} onChange={(k) => setF({ ...f, kind: k, grp: k === 'asset' ? 'cash' : 'credit' })} options={[{ value: 'asset', label: 'Asset' }, { value: 'liability', label: 'Debt' }]} />
          <Field label="Name"><Input autoFocus value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder={f.kind === 'asset' ? 'Starling personal' : 'Amex'} /></Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Type">
              <Select value={f.grp} onChange={(e) => setF({ ...f, grp: e.target.value })}>{GROUPS[f.kind].map((g) => <option key={g.id} value={g.id}>{g.label}</option>)}</Select>
            </Field>
            <Field label="Balance"><MoneyInput value={f.balance} onChange={(v) => setF({ ...f, balance: v })} /></Field>
          </div>
          <div className="flex items-center justify-between">
            {form && form !== 'new' ? <button type="button" className="text-xs text-bad hover:underline" onClick={async () => { await m.remove(form.id); setForm(null) }}>Delete</button> : <span />}
            <Button type="submit" variant="primary">Save</Button>
          </div>
        </form>
      </Dialog>
    </div>
  )
}

