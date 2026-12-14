import type { Lead, OutreachLog, Stage } from '@/lib/db/types'
import type { Channel } from '@/lib/finance/defaults'
import { channelMode } from '@/lib/finance/defaults'
import { sum } from '@/lib/money'

export const STAGES: { id: Stage; label: string; short: string }[] = [
  { id: 'sent', label: 'Sent', short: 'Sent' },
  { id: 'replied', label: 'Replied', short: 'Replied' },
  { id: 'call', label: 'Call booked', short: 'Call' },
  { id: 'proposal', label: 'Proposal', short: 'Proposal' },
  { id: 'won', label: 'Won', short: 'Won' },
  { id: 'lost', label: 'Lost', short: 'Lost' },
]
export const stageLabel = (s: Stage) => STAGES.find((x) => x.id === s)?.label ?? s

/** The forward path; 'lost' can happen from anywhere. */
const ORDER: Stage[] = ['sent', 'replied', 'call', 'proposal', 'won']
const STAMP: Partial<Record<Stage, keyof Lead>> = { sent: 'sent_at', replied: 'replied_at', call: 'call_at', proposal: 'proposal_at', won: 'closed_at' }

export const OPEN_STAGES: Stage[] = ['sent', 'replied', 'call', 'proposal']
/** Stages that count as real pipeline (someone has engaged). */
export const PIPELINE_STAGES: Stage[] = ['replied', 'call', 'proposal']
export const isOpen = (s: Stage) => OPEN_STAGES.includes(s)

export function nextStage(s: Stage): Stage | null {
  const i = ORDER.indexOf(s)
  return i >= 0 && i < ORDER.length - 1 ? ORDER[i + 1] : null
}

/**
 * Dates to set when a record reaches `to`. Fills any skipped stages too, so
 * funnels stay honest (jumping Sent → Call still counts a reply).
 * `firstStage` is where records start for the channel ('sent' or 'replied').
 */
export function stageStamps(lead: Partial<Lead> | null, to: Stage, on: string, firstStage: Stage = 'sent'): Partial<Lead> {
  const patch: Partial<Lead> = {}
  if (to === 'lost') {
    if (!lead?.closed_at) patch.closed_at = on
    return patch
  }
  const start = Math.max(0, ORDER.indexOf(firstStage))
  const target = ORDER.indexOf(to)
  for (let i = start; i <= target; i++) {
    const key = STAMP[ORDER[i]]!
    if (!lead?.[key]) (patch as Record<string, unknown>)[key] = on
  }
  return patch
}

export interface ChannelStats {
  sent: number
  replied: number
  calls: number
  proposals: number
  won: number
  lost: number
  wonValue: number
  connects: number
  replyRate: number
  callRate: number
  closeRate: number
}

const inR = (d: string | null | undefined, from: string, to: string) => !!d && d >= from && d <= to

/** Activity in a period for one channel (or several), from records + sent counters. */
export function channelStats(channels: Channel[], leads: Lead[], logs: OutreachLog[], from: string, to: string): ChannelStats {
  const ids = new Set(channels.map((c) => c.id))
  const mine = leads.filter((l) => l.source && ids.has(l.source))
  const counterIds = new Set(channels.filter((c) => channelMode(c) === 'counter').map((c) => c.id))
  const sent =
    sum(logs.filter((l) => counterIds.has(l.channel) && inR(l.date, from, to)).map((l) => l.sent)) +
    mine.filter((l) => !counterIds.has(l.source!) && inR(l.sent_at, from, to)).length
  const replied = mine.filter((l) => inR(l.replied_at, from, to)).length
  const calls = mine.filter((l) => inR(l.call_at, from, to)).length
  const proposals = mine.filter((l) => inR(l.proposal_at, from, to)).length
  const wonL = mine.filter((l) => l.stage === 'won' && inR(l.closed_at, from, to))
  const lost = mine.filter((l) => l.stage === 'lost' && inR(l.closed_at, from, to)).length
  return {
    sent, replied, calls, proposals, won: wonL.length, lost,
    wonValue: sum(wonL.map((l) => l.value)),
    connects: sum(mine.filter((l) => inR(l.sent_at, from, to)).map((l) => l.connects)),
    replyRate: sent ? replied / sent : 0,
    callRate: replied ? calls / replied : 0,
    closeRate: calls ? wonL.length / calls : 0,
  }
}

/** Group records by a field (campaign, template, message type) with reply → won counts. */
export function breakdown(leads: Lead[], field: 'campaign' | 'template' | 'message_type', from: string, to: string) {
  const rows = new Map<string, { key: string; sent: number; replied: number; calls: number; won: number }>()
  for (const l of leads) {
    const key = (l[field] ?? '').trim() || 'Not set'
    const r = rows.get(key) ?? { key, sent: 0, replied: 0, calls: 0, won: 0 }
    if (inR(l.sent_at, from, to)) r.sent++
    if (inR(l.replied_at, from, to)) r.replied++
    if (inR(l.call_at, from, to)) r.calls++
    if (l.stage === 'won' && inR(l.closed_at, from, to)) r.won++
    rows.set(key, r)
  }
  return [...rows.values()].filter((r) => r.sent || r.replied || r.calls || r.won).sort((a, b) => b.won - a.won || b.calls - a.calls || b.replied - a.replied)
}

export const MESSAGE_TYPES = [
  { id: 'connection', label: 'Connection request' },
  { id: 'dm', label: 'DM' },
  { id: 'inmail', label: 'InMail' },
  { id: 'comment', label: 'Comment / engagement' },
]
