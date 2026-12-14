'use client'

import { useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import { useQuery } from '@tanstack/react-query'
import { formatDistanceToNow, parseISO } from 'date-fns'
import { toast } from 'sonner'
import { ArrowLeft, CheckCircle2, FileUp, Landmark, Loader2, RefreshCw } from 'lucide-react'
import { Badge, Button, Card, CardHeader, Checkbox, Field, Input, PageHeader, Segmented, Select } from '@/components/ui'
import { useMutate, useRows, useSetting } from '@/lib/db/hooks'
import type { Scope } from '@/lib/db/types'
import { parseBankCsv, prepareImport, toTransaction, type BankLine, type Prepared } from '@/lib/finance/import'
import { addDaysIso, nice, today } from '@/lib/dates'
import { money } from '@/lib/money'
import { cn } from '@/lib/utils'

type LastImport = Partial<Record<Scope, { at: string; count: number; to: string }>>

export default function ImportPage() {
  const [scope, setScope] = useState<Scope>('business')
  const [rows, setRows] = useState<(Prepared & { include: boolean })[] | null>(null)
  const [source, setSource] = useState<'csv' | 'starling'>('csv')
  const [fileName, setFileName] = useState('')
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState<number | null>(null)
  const [since, setSince] = useState(addDaysIso(today(), -30))
  const [drag, setDrag] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)

  const { data: existing } = useRows('transactions')
  const { data: rules } = useRows('category_rules')
  const { data: clients } = useRows('clients')
  const { data: categories } = useRows('categories', { order: [{ col: 'sort' }] })
  const txM = useMutate('transactions')
  const [last, setLast] = useSetting<LastImport>('last_import', {})
  const starling = useQuery({
    queryKey: ['starling-status'],
    queryFn: async () => (await fetch('/api/starling')).json() as Promise<{ business: boolean; personal: boolean }>,
    staleTime: Infinity,
  })

  const cats = categories.filter((c) => c.scope === scope && !c.archived)

  const load = (lines: BankLine[], src: 'csv' | 'starling') => {
    const prepared = prepareImport(lines, scope, { existing, rules, clients, categories })
    setRows(prepared.map((p) => ({ ...p, include: p.status === 'new' })))
    setSource(src)
    setDone(null)
  }

  const readFile = async (file: File) => {
    setFileName(file.name)
    const res = parseBankCsv(await file.text())
    if (res.error) { toast.error(res.error); return }
    if (!res.lines.length) { toast.error('No transactions found in that file'); return }
    load(res.lines, 'csv')
  }

  const sync = async () => {
    setBusy(true)
    try {
      const r = await fetch('/api/starling', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ scope, from: since }) })
      const j = await r.json()
      if (!r.ok) throw new Error(j.error)
      setFileName('Starling')
      load(j.lines as BankLine[], 'starling')
    } catch (e) { toast.error(e instanceof Error ? e.message : 'Sync failed') } finally { setBusy(false) }
  }

  const chosen = rows?.filter((r) => r.include) ?? []
  const counts = useMemo(() => ({
    new: rows?.filter((r) => r.status === 'new').length ?? 0,
    maybe: rows?.filter((r) => r.status === 'maybe').length ?? 0,
    exists: rows?.filter((r) => r.status === 'exists').length ?? 0,
  }), [rows])

  const commit = async () => {
    if (!chosen.length) return
    setBusy(true)
    try {
      const txs = chosen.map((p) => toTransaction(p, scope, source))
      for (let i = 0; i < txs.length; i += 500) await txM.insert(txs.slice(i, i + 500))
      const to = chosen.map((c) => c.line.date).sort().at(-1)!
      await setLast({ ...last, [scope]: { at: new Date().toISOString(), count: chosen.length, to } })
      setDone(chosen.length)
      setRows(null)
    } finally { setBusy(false) }
  }

  const prev = last[scope]
  const tokenSet = starling.data?.[scope]

  return (
    <div className="mx-auto max-w-4xl">
      <Link href="/finance" className="mb-4 inline-flex items-center gap-1 text-sm text-muted hover:text-fg"><ArrowLeft className="size-4" />Finance</Link>
      <PageHeader title="Import from your bank" sub="Weekly is ideal: two minutes and every penny is accounted for." />

      <div className="mb-6 flex flex-wrap items-center gap-3">
        <Segmented value={scope} onChange={(s) => { setScope(s); setRows(null); setDone(null) }} options={[{ value: 'business', label: 'Business account' }, { value: 'personal', label: 'Personal account' }]} />
        {prev && <span className="text-xs text-muted">Last import {formatDistanceToNow(parseISO(prev.at), { addSuffix: true })} · {prev.count} transactions up to {nice(prev.to, true)}</span>}
      </div>

      {done != null && (
        <Card className="mb-6 flex flex-wrap items-center gap-3 border-good/30 p-4">
          <CheckCircle2 className="size-5 text-good" />
          <p className="flex-1 text-sm"><b>{done}</b> transactions imported.</p>
          <Link href="/finance"><Button size="sm">Review in Finance</Button></Link>
        </Card>
      )}

      {!rows && (
        <div className="grid gap-4 md:grid-cols-2">
          <Card className="flex flex-col p-5">
            <div className="mb-3 flex items-center gap-2"><Landmark className="size-5 text-accent" /><h3 className="font-semibold">Sync from Starling</h3>
              {tokenSet ? <Badge tone="good">Connected</Badge> : <Badge>Not set up</Badge>}</div>
            {tokenSet ? (
              <>
                <p className="mb-4 text-sm text-muted">Pulls settled transactions straight from Starling. Read-only: nothing can be moved or paid.</p>
                <Field label="From" className="mb-4"><Input type="date" value={since} onChange={(e) => setSince(e.target.value)} max={today()} /></Field>
                {prev && <button className="mb-4 self-start text-xs text-accent hover:underline" onClick={() => setSince(addDaysIso(prev.to, -3))}>Since last import ({nice(prev.to)})</button>}
                <Button variant="primary" onClick={sync} disabled={busy} className="mt-auto">{busy ? <Loader2 className="animate-spin" /> : <RefreshCw />}Fetch transactions</Button>
              </>
            ) : (
              <p className="text-sm text-muted">Add a Starling personal access token and this becomes one tap. It takes about 5 minutes: see <b className="text-fg">SETUP.md → Step 6</b>. Until then, use the CSV upload.</p>
            )}
          </Card>

          <Card
            onDragOver={(e) => { e.preventDefault(); setDrag(true) }} onDragLeave={() => setDrag(false)}
            onDrop={(e) => { e.preventDefault(); setDrag(false); const f = e.dataTransfer.files[0]; if (f) readFile(f) }}
            className={cn('flex flex-col p-5 transition-colors', drag && 'border-accent bg-accent-soft')}>
            <div className="mb-3 flex items-center gap-2"><FileUp className="size-5 text-accent" /><h3 className="font-semibold">Upload a statement (CSV)</h3></div>
            <ol className="mb-4 list-decimal space-y-1 pl-4 text-sm text-muted">
              <li>In the Starling app, open <b className="text-fg">Account</b> → <b className="text-fg">Statements</b>.</li>
              <li>Pick the dates and export as <b className="text-fg">CSV</b>.</li>
              <li>Drop it here. Re-uploading overlapping dates is safe: duplicates are skipped.</li>
            </ol>
            <input ref={fileRef} type="file" accept=".csv,text/csv" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) readFile(f); e.target.value = '' }} />
            <Button variant="secondary" className="mt-auto" onClick={() => fileRef.current?.click()}><FileUp />Choose CSV file</Button>
          </Card>
        </div>
      )}

      {rows && (
        <Card>
          <CardHeader title={`Review ${rows.length} transactions`} sub={`From ${fileName} · ${counts.new} new${counts.maybe ? ` · ${counts.maybe} possible duplicates (unticked)` : ''}${counts.exists ? ` · ${counts.exists} already imported (skipped)` : ''}`}
            action={<Button size="sm" variant="ghost" onClick={() => setRows(null)}>Cancel</Button>} />
          <div className="max-h-[60vh] overflow-y-auto border-y border-line">
            <ul className="divide-y divide-line">
              {rows.map((r, i) => {
                const client = clients.find((c) => c.id === r.client_id)
                return (
                  <li key={r.line.external_id} className={cn('flex items-center gap-3 px-4 py-2', r.status === 'exists' && 'opacity-40')}>
                    <Checkbox checked={r.include} label="Include" onChange={(v) => r.status !== 'exists' && setRows(rows.map((x, j) => (j === i ? { ...x, include: v } : x)))} />
                    <span className="num w-16 shrink-0 text-xs text-muted">{nice(r.line.date)}</span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm">{r.line.counterparty || r.line.reference}</p>
                      <p className="truncate text-xs text-faint">
                        {r.status === 'maybe' && <span className="text-warn">Possible duplicate · </span>}
                        {r.status === 'exists' && 'Already imported · '}
                        {client && <span className="text-accent">{client.company || client.name} · </span>}
                        {r.line.reference && r.line.reference !== r.line.counterparty ? r.line.reference : ''}
                      </p>
                    </div>
                    <Select value={r.category_id ?? ''} onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, category_id: e.target.value || null } : x)))}
                      className="hidden w-44 sm:block [&_select]:h-8 [&_select]:text-xs">
                      <option value="">Uncategorised</option>
                      {cats.filter((c) => c.kind === 'transfer' || (r.line.amount > 0 ? c.kind === 'income' : c.kind === 'expense')).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                    </Select>
                    <span className={cn('num w-24 shrink-0 text-right text-sm font-medium', r.line.amount > 0 && 'text-good')}>{money(r.line.amount, { sign: true })}</span>
                  </li>
                )
              })}
            </ul>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
            <p className="text-sm text-muted">{chosen.filter((c) => !c.category_id).length} will need a category. You can do that after.</p>
            <Button variant="primary" onClick={commit} disabled={!chosen.length || busy}>
              {busy ? <Loader2 className="animate-spin" /> : <CheckCircle2 />}Import {chosen.length} to {scope}
            </Button>
          </div>
        </Card>
      )}
    </div>
  )
}
