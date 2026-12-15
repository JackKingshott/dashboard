'use client'

import { useMemo, useState } from 'react'
import Link from 'next/link'
import { formatDistanceToNow, parseISO } from 'date-fns'
import { toast } from 'sonner'
import { AlertCircle, Minus, Plus, Upload, X } from 'lucide-react'
import { Button, Input, Select } from '@/components/ui'
import { useMutate, useRows, useSetting } from '@/lib/db/hooks'
import type { Scope } from '@/lib/db/types'
import { money, parseMoney } from '@/lib/money'
import { daysUntil, today } from '@/lib/dates'
import { cn } from '@/lib/utils'

type LastImport = Partial<Record<Scope, { at: string; count: number; to: string }>>

/** One-line money entry + what's been logged today. */
export function MoneyToday({ scope: fixed }: { scope?: Scope } = {}) {
  const t = today()
  const { data: cats } = useRows('categories', { order: [{ col: 'sort' }] })
  const { data: recent } = useRows('transactions', { order: [{ col: 'date', asc: false }], limit: 400 })
  const m = useMutate('transactions')
  const [last] = useSetting<LastImport>('last_import', {})

  const [chosen, setScope] = useState<Scope>(() => (localStorage.getItem('ss:last-scope') as Scope) || 'personal')
  const scope = fixed ?? chosen
  const [dir, setDir] = useState<'out' | 'in'>('out')
  const [amount, setAmount] = useState('')
  const [desc, setDesc] = useState('')
  const [cat, setCat] = useState('')

  const kind = dir === 'in' ? 'income' : 'expense'
  const options = cats.filter((c) => c.scope === scope && !c.archived && (c.kind === kind || c.kind === 'transfer'))
  const todays = recent.filter((x) => x.date === t && (!fixed || x.scope === fixed))
  const suggestions = useMemo(() => [...new Set(recent.filter((x) => x.scope === scope).map((x) => x.description).filter(Boolean))].slice(0, 60) as string[], [recent, scope])

  const onDesc = (v: string) => {
    setDesc(v)
    const prev = recent.find((x) => x.scope === scope && x.description?.toLowerCase() === v.toLowerCase())
    if (prev?.category_id && !cat) { setCat(prev.category_id); setDir(prev.amount > 0 ? 'in' : 'out') }
  }

  const add = async (e: React.FormEvent) => {
    e.preventDefault()
    const n = parseMoney(amount)
    if (!n) { toast.error('Enter an amount'); return }
    localStorage.setItem('ss:last-scope', scope)
    await m.insert({
      scope, date: t, amount: dir === 'in' ? Math.abs(n) : -Math.abs(n), description: desc.trim() || null, counterparty: desc.trim() || null,
      reference: null, category_id: cat || null, client_id: null, source: 'manual', external_id: null, notes: null,
    })
    setAmount(''); setDesc(''); setCat('')
  }

  const stale = (fixed ? [fixed] : (['business', 'personal'] as Scope[])).filter((s) => !last[s] || daysUntil(last[s]!.at.slice(0, 10)) < -7)

  return (
    <div className="flex flex-col gap-2.5">
      <form onSubmit={add} className="flex flex-col gap-2">
        <div className="flex gap-1.5">
          {!fixed && <div className="flex rounded-lg border border-line bg-surface-2 p-0.5 text-xs font-medium">
            {(['personal', 'business'] as const).map((s) => (
              <button key={s} type="button" onClick={() => { setScope(s); setCat('') }}
                className={cn('h-7 rounded-md px-2 capitalize', scope === s ? 'bg-surface text-fg ring-1 ring-line' : 'text-muted')}>{s === 'personal' ? 'Personal' : 'Business'}</button>
            ))}
          </div>}
          <button type="button" onClick={() => { setDir(dir === 'out' ? 'in' : 'out'); setCat('') }} aria-label="Toggle money in or out"
            className={cn('flex h-8 items-center gap-1 rounded-lg border px-2 text-xs font-medium', dir === 'in' ? 'border-good/40 bg-good-soft text-good' : 'border-line bg-surface-2 text-muted')}>
            {dir === 'in' ? <Plus className="size-3.5" /> : <Minus className="size-3.5" />}{dir === 'in' ? 'In' : 'Out'}
          </button>
          <div className="relative flex-1">
            <span className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-xs text-faint">£</span>
            <Input inputMode="decimal" placeholder="0.00" value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^\d.,]/g, ''))} className="num h-8 pl-6 text-[13px]" aria-label="Amount" />
          </div>
        </div>
        <div className="flex gap-1.5">
          <Input value={desc} onChange={(e) => onDesc(e.target.value)} placeholder="What for?" list="home-tx" className="h-8 flex-1 text-[13px]" />
          <datalist id="home-tx">{suggestions.map((s) => <option key={s} value={s} />)}</datalist>
          <Select value={cat} onChange={(e) => setCat(e.target.value)} className="w-32 [&_select]:h-8 [&_select]:text-[13px]" aria-label="Category">
            <option value="">Category</option>
            {options.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </Select>
          <Button type="submit" size="sm" variant="primary" className="h-8">Add</Button>
        </div>
      </form>

      {todays.length > 0 && (
        <ul className="flex flex-col">
          {todays.slice(0, 5).map((x) => (
            <li key={x.id} className="group flex items-center gap-2 py-1 text-[13px]">
              <span className="size-1.5 rounded-full" style={{ background: cats.find((c) => c.id === x.category_id)?.color ?? 'var(--faint)' }} />
              <span className="min-w-0 flex-1 truncate">{x.description || 'Untitled'} <span className="text-faint capitalize">· {x.scope}</span></span>
              <span className={cn('num font-medium', x.amount > 0 && 'text-good')}>{money(x.amount, { sign: true })}</span>
              <button aria-label="Delete" onClick={() => m.remove(x.id)} className="text-faint opacity-0 group-hover:opacity-100 hover:text-bad"><X className="size-3.5" /></button>
            </li>
          ))}
          {todays.length > 5 && <li className="text-xs text-faint">+{todays.length - 5} more today</li>}
        </ul>
      )}

      {stale.length > 0 ? (
        <Link href="/finance/import" className="flex items-center gap-1.5 text-xs text-warn hover:underline">
          <AlertCircle className="size-3.5" />
          {stale.map((s) => `${s === 'business' ? 'Business' : 'Personal'} ${last[s] ? `last imported ${formatDistanceToNow(parseISO(last[s]!.at))} ago` : 'never imported'}`).join(' · ')}. Import now →
        </Link>
      ) : (
        <Link href="/finance/import" className="flex items-center gap-1.5 text-xs text-faint hover:text-fg"><Upload className="size-3.5" />Bank import catches anything you miss</Link>
      )}
    </div>
  )
}
