'use client'

import { useState } from 'react'
import { toast } from 'sonner'
import { Button, Field, Input, MoneyInput, Segmented, Select, Textarea } from '@/components/ui'
import { useMutate, useRows } from '@/lib/db/hooks'
import type { Client, Lead, Meeting, Stage, Task } from '@/lib/db/types'
import { parseMoney } from '@/lib/money'
import { addDaysIso, today } from '@/lib/dates'
import { channelKind, channelMode, useChannels } from '@/lib/settings'
import { MESSAGE_TYPES, STAGES, stageStamps } from '@/lib/outreach'
import { cn } from '@/lib/utils'

export { STAGES } from '@/lib/outreach'

const LAST_CHANNEL = 'ss:last-channel'

// ─── Prospect / lead ────────────────────────────────────────────────
/**
 * One form for every channel. Fields change with the channel:
 * Upwork = job, client, link, bid, Connects · LinkedIn = person, profile, message type ·
 * Email = person, campaign, template.
 */
export function LeadForm({ initial, channel: fixedChannel, stage: initialStage, onDone, another }: {
  initial?: Lead; channel?: string; stage?: Stage; onDone?: (l?: Lead) => void; another?: boolean
}) {
  const [channels] = useChannels()
  const { data: leads } = useRows('leads')
  const m = useMutate('leads')
  const [source, setSource] = useState<string>(() => initial?.source ?? fixedChannel ?? (typeof window !== 'undefined' ? localStorage.getItem(LAST_CHANNEL) : null) ?? channels[0]?.id ?? 'email')
  const ch = channels.find((c) => c.id === source)
  const kind = channelKind(ch ?? { id: source })
  const first: Stage = channelMode(ch ?? { id: source }) === 'counter' ? 'replied' : 'sent'
  const defaultFu = (st: Stage) => addDaysIso(today(), st === 'sent' ? ch?.followUpDays ?? 3 : 2)

  const blank = (st: Stage) => ({
    name: '', company: '', email: '', phone: '', website: '', value: '', value_type: (kind === 'upwork' ? 'one_off' : 'monthly') as 'monthly' | 'one_off',
    next_follow_up: defaultFu(st), notes: '', campaign: '', template: '', message_type: kind === 'linkedin' ? 'dm' : '', connects: '',
  })
  const [stage, setStage] = useState<Stage>(initial?.stage ?? initialStage ?? first)
  const [f, setF] = useState(() => initial ? {
    name: initial.name, company: initial.company ?? '', email: initial.email ?? '', phone: initial.phone ?? '', website: initial.website ?? '',
    value: initial.value != null ? String(initial.value) : '', value_type: initial.value_type, next_follow_up: initial.next_follow_up ?? '',
    notes: initial.notes ?? '', campaign: initial.campaign ?? '', template: initial.template ?? '', message_type: initial.message_type ?? '',
    connects: initial.connects != null ? String(initial.connects) : '',
  } : blank(stage))
  const [more, setMore] = useState(!!initial)
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((p) => ({ ...p, [k]: v }))
  const past = (field: 'campaign' | 'template') => [...new Set(leads.filter((l) => l.source === source).map((l) => l[field]).filter(Boolean))] as string[]

  const save = async (again = false) => {
    if (!f.name.trim()) { toast.error(kind === 'upwork' ? 'Add the job title' : 'Add a name'); return }
    const row = {
      name: f.name.trim(), company: f.company.trim() || null, email: f.email.trim() || null, phone: f.phone.trim() || null,
      website: f.website.trim() || null, source, stage, value: parseMoney(f.value), value_type: f.value_type,
      next_follow_up: stage === 'won' || stage === 'lost' ? null : f.next_follow_up || null, notes: f.notes.trim() || null,
      campaign: f.campaign.trim() || null, template: f.template.trim() || null, message_type: f.message_type || null,
      connects: f.connects ? parseInt(f.connects) || null : null,
    }
    localStorage.setItem(LAST_CHANNEL, source)
    if (initial) {
      const changed = stage !== initial.stage
      await m.update(initial.id, { ...row, ...(changed ? { stage_changed_at: new Date().toISOString(), ...stageStamps(initial, stage, today(), first) } : {}) })
      onDone?.()
    } else {
      const [l] = await m.insert({ ...row, lost_reason: null, client_id: null, stage_changed_at: new Date().toISOString(), ...stageStamps(null, stage, today(), first) })
      toast.success(stage === 'sent' ? `Logged ${kind === 'upwork' ? 'proposal' : 'message'}` : 'Added')
      if (again) { setF(blank(stage)); (document.getElementById('prospect-name') as HTMLInputElement | null)?.focus() }
      else onDone?.(l)
    }
  }

  const label = {
    name: kind === 'upwork' ? 'Job title' : 'Name',
    company: kind === 'upwork' ? 'Client (optional)' : 'Company',
    website: kind === 'upwork' ? 'Job link' : kind === 'linkedin' ? 'LinkedIn profile' : 'Website',
    value: kind === 'upwork' ? 'Your bid' : 'Deal value',
  }

  return (
    <form className="flex flex-col gap-4" onSubmit={(e) => { e.preventDefault(); save(!!another && !initial) }}>
      {!fixedChannel && (
        <Segmented size="sm" value={source} onChange={(v) => { setSource(v); const c = channels.find((x) => x.id === v); const st = channelMode(c) === 'counter' && stage === 'sent' ? 'replied' : stage; setStage(st) }}
          options={channels.map((c) => ({ value: c.id, label: c.label }))} className="flex w-full" />
      )}
      <div>
        <span className="mb-1.5 block text-xs font-medium text-muted">Stage</span>
        <Segmented size="sm" value={stage} onChange={(v) => { setStage(v); if (!initial) set('next_follow_up', defaultFu(v)) }} className="flex w-full"
          options={STAGES.filter((x) => x.id !== 'sent' || first === 'sent').map((x) => ({ value: x.id, label: x.short }))} />
      </div>
      <div className="grid grid-cols-2 gap-3">
        <Field label={label.name}><Input id="prospect-name" autoFocus={!initial} value={f.name} onChange={(e) => set('name', e.target.value)} placeholder={kind === 'upwork' ? 'Shopify store build' : 'Jane Smith'} /></Field>
        <Field label={label.company}><Input value={f.company} onChange={(e) => set('company', e.target.value)} /></Field>
      </div>

      {kind === 'upwork' && (
        <div className="grid grid-cols-[1.4fr_1fr_0.8fr] gap-3">
          <Field label={label.website}><Input value={f.website} onChange={(e) => set('website', e.target.value)} placeholder="upwork.com/jobs/…" /></Field>
          <Field label={label.value}><MoneyInput value={f.value} onChange={(v) => set('value', v)} /></Field>
          <Field label="Connects"><Input inputMode="numeric" value={f.connects} onChange={(e) => set('connects', e.target.value.replace(/\D/g, ''))} placeholder="16" /></Field>
        </div>
      )}
      {kind === 'linkedin' && (
        <>
          <Field label={label.website}><Input value={f.website} onChange={(e) => set('website', e.target.value)} placeholder="linkedin.com/in/…" /></Field>
          <div className="flex flex-wrap gap-1.5">
            {MESSAGE_TYPES.map((t) => (
              <button key={t.id} type="button" onClick={() => set('message_type', t.id)}
                className={cn('h-8 rounded-lg border px-2.5 text-[13px]', f.message_type === t.id ? 'border-accent bg-accent-soft' : 'border-line text-muted hover:text-fg')}>{t.label}</button>
            ))}
          </div>
        </>
      )}
      {kind === 'email' && (
        <div className="grid grid-cols-2 gap-3">
          <Field label="Campaign / sequence"><Input value={f.campaign} onChange={(e) => set('campaign', e.target.value)} list="dl-campaign" placeholder="Dentists Q1" /></Field>
          <Field label="Template / angle"><Input value={f.template} onChange={(e) => set('template', e.target.value)} list="dl-template" placeholder="Case study v2" /></Field>
          <datalist id="dl-campaign">{past('campaign').map((x) => <option key={x} value={x} />)}</datalist>
          <datalist id="dl-template">{past('template').map((x) => <option key={x} value={x} />)}</datalist>
        </div>
      )}

      {stage !== 'won' && stage !== 'lost' && (
        <Field label={stage === 'sent' ? 'Nudge me if no reply by' : 'Next follow-up'}>
          <div className="flex flex-wrap gap-1.5">
            <Input type="date" value={f.next_follow_up} onChange={(e) => set('next_follow_up', e.target.value)} className="w-40" />
            {[['Tomorrow', 1], ['3 days', 3], ['1 week', 7]].map(([l, n]) => (
              <Button key={l} size="sm" variant="ghost" className="h-9" onClick={() => set('next_follow_up', addDaysIso(today(), n as number))}>{l}</Button>
            ))}
          </div>
        </Field>
      )}

      {!more && <button type="button" onClick={() => setMore(true)} className="self-start text-xs text-muted hover:text-fg">+ More details (contact, value, notes)</button>}
      {more && (
        <>
          {kind !== 'upwork' && (
            <div className="grid grid-cols-2 gap-3">
              <Field label={label.value}><MoneyInput value={f.value} onChange={(v) => set('value', v)} /></Field>
              <Field label="Per">
                <Select value={f.value_type} onChange={(e) => set('value_type', e.target.value as 'monthly' | 'one_off')}>
                  <option value="monthly">Month (retainer)</option><option value="one_off">One-off</option>
                </Select>
              </Field>
            </div>
          )}
          <div className="grid grid-cols-2 gap-3">
            <Field label="Email"><Input type="email" value={f.email} onChange={(e) => set('email', e.target.value)} /></Field>
            <Field label="Phone"><Input type="tel" value={f.phone} onChange={(e) => set('phone', e.target.value)} /></Field>
          </div>
          {kind === 'email' || kind === 'other' ? <Field label={label.website}><Input value={f.website} onChange={(e) => set('website', e.target.value)} placeholder="https://" /></Field> : null}
          <Field label="Notes"><Textarea value={f.notes} onChange={(e) => set('notes', e.target.value)} placeholder="What do they need? Budget? Objections?" /></Field>
        </>
      )}
      <div className="flex justify-end gap-2">
        {another && !initial && <Button variant="ghost" onClick={() => { save(false) }}>Save & close</Button>}
        <Button type="submit" variant="primary">{initial ? 'Save changes' : another ? 'Save & add next' : 'Add'}</Button>
      </div>
    </form>
  )
}

// ─── Client ─────────────────────────────────────────────────────────
export function ClientForm({ initial, fromLead, onDone }: { initial?: Client; fromLead?: Lead; onDone?: (c?: Client) => void }) {
  const m = useMutate('clients')
  const leads = useMutate('leads')
  const [f, setF] = useState({
    name: initial?.name ?? fromLead?.name ?? '', company: initial?.company ?? fromLead?.company ?? '',
    email: initial?.email ?? fromLead?.email ?? '', phone: initial?.phone ?? fromLead?.phone ?? '',
    billing_type: initial?.billing_type ?? (fromLead?.value_type === 'one_off' ? 'project' : 'retainer') as Client['billing_type'],
    fee: initial ? String(initial.monthly_fee ?? initial.project_value ?? initial.hourly_rate ?? '') : fromLead?.value != null ? String(fromLead.value) : '',
    start_date: initial?.start_date ?? today(), contract_end: initial?.contract_end ?? '',
    status: initial?.status ?? ('active' as Client['status']), health: initial?.health ?? ('good' as Client['health']),
    match_text: initial?.match_text ?? '', notes: initial?.notes ?? fromLead?.notes ?? '',
  })
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((p) => ({ ...p, [k]: v }))

  const save = async () => {
    if (!f.name.trim()) { toast.error('Add a name'); return }
    const fee = parseMoney(f.fee)
    const row = {
      name: f.name.trim(), company: f.company.trim() || null, email: f.email.trim() || null, phone: f.phone.trim() || null,
      billing_type: f.billing_type,
      monthly_fee: f.billing_type === 'retainer' ? fee : null,
      project_value: f.billing_type === 'project' ? fee : null,
      hourly_rate: f.billing_type === 'hourly' ? fee : null,
      start_date: f.start_date || null, contract_end: f.contract_end || null, status: f.status, health: f.health,
      match_text: f.match_text.trim() || null, notes: f.notes.trim() || null,
    }
    if (initial) { await m.update(initial.id, row); onDone?.() }
    else {
      const [c] = await m.insert(row)
      if (fromLead) await leads.update(fromLead.id, { client_id: c.id, stage: 'won', stage_changed_at: new Date().toISOString() })
      toast.success(`${c.company || c.name} is now a client 🎉`)
      onDone?.(c)
    }
  }

  const feeLabel = { retainer: 'Monthly fee', project: 'Project value', hourly: 'Hourly rate' }[f.billing_type]
  return (
    <form className="flex flex-col gap-4" onSubmit={(e) => { e.preventDefault(); save() }}>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Contact name"><Input autoFocus={!initial && !fromLead} value={f.name} onChange={(e) => set('name', e.target.value)} /></Field>
        <Field label="Company"><Input value={f.company} onChange={(e) => set('company', e.target.value)} /></Field>
      </div>
      <div>
        <span className="mb-1.5 block text-xs font-medium text-muted">Billing</span>
        <Segmented value={f.billing_type} onChange={(v) => set('billing_type', v)} className="flex w-full"
          options={[{ value: 'retainer', label: 'Retainer' }, { value: 'project', label: 'Project' }, { value: 'hourly', label: 'Hourly' }]} />
      </div>
      <div className="grid grid-cols-3 gap-3">
        <Field label={feeLabel}><MoneyInput value={f.fee} onChange={(v) => set('fee', v)} /></Field>
        <Field label="Started"><Input type="date" value={f.start_date} onChange={(e) => set('start_date', e.target.value)} /></Field>
        <Field label="Contract ends"><Input type="date" value={f.contract_end} onChange={(e) => set('contract_end', e.target.value)} /></Field>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Status">
          <Select value={f.status} onChange={(e) => set('status', e.target.value as Client['status'])}>
            <option value="active">Active</option><option value="paused">Paused</option><option value="churned">Churned</option>
          </Select>
        </Field>
        <Field label="Health">
          <Select value={f.health} onChange={(e) => set('health', e.target.value as Client['health'])}>
            <option value="good">Good</option><option value="watch">Watch</option><option value="at_risk">At risk</option>
          </Select>
        </Field>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Email"><Input type="email" value={f.email} onChange={(e) => set('email', e.target.value)} /></Field>
        <Field label="Phone"><Input type="tel" value={f.phone} onChange={(e) => set('phone', e.target.value)} /></Field>
      </div>
      <Field label="Name on their bank payments" hint="So imported payments are matched to this client automatically. Defaults to the company name.">
        <Input value={f.match_text} onChange={(e) => set('match_text', e.target.value)} placeholder="e.g. NORTHWIND DENTAL" />
      </Field>
      <Field label="Notes"><Textarea value={f.notes} onChange={(e) => set('notes', e.target.value)} /></Field>
      <div className="flex justify-end"><Button type="submit" variant="primary">{initial ? 'Save changes' : 'Add client'}</Button></div>
    </form>
  )
}

// ─── Task ───────────────────────────────────────────────────────────
export function TaskForm({ initial, clientId, leadId, onDone, defaultDue }: { initial?: Task; clientId?: string; leadId?: string; onDone?: () => void; defaultDue?: string }) {
  const m = useMutate('tasks')
  const { data: clients } = useRows('clients')
  const [title, setTitle] = useState(initial?.title ?? '')
  const [due, setDue] = useState(initial?.due_date ?? defaultDue ?? today())
  const [client, setClient] = useState(initial?.client_id ?? clientId ?? '')
  const [priority, setPriority] = useState<Task['priority']>(initial?.priority ?? 'normal')
  const [notes, setNotes] = useState(initial?.notes ?? '')

  const save = async (another = false) => {
    if (!title.trim()) return
    const row = { title: title.trim(), due_date: due || null, client_id: client || null, priority, notes: notes.trim() || null }
    if (initial) await m.update(initial.id, row)
    else await m.insert({ ...row, done: false, done_at: null, lead_id: leadId ?? null })
    if (another) setTitle('')
    else onDone?.()
  }
  const chips: [string, string | null][] = [['Today', today()], ['Tomorrow', addDaysIso(today(), 1)], ['Next week', addDaysIso(today(), 7)], ['Someday', null]]

  return (
    <form className="flex flex-col gap-4" onSubmit={(e) => { e.preventDefault(); save() }}>
      <Field label="Task"><Input autoFocus value={title} onChange={(e) => setTitle(e.target.value)} placeholder="What needs doing?" /></Field>
      <Field label="Due">
        <div className="flex flex-wrap gap-1.5">
          {chips.map(([l, v]) => (
            <button key={l} type="button" onClick={() => setDue(v ?? '')}
              className={cn('h-8 rounded-lg border px-2.5 text-[13px]', (due || null) === v ? 'border-accent bg-accent-soft' : 'border-line text-muted hover:text-fg')}>{l}</button>
          ))}
          <Input type="date" value={due} onChange={(e) => setDue(e.target.value)} className="h-8 w-38" />
        </div>
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Client">
          <Select value={client} onChange={(e) => setClient(e.target.value)}>
            <option value="">None</option>
            {clients.filter((c) => c.status !== 'churned').map((c) => <option key={c.id} value={c.id}>{c.company || c.name}</option>)}
          </Select>
        </Field>
        <Field label="Priority">
          <Select value={priority} onChange={(e) => setPriority(e.target.value as Task['priority'])}>
            <option value="high">High</option><option value="normal">Normal</option><option value="low">Low</option>
          </Select>
        </Field>
      </div>
      {initial && <Field label="Notes"><Textarea value={notes} onChange={(e) => setNotes(e.target.value)} /></Field>}
      <div className="flex justify-end gap-2">
        {!initial && <Button variant="ghost" onClick={() => save(true)}>Save & add another</Button>}
        <Button type="submit" variant="primary">{initial ? 'Save' : 'Add task'}</Button>
      </div>
    </form>
  )
}

// ─── Meeting ────────────────────────────────────────────────────────
const localDT = (isoStr: string) => {
  const d = new Date(isoStr)
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16)
}

export function MeetingForm({ initial, leadId, clientId, onDone }: { initial?: Meeting; leadId?: string; clientId?: string; onDone?: () => void }) {
  const m = useMutate('meetings')
  const { data: leads } = useRows('leads')
  const { data: clients } = useRows('clients')
  const next = new Date(); next.setHours(next.getHours() + 1, 0, 0, 0)
  const [f, setF] = useState({
    title: initial?.title ?? '', when: localDT(initial?.starts_at ?? next.toISOString()), duration: String(initial?.duration_min ?? 30),
    link: initial?.client_id ? `c:${initial.client_id}` : initial?.lead_id ? `l:${initial.lead_id}` : clientId ? `c:${clientId}` : leadId ? `l:${leadId}` : '',
    location: initial?.location ?? '', notes: initial?.notes ?? '', outcome: initial?.outcome ?? '',
  })
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((p) => ({ ...p, [k]: v }))
  const isPast = initial && new Date(initial.starts_at) < new Date()

  const save = async () => {
    if (!f.title.trim()) { toast.error('Add a title'); return }
    const row = {
      title: f.title.trim(), starts_at: new Date(f.when).toISOString(), duration_min: parseInt(f.duration) || 30,
      lead_id: f.link.startsWith('l:') ? f.link.slice(2) : null, client_id: f.link.startsWith('c:') ? f.link.slice(2) : null,
      location: f.location.trim() || null, notes: f.notes.trim() || null, outcome: f.outcome.trim() || null,
    }
    if (initial) await m.update(initial.id, row)
    else await m.insert(row)
    onDone?.()
  }

  return (
    <form className="flex flex-col gap-4" onSubmit={(e) => { e.preventDefault(); save() }}>
      <Field label="Title"><Input autoFocus={!initial} value={f.title} onChange={(e) => set('title', e.target.value)} placeholder="Discovery call: Acme" /></Field>
      <div className="grid grid-cols-[1.6fr_1fr] gap-3">
        <Field label="When"><Input type="datetime-local" value={f.when} onChange={(e) => set('when', e.target.value)} /></Field>
        <Field label="Length">
          <Select value={f.duration} onChange={(e) => set('duration', e.target.value)}>
            {[15, 30, 45, 60, 90].map((n) => <option key={n} value={n}>{n} min</option>)}
          </Select>
        </Field>
      </div>
      <Field label="With">
        <Select value={f.link} onChange={(e) => set('link', e.target.value)}>
          <option value="">Nobody linked</option>
          <optgroup label="Clients">{clients.map((c) => <option key={c.id} value={`c:${c.id}`}>{c.company || c.name}</option>)}</optgroup>
          <optgroup label="Leads">{leads.filter((l) => l.stage !== 'lost').map((l) => <option key={l.id} value={`l:${l.id}`}>{l.company || l.name}</option>)}</optgroup>
        </Select>
      </Field>
      <Field label="Where"><Input value={f.location} onChange={(e) => set('location', e.target.value)} placeholder="Zoom / Google Meet / phone" /></Field>
      <Field label="Notes"><Textarea value={f.notes} onChange={(e) => set('notes', e.target.value)} /></Field>
      {isPast && <Field label="Outcome"><Input value={f.outcome} onChange={(e) => set('outcome', e.target.value)} placeholder="e.g. Sending proposal Friday" /></Field>}
      <div className="flex justify-end"><Button type="submit" variant="primary">{initial ? 'Save' : 'Add meeting'}</Button></div>
    </form>
  )
}
