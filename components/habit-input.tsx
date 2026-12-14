'use client'

import { useState } from 'react'
import { format } from 'date-fns'
import { Check, CheckCircle2 } from 'lucide-react'
import { Button, Input, Stepper } from '@/components/ui'
import { useMutate, useRows } from '@/lib/db/hooks'
import type { Habit } from '@/lib/db/types'
import { habitSuccess } from '@/lib/metrics'
import { cn } from '@/lib/utils'

/** Log one habit for one day: a toggle, a time, or a number. */
export function HabitInput({ habit, date, compact }: { habit: Habit; date: string; compact?: boolean }) {
  const { data: logs } = useRows('habit_logs', { filters: [{ col: 'date', op: 'eq', value: date }] })
  const m = useMutate('habit_logs')
  const log = logs.find((l) => l.habit_id === habit.id)
  const saved = log?.value ?? ''
  const [draft, setVal] = useState<{ v: string; base: string } | null>(null)
  // Show what you typed until the saved value changes underneath it.
  const val = draft && draft.base === saved ? draft.v : saved

  const save = (v: string) => {
    setVal({ v, base: saved })
    m.upsert({ habit_id: habit.id, date, value: v || null, success: habitSuccess(habit, v) }, 'habit_id,date')
  }
  const ok = habitSuccess(habit, val)
  const target = habit.target ? `${habit.direction === 'at_most' ? (habit.type === 'time' ? 'by' : '≤') : (habit.type === 'time' ? 'after' : '≥')} ${habit.target}${habit.unit ? ` ${habit.unit}` : ''}` : null

  if (compact) {
    return (
      <div className="flex min-h-9 items-center gap-2.5">
        <span className={cn('flex size-5 shrink-0 items-center justify-center rounded-full border transition-colors', ok ? 'border-good bg-good text-white' : 'border-line-strong')}>
          {ok && <Check className="size-3" strokeWidth={3} />}
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-[13px] font-medium">{habit.name}</p>
          {target && <p className="text-[11px] text-faint">{target}</p>}
        </div>
        {habit.type === 'check' && (
          <div className="flex gap-1">
            <Button size="sm" className="h-7 px-2" variant={val === 'true' ? 'primary' : 'secondary'} onClick={() => save(val === 'true' ? '' : 'true')}><Check />Done</Button>
            <Button size="sm" className="h-7 px-2" variant={val === 'false' ? 'outline' : 'ghost'} onClick={() => save(val === 'false' ? '' : 'false')}>Skip</Button>
          </div>
        )}
        {habit.type === 'time' && (
          <div className="flex items-center gap-1">
            {!val && <Button size="sm" className="h-7 px-2" variant="secondary" onClick={() => save(format(new Date(), 'HH:mm'))}>Now</Button>}
            <Input type="time" value={val} onChange={(e) => save(e.target.value)} className="h-7 w-[6.5rem] px-2 text-[13px]" aria-label={habit.name} />
          </div>
        )}
        {habit.type === 'number' && <Stepper size="sm" value={parseFloat(val) || 0} onChange={(n) => save(n ? String(n) : '')} label={habit.name} />}
      </div>
    )
  }

  return (
    <div className={cn('flex items-center gap-3 rounded-xl border p-3 transition-colors', ok ? 'border-good/30 bg-good-soft' : 'border-line bg-surface')}>
      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium">{habit.name}</p>
        {target && <p className="text-xs text-muted">Target {target}</p>}
      </div>
      {habit.type === 'check' && (
        <div className="flex gap-1">
          <Button size="sm" variant={val === 'true' ? 'primary' : 'secondary'} onClick={() => save(val === 'true' ? '' : 'true')}><Check />Done</Button>
          <Button size="sm" variant={val === 'false' ? 'outline' : 'ghost'} onClick={() => save(val === 'false' ? '' : 'false')}>Skipped</Button>
        </div>
      )}
      {habit.type === 'time' && (
        <div className="flex items-center gap-1.5">
          <Input type="time" value={val} onChange={(e) => save(e.target.value)} className="w-28" aria-label={habit.name} />
          {!val && <Button size="sm" variant="ghost" onClick={() => save(format(new Date(), 'HH:mm'))}>Now</Button>}
        </div>
      )}
      {habit.type === 'number' && (
        <Stepper value={parseFloat(val) || 0} onChange={(n) => save(n ? String(n) : '')} label={habit.name} />
      )}
      {ok && <CheckCircle2 className="size-4 shrink-0 text-good" />}
    </div>
  )
}
