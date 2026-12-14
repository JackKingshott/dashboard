import { addDays, endOfMonth, format, parseISO, startOfMonth, startOfWeek, subMonths, differenceInCalendarDays } from 'date-fns'

/** Dates are stored as local 'yyyy-MM-dd' strings. */
export const iso = (d: Date) => format(d, 'yyyy-MM-dd')
export const today = () => iso(new Date())
export const addDaysIso = (d: string, n: number) => iso(addDays(parseISO(d), n))
export const monthStart = (d = new Date()) => iso(startOfMonth(d))
export const monthEnd = (d = new Date()) => iso(endOfMonth(d))
export const weekStart = (d = new Date()) => iso(startOfWeek(d, { weekStartsOn: 1 }))
export const monthsAgo = (n: number, d = new Date()) => subMonths(d, n)
export const daysUntil = (d: string) => differenceInCalendarDays(parseISO(d), new Date())

export function nice(d: string | null | undefined, withYear = false) {
  if (!d) return ''
  const date = parseISO(d)
  const diff = differenceInCalendarDays(date, new Date())
  if (diff === 0) return 'Today'
  if (diff === 1) return 'Tomorrow'
  if (diff === -1) return 'Yesterday'
  if (diff > 1 && diff < 7) return format(date, 'EEEE')
  return format(date, withYear || Math.abs(diff) > 300 ? 'd MMM yyyy' : 'd MMM')
}

/** UK tax year containing `d`: 6 April → 5 April. */
export function taxYear(d = new Date()) {
  const y = d.getMonth() > 3 || (d.getMonth() === 3 && d.getDate() >= 6) ? d.getFullYear() : d.getFullYear() - 1
  return { start: `${y}-04-06`, end: `${y + 1}-04-05`, label: `${y}/${String(y + 1).slice(2)}` }
}

export function greeting(d = new Date()) {
  const h = d.getHours()
  return h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening'
}
