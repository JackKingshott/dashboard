'use client'

import { SubNav, PLANNER } from '@/components/sub-nav'
import { useMemo, useState } from 'react'
import Link from 'next/link'
import { format, isToday, isTomorrow, parseISO } from 'date-fns'
import { CalendarDays, CalendarPlus, Plus, Video } from 'lucide-react'
import { Badge, Button, Card, Dialog, Empty, PageHeader, Tabs } from '@/components/ui'
import { MeetingForm } from '@/components/forms/crm-forms'
import { useMutate, useRows } from '@/lib/db/hooks'
import type { Meeting } from '@/lib/db/types'
import { useCalendarEvents, type CalEvent } from '@/lib/calendar-client'
import { useCalendarUrl } from '@/lib/settings'

const dayLabel = (d: Date) => (isToday(d) ? 'Today' : isTomorrow(d) ? 'Tomorrow' : format(d, 'EEEE d MMMM'))

export default function MeetingsPage() {
  const { data: meetings } = useRows('meetings', { order: [{ col: 'starts_at' }] })
  const { data: leads } = useRows('leads')
  const { data: clients } = useRows('clients')
  const [calUrl] = useCalendarUrl()
  const cal = useCalendarEvents()
  const m = useMutate('meetings')
  const [tab, setTab] = useState<'upcoming' | 'past'>('upcoming')
  const [edit, setEdit] = useState<Meeting | null>(null)
  const [adding, setAdding] = useState(false)
  const now = new Date().toISOString()

  const who = (x: Meeting) => {
    if (x.client_id) { const c = clients.find((c) => c.id === x.client_id); return c ? { label: c.company || c.name, href: `/clients/${c.id}` } : null }
    if (x.lead_id) { const l = leads.find((l) => l.id === x.lead_id); return l ? { label: l.company || l.name, href: '/pipeline' } : null }
    return null
  }

  type Item = { kind: 'crm'; m: Meeting } | { kind: 'cal'; e: CalEvent }
  const upcoming = useMemo(() => {
    const mine: Item[] = meetings.filter((x) => x.starts_at >= now.slice(0, 10)).map((x) => ({ kind: 'crm', m: x }))
    const ext: Item[] = (cal.data ?? []).filter((e) => !meetings.some((x) => x.title === e.title && x.starts_at === e.start)).map((e) => ({ kind: 'cal', e }))
    const all = [...mine, ...ext].sort((a, b) => ((a.kind === 'crm' ? a.m.starts_at : a.e.start) < (b.kind === 'crm' ? b.m.starts_at : b.e.start) ? -1 : 1))
    const groups = new Map<string, Item[]>()
    for (const i of all) {
      const k = (i.kind === 'crm' ? i.m.starts_at : i.e.start).slice(0, 10)
      groups.set(k, [...(groups.get(k) ?? []), i])
    }
    return [...groups.entries()]
  }, [meetings, cal.data, now])
  const past = meetings.filter((x) => x.starts_at < now).reverse()

  const logFromCal = async (e: CalEvent) => {
    await m.insert({ title: e.title, starts_at: e.start, duration_min: Math.max(15, Math.round((Date.parse(e.end) - Date.parse(e.start)) / 60000)), location: e.location, lead_id: null, client_id: null, notes: null, outcome: null })
  }

  const row = (x: Meeting) => {
    const w = who(x)
    const d = parseISO(x.starts_at)
    return (
      <button key={x.id} onClick={() => setEdit(x)} className="flex w-full items-center gap-4 px-4 py-3 text-left transition-colors hover:bg-surface-2/60">
        <span className="num w-12 shrink-0 text-sm font-medium">{format(d, 'HH:mm')}</span>
        <div className="min-w-0 flex-1">
      <SubNav items={PLANNER} />
          <p className="truncate text-sm font-medium">{x.title}</p>
          <p className="truncate text-xs text-muted">{x.duration_min} min{x.location ? ` · ${x.location}` : ''}{x.outcome ? ` · ${x.outcome}` : ''}</p>
        </div>
        {w && <Badge>{w.label}</Badge>}
      </button>
    )
  }

  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title="Meetings" sub="Calls with leads and clients, plus your Google Calendar."
        actions={<Button variant="primary" onClick={() => setAdding(true)}><Plus />New meeting</Button>} />

      {!calUrl && (
        <Card className="mb-6 flex flex-wrap items-center gap-3 p-4">
          <CalendarDays className="size-5 text-accent" />
          <p className="flex-1 text-sm text-muted">Connect Google Calendar to see every call here and on your Today page.</p>
          <Link href="/settings#calendar"><Button size="sm">Connect</Button></Link>
        </Card>
      )}
      {cal.error && <p className="mb-4 text-sm text-bad">Calendar: {(cal.error as Error).message}</p>}

      <Tabs value={tab} onChange={setTab} className="mb-5" options={[{ value: 'upcoming', label: 'Upcoming' }, { value: 'past', label: 'Past', count: past.length }]} />

      {tab === 'upcoming' && (upcoming.length ? (
        <div className="flex flex-col gap-6">
          {upcoming.map(([day, items]) => (
            <section key={day}>
              <h2 className="mb-2 text-xs font-semibold tracking-wide text-muted uppercase">{dayLabel(parseISO(day))}</h2>
              <Card className="divide-y divide-line overflow-hidden">
                {items.map((i) => i.kind === 'crm' ? row(i.m) : (
                  <div key={i.e.id} className="flex items-center gap-4 px-4 py-3">
                    <span className="num w-12 shrink-0 text-sm font-medium text-muted">{format(parseISO(i.e.start), 'HH:mm')}</span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm">{i.e.title}</p>
                      <p className="flex items-center gap-1 truncate text-xs text-faint"><Video className="size-3" />Google Calendar{i.e.location ? ` · ${i.e.location}` : ''}</p>
                    </div>
                    <Button size="sm" variant="ghost" onClick={() => logFromCal(i.e)} title="Add to CRM to keep notes and outcome"><CalendarPlus />Track</Button>
                  </div>
                ))}
              </Card>
            </section>
          ))}
        </div>
      ) : <Card><Empty icon={CalendarDays} title="Nothing booked" className="py-14" /></Card>)}

      {tab === 'past' && (past.length ? (
        <Card className="divide-y divide-line overflow-hidden">
          {past.map((x) => (
            <div key={x.id}>
              <p className="px-4 pt-3 text-xs text-faint">{format(parseISO(x.starts_at), 'EEE d MMM yyyy')}{!x.outcome && <span className="text-warn"> · add outcome</span>}</p>
              {row(x)}
            </div>
          ))}
        </Card>
      ) : <Card><Empty title="No past meetings yet" className="py-14" /></Card>)}

      <Dialog open={adding} onOpenChange={setAdding} title="New meeting"><MeetingForm onDone={() => setAdding(false)} /></Dialog>
      <Dialog open={!!edit} onOpenChange={(o) => !o && setEdit(null)} title="Meeting">
        {edit && <>
          <MeetingForm initial={edit} onDone={() => setEdit(null)} />
          <button className="mt-4 flex items-center gap-1 text-xs text-bad hover:underline" onClick={async () => { await m.remove(edit.id); setEdit(null) }}>Delete meeting</button>
        </>}
      </Dialog>
    </div>
  )
}
