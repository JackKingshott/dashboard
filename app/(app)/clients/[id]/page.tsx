'use client'

import { useMemo, useState } from 'react'
import Link from 'next/link'
import { useParams, useRouter } from 'next/navigation'
import { format, parseISO } from 'date-fns'
import { ArrowLeft, CalendarPlus, Mail, Pencil, Phone, Plus, Trash2 } from 'lucide-react'
import { Badge, Button, Card, CardHeader, Dialog, Empty, Stat, Tabs } from '@/components/ui'
import { ClientForm, MeetingForm, TaskForm } from '@/components/forms/crm-forms'
import { LogBox, Timeline } from '@/components/crm/lead-sheet'
import { TaskRow } from '@/components/task-row'
import { useSession } from '@/components/shell/session'
import { useMutate, useRows } from '@/lib/db/hooks'
import type { Activity } from '@/lib/db/types'
import { daysUntil, nice } from '@/lib/dates'
import { money, sum } from '@/lib/money'
import { HEALTH, feeText } from '@/lib/clients'
import { cn } from '@/lib/utils'

type Tab = 'work' | 'log' | 'payments'

export default function ClientPage() {
  const { id } = useParams<{ id: string }>()
  const router = useRouter()
  const s = useSession()
  const { data: clients, loading } = useRows('clients')
  const { data: tasks } = useRows('tasks', { filters: [{ col: 'client_id', op: 'eq', value: id }] })
  const { data: activities } = useRows('activities', { order: [{ col: 'occurred_at', asc: false }] })
  const { data: meetings } = useRows('meetings', { filters: [{ col: 'client_id', op: 'eq', value: id }], order: [{ col: 'starts_at', asc: false }] })
  const { data: txs } = useRows('transactions', { filters: [{ col: 'client_id', op: 'eq', value: id }], order: [{ col: 'date', asc: false }] }, { enabled: s.isOwner })
  const { data: leads } = useRows('leads', { filters: [{ col: 'client_id', op: 'eq', value: id }] })
  const m = useMutate('clients')
  const [tab, setTab] = useState<Tab>('work')
  const [edit, setEdit] = useState(false)
  const [task, setTask] = useState(false)
  const [meet, setMeet] = useState(false)
  const [showDone, setShowDone] = useState(false)
  const [now] = useState(() => Date.now())

  const c = clients.find((x) => x.id === id)
  const log = useMemo<Activity[]>(() => {
    const leadIds = new Set(leads.map((l) => l.id))
    const mine = activities.filter((a) => a.client_id === id || (a.lead_id && leadIds.has(a.lead_id)))
    const fromMeetings: Activity[] = meetings.map((mt) => ({
      id: `m-${mt.id}`, lead_id: null, client_id: id, type: 'meeting', occurred_at: mt.starts_at,
      body: `${mt.title}${mt.outcome ? `\n→ ${mt.outcome}` : ''}${mt.notes ? `\n${mt.notes}` : ''}`,
    }))
    return [...mine, ...fromMeetings].sort((a, b) => (a.occurred_at < b.occurred_at ? 1 : -1))
  }, [activities, meetings, leads, id])

  if (!c) return loading ? null : <Empty title="Client not found" action={<Link href="/clients"><Button>Back to clients</Button></Link>} />

  const open = tasks.filter((t) => !t.done).sort((a, b) => ((a.due_date ?? '9') < (b.due_date ?? '9') ? -1 : 1))
  const done = tasks.filter((t) => t.done)
  const paid = sum(txs.filter((t) => t.amount > 0).map((t) => t.amount))
  const months = c.start_date ? Math.max(1, Math.round((now - parseISO(c.start_date).getTime()) / (30.44 * 864e5))) : null
  const days = c.contract_end ? daysUntil(c.contract_end) : null

  return (
    <div>
      <Link href="/clients" className="mb-4 inline-flex items-center gap-1 text-sm text-muted hover:text-fg"><ArrowLeft className="size-4" />Clients</Link>
      <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-semibold tracking-tight">{c.company || c.name}</h1>
            <Badge tone={HEALTH[c.health].tone}>{HEALTH[c.health].label}</Badge>
            {c.status !== 'active' && <Badge className="capitalize">{c.status}</Badge>}
          </div>
          <p className="mt-1 text-sm text-muted">{c.company ? `${c.name} · ` : ''}{feeText(c)}</p>
          <div className="mt-3 flex flex-wrap gap-2">
            {c.email && <a href={`mailto:${c.email}`}><Badge className="h-7 px-2.5 text-xs"><Mail />{c.email}</Badge></a>}
            {c.phone && <a href={`tel:${c.phone}`}><Badge className="h-7 px-2.5 text-xs"><Phone />{c.phone}</Badge></a>}
          </div>
        </div>
        <div className="flex gap-2">
          <Button variant="secondary" onClick={() => setMeet(true)}><CalendarPlus />Meeting</Button>
          <Button variant="secondary" onClick={() => setEdit(true)}><Pencil />Edit</Button>
        </div>
      </div>

      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label={c.billing_type === 'retainer' ? 'Monthly fee' : c.billing_type === 'hourly' ? 'Hourly rate' : 'Project value'} value={feeText(c).split(' ')[0].replace('/mo', '').replace('/hr', '')} />
        {s.isOwner && <Stat label="Collected all-time" value={money(paid, { whole: true })} sub={`${txs.filter((t) => t.amount > 0).length} payments`} />}
        <Stat label="Client for" value={months ? `${months} mo` : 'n/a'} sub={c.start_date ? `since ${format(parseISO(c.start_date), 'MMM yyyy')}` : undefined} />
        <Stat label="Contract" value={days == null ? 'Rolling' : days < 0 ? 'Ended' : nice(c.contract_end)} sub={days != null && days >= 0 ? `${days} days left` : undefined}
          className={cn(days != null && days <= 30 && 'border-warn/40')} />
      </div>

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <span className="text-xs text-muted">Health:</span>
        {(['good', 'watch', 'at_risk'] as const).map((h) => (
          <button key={h} onClick={() => m.update(c.id, { health: h })}
            className={cn('h-7 rounded-lg border px-2.5 text-xs', c.health === h ? 'border-accent bg-accent-soft' : 'border-line text-muted hover:text-fg')}>{HEALTH[h].label}</button>
        ))}
      </div>

      <Tabs value={tab} onChange={setTab} className="mb-5" options={[
        { value: 'work', label: 'Deliverables', count: open.length },
        { value: 'log', label: 'Notes & calls', count: log.length },
        ...(s.isOwner ? [{ value: 'payments' as const, label: 'Payments', count: txs.length }] : []),
      ]} />

      {tab === 'work' && (
        <Card>
          <CardHeader title="Deliverables & tasks" action={<Button size="sm" variant="primary" onClick={() => setTask(true)}><Plus />Add</Button>} />
          <div className="px-5 pb-4">
            {open.length ? open.map((t) => <TaskRow key={t.id} task={t} showClient={false} />) : <p className="py-4 text-center text-sm text-faint">Nothing outstanding.</p>}
            {done.length > 0 && (
              <>
                <button onClick={() => setShowDone(!showDone)} className="mt-3 text-xs text-muted hover:text-fg">{showDone ? 'Hide' : 'Show'} {done.length} completed</button>
                {showDone && done.map((t) => <TaskRow key={t.id} task={t} showClient={false} />)}
              </>
            )}
          </div>
        </Card>
      )}

      {tab === 'log' && (
        <div className="grid gap-6 lg:grid-cols-[1fr_280px]">
          <Card className="p-5">
            <LogBox clientId={c.id} />
            <div className="mt-6"><Timeline items={log} /></div>
          </Card>
          {c.notes && <Card className="h-fit p-5"><h3 className="mb-2 text-xs font-semibold tracking-wide text-muted uppercase">Notes</h3><p className="text-sm whitespace-pre-wrap">{c.notes}</p></Card>}
        </div>
      )}

      {tab === 'payments' && s.isOwner && (
        <Card>
          <CardHeader title="Payments received" sub={c.match_text ? `Bank imports matching “${c.match_text}” are linked automatically.` : 'Set “Name on their bank payments” to auto-link imports.'} />
          {txs.length ? (
            <ul className="divide-y divide-line">
              {txs.map((t) => (
                <li key={t.id} className="flex items-center justify-between px-5 py-2.5 text-sm">
                  <div><p>{t.description || t.counterparty}</p><p className="text-xs text-muted">{nice(t.date, true)}</p></div>
                  <span className={cn('num font-medium', t.amount > 0 && 'text-good')}>{money(t.amount, { sign: true })}</span>
                </li>
              ))}
            </ul>
          ) : <Empty title="No payments linked yet" className="py-8" />}
        </Card>
      )}

      <div className="mt-10 border-t border-line pt-4">
        <Button size="sm" variant="ghost" className="text-bad hover:bg-bad-soft hover:text-bad" onClick={async () => {
          if (confirm(`Delete ${c.company || c.name}? Their tasks stay, payments are unlinked. Tip: set status to Churned instead to keep history.`)) { await m.remove(c.id); router.push('/clients') }
        }}><Trash2 />Delete client</Button>
      </div>

      <Dialog open={edit} onOpenChange={setEdit} title="Edit client"><ClientForm initial={c} onDone={() => setEdit(false)} /></Dialog>
      <Dialog open={task} onOpenChange={setTask} title="New deliverable"><TaskForm clientId={c.id} onDone={() => setTask(false)} /></Dialog>
      <Dialog open={meet} onOpenChange={setMeet} title="New meeting"><MeetingForm clientId={c.id} onDone={() => setMeet(false)} /></Dialog>
    </div>
  )
}
