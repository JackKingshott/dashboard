import { addDays, format, parseISO, startOfWeek } from 'date-fns'
import type { Routine, RoutineLog } from '@/lib/db/types'

export const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']

const iso = (d: Date) => format(d, 'yyyy-MM-dd')
/** Monday of the week containing `day` (yyyy-MM-dd). */
export const mondayOf = (day: string) => iso(startOfWeek(parseISO(day), { weekStartsOn: 1 }))
/** The date this routine falls on in the week containing `day`. */
export const dueDateIn = (r: Pick<Routine, 'weekday'>, day: string) => iso(addDays(parseISO(mondayOf(day)), (r.weekday + 6) % 7))

export type RoutineStatus = 'done' | 'today' | 'overdue' | 'upcoming'

/** Where a routine stands this week. Missed ones stay "overdue" until the week ends. */
export function routineStatus(r: Pick<Routine, 'id' | 'weekday'>, logs: Pick<RoutineLog, 'routine_id' | 'week'>[], day: string): RoutineStatus {
  const week = mondayOf(day)
  if (logs.some((l) => l.routine_id === r.id && l.week === week)) return 'done'
  const due = dueDateIn(r, day)
  return day === due ? 'today' : day > due ? 'overdue' : 'upcoming'
}

/** Weeks in a row it's been done, counting this week only once it's done. */
export function routineStreak(r: Pick<Routine, 'id'>, logs: Pick<RoutineLog, 'routine_id' | 'week'>[], day: string) {
  const weeks = new Set(logs.filter((l) => l.routine_id === r.id).map((l) => l.week))
  let w = mondayOf(day)
  if (!weeks.has(w)) w = iso(addDays(parseISO(w), -7))
  let n = 0
  while (weeks.has(w)) { n++; w = iso(addDays(parseISO(w), -7)) }
  return n
}

export const DEFAULT_ROUTINES = [
  { title: 'Categorise all transactions in Starling (bookkeeping)', weekday: 5, link: null, notes: 'Business and personal: every transaction categorised, receipts attached.' },
]
