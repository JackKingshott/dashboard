'use client'

import { useMemo, useState } from 'react'
import { addMonths, format, parseISO, subMonths } from 'date-fns'
import { toast } from 'sonner'
import { ChevronLeft, ChevronRight, Download, Search, Sparkles, Trash2 } from 'lucide-react'
import { Badge, Button, Card, Dialog, Empty, Input, Segmented, Select } from '@/components/ui'
import { TransactionForm } from '@/components/forms/transaction-form'
import { useMutate, useRows } from '@/lib/db/hooks'
import type { Scope, Transaction } from '@/lib/db/types'
import { flows } from '@/lib/metrics'
import { money } from '@/lib/money'
import { nice } from '@/lib/dates'
import { cn } from '@/lib/utils'
import { CatDot, useBooks } from './shared'

export function Transactions({ scope, reviewFirst }: { scope: Scope; reviewFirst?: boolean }) {
  const { txs, cats, byId } = useBooks(scope)
  const { data: clients } = useRows('clients')
  const m = useMutate('transactions')
  const rules = useMutate('category_rules')
  const [month, setMonth] = useState(() => new Date())
  const [mode, setMode] = useState<'month' | 'review'>(reviewFirst ? 'review' : 'month')
  const [q, setQ] = useState('')
  const [cat, setCat] = useState('')
  const [edit, setEdit] = useState<Transaction | null>(null)
  const [ruleOffer, setRuleOffer] = useState<{ match: string; category_id: string; count: number } | null>(null)

  const key = format(month, 'yyyy-MM')
  const list = useMemo(() => {
    const term = q.trim().toLowerCase()
    return txs.filter((t) => {
      if (mode === 'review') return !t.category_id
      if (!t.date.startsWith(key) && !term) return false
      if (cat && (cat === 'none' ? t.category_id : t.category_id !== cat)) return false
      if (term && !`${t.description ?? ''} ${t.counterparty ?? ''} ${t.reference ?? ''} ${t.notes ?? ''}`.toLowerCase().includes(term)) return false
      return true
    })
  }, [txs, key, q, cat, mode])

  const totals = flows(list, cats)
  const groups = useMemo(() => {
    const g = new Map<string, Transaction[]>()
    for (const t of list) g.set(t.date, [...(g.get(t.date) ?? []), t])
    return [...g.entries()]
  }, [list])

  const setCategory = async (t: Transaction, category_id: string | null) => {
    await m.update(t.id, { category_id })
    const payee = (t.counterparty || t.description || '').trim()
    if (category_id && payee) {
      const others = txs.filter((x) => x.id !== t.id && !x.category_id && (x.counterparty || x.description || '').trim().toLowerCase() === payee.toLowerCase())
      setRuleOffer({ match: payee, category_id, count: others.length })
    }
  }

  const acceptRule = async () => {
    if (!ruleOffer) return
    await rules.insert({ scope, match: ruleOffer.match, category_id: ruleOffer.category_id, client_id: null })
    const ids = txs.filter((x) => !x.category_id && (x.counterparty || x.description || '').toLowerCase().includes(ruleOffer.match.toLowerCase())).map((x) => x.id)
    if (ids.length) await m.updateMany(ids, { category_id: ruleOffer.category_id })
    toast.success(`Rule saved${ids.length ? `, ${ids.length} more categorised` : ''}`)
    setRuleOffer(null)
  }

  const exportCsv = () => {
    const rows = [['Date', 'Description', 'Counterparty', 'Reference', 'Category', 'Client', 'Amount', 'Notes']]
    for (const t of list) rows.push([t.date, t.description ?? '', t.counterparty ?? '', t.reference ?? '', t.category_id ? byId.get(t.category_id)?.name ?? '' : '', clients.find((c) => c.id === t.client_id)?.name ?? '', String(t.amount), t.notes ?? ''])
    const csv = rows.map((r) => r.map((c) => `"${c.replace(/"/g, '""')}"`).join(',')).join('\n')
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }))
    a.download = `scale-storm-${scope}-${mode === 'review' ? 'uncategorised' : key}.csv`
    a.click()
  }

  const uncategorised = txs.filter((t) => !t.category_id).length
  const usable = cats.filter((c) => !c.archived)

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <Segmented size="sm" value={mode} onChange={setMode} options={[
          { value: 'month', label: 'By month' },
          { value: 'review', label: <span className="flex items-center gap-1.5">To review {uncategorised > 0 && <Badge tone="warn" className="num h-4 px-1">{uncategorised}</Badge>}</span> },
        ]} />
        {mode === 'month' && (
          <>
            <div className="flex items-center rounded-xl border border-line bg-surface-2">
              <Button variant="ghost" size="icon-sm" aria-label="Previous month" onClick={() => setMonth(subMonths(month, 1))}><ChevronLeft /></Button>
              <span className="w-24 text-center text-[13px] font-medium">{format(month, 'MMM yyyy')}</span>
              <Button variant="ghost" size="icon-sm" aria-label="Next month" onClick={() => setMonth(addMonths(month, 1))} disabled={key >= format(new Date(), 'yyyy-MM')}><ChevronRight /></Button>
            </div>
            <div className="relative min-w-40 flex-1 sm:max-w-56">
              <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-faint" />
              <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search all" className="h-8 pl-8 text-[13px]" />
            </div>
            <Select value={cat} onChange={(e) => setCat(e.target.value)} className="w-40 [&_select]:h-8 [&_select]:text-[13px]">
              <option value="">All categories</option>
              <option value="none">Uncategorised</option>
              {usable.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </Select>
          </>
        )}
        <Button size="sm" variant="ghost" className="ml-auto" onClick={exportCsv} disabled={!list.length}><Download />CSV</Button>
      </div>

      {mode === 'month' && list.length > 0 && (
        <div className="num flex flex-wrap gap-x-6 gap-y-1 text-sm text-muted">
          <span>In <b className="font-medium text-fg">{money(totals.in)}</b></span>
          <span>Out <b className="font-medium text-fg">{money(totals.out)}</b></span>
          <span>Net <b className={cn('font-medium', totals.net >= 0 ? 'text-good' : 'text-bad')}>{money(totals.net, { sign: true })}</b></span>
        </div>
      )}
      {mode === 'review' && list.length > 0 && <p className="text-sm text-muted">Pick a category for each. Say yes to “always” and you’ll never categorise that payee again.</p>}

      {ruleOffer && (
        <div className="flex flex-wrap items-center gap-3 rounded-xl border border-accent/30 bg-accent-soft px-4 py-2.5 text-sm">
          <Sparkles className="size-4 text-accent" />
          <span className="flex-1">Always put <b>“{ruleOffer.match}”</b> in <b>{byId.get(ruleOffer.category_id)?.name}</b>?{ruleOffer.count > 0 && ` (${ruleOffer.count} more waiting)`}</span>
          <Button size="sm" variant="primary" onClick={acceptRule}>Yes, always</Button>
          <Button size="sm" variant="ghost" onClick={() => setRuleOffer(null)}>Just this once</Button>
        </div>
      )}

      {groups.length ? (
        <Card className="overflow-hidden">
          {groups.map(([date, items]) => (
            <div key={date}>
              <div className="sticky top-14 z-[1] border-b border-line bg-surface-2/80 px-4 py-1.5 text-xs font-medium text-muted backdrop-blur lg:top-0">{nice(date, true)} <span className="text-faint">· {format(parseISO(date), 'EEE d MMM')}</span></div>
              <ul className="divide-y divide-line">
                {items.map((t) => {
                  const c = t.category_id ? byId.get(t.category_id) : null
                  const client = clients.find((x) => x.id === t.client_id)
                  return (
                    <li key={t.id} className="flex items-center gap-3 px-4 py-2.5">
                      <CatDot cat={c} />
                      <button onClick={() => setEdit(t)} className="min-w-0 flex-1 text-left">
                        <p className="truncate text-sm">{t.description || t.counterparty || 'Untitled'}</p>
                        <p className="truncate text-xs text-muted">
                          {client ? `${client.company || client.name} · ` : ''}{t.reference && t.reference !== t.description ? t.reference : t.source === 'manual' ? 'Added by hand' : t.source === 'starling' ? 'Starling' : 'Imported'}
                        </p>
                      </button>
                      <Select value={t.category_id ?? ''} onChange={(e) => setCategory(t, e.target.value || null)}
                        className={cn('w-36 sm:w-44 [&_select]:h-8 [&_select]:text-xs', mode === 'review' ? 'block' : 'hidden sm:block', !c && '[&_select]:border-warn/50')}>
                        <option value="">Uncategorised</option>
                        {usable.filter((x) => x.kind === 'transfer' || (t.amount > 0 ? x.kind === 'income' : x.kind === 'expense')).map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
                        {c && !usable.some((x) => x.id === c.id) && <option value={c.id}>{c.name}</option>}
                      </Select>
                      <span className={cn('num w-24 shrink-0 text-right text-sm font-medium', t.amount > 0 ? 'text-good' : '', c?.kind === 'transfer' && 'text-muted')}>{money(t.amount, { sign: true })}</span>
                    </li>
                  )
                })}
              </ul>
            </div>
          ))}
        </Card>
      ) : (
        <Card><Empty title={mode === 'review' ? 'All categorised 🎉' : 'No transactions'} className="py-14">{mode === 'review' ? 'Nothing waiting for review.' : 'Nothing here for this month.'}</Empty></Card>
      )}

      <Dialog open={!!edit} onOpenChange={(o) => !o && setEdit(null)} title="Edit transaction"
        description={edit?.source !== 'manual' ? `Imported from ${edit?.source === 'starling' ? 'Starling' : 'CSV'}${edit?.reference ? ` · ${edit.reference}` : ''}` : undefined}>
        {edit && <>
          <TransactionForm initial={edit} onDone={() => setEdit(null)} />
          <button className="mt-4 flex items-center gap-1 text-xs text-bad hover:underline" onClick={async () => { await m.remove(edit.id); setEdit(null) }}><Trash2 className="size-3" />Delete transaction</button>
        </>}
      </Dialog>
    </div>
  )
}
