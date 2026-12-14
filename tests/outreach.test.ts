import { describe, expect, it } from 'vitest'
import { breakdown, channelStats, nextStage, stageStamps } from '@/lib/outreach'
import type { Lead, OutreachLog } from '@/lib/db/types'
import type { Channel } from '@/lib/finance/defaults'

const email: Channel = { id: 'email', label: 'Cold email', target: 50, kind: 'email' }
const upwork: Channel = { id: 'upwork', label: 'Upwork', target: 5, kind: 'upwork', followUpDays: 3 }
const L = (p: Partial<Lead>) => ({ stage: 'sent', value_type: 'one_off', ...p }) as Lead

describe('stage dates', () => {
  it('stamps the stage reached and any skipped ones', () => {
    expect(stageStamps(null, 'sent', '2026-12-01')).toEqual({ sent_at: '2026-12-01' })
    expect(stageStamps({ sent_at: '2026-11-28' }, 'call', '2026-12-01')).toEqual({ replied_at: '2026-12-01', call_at: '2026-12-01' })
  })
  it('email records start at replied (no fake sent date)', () => {
    expect(stageStamps(null, 'replied', '2026-12-01', 'replied')).toEqual({ replied_at: '2026-12-01' })
  })
  it('never overwrites an earlier date', () => {
    expect(stageStamps({ sent_at: 'a', replied_at: 'b' }, 'replied', 'c')).toEqual({})
  })
  it('lost only sets the closed date', () => {
    expect(stageStamps({ sent_at: 'a' }, 'lost', 'z')).toEqual({ closed_at: 'z' })
  })
  it('walks forward', () => {
    expect(nextStage('sent')).toBe('replied')
    expect(nextStage('proposal')).toBe('won')
    expect(nextStage('won')).toBeNull()
  })
})

describe('channel stats', () => {
  const logs = [{ date: '2026-12-01', channel: 'email', sent: 40 }, { date: '2026-12-02', channel: 'email', sent: 60 }] as OutreachLog[]
  const leads = [
    L({ source: 'email', stage: 'call', replied_at: '2026-12-01', call_at: '2026-12-03', campaign: 'A' }),
    L({ source: 'email', stage: 'replied', replied_at: '2026-12-02', campaign: 'B' }),
    L({ source: 'upwork', stage: 'sent', sent_at: '2026-12-01', connects: 16 }),
    L({ source: 'upwork', stage: 'won', sent_at: '2026-12-01', replied_at: '2026-12-02', call_at: '2026-12-03', proposal_at: '2026-12-04', closed_at: '2026-12-05', value: 1500, connects: 12 }),
    L({ source: 'upwork', stage: 'lost', sent_at: '2026-11-01', closed_at: '2026-11-10' }),
  ]
  it('email: sent from counters, replies from records', () => {
    const s = channelStats([email], leads, logs, '2026-12-01', '2026-12-31')
    expect(s).toMatchObject({ sent: 100, replied: 2, calls: 1, won: 0 })
    expect(s.replyRate).toBeCloseTo(0.02)
  })
  it('upwork: sent from records, connects and won value', () => {
    const s = channelStats([upwork], leads, logs, '2026-12-01', '2026-12-31')
    expect(s).toMatchObject({ sent: 2, replied: 1, calls: 1, proposals: 1, won: 1, wonValue: 1500, connects: 28, lost: 0 })
    expect(s.closeRate).toBe(1)
  })
  it('all channels together', () => {
    expect(channelStats([email, upwork], leads, logs, '2026-12-01', '2026-12-31').sent).toBe(102)
  })
  it('breaks down by campaign', () => {
    const rows = breakdown(leads.filter((l) => l.source === 'email'), 'campaign', '2026-12-01', '2026-12-31')
    expect(rows.map((r) => [r.key, r.replied, r.calls])).toEqual([['A', 1, 1], ['B', 1, 0]])
  })
})
