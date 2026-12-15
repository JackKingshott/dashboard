'use client'

import { SubNav, SALES } from '@/components/sub-nav'
import { useMemo, useState } from 'react'
import { Clock, Plus, Search } from 'lucide-react'
import { Badge, Button, Dialog, Input, PageHeader, Segmented, Stat } from '@/components/ui'
import { LeadForm, STAGES } from '@/components/forms/crm-forms'
import { LeadSheet, useLeadActions } from '@/components/crm/lead-sheet'
import { useRows } from '@/lib/db/hooks'
import type { Lead, Stage } from '@/lib/db/types'
import { addDaysIso, nice, today } from '@/lib/dates'
import { money, pct, sum } from '@/lib/money'
import { followUpsDue, pipeline } from '@/lib/metrics'
import { channelLabel, useChannels } from '@/lib/settings'
import { cn } from '@/lib/utils'

function LeadCard({ lead, onOpen, channel }: { lead: Lead; onOpen: () => void; channel: string }) {
  const overdue = lead.next_follow_up && lead.next_follow_up < today()
  const dueToday = lead.next_follow_up === today()
  const open = lead.stage !== 'won' && lead.stage !== 'lost'
  return (
    <button
      draggable onDragStart={(e) => { e.dataTransfer.setData('text/lead', lead.id); e.dataTransfer.effectAllowed = 'move' }}
      onClick={onOpen}
      className="group w-full cursor-grab rounded-xl border border-line bg-surface p-3 text-left shadow-card transition-all hover:border-line-strong active:cursor-grabbing"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="truncate text-sm font-medium">{lead.company || lead.name}</p>
          {lead.company && <p className="truncate text-xs text-muted">{lead.name}</p>}
        </div>
        {lead.value ? <span className="num shrink-0 text-xs font-medium">{money(lead.value, { whole: true })}{lead.value_type === 'monthly' && <span className="text-faint">/mo</span>}</span> : null}
      </div>
      <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
        <Badge>{channel}</Badge>
        {open && lead.next_follow_up && (
          <Badge tone={overdue ? 'bad' : dueToday ? 'warn' : 'neutral'}><Clock />{nice(lead.next_follow_up)}</Badge>
        )}
      </div>
    </button>
  )
}

export default function PipelinePage() {
  const [channels] = useChannels()
  const { data: leads } = useRows('leads', { order: [{ col: 'stage_changed_at', asc: false }] })
  const actions = useLeadActions()
  const [open, setOpen] = useState<Lead | null>(null)
  const [adding, setAdding] = useState(false)
  const [q, setQ] = useState('')
  const [filter, setFilter] = useState<'all' | 'due'>('all')
  const [channel, setChannel] = useState('all')
  const [over, setOver] = useState<Stage | null>(null)

  const p = pipeline(leads)
  const due = followUpsDue(leads).filter((l) => l.stage !== 'sent')
  const since = addDaysIso(today(), -90)
  const closed = leads.filter((l) => (l.stage === 'won' || l.stage === 'lost') && l.stage_changed_at.slice(0, 10) >= since)
  const winRate = closed.length ? closed.filter((l) => l.stage === 'won').length / closed.length : 0

  const shown = useMemo(() => {
    const term = q.trim().toLowerCase()
    return leads.filter((l) => {
      if (l.stage === 'sent') return false
      if (channel !== 'all' && l.source !== channel) return false
      if (term && !`${l.name} ${l.company ?? ''} ${l.email ?? ''}`.toLowerCase().includes(term)) return false
      if (filter === 'due' && !due.includes(l)) return false
      if ((l.stage === 'won' || l.stage === 'lost') && l.stage_changed_at.slice(0, 10) < addDaysIso(today(), -30)) return false
      return true
    })
  }, [leads, q, filter, due, channel])

  const drop = async (stage: Stage, id: string) => {
    setOver(null)
    const l = leads.find((x) => x.id === id)
    if (!l || l.stage === stage) return
    if (stage === 'won' && !l.client_id) { setOpen(l); return } // the sheet walks you through creating the client
    await actions.setStage(l, stage)
  }

  return (
    <div>
      <SubNav items={SALES} />
      <PageHeader title="Pipeline" sub="Everyone who’s replied, across every channel. Drag between stages; click one for details."
        actions={<Button variant="primary" onClick={() => setAdding(true)}><Plus />New lead</Button>} />

      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Open pipeline" value={`${money(p.monthly, { whole: true })}/mo`} sub={p.oneOff ? `+ ${money(p.oneOff, { whole: true })} one-off` : `${p.count} deals`} />
        <Stat label="Weighted forecast" value={`${money(p.weighted, { whole: true })}`} sub="by stage probability" />
        <Stat label="Follow-ups due" value={due.length} sub={due.length ? 'need a nudge today' : 'all clear'} />
        <Stat label="Win rate (90 days)" value={closed.length ? pct(winRate) : 'n/a'} sub={`${closed.filter((l) => l.stage === 'won').length} won · ${closed.filter((l) => l.stage === 'lost').length} lost`} />
      </div>

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <div className="relative w-full max-w-xs">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-faint" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search leads" className="pl-9" />
        </div>
        <Segmented size="sm" value={filter} onChange={setFilter} options={[{ value: 'all', label: 'All' }, { value: 'due', label: `Due (${due.length})` }]} />
        <Segmented size="sm" value={channel} onChange={setChannel} options={[{ value: 'all', label: 'All channels' }, ...channels.map((c) => ({ value: c.id, label: c.label }))]} />
      </div>

      <div className="-mx-4 flex snap-x snap-mandatory gap-3 overflow-x-auto px-4 pb-4 md:mx-0 md:px-0">
        {STAGES.filter((s) => s.id !== 'sent').map((s) => {
          const items = shown.filter((l) => l.stage === s.id)
          const total = sum(items.map((l) => l.value))
          const terminal = s.id === 'won' || s.id === 'lost'
          return (
            <div key={s.id}
              onDragOver={(e) => { e.preventDefault(); setOver(s.id) }}
              onDragLeave={() => setOver((o) => (o === s.id ? null : o))}
              onDrop={(e) => drop(s.id, e.dataTransfer.getData('text/lead'))}
              className={cn('flex w-[78vw] shrink-0 snap-start flex-col rounded-2xl border p-2 transition-colors sm:w-64 lg:w-auto lg:min-w-0 lg:flex-1',
                terminal ? 'lg:max-w-56' : '',
                over === s.id ? 'border-accent bg-accent-soft' : 'border-transparent bg-surface-2/50')}
            >
              <div className="flex items-center justify-between px-2 pt-1 pb-3">
                <div className="flex items-center gap-2">
                  <span className={cn('size-2 rounded-full', s.id === 'won' ? 'bg-good' : s.id === 'lost' ? 'bg-bad' : 'bg-accent')} />
                  <span className="text-[13px] font-semibold">{s.label}</span>
                  <span className="num text-xs text-faint">{items.length}</span>
                </div>
                {total > 0 && <span className="num text-xs text-muted">{money(total, { whole: true })}</span>}
              </div>
              <div className="flex min-h-24 flex-col gap-2">
                {items.map((l) => <LeadCard key={l.id} lead={l} channel={channelLabel(channels, l.source)} onOpen={() => setOpen(l)} />)}
                {!items.length && <p className="px-2 py-6 text-center text-xs text-faint">{terminal ? 'Last 30 days' : 'Drop deals here'}</p>}
              </div>
              {s.id === 'replied' && (
                <button onClick={() => setAdding(true)} className="mt-2 flex h-8 items-center justify-center gap-1 rounded-lg text-xs text-muted hover:bg-surface hover:text-fg">
                  <Plus className="size-3.5" />Add lead
                </button>
              )}
            </div>
          )
        })}
      </div>

      <LeadSheet lead={open} onClose={() => setOpen(null)} />
      <Dialog open={adding} onOpenChange={setAdding} title="New lead"><LeadForm stage="replied" onDone={() => setAdding(false)} /></Dialog>
    </div>
  )
}
