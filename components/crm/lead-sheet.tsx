'use client'

import { useState } from 'react'
import { formatDistanceToNow, parseISO } from 'date-fns'
import { toast } from 'sonner'
import { ArrowRight, CalendarPlus, Check, Mail, MessageSquare, Pencil, Phone, Trash2, Trophy, X } from 'lucide-react'
import { Badge, Button, Dialog, Input, Textarea } from '@/components/ui'
import { ClientForm, LeadForm, MeetingForm, STAGES } from '@/components/forms/crm-forms'
import { useMutate, useRows } from '@/lib/db/hooks'
import type { Activity, Lead, Stage } from '@/lib/db/types'
import { addDaysIso, nice, today } from '@/lib/dates'
import { money } from '@/lib/money'
import { channelKind, channelLabel, channelMode, useChannels } from '@/lib/settings'
import { MESSAGE_TYPES, isOpen, nextStage, stageStamps } from '@/lib/outreach'
import { cn } from '@/lib/utils'

export { nextStage }

/** Shared lead actions: log a follow-up, change stage (stamping the stage dates). */
export function useLeadActions() {
  const leads = useMutate('leads')
  const acts = useMutate('activities')
  const [channels] = useChannels()
  const first = (l: Lead): Stage => (channelMode(channels.find((c) => c.id === l.source) ?? { id: l.source ?? '' }) === 'counter' ? 'replied' : 'sent')
  return {
    followedUp: async (l: Lead, days: number, note?: string) => {
      await leads.update(l.id, { next_follow_up: addDaysIso(today(), days) })
      await acts.insert({ lead_id: l.id, client_id: null, type: 'note', body: note?.trim() || 'Followed up', occurred_at: new Date().toISOString() })
      toast.success(`Next follow-up ${nice(addDaysIso(today(), days)).toLowerCase()}`)
    },
    setStage: async (l: Lead, stage: Stage, extra: Partial<Lead> = {}) => {
      if (stage === l.stage) return
      const fu = stage === 'won' || stage === 'lost' ? { next_follow_up: null } : stage !== 'sent' && (!l.next_follow_up || l.next_follow_up < today()) ? { next_follow_up: addDaysIso(today(), 2) } : {}
      await leads.update(l.id, { stage, stage_changed_at: new Date().toISOString(), ...stageStamps(l, stage, today(), first(l)), ...fu, ...extra })
      await acts.insert({ lead_id: l.id, client_id: null, type: 'stage', body: `Moved to ${STAGES.find((s) => s.id === stage)?.label}`, occurred_at: new Date().toISOString() })
    },
  }
}

const ACT_ICON = { note: MessageSquare, call: Phone, email: Mail, meeting: CalendarPlus, stage: ArrowRight }

export function Timeline({ items }: { items: Activity[] }) {
  if (!items.length) return <p className="py-4 text-center text-sm text-faint">Nothing logged yet.</p>
  return (
    <ol className="relative flex flex-col gap-4 before:absolute before:top-2 before:bottom-2 before:left-[11px] before:w-px before:bg-line">
      {items.map((a) => {
        const Icon = ACT_ICON[a.type] ?? MessageSquare
        return (
          <li key={a.id} className="relative flex gap-3">
            <span className="z-10 flex size-6 shrink-0 items-center justify-center rounded-full border border-line bg-surface text-muted"><Icon className="size-3" /></span>
            <div className="min-w-0 pt-0.5">
              <p className={cn('text-sm whitespace-pre-wrap', a.type === 'stage' && 'text-muted')}>{a.body}</p>
              <p className="mt-0.5 text-xs text-faint">{formatDistanceToNow(parseISO(a.occurred_at), { addSuffix: true })}</p>
            </div>
          </li>
        )
      })}
    </ol>
  )
}

export function LogBox({ leadId, clientId }: { leadId?: string; clientId?: string }) {
  const acts = useMutate('activities')
  const [type, setType] = useState<Activity['type']>('note')
  const [body, setBody] = useState('')
  const save = async () => {
    if (!body.trim()) return
    await acts.insert({ lead_id: leadId ?? null, client_id: clientId ?? null, type, body: body.trim(), occurred_at: new Date().toISOString() })
    setBody('')
  }
  return (
    <div className="rounded-xl border border-line bg-surface-2 p-2">
      <Textarea value={body} onChange={(e) => setBody(e.target.value)} placeholder="Log a call, email or note…"
        className="min-h-14 border-0 bg-transparent px-1.5 focus:ring-0"
        onKeyDown={(e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) save() }} />
      <div className="flex items-center justify-between gap-2">
        <div className="flex gap-0.5">
          {(['note', 'call', 'email'] as const).map((t) => {
            const Icon = ACT_ICON[t]
            return (
              <button key={t} onClick={() => setType(t)} aria-label={t}
                className={cn('flex h-7 items-center gap-1 rounded-md px-2 text-xs capitalize', type === t ? 'bg-surface text-fg ring-1 ring-line' : 'text-muted hover:text-fg')}>
                <Icon className="size-3.5" />{t}
              </button>
            )
          })}
        </div>
        <Button size="sm" variant="primary" onClick={save} disabled={!body.trim()}>Log</Button>
      </div>
    </div>
  )
}

export function LeadSheet({ lead, onClose }: { lead: Lead | null; onClose: () => void }) {
  const [channels] = useChannels()
  const { data: activities } = useRows('activities', { order: [{ col: 'occurred_at', asc: false }] })
  const leads = useMutate('leads')
  const actions = useLeadActions()
  const [edit, setEdit] = useState(false)
  const [convert, setConvert] = useState(false)
  const [meeting, setMeeting] = useState(false)
  const [lostReason, setLostReason] = useState<string | null>(null)
  const { data: fresh } = useRows('leads')
  const l = lead ? fresh.find((x) => x.id === lead.id) ?? lead : null
  if (!l) return null

  const items = activities.filter((a) => a.lead_id === l.id)
  const ch = channels.find((c) => c.id === l.source)
  const kind = channelKind(ch ?? { id: l.source ?? '' })
  const stagesFor = STAGES.filter((s) => s.id !== 'sent' || channelMode(ch ?? { id: l.source ?? '' }) === 'records' || l.stage === 'sent')
  const details = ([
    [kind === 'upwork' ? 'Job link' : kind === 'linkedin' ? 'Profile' : 'Website', l.website],
    kind === 'upwork' ? ['Bid', l.value != null ? money(l.value) : null] : null,
    kind === 'upwork' ? ['Connects', l.connects != null ? String(l.connects) : null] : null,
    kind === 'linkedin' ? ['Message type', MESSAGE_TYPES.find((t) => t.id === l.message_type)?.label ?? l.message_type] : null,
    kind === 'email' ? ['Campaign', l.campaign] : null,
    kind === 'email' ? ['Template', l.template] : null,
    ['Sent', l.sent_at ? nice(l.sent_at, true) : null],
    ['Replied', l.replied_at ? nice(l.replied_at, true) : null],
  ].filter((x): x is [string, string] => !!x && !!x[1]))
  const next = nextStage(l.stage)
  const overdue = l.next_follow_up && l.next_follow_up < today()

  return (
    <>
      <Dialog open={!!lead && !edit && !convert && !meeting} onOpenChange={(o) => !o && onClose()} side="right"
        title={<span className="flex items-center gap-2">{l.name}{l.company && <span className="font-normal text-muted">· {l.company}</span>}</span>}
        description={`${channelLabel(channels, l.source)}${l.value ? ` · ${money(l.value, { whole: true })}${l.value_type === 'monthly' ? '/mo' : ''}` : ''}`}>
        <div className="flex flex-col gap-6">
          {/* Stage */}
          <div className={cn('grid gap-1 rounded-xl bg-surface-2 p-1', stagesFor.length === 6 ? 'grid-cols-6' : 'grid-cols-5')}>
            {stagesFor.map((s) => (
              <button key={s.id}
                onClick={() => s.id === 'won' && !l.client_id ? setConvert(true) : s.id === 'lost' ? setLostReason('') : actions.setStage(l, s.id)}
                className={cn('h-8 rounded-lg text-xs font-medium transition-colors',
                  l.stage === s.id ? (s.id === 'won' ? 'bg-good text-white' : s.id === 'lost' ? 'bg-bad text-white' : 'bg-accent text-white') : 'text-muted hover:bg-surface hover:text-fg')}>
                {s.short}
              </button>
            ))}
          </div>

          {/* Channel details */}
          {details.length > 0 && (
            <dl className="grid grid-cols-2 gap-x-4 gap-y-2 rounded-xl border border-line p-3 text-sm">
              {details.map(([k, v]) => (
                <div key={k} className="min-w-0">
                  <dt className="text-xs text-muted">{k}</dt>
                  <dd className="truncate">{typeof v === 'string' && /^(https?:\/\/|www\.|[a-z0-9.-]+\.[a-z]{2,}\/)/i.test(v)
                    ? <a href={v.startsWith('http') ? v : `https://${v}`} target="_blank" rel="noreferrer" className="text-accent hover:underline">{v.replace(/^https?:\/\/(www\.)?/, '')}</a> : v}</dd>
                </div>
              ))}
            </dl>
          )}

          {lostReason !== null && (
            <div className="flex gap-2">
              <Input autoFocus placeholder="Why was it lost? (optional)" value={lostReason} onChange={(e) => setLostReason(e.target.value)} />
              <Button variant="danger" onClick={async () => { await actions.setStage(l, 'lost', { lost_reason: lostReason || null }); setLostReason(null) }}>Mark lost</Button>
              <Button variant="ghost" size="icon" onClick={() => setLostReason(null)}><X /></Button>
            </div>
          )}

          {/* Follow-up */}
          {isOpen(l.stage) && (
            <div className="rounded-xl border border-line p-3">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <p className="text-xs text-muted">Next follow-up</p>
                  <p className={cn('text-sm font-medium', overdue && 'text-bad')}>{l.next_follow_up ? nice(l.next_follow_up, true) : 'Not set'}</p>
                </div>
                {next && (
                  <Button size="sm" variant="outline" onClick={() => (next === 'won' && !l.client_id ? setConvert(true) : actions.setStage(l, next))}>
                    {next === 'won' ? <Trophy /> : <ArrowRight />}{next === 'won' ? 'Won it' : next === 'replied' ? 'They replied' : `Move to ${STAGES.find((s) => s.id === next)?.label}`}
                  </Button>
                )}
              </div>
              <div className="mt-3 flex flex-wrap items-center gap-1.5">
                <span className="mr-1 text-xs text-muted">Followed up, next in:</span>
                {[1, 3, 7, 14].map((n) => (
                  <Button key={n} size="sm" variant="secondary" onClick={() => actions.followedUp(l, n)}><Check />{n === 1 ? '1 day' : n === 7 ? '1 week' : n === 14 ? '2 weeks' : `${n} days`}</Button>
                ))}
              </div>
            </div>
          )}

          {l.stage === 'won' && !l.client_id && (
            <Button variant="primary" onClick={() => setConvert(true)}><Trophy />Set up as client</Button>
          )}
          {l.lost_reason && l.stage === 'lost' && <p className="text-sm text-muted">Lost: {l.lost_reason}</p>}

          {/* Contact */}
          {(l.email || l.phone) && (
            <div className="flex flex-wrap gap-2">
              {l.email && <a href={`mailto:${l.email}`}><Badge className="h-7 px-2.5 text-xs"><Mail />{l.email}</Badge></a>}
              {l.phone && <a href={`tel:${l.phone}`}><Badge className="h-7 px-2.5 text-xs"><Phone />{l.phone}</Badge></a>}
            </div>
          )}
          {l.notes && <p className="rounded-xl bg-surface-2 p-3 text-sm whitespace-pre-wrap text-muted">{l.notes}</p>}

          <div>
            <h4 className="mb-3 text-xs font-semibold tracking-wide text-muted uppercase">Activity</h4>
            <LogBox leadId={l.id} />
            <div className="mt-5"><Timeline items={items} /></div>
          </div>

          <div className="flex flex-wrap gap-2 border-t border-line pt-4">
            <Button size="sm" variant="secondary" onClick={() => setEdit(true)}><Pencil />Edit</Button>
            <Button size="sm" variant="secondary" onClick={() => setMeeting(true)}><CalendarPlus />Book meeting</Button>
            <Button size="sm" variant="ghost" className="ml-auto text-bad hover:bg-bad-soft hover:text-bad"
              onClick={async () => { if (confirm(`Delete ${l.name}? This can't be undone.`)) { await leads.remove(l.id); onClose() } }}>
              <Trash2 />Delete
            </Button>
          </div>
        </div>
      </Dialog>

      <Dialog open={edit} onOpenChange={setEdit} title="Edit lead"><LeadForm initial={l} onDone={() => setEdit(false)} /></Dialog>
      <Dialog open={meeting} onOpenChange={setMeeting} title="Book a meeting"><MeetingForm leadId={l.id} onDone={() => setMeeting(false)} /></Dialog>
      <Dialog open={convert} onOpenChange={setConvert} title="🎉 Won! Set them up as a client" description="Check the details. You can change them any time.">
        <ClientForm fromLead={l} onDone={() => { setConvert(false); onClose() }} />
      </Dialog>
    </>
  )
}

/** Compact row used on the Home page. */
export function FollowUpRow({ lead, onOpen }: { lead: Lead; onOpen: (l: Lead) => void }) {
  const actions = useLeadActions()
  const [channels] = useChannels()
  const nudge = channels.find((c) => c.id === lead.source)?.followUpDays ?? 3
  const overdueDays = lead.next_follow_up ? Math.round((Date.parse(today()) - Date.parse(lead.next_follow_up)) / 864e5) : 0
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2 py-2.5">
      <button onClick={() => onOpen(lead)} className="min-w-0 flex-1 text-left">
        <p className="truncate text-sm font-medium">{lead.name}{lead.company && <span className="font-normal text-muted"> · {lead.company}</span>}</p>
        <p className="text-xs text-muted">
          <span>{channelLabel(channels, lead.source)} · {STAGES.find((s) => s.id === lead.stage)?.label}</span>
          {lead.value ? ` · ${money(lead.value, { whole: true })}${lead.value_type === 'monthly' ? '/mo' : ''}` : ''}
          {overdueDays > 0 && <span className="text-bad"> · {overdueDays}d overdue</span>}
        </p>
      </button>
      {lead.stage === 'sent' ? (
        <div className="flex gap-1">
          <Button size="sm" variant="secondary" onClick={() => actions.setStage(lead, 'replied')} title="They replied: move to Replied">Replied</Button>
          <Button size="sm" variant="ghost" onClick={() => actions.followedUp(lead, nudge, 'Sent a follow-up')} title={`Followed up, check again in ${nudge} days`}>Nudged</Button>
          <Button size="sm" variant="ghost" className="text-faint" onClick={() => actions.setStage(lead, 'lost', { lost_reason: 'No reply' })} title="No reply: mark lost">Dead</Button>
        </div>
      ) : (
        <div className="flex gap-1">
          <Button size="sm" variant="secondary" onClick={() => actions.followedUp(lead, 3)} title="Followed up, next in 3 days"><Check />Done</Button>
          <Button size="sm" variant="ghost" onClick={() => actions.followedUp(lead, 1, 'Snoozed')} title="Snooze to tomorrow">Tomorrow</Button>
        </div>
      )}
    </div>
  )
}
