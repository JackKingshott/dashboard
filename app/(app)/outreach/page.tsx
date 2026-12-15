'use client'

import { SubNav, SALES } from '@/components/sub-nav'
import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { format, parseISO } from 'date-fns'
import { BellRing, Clock, LayoutGrid, List, Plus, Search, Settings2, Skull } from 'lucide-react'
import { Badge, Button, Card, CardHeader, Dialog, Empty, Input, PageHeader, Segmented, Stat, Tabs } from '@/components/ui'
import { StackedDaily, TrendArea } from '@/components/charts'
import { OutreachLogger } from '@/components/outreach-logger'
import { LeadForm } from '@/components/forms/crm-forms'
import { LeadSheet, useLeadActions } from '@/components/crm/lead-sheet'
import { useRows } from '@/lib/db/hooks'
import type { Lead, OutreachLog, Stage } from '@/lib/db/types'
import type { Channel } from '@/lib/finance/defaults'
import { addDaysIso, monthStart, nice, today, weekStart } from '@/lib/dates'
import { lastDays } from '@/lib/metrics'
import { money, pct } from '@/lib/money'
import { breakdown, channelStats, MESSAGE_TYPES, STAGES, type ChannelStats } from '@/lib/outreach'
import { channelKind, channelMode, useChannels } from '@/lib/settings'
import { cn } from '@/lib/utils'

type Period = 'week' | 'month' | '30' | '90'
const periodFrom = (p: Period) => ({ week: weekStart(), month: monthStart(), '30': addDaysIso(today(), -29), '90': addDaysIso(today(), -89) })[p]

function Kpis({ s, kind }: { s: ChannelStats; kind?: string }) {
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
      <Stat label={kind === 'upwork' ? 'Proposals sent' : 'Sent'} value={s.sent.toLocaleString()} />
      <Stat label="Replied" value={s.replied} sub={`${pct(s.replyRate, 1)} reply rate`} />
      <Stat label="Calls booked" value={s.calls} sub={`${pct(s.callRate)} of replies`} />
      <Stat label="Proposals" value={s.proposals} />
      <Stat label="Won" value={s.won} sub={s.calls ? `${pct(s.closeRate)} of calls` : undefined} />
      {kind === 'upwork'
        ? <Stat label="Connects spent" value={s.connects} sub={s.won ? `${Math.round(s.connects / s.won)} per win` : 'no wins yet'} />
        : <Stat label="Won value" value={money(s.wonValue, { whole: true })} />}
    </div>
  )
}

function Card_({ lead, onOpen }: { lead: Lead; onOpen: () => void }) {
  const overdue = lead.next_follow_up && lead.next_follow_up < today() && lead.stage !== 'won' && lead.stage !== 'lost'
  return (
    <button draggable onDragStart={(e) => e.dataTransfer.setData('text/lead', lead.id)} onClick={onOpen}
      className="w-full cursor-grab rounded-lg border border-line bg-surface p-2.5 text-left shadow-card transition-colors hover:border-line-strong">
      <div className="flex items-start justify-between gap-2">
        <p className="min-w-0 truncate text-[13px] font-medium">{lead.name}</p>
        {lead.value ? <span className="num shrink-0 text-[11px] font-medium">{money(lead.value, { whole: true })}</span> : null}
      </div>
      <div className="mt-1 flex items-center justify-between gap-2 text-[11px] text-muted">
        <span className="truncate">{lead.company || lead.campaign || MESSAGE_TYPES.find((t) => t.id === lead.message_type)?.label || ''}</span>
        {lead.next_follow_up && lead.stage !== 'won' && lead.stage !== 'lost'
          ? <span className={cn('flex shrink-0 items-center gap-0.5', overdue && 'text-bad')}><Clock className="size-3" />{nice(lead.next_follow_up)}</span>
          : <span className="shrink-0 text-faint">{nice((lead.closed_at ?? lead.stage_changed_at).slice(0, 10))}</span>}
      </div>
    </button>
  )
}

function ChannelView({ c, period, leads, logs }: { c: Channel; period: Period; leads: Lead[]; logs: OutreachLog[] }) {
  const kind = channelKind(c)
  const mode = channelMode(c)
  const actions = useLeadActions()
  const [view, setView] = useState<'board' | 'list'>('board')
  const [open, setOpen] = useState<Lead | null>(null)
  const [adding, setAdding] = useState<Stage | null>(null)
  const [q, setQ] = useState('')
  const [expanded, setExpanded] = useState<Stage[]>([])
  const [allNudges, setAllNudges] = useState(false)
  const [over, setOver] = useState<Stage | null>(null)
  const from = periodFrom(period), t = today()

  const mine = useMemo(() => leads.filter((l) => l.source === c.id).sort((a, b) => (a.stage_changed_at < b.stage_changed_at ? 1 : -1)), [leads, c.id])
  const stats = channelStats([c], leads, logs, from, t)
  const nudges = mine.filter((l) => l.stage === 'sent' && l.next_follow_up && l.next_follow_up <= t)
  const stages = STAGES.filter((s) => s.id !== 'sent' || mode === 'records')
  const term = q.trim().toLowerCase()
  const shown = mine.filter((l) => {
    if (term && !`${l.name} ${l.company ?? ''} ${l.campaign ?? ''} ${l.template ?? ''} ${l.notes ?? ''}`.toLowerCase().includes(term)) return false
    if ((l.stage === 'won' || l.stage === 'lost') && !term && (l.closed_at ?? l.stage_changed_at.slice(0, 10)) < addDaysIso(t, -60)) return false
    return true
  })

  const daily = lastDays(period === '90' ? 90 : 30).map((d) => ({
    label: format(parseISO(d), 'd MMM'), title: format(parseISO(d), 'EEE d MMM'),
    value: mode === 'counter' ? logs.filter((l) => l.channel === c.id && l.date === d).reduce((s, l) => s + l.sent, 0) : mine.filter((l) => l.sent_at === d).length,
  }))

  const drop = async (stage: Stage, id: string) => {
    setOver(null)
    const l = mine.find((x) => x.id === id)
    if (!l || l.stage === stage) return
    if (stage === 'won' && !l.client_id) { setOpen(l); return }
    await actions.setStage(l, stage)
  }

  const tables: { title: string; field: 'campaign' | 'template' | 'message_type' }[] =
    kind === 'email' ? [{ title: 'By campaign', field: 'campaign' }, { title: 'By template', field: 'template' }]
      : kind === 'linkedin' ? [{ title: 'By message type', field: 'message_type' }] : []

  return (
    <div className="flex flex-col gap-6">
      <Kpis s={stats} kind={kind} />

        <div className="grid items-start gap-6 md:grid-cols-2 xl:grid-cols-3">
          <Card>
            <CardHeader title="Log today" />
            <div className="px-4 pb-4"><OutreachLogger date={t} only={c.id} compact /></div>
          </Card>

          {mode === 'records' && (
            <Card id="nudges">
              <CardHeader title={<span className="flex items-center gap-1.5"><BellRing className="size-4 text-warn" />No reply yet</span>}
                sub={`Sent ${c.followUpDays ?? 3}+ days ago. Nudge them, or let them go.`}
                action={nudges.length > 1 ? (
                  <div className="flex gap-1">
                    <Button size="sm" variant="ghost" onClick={async () => { for (const l of nudges) await actions.followedUp(l, c.followUpDays ?? 3, 'Sent a follow-up') }}>All nudged</Button>
                  </div>
                ) : undefined} />
              <div className="px-4 pb-3">
                {nudges.length ? (
                  <ul className="divide-y divide-line">
                    {nudges.slice(0, allNudges ? undefined : 5).map((l) => (
                      <li key={l.id} className="flex items-center gap-2 py-2">
                        <button onClick={() => setOpen(l)} className="min-w-0 flex-1 text-left">
                          <p className="truncate text-[13px]">{l.name}</p>
                          <p className="text-[11px] text-faint">Sent {l.sent_at ? nice(l.sent_at) : ''}</p>
                        </button>
                        <Button size="sm" variant="secondary" className="h-7 px-2" onClick={() => actions.setStage(l, 'replied')}>Replied</Button>
                        <Button size="sm" variant="ghost" className="h-7 px-2" onClick={() => actions.followedUp(l, c.followUpDays ?? 3, 'Sent a follow-up')}>Nudged</Button>
                        <Button size="icon-sm" variant="ghost" aria-label="No reply, mark lost" title="No reply, mark lost" onClick={() => actions.setStage(l, 'lost', { lost_reason: 'No reply' })}><Skull /></Button>
                      </li>
                    ))}
                  </ul>
                ) : <p className="py-3 text-center text-[13px] text-faint">All caught up ✓</p>}
                {nudges.length > 5 && <button onClick={() => setAllNudges(!allNudges)} className="pt-1 text-xs text-muted hover:text-fg">{allNudges ? 'Show fewer' : `Show all ${nudges.length}`}</button>}
              </div>
            </Card>
          )}

          {tables.map((tb) => {
            const rows = breakdown(mine, tb.field, from, t)
            return (
              <Card key={tb.field}>
                <CardHeader title={tb.title} sub="What’s getting replies in this period" />
                <div className="px-4 pb-3">
                  {rows.length ? (
                    <table className="num w-full text-[13px]">
                      <thead><tr className="text-left text-[11px] text-faint"><th className="py-1 font-medium" /><th className="py-1 text-right font-medium">{mode === 'records' ? 'Sent' : ''}</th><th className="py-1 text-right font-medium">Replies</th><th className="py-1 text-right font-medium">Calls</th><th className="py-1 text-right font-medium">Won</th></tr></thead>
                      <tbody className="divide-y divide-line">
                        {rows.map((r) => (
                          <tr key={r.key}>
                            <td className="max-w-32 truncate py-1.5">{tb.field === 'message_type' ? MESSAGE_TYPES.find((x) => x.id === r.key)?.label ?? r.key : r.key}</td>
                            <td className="py-1.5 text-right text-muted">{mode === 'records' ? r.sent : ''}</td>
                            <td className="py-1.5 text-right">{r.replied}{mode === 'records' && r.sent > 0 && <span className="ml-1 text-[11px] text-faint">{pct(r.replied / r.sent)}</span>}</td>
                            <td className="py-1.5 text-right">{r.calls}</td>
                            <td className="py-1.5 text-right font-medium">{r.won}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  ) : <p className="py-3 text-center text-[13px] text-faint">Fill in {tb.field === 'message_type' ? 'message type' : tb.field} when logging to see this.</p>}
                </div>
              </Card>
            )
          })}
        </div>

        <div className="flex min-w-0 flex-col gap-4">
          <div className="flex flex-wrap items-center gap-2">
            <Segmented size="sm" value={view} onChange={setView} options={[{ value: 'board', label: <span className="flex items-center gap-1"><LayoutGrid className="size-3.5" />Board</span> }, { value: 'list', label: <span className="flex items-center gap-1"><List className="size-3.5" />List</span> }]} />
            <div className="relative min-w-40 flex-1 sm:max-w-64">
              <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-faint" />
              <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder={`Search ${c.label}`} className="h-8 pl-8 text-[13px]" />
            </div>
            <Button size="sm" variant="primary" className="ml-auto" onClick={() => setAdding(mode === 'counter' ? 'replied' : 'sent')}>
              <Plus />{mode === 'counter' ? 'Log a reply' : kind === 'upwork' ? 'Log proposal' : 'Log message'}
            </Button>
          </div>

          {view === 'board' ? (
            <div className="-mx-4 flex snap-x gap-2.5 overflow-x-auto px-4 pb-2 md:mx-0 md:px-0">
              {stages.map((s) => {
                const items = shown.filter((l) => l.stage === s.id)
                const visible = expanded.includes(s.id) ? items : items.slice(0, s.id === 'won' || s.id === 'lost' ? 6 : 12)
                return (
                  <div key={s.id} onDragOver={(e) => { e.preventDefault(); setOver(s.id) }} onDragLeave={() => setOver((o) => (o === s.id ? null : o))}
                    onDrop={(e) => drop(s.id, e.dataTransfer.getData('text/lead'))}
                    className={cn('flex w-[70vw] shrink-0 snap-start flex-col self-start rounded-xl border p-1.5 transition-colors sm:w-52 lg:w-auto lg:min-w-0 lg:flex-1',
                      over === s.id ? 'border-accent bg-accent-soft' : 'border-transparent bg-surface-2/50')}>
                    <div className="flex items-center justify-between px-1.5 pt-1 pb-2">
                      <span className="flex items-center gap-1.5 text-xs font-semibold">
                        <span className={cn('size-1.5 rounded-full', s.id === 'won' ? 'bg-good' : s.id === 'lost' ? 'bg-bad' : s.id === 'sent' ? 'bg-faint' : 'bg-accent')} />{s.label}
                      </span>
                      <span className="num text-[11px] text-faint">{items.length}</span>
                    </div>
                    <div className="flex min-h-20 flex-col gap-1.5">
                      {visible.map((l) => <Card_ key={l.id} lead={l} onOpen={() => setOpen(l)} />)}
                      {items.length > visible.length && <button onClick={() => setExpanded([...expanded, s.id])} className="py-1 text-[11px] text-muted hover:text-fg">Show {items.length - visible.length} more</button>}
                      {!items.length && <p className="py-5 text-center text-[11px] text-faint">{s.id === 'won' || s.id === 'lost' ? 'Last 60 days' : '–'}</p>}
                    </div>
                  </div>
                )
              })}
            </div>
          ) : (
            <Card className="overflow-x-auto">
              <table className="w-full text-[13px]">
                <thead><tr className="border-b border-line text-left text-xs text-muted">
                  <th className="px-4 py-2 font-medium">{kind === 'upwork' ? 'Job' : 'Name'}</th>
                  <th className="px-2 py-2 font-medium">Stage</th>
                  <th className="px-2 py-2 font-medium">{kind === 'email' ? 'Campaign' : kind === 'linkedin' ? 'Type' : kind === 'upwork' ? 'Bid' : 'Value'}</th>
                  <th className="px-2 py-2 font-medium">Sent</th>
                  <th className="px-4 py-2 font-medium">Next</th>
                </tr></thead>
                <tbody className="divide-y divide-line">
                  {shown.slice(0, 200).map((l) => (
                    <tr key={l.id} onClick={() => setOpen(l)} className="cursor-pointer hover:bg-surface-2/60">
                      <td className="max-w-56 truncate px-4 py-2">{l.name}{l.company && <span className="text-muted"> · {l.company}</span>}</td>
                      <td className="px-2 py-2"><Badge tone={l.stage === 'won' ? 'good' : l.stage === 'lost' ? 'bad' : l.stage === 'sent' ? 'neutral' : 'accent'}>{STAGES.find((s) => s.id === l.stage)?.short}</Badge></td>
                      <td className="max-w-40 truncate px-2 py-2 text-muted">{kind === 'email' ? l.campaign : kind === 'linkedin' ? MESSAGE_TYPES.find((x) => x.id === l.message_type)?.label : l.value ? money(l.value, { whole: true }) : ''}</td>
                      <td className="num px-2 py-2 text-muted">{l.sent_at ? nice(l.sent_at) : ''}</td>
                      <td className={cn('num px-4 py-2', l.next_follow_up && l.next_follow_up < t ? 'text-bad' : 'text-muted')}>{l.next_follow_up && l.stage !== 'won' && l.stage !== 'lost' ? nice(l.next_follow_up) : ''}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {!shown.length && <Empty title="Nothing here yet" className="py-10" />}
            </Card>
          )}

          <Card>
            <CardHeader title={kind === 'upwork' ? 'Proposals per day' : 'Sent per day'} sub={c.target ? `Daily target ${c.target}` : undefined} />
            <div className="px-5 pb-5"><TrendArea data={daily} name="Sent" target={c.target || undefined} height={160} /></div>
          </Card>
        </div>

      <LeadSheet lead={open} onClose={() => setOpen(null)} />
      <Dialog open={!!adding} onOpenChange={(o) => !o && setAdding(null)} title={adding === 'replied' ? `New reply · ${c.label}` : `Log ${kind === 'upwork' ? 'proposal' : 'message'} · ${c.label}`}>
        {adding && <LeadForm channel={c.id} stage={adding} another={adding === 'sent'} onDone={() => setAdding(null)} />}
      </Dialog>
    </div>
  )
}

function Overview({ channels, period, leads, logs, onPick }: { channels: Channel[]; period: Period; leads: Lead[]; logs: OutreachLog[]; onPick: (id: string) => void }) {
  const from = periodFrom(period), t = today()
  const total = channelStats(channels, leads, logs, from, t)
  const days = period === '90' ? 90 : 30
  const chart = lastDays(days).map((d) => {
    const row: Record<string, number | string> = { label: format(parseISO(d), days > 31 ? 'd MMM' : 'd'), title: format(parseISO(d), 'EEE d MMM') }
    for (const c of channels) row[c.id] = channelStats([c], leads, logs, d, d).sent
    return row
  })
  const funnel = [['Sent', total.sent], ['Replied', total.replied], ['Call booked', total.calls], ['Proposal', total.proposals], ['Won', total.won]] as const

  return (
    <div className="flex flex-col gap-6">
      <Kpis s={total} />
      <Card>
        <CardHeader title="Channels compared" sub="Click a channel for its board" action={<Link href="/settings#outreach" className="flex items-center gap-1 text-xs text-muted hover:text-fg"><Settings2 className="size-3.5" />Channels & targets</Link>} />
        <div className="overflow-x-auto px-5 pb-4">
          <table className="num w-full text-[13px]">
            <thead><tr className="text-left text-xs text-muted">
              {['Channel', 'Sent', 'Replied', 'Reply %', 'Calls', 'Call %', 'Proposals', 'Won', 'Close %', 'Won value'].map((h, i) => <th key={h} className={cn('py-2 font-medium', i > 0 && 'text-right')}>{h}</th>)}
            </tr></thead>
            <tbody className="divide-y divide-line">
              {channels.map((c) => {
                const s = channelStats([c], leads, logs, from, t)
                return (
                  <tr key={c.id} onClick={() => onPick(c.id)} className="cursor-pointer hover:bg-surface-2/60">
                    <td className="py-2.5 font-medium">{c.label}</td>
                    <td className="py-2.5 text-right">{s.sent.toLocaleString()}</td>
                    <td className="py-2.5 text-right">{s.replied}</td>
                    <td className="py-2.5 text-right text-muted">{pct(s.replyRate, 1)}</td>
                    <td className="py-2.5 text-right">{s.calls}</td>
                    <td className="py-2.5 text-right text-muted">{pct(s.callRate)}</td>
                    <td className="py-2.5 text-right">{s.proposals}</td>
                    <td className="py-2.5 text-right font-medium">{s.won}</td>
                    <td className="py-2.5 text-right text-muted">{s.calls ? pct(s.closeRate) : '–'}</td>
                    <td className="py-2.5 text-right">{money(s.wonValue, { whole: true })}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </Card>
      <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
        <Card>
          <CardHeader title="Sent per day" sub="By channel" />
          <div className="px-5 pb-5"><StackedDaily data={chart} series={channels.map((c) => ({ key: c.id, label: c.label }))} /></div>
        </Card>
        <Card>
          <CardHeader title="Funnel" sub="All channels, this period" />
          <ul className="flex flex-col gap-3 px-5 pb-5">
            {funnel.map(([l, v], i) => (
              <li key={l}>
                <div className="mb-1 flex justify-between text-[13px]"><span>{l}</span>
                  <span className="num"><span className="font-medium">{v.toLocaleString()}</span>{i > 0 && funnel[i - 1][1] > 0 && <span className="ml-2 text-xs text-faint">{pct(v / funnel[i - 1][1], 1)}</span>}</span></div>
                <div className="h-1.5 rounded-full bg-surface-2"><div className="h-full rounded-full bg-[var(--series-1)]" style={{ width: `${Math.max(v ? 1.5 : 0, (v / Math.max(1, funnel[0][1])) * 100)}%` }} /></div>
              </li>
            ))}
          </ul>
        </Card>
      </div>
    </div>
  )
}

export default function OutreachPage() {
  const [channels] = useChannels()
  const [period, setPeriod] = useState<Period>('30')
  const [tab, setTab] = useState(() => window.location.hash.slice(1) || 'all')
  const { data: leads } = useRows('leads')
  const { data: logs } = useRows('outreach_logs', { filters: [{ col: 'date', op: 'gte', value: addDaysIso(today(), -180) }] })

  useEffect(() => {
    const onHash = () => setTab(window.location.hash.slice(1) || 'all')
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])
  const pick = (id: string) => { setTab(id); history.replaceState(null, '', id === 'all' ? '/outreach' : `#${id}`) }
  const ch = channels.find((c) => c.id === tab)

  return (
    <div>
      <SubNav items={SALES} />
      <PageHeader title="Outreach" sub="Every channel, from first message to closed deal."
        actions={<Segmented size="sm" value={period} onChange={setPeriod} options={[
          { value: 'week', label: 'Week' }, { value: 'month', label: 'Month' }, { value: '30', label: '30d' }, { value: '90', label: '90d' },
        ]} />} />
      <Tabs value={ch ? tab : 'all'} onChange={pick} className="mb-6" options={[
        { value: 'all', label: 'All channels' },
        ...channels.map((c) => ({ value: c.id, label: c.label, count: leads.filter((l) => l.source === c.id && l.stage === 'sent' && l.next_follow_up && l.next_follow_up <= today()).length })),
      ]} />
      <div key={tab} className="animate-in">
        {ch ? <ChannelView c={ch} period={period} leads={leads} logs={logs} /> : <Overview channels={channels} period={period} leads={leads} logs={logs} onPick={pick} />}
      </div>
    </div>
  )
}
