import { format, parseISO, subMonths, startOfMonth } from 'date-fns'
import type { Category, Checkin, Client, Habit, HabitLog, Lead, OutreachLog, Transaction } from '@/lib/db/types'
import { sum } from './money'
import { addDaysIso, iso, today } from './dates'
import { OPEN_STAGES, PIPELINE_STAGES } from './outreach'

// ─── Clients & pipeline ─────────────────────────────────────────────
export const activeRetainers = (clients: Client[]) =>
  clients.filter((c) => c.status === 'active' && c.billing_type === 'retainer')

export const mrr = (clients: Client[]) => sum(activeRetainers(clients).map((c) => c.monthly_fee))

export const STAGE_WEIGHT: Record<string, number> = { replied: 0.1, call: 0.3, proposal: 0.6 }

/** Value of deals where someone has engaged (replied, call, proposal). */
export function pipeline(leads: Lead[]) {
  const open = leads.filter((l) => PIPELINE_STAGES.includes(l.stage))
  return {
    count: open.length,
    monthly: sum(open.filter((l) => l.value_type === 'monthly').map((l) => l.value)),
    oneOff: sum(open.filter((l) => l.value_type === 'one_off').map((l) => l.value)),
    weighted: sum(open.map((l) => (Number(l.value) || 0) * (STAGE_WEIGHT[l.stage] ?? 0))),
  }
}

export const followUpsDue = (leads: Lead[], on = today()) =>
  leads
    .filter((l) => OPEN_STAGES.includes(l.stage) && l.next_follow_up && l.next_follow_up <= on)
    .sort((a, b) => (a.next_follow_up! < b.next_follow_up! ? -1 : 1))

// ─── Money ──────────────────────────────────────────────────────────
export function catKinds(categories: Category[]) {
  return new Map(categories.map((c) => [c.id, c.kind]))
}

/** Money in/out that counts toward profit (transfers are ignored). */
export function flows(txs: Transaction[], categories: Category[]) {
  const kinds = catKinds(categories)
  let inn = 0, out = 0
  for (const t of txs) {
    const k = t.category_id ? kinds.get(t.category_id) : undefined
    if (k === 'transfer') continue
    const p = Math.round(Number(t.amount) * 100)
    if (p > 0) inn += p
    else out -= p
  }
  return { in: inn / 100, out: out / 100, net: (inn - out) / 100 }
}

export const inRange = (txs: Transaction[], from: string, to: string) => txs.filter((t) => t.date >= from && t.date <= to)

/** Last `n` months (oldest first) of in/out/net. */
export function monthly(txs: Transaction[], categories: Category[], n = 12, now = new Date()) {
  return Array.from({ length: n }, (_, i) => {
    const m = startOfMonth(subMonths(now, n - 1 - i))
    const key = format(m, 'yyyy-MM')
    const f = flows(txs.filter((t) => t.date.startsWith(key)), categories)
    return { key, label: format(m, 'MMM'), ...f }
  })
}

/** Spending per category for a set of transactions (expenses positive). */
export function byCategory(txs: Transaction[], categories: Category[], kind: 'income' | 'expense') {
  const map = new Map<string, number>()
  const kinds = catKinds(categories)
  for (const t of txs) {
    const k = t.category_id ? kinds.get(t.category_id) : undefined
    if (k === 'transfer') continue
    const a = Number(t.amount)
    if (kind === 'expense' ? a >= 0 : a <= 0) continue
    const key = t.category_id ?? 'none'
    map.set(key, (map.get(key) ?? 0) + Math.round(Math.abs(a) * 100))
  }
  return [...map.entries()].map(([id, p]) => ({ id, total: p / 100 })).sort((a, b) => b.total - a.total)
}

// ─── Outreach ───────────────────────────────────────────────────────
export function outreachTotals(logs: OutreachLog[]) {
  const t = { sent: 0, replies: 0, calls: 0 }
  for (const l of logs) { t.sent += l.sent; t.replies += l.replies; t.calls += l.calls_booked }
  return { ...t, replyRate: t.sent ? t.replies / t.sent : 0, callRate: t.replies ? t.calls / t.replies : 0 }
}

// ─── Habits ─────────────────────────────────────────────────────────
const minutes = (hhmm: string) => {
  const [h, m] = hhmm.split(':').map(Number)
  return h * 60 + (m || 0)
}

/** Did this value hit the habit's target? */
export function habitSuccess(h: Pick<Habit, 'type' | 'target' | 'direction'>, value: string | null | undefined) {
  if (value == null || value === '') return false
  if (h.type === 'check') return value === 'true'
  if (!h.target) return true
  if (h.type === 'time') {
    const v = minutes(value), t = minutes(h.target)
    return h.direction === 'at_most' ? v <= t : v >= t
  }
  const v = parseFloat(value), t = parseFloat(h.target)
  if (Number.isNaN(v)) return false
  return h.direction === 'at_most' ? v <= t : v >= t
}

/** Consecutive successful days ending today (or yesterday, if today isn't logged yet). */
export function streak(successDates: Iterable<string>, on = today()) {
  const set = new Set(successDates)
  let d = set.has(on) ? on : addDaysIso(on, -1)
  let n = 0
  while (set.has(d)) { n++; d = addDaysIso(d, -1) }
  return n
}

export const habitStreak = (logs: HabitLog[], habitId: string, on = today()) =>
  streak(logs.filter((l) => l.habit_id === habitId && l.success).map((l) => l.date), on)

export const checkinStreak = (checkins: Checkin[], on = today()) => streak(checkins.map((c) => c.date), on)

export function bestStreak(dates: string[]) {
  const sorted = [...new Set(dates)].sort()
  let best = 0, cur = 0, prev = ''
  for (const d of sorted) {
    cur = prev && addDaysIso(prev, 1) === d ? cur + 1 : 1
    best = Math.max(best, cur)
    prev = d
  }
  return best
}

/** The last `n` days as iso strings, oldest first. */
export const lastDays = (n: number, end = new Date()) =>
  Array.from({ length: n }, (_, i) => iso(new Date(end.getFullYear(), end.getMonth(), end.getDate() - (n - 1 - i))))

export const monthKey = (d: string) => format(parseISO(d), 'yyyy-MM')
