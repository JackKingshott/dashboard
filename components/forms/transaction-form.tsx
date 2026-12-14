'use client'

import { useMemo, useState } from 'react'
import { toast } from 'sonner'
import { ArrowDownLeft, ArrowUpRight } from 'lucide-react'
import { Button, Field, Input, MoneyInput, Segmented, Select } from '@/components/ui'
import { useMutate, useRows } from '@/lib/db/hooks'
import type { Scope, Transaction } from '@/lib/db/types'
import { money, parseMoney } from '@/lib/money'
import { today } from '@/lib/dates'
import { cn } from '@/lib/utils'

const LAST_SCOPE = 'ss:last-scope'

/** The 3-second money entry. Used by Quick add, the Check-in and the Finance page. */
export function TransactionForm({ initial, scope: fixedScope, onDone, compact, defaultDate }: {
  initial?: Transaction; scope?: Scope; defaultDate?: string; onDone?: (t?: Transaction) => void; compact?: boolean
}) {
  const [scope, setScope] = useState<Scope>(
    () => initial?.scope ?? fixedScope ?? ((typeof window !== 'undefined' && (localStorage.getItem(LAST_SCOPE) as Scope)) || 'personal'),
  )
  const [dir, setDir] = useState<'out' | 'in'>(initial ? (initial.amount >= 0 ? 'in' : 'out') : 'out')
  const [amount, setAmount] = useState(initial ? String(Math.abs(initial.amount)) : '')
  const [desc, setDesc] = useState(initial?.description ?? '')
  const [categoryId, setCategoryId] = useState<string | null>(initial?.category_id ?? null)
  const [clientId, setClientId] = useState<string | null>(initial?.client_id ?? null)
  const [date, setDate] = useState(initial?.date ?? defaultDate ?? today())
  const [saving, setSaving] = useState(false)

  const { data: categories } = useRows('categories')
  const { data: clients } = useRows('clients')
  const { data: recent } = useRows('transactions', { order: [{ col: 'date', asc: false }], limit: 400 })
  const m = useMutate('transactions')

  const kind = dir === 'in' ? 'income' : 'expense'
  // Most-used categories first, so the one you want is usually the first chip.
  const cats = useMemo(() => {
    const use = new Map<string, number>()
    recent.forEach((t) => t.category_id && use.set(t.category_id, (use.get(t.category_id) ?? 0) + 1))
    return categories
      .filter((c) => c.scope === scope && !c.archived && (c.kind === kind || c.kind === 'transfer'))
      .sort((a, b) => (a.kind === 'transfer' ? 1 : 0) - (b.kind === 'transfer' ? 1 : 0) || (use.get(b.id) ?? 0) - (use.get(a.id) ?? 0) || a.sort - b.sort)
  }, [categories, recent, scope, kind])

  // Suggest descriptions you've used before.
  const suggestions = useMemo(() => [...new Set(recent.filter((t) => t.scope === scope).map((t) => t.description).filter(Boolean))].slice(0, 50) as string[], [recent, scope])

  const pickDesc = (v: string) => {
    setDesc(v)
    if (!categoryId) {
      const prev = recent.find((t) => t.scope === scope && t.description?.toLowerCase() === v.toLowerCase())
      if (prev?.category_id) setCategoryId(prev.category_id)
    }
  }

  const save = async (another = false) => {
    const n = parseMoney(amount)
    if (!n) { toast.error('Enter an amount'); return }
    setSaving(true)
    const row = {
      scope, date, amount: dir === 'in' ? Math.abs(n) : -Math.abs(n), description: desc.trim() || null,
      counterparty: initial?.counterparty ?? (desc.trim() || null), reference: initial?.reference ?? null,
      category_id: categoryId, client_id: scope === 'business' ? clientId : null,
      source: initial?.source ?? ('manual' as const), external_id: initial?.external_id ?? null, notes: initial?.notes ?? null,
    }
    try {
      localStorage.setItem(LAST_SCOPE, scope)
      if (initial) { await m.update(initial.id, row); onDone?.() }
      else {
        const [t] = await m.insert(row)
        toast.success(`${dir === 'in' ? 'Added' : 'Logged'} ${money(n)}`)
        if (another) { setAmount(''); setDesc(''); setCategoryId(null) } else onDone?.(t)
      }
    } finally { setSaving(false) }
  }

  return (
    <form className="flex flex-col gap-4" onSubmit={(e) => { e.preventDefault(); save() }}>
      <div className="flex flex-wrap gap-2">
        {!fixedScope && (
          <Segmented value={scope} onChange={(v) => { setScope(v); setCategoryId(null) }}
            options={[{ value: 'personal', label: 'Personal' }, { value: 'business', label: 'Business' }]} />
        )}
        <Segmented value={dir} onChange={(v) => { setDir(v); setCategoryId(null) }}
          options={[
            { value: 'out', label: <span className="flex items-center gap-1"><ArrowUpRight className="size-3.5" />Money out</span> },
            { value: 'in', label: <span className="flex items-center gap-1"><ArrowDownLeft className="size-3.5" />Money in</span> },
          ]} />
      </div>

      <div className="grid grid-cols-[1fr_1.4fr] gap-3">
        <Field label="Amount"><MoneyInput value={amount} onChange={setAmount} autoFocus={!initial} /></Field>
        <Field label="What for">
          <Input value={desc} onChange={(e) => pickDesc(e.target.value)} placeholder={dir === 'in' ? 'e.g. Northwind retainer' : 'e.g. Tesco'} list="tx-suggest" />
          <datalist id="tx-suggest">{suggestions.map((s) => <option key={s} value={s} />)}</datalist>
        </Field>
      </div>

      <div>
        <span className="mb-1.5 block text-xs font-medium text-muted">Category</span>
        <div className={cn('flex flex-wrap gap-1.5', compact && 'max-h-24 overflow-y-auto')}>
          {cats.map((c) => (
            <button key={c.id} type="button" onClick={() => setCategoryId(categoryId === c.id ? null : c.id)}
              className={cn(
                'flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-[13px] transition-colors',
                categoryId === c.id ? 'border-accent bg-accent-soft text-fg' : 'border-line text-muted hover:border-line-strong hover:text-fg',
              )}>
              <span className="size-2 rounded-full" style={{ background: c.color ?? 'var(--faint)' }} />{c.name}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <Field label="Date"><Input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></Field>
        {scope === 'business' && (
          <Field label="Client">
            <Select value={clientId ?? ''} onChange={(e) => setClientId(e.target.value || null)}>
              <option value="">None</option>
              {clients.filter((c) => c.status !== 'churned' || c.id === clientId).map((c) => <option key={c.id} value={c.id}>{c.company || c.name}</option>)}
            </Select>
          </Field>
        )}
      </div>

      <div className="flex justify-end gap-2 pt-1">
        {!initial && <Button variant="ghost" onClick={() => save(true)} disabled={saving}>Save & add another</Button>}
        <Button type="submit" variant="primary" disabled={saving}>{initial ? 'Save changes' : 'Save'}</Button>
      </div>
    </form>
  )
}
