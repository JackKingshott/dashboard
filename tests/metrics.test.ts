import { describe, expect, it } from 'vitest'
import { habitSuccess, streak, bestStreak, flows, mrr } from '@/lib/metrics'
import type { Category, Client, Transaction } from '@/lib/db/types'

describe('habits', () => {
  it('wake-up time: earlier is better', () => {
    const h = { type: 'time' as const, target: '06:30', direction: 'at_most' as const }
    expect(habitSuccess(h, '06:10')).toBe(true)
    expect(habitSuccess(h, '07:05')).toBe(false)
  })
  it('number habits', () => {
    expect(habitSuccess({ type: 'number', target: '3', direction: 'at_least' }, '3.5')).toBe(true)
    expect(habitSuccess({ type: 'number', target: '3', direction: 'at_least' }, '2')).toBe(false)
  })
  it('streaks count back from today or yesterday', () => {
    expect(streak(['2026-12-12', '2026-12-13', '2026-12-14'], '2026-12-14')).toBe(3)
    expect(streak(['2026-12-12', '2026-12-13'], '2026-12-14')).toBe(2)
    expect(streak(['2026-12-11'], '2026-12-14')).toBe(0)
    expect(bestStreak(['2026-01-01', '2026-01-02', '2026-01-05'])).toBe(2)
  })
})

describe('money metrics', () => {
  it('ignores transfers in profit', () => {
    const cats = [{ id: 't', kind: 'transfer' }, { id: 'i', kind: 'income' }] as Category[]
    const txs = [
      { amount: 1000, category_id: 'i' }, { amount: -200, category_id: null }, { amount: -500, category_id: 't' },
    ] as Transaction[]
    expect(flows(txs, cats)).toEqual({ in: 1000, out: 200, net: 800 })
  })
  it('MRR counts active retainers only', () => {
    const c = [
      { status: 'active', billing_type: 'retainer', monthly_fee: 1500 },
      { status: 'churned', billing_type: 'retainer', monthly_fee: 900 },
      { status: 'active', billing_type: 'project', monthly_fee: 400 },
    ] as Client[]
    expect(mrr(c)).toBe(1500)
  })
})
