'use client'

import { useMemo, useState } from 'react'
import Link from 'next/link'
import { AlertTriangle, ChevronRight, Plus, Users } from 'lucide-react'
import { Badge, Button, Card, Dialog, Empty, PageHeader, Stat, Tabs } from '@/components/ui'
import { HEALTH, feeText } from '@/lib/clients'
import { ClientForm } from '@/components/forms/crm-forms'
import { useSession } from '@/components/shell/session'
import { useRows } from '@/lib/db/hooks'
import type { Client } from '@/lib/db/types'
import { activeRetainers, mrr } from '@/lib/metrics'
import { daysUntil, nice, taxYear } from '@/lib/dates'
import { money, sum } from '@/lib/money'
import { initials } from '@/lib/utils'

export default function ClientsPage() {
  const s = useSession()
  const { data: clients } = useRows('clients', { order: [{ col: 'created_at', asc: false }] })
  const ty = taxYear()
  const { data: txs } = useRows('transactions', { filters: [{ col: 'scope', op: 'eq', value: 'business' }, { col: 'date', op: 'gte', value: ty.start }] }, { enabled: s.isOwner })
  const [tab, setTab] = useState<Client['status']>('active')
  const [adding, setAdding] = useState(false)

  const collected = useMemo(() => {
    const m = new Map<string, number>()
    for (const t of txs) if (t.client_id && t.amount > 0) m.set(t.client_id, (m.get(t.client_id) ?? 0) + Number(t.amount))
    return m
  }, [txs])

  const list = clients.filter((c) => c.status === tab)
  const active = clients.filter((c) => c.status === 'active')
  const renewals = active.filter((c) => c.contract_end && daysUntil(c.contract_end) <= 30)
  const retainers = activeRetainers(clients)

  return (
    <div>
      <PageHeader title="Clients" sub="Everyone you’re working with, and how they’re doing."
        actions={<Button variant="primary" onClick={() => setAdding(true)}><Plus />New client</Button>} />

      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="MRR" value={money(mrr(clients), { whole: true })} sub={`${retainers.length} retainers`} />
        <Stat label="Active clients" value={active.length} />
        <Stat label="Avg retainer" value={retainers.length ? money(mrr(clients) / retainers.length, { whole: true }) : 'n/a'} />
        <Stat label="Renewals ≤ 30 days" value={renewals.length} sub={renewals.length ? renewals.map((c) => c.company || c.name).slice(0, 2).join(', ') : 'none coming up'} />
      </div>

      <Tabs value={tab} onChange={setTab} className="mb-4" options={[
        { value: 'active', label: 'Active', count: active.length },
        { value: 'paused', label: 'Paused', count: clients.filter((c) => c.status === 'paused').length },
        { value: 'churned', label: 'Past', count: clients.filter((c) => c.status === 'churned').length },
      ]} />

      <Card className="overflow-hidden">
        {list.length ? (
          <ul className="divide-y divide-line">
            {list.map((c) => {
              const days = c.contract_end ? daysUntil(c.contract_end) : null
              return (
                <li key={c.id}>
                  <Link href={`/clients/${c.id}`} className="flex items-center gap-4 px-4 py-3.5 transition-colors hover:bg-surface-2/60 md:px-5">
                    <div className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-surface-3 text-xs font-semibold">{initials(c.company || c.name)}</div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium">{c.company || c.name}</p>
                      <p className="truncate text-xs text-muted">{c.company ? c.name : ''}{c.company && ' · '}{feeText(c)}</p>
                    </div>
                    <div className="hidden flex-col items-end gap-1 sm:flex">
                      {days != null && c.status === 'active' && (
                        <span className={`flex items-center gap-1 text-xs ${days <= 30 ? 'text-warn' : 'text-muted'}`}>
                          {days <= 30 && <AlertTriangle className="size-3" />}{days < 0 ? 'Contract ended' : `Renews ${nice(c.contract_end)}`}
                        </span>
                      )}
                      {s.isOwner && <span className="num text-xs text-faint">{money(collected.get(c.id) ?? 0, { whole: true })} this tax year</span>}
                    </div>
                    <Badge tone={HEALTH[c.health].tone}>{HEALTH[c.health].label}</Badge>
                    <ChevronRight className="size-4 text-faint" />
                  </Link>
                </li>
              )
            })}
          </ul>
        ) : (
          <Empty icon={Users} title={tab === 'active' ? 'No clients yet' : 'Nobody here'} action={tab === 'active' && <Button onClick={() => setAdding(true)}><Plus />Add your first client</Button>}>
            {tab === 'active' && 'Win a deal in the Pipeline, or add a client directly.'}
          </Empty>
        )}
      </Card>
      {s.isOwner && active.length > 0 && (
        <p className="mt-3 text-xs text-faint">Total collected this tax year: {money(sum([...collected.values()]), { whole: true })}</p>
      )}

      <Dialog open={adding} onOpenChange={setAdding} title="New client"><ClientForm onDone={() => setAdding(false)} /></Dialog>
    </div>
  )
}
