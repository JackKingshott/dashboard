'use client'

import { ExternalLink, Flame, Repeat } from 'lucide-react'
import { Badge, Checkbox } from '@/components/ui'
import { useMutate, useRows } from '@/lib/db/hooks'
import { dueDateIn, mondayOf, routineStatus, routineStreak, WEEKDAYS } from '@/lib/routines'
import { nice, today } from '@/lib/dates'
import { cn } from '@/lib/utils'

/** This week's routines that are due, overdue or done. Upcoming ones show as a single line. */
export function RoutinesThisWeek({ part }: { part: 'due' | 'upcoming' }) {
  const t = today()
  const { data: routines } = useRows('routines', { filters: [{ col: 'active', op: 'eq', value: true }], order: [{ col: 'sort' }] })
  const { data: logs } = useRows('routine_logs', { filters: [{ col: 'week', op: 'gte', value: mondayOf(addWeeks(t, -26)) }] })
  const m = useMutate('routine_logs')
  if (!routines.length) return null

  const week = mondayOf(t)
  const rows = routines.map((r) => ({ r, status: routineStatus(r, logs, t), streak: routineStreak(r, logs, t) }))
  const shown = rows.filter((x) => x.status !== 'upcoming')
  const later = rows.filter((x) => x.status === 'upcoming')
  if (part === 'due' && !shown.length) return null
  if (part === 'upcoming') {
    if (!later.length) return null
    return (
      <p className="mt-4 flex items-center gap-1.5 text-xs text-faint">
        <Repeat className="size-3.5 shrink-0" />
        {later.map((x) => `${x.r.title.split(' (')[0]}: ${nice(dueDateIn(x.r, t))}`).join('  ·  ')}
      </p>
    )
  }

  const toggle = async (id: string, done: boolean) => {
    if (done) await m.upsert({ routine_id: id, week, done_at: new Date().toISOString() }, 'routine_id,week')
    else { const l = logs.find((x) => x.routine_id === id && x.week === week); if (l) await m.remove(l.id) }
  }

  return (
    <div className="mb-4 flex flex-col">
      <div className="mb-1.5 flex items-center justify-between">
        <p className="text-[11px] font-semibold tracking-wider text-faint uppercase">Weekly routines</p>
        <a href="/settings#routines" className="text-[11px] text-faint hover:text-fg">Edit</a>
      </div>
      {shown.map(({ r, status, streak }) => (
        <div key={r.id} className={cn('-mx-2 flex items-start gap-3 rounded-lg px-2 py-2', status === 'today' && 'bg-accent-soft', status === 'overdue' && 'bg-warn-soft')}>
          <Checkbox className="mt-0.5" checked={status === 'done'} label={r.title} onChange={(v) => toggle(r.id, v)} />
          <div className="min-w-0 flex-1">
            <p className={cn('text-sm', status === 'done' && 'text-faint line-through')}>{r.title}</p>
            <p className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted">
              {status === 'today' && <Badge tone="accent">Today</Badge>}
              {status === 'overdue' && <Badge tone="warn">Missed {WEEKDAYS[r.weekday]}, still to do</Badge>}
              {status === 'done' && <span>Done this week ✓</span>}
              {streak > 0 && <span className="flex items-center gap-0.5"><Flame className="size-3 text-warn" />{streak} week{streak > 1 ? 's' : ''} in a row</span>}
              {r.link && status !== 'done' && (
                <a href={r.link} target="_blank" rel="noreferrer" className="flex items-center gap-0.5 font-medium text-accent hover:underline">Open<ExternalLink className="size-3" /></a>
              )}
            </p>
          </div>
        </div>
      ))}
    </div>
  )
}

function addWeeks(day: string, n: number) {
  const d = new Date(`${day}T12:00:00`)
  d.setDate(d.getDate() + n * 7)
  return d.toISOString().slice(0, 10)
}
