'use client'

import { useMemo, useState } from 'react'
import { format, parseISO } from 'date-fns'
import { Flame, Minus, Pencil, Plus, Target, Trophy } from 'lucide-react'
import { Badge, Button, Card, CardHeader, Dialog, Empty, Field, Input, PageHeader, Progress, Segmented, Select } from '@/components/ui'
import { HabitInput } from '@/components/habit-input'
import { useSession } from '@/components/shell/session'
import { useMutate, useRows } from '@/lib/db/hooks'
import type { Goal, Habit } from '@/lib/db/types'
import { addDaysIso, daysUntil, nice, today } from '@/lib/dates'
import { bestStreak, habitStreak, lastDays } from '@/lib/metrics'
import { pct } from '@/lib/money'
import { formatGoal, METRICS, useGoalValues } from '@/lib/goals'
import { cn } from '@/lib/utils'

// ─── Goals ──────────────────────────────────────────────────────────
function GoalForm({ initial, onDone }: { initial?: Goal; onDone: () => void }) {
  const s = useSession()
  const m = useMutate('goals')
  const [f, setF] = useState({
    title: initial?.title ?? '', metric: initial?.metric ?? 'manual', target: initial ? String(initial.target) : '',
    current: initial ? String(initial.current) : '0', unit: initial?.unit ?? '', deadline: initial?.deadline ?? '',
  })
  const metric = METRICS.find((x) => x.id === f.metric)
  const save = async () => {
    const target = parseFloat(f.target.replace(/[£,]/g, ''))
    if (!f.title.trim() || !target) return
    const row = { title: f.title.trim(), metric: f.metric, target, current: parseFloat(f.current) || 0, unit: metric?.money ? '£' : f.unit.trim() || null, deadline: f.deadline || null }
    if (initial) await m.update(initial.id, row)
    else await m.insert({ ...row, done: false })
    onDone()
  }
  return (
    <form className="flex flex-col gap-4" onSubmit={(e) => { e.preventDefault(); save() }}>
      <Field label="Goal"><Input autoFocus value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} placeholder="Hit £10k MRR" /></Field>
      <Field label="Track it with" hint={f.metric !== 'manual' ? 'This one updates itself from your data.' : undefined}>
        <Select value={f.metric} onChange={(e) => setF({ ...f, metric: e.target.value })}>
          {METRICS.filter((x) => !x.owner || s.isOwner).map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}
        </Select>
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label={metric?.money ? 'Target (£)' : 'Target'}><Input inputMode="decimal" value={f.target} onChange={(e) => setF({ ...f, target: e.target.value })} placeholder="10000" /></Field>
        {f.metric === 'manual'
          ? <Field label="Unit (optional)"><Input value={f.unit} onChange={(e) => setF({ ...f, unit: e.target.value })} placeholder="books, kg, £…" /></Field>
          : <Field label="Deadline (optional)"><Input type="date" value={f.deadline} onChange={(e) => setF({ ...f, deadline: e.target.value })} /></Field>}
      </div>
      {f.metric === 'manual' && (
        <div className="grid grid-cols-2 gap-3">
          <Field label="Where you are now"><Input inputMode="decimal" value={f.current} onChange={(e) => setF({ ...f, current: e.target.value })} /></Field>
          <Field label="Deadline (optional)"><Input type="date" value={f.deadline} onChange={(e) => setF({ ...f, deadline: e.target.value })} /></Field>
        </div>
      )}
      <div className="flex justify-end"><Button type="submit" variant="primary">{initial ? 'Save' : 'Add goal'}</Button></div>
    </form>
  )
}

function GoalCard({ g, value, onEdit }: { g: Goal; value: number; onEdit: () => void }) {
  const m = useMutate('goals')
  const ratio = g.target ? value / g.target : 0
  const hit = value >= g.target
  const left = g.deadline ? daysUntil(g.deadline) : null
  return (
    <Card className="flex flex-col p-5">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="font-semibold">{g.title}</p>
          <p className="mt-0.5 text-xs text-muted">{METRICS.find((x) => x.id === g.metric)?.label}{g.deadline && ` · by ${format(parseISO(g.deadline), 'd MMM yyyy')}`}</p>
        </div>
        <Button variant="ghost" size="icon-sm" onClick={onEdit} aria-label="Edit"><Pencil /></Button>
      </div>
      <div className="mt-4 flex items-baseline gap-1.5">
        <span className="num text-2xl font-semibold tracking-tight">{formatGoal(g, value)}</span>
        <span className="num text-sm text-muted">/ {formatGoal(g, g.target)}</span>
        <span className="ml-auto text-xs text-muted">{pct(Math.min(1, ratio))}</span>
      </div>
      <Progress value={ratio} tone={hit ? 'good' : left != null && left < 0 ? 'bad' : 'accent'} className="mt-2 h-2" />
      <div className="mt-3 flex items-center justify-between gap-2 text-xs text-muted">
        <span>{hit ? <span className="flex items-center gap-1 text-good"><Trophy className="size-3.5" />Hit it</span> : left != null ? (left < 0 ? 'Deadline passed' : `${left} days left`) : 'No deadline'}</span>
        <div className="flex gap-1">
          {g.metric === 'manual' && !hit && <>
            <Button size="icon-sm" variant="secondary" aria-label="Minus one" onClick={() => m.update(g.id, { current: Number(g.current) - 1 })}><Minus /></Button>
            <Button size="icon-sm" variant="secondary" aria-label="Plus one" onClick={() => m.update(g.id, { current: Number(g.current) + 1 })}><Plus /></Button>
          </>}
          {hit && <Button size="sm" variant="secondary" onClick={() => m.update(g.id, { done: true })}>Archive</Button>}
        </div>
      </div>
    </Card>
  )
}

// ─── Habits ─────────────────────────────────────────────────────────
function HabitForm({ initial, onDone }: { initial?: Habit; onDone: () => void }) {
  const m = useMutate('habits')
  const { data: habits } = useRows('habits')
  const [f, setF] = useState({
    name: initial?.name ?? '', type: initial?.type ?? ('check' as Habit['type']), target: initial?.target ?? '',
    direction: initial?.direction ?? ('at_least' as Habit['direction']), unit: initial?.unit ?? '',
  })
  const save = async () => {
    if (!f.name.trim()) return
    const row = { name: f.name.trim(), type: f.type, target: f.type === 'check' ? null : f.target || null, direction: f.direction, unit: f.type === 'number' ? f.unit || null : null }
    if (initial) await m.update(initial.id, row)
    else await m.insert({ ...row, sort: habits.length, active: true })
    onDone()
  }
  return (
    <form className="flex flex-col gap-4" onSubmit={(e) => { e.preventDefault(); save() }}>
      <Field label="Habit"><Input autoFocus value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="Wake up" /></Field>
      <div>
        <span className="mb-1.5 block text-xs font-medium text-muted">Type</span>
        <Segmented value={f.type} onChange={(t) => setF({ ...f, type: t, direction: t === 'time' ? 'at_most' : 'at_least' })} className="flex w-full"
          options={[{ value: 'check', label: 'Done / not done' }, { value: 'time', label: 'A time' }, { value: 'number', label: 'A number' }]} />
      </div>
      {f.type === 'time' && (
        <div className="grid grid-cols-2 gap-3">
          <Field label="Goal"><Select value={f.direction} onChange={(e) => setF({ ...f, direction: e.target.value as Habit['direction'] })}><option value="at_most">At or before</option><option value="at_least">At or after</option></Select></Field>
          <Field label="Time"><Input type="time" value={f.target} onChange={(e) => setF({ ...f, target: e.target.value })} /></Field>
        </div>
      )}
      {f.type === 'number' && (
        <div className="grid grid-cols-3 gap-3">
          <Field label="Goal"><Select value={f.direction} onChange={(e) => setF({ ...f, direction: e.target.value as Habit['direction'] })}><option value="at_least">At least</option><option value="at_most">At most</option></Select></Field>
          <Field label="Target"><Input inputMode="decimal" value={f.target} onChange={(e) => setF({ ...f, target: e.target.value })} placeholder="3" /></Field>
          <Field label="Unit"><Input value={f.unit} onChange={(e) => setF({ ...f, unit: e.target.value })} placeholder="hours" /></Field>
        </div>
      )}
      <div className="flex items-center justify-between">
        {initial ? <button type="button" className="text-xs text-muted hover:text-fg" onClick={async () => { await m.update(initial.id, { active: !initial.active }); onDone() }}>{initial.active ? 'Pause this habit' : 'Resume this habit'}</button> : <span />}
        <Button type="submit" variant="primary">{initial ? 'Save' : 'Add habit'}</Button>
      </div>
    </form>
  )
}

function HabitRow({ h, onEdit }: { h: Habit; onEdit: () => void }) {
  const { data: logs } = useRows('habit_logs', { filters: [{ col: 'date', op: 'gte', value: addDaysIso(today(), -120) }] })
  const mine = useMemo(() => logs.filter((l) => l.habit_id === h.id), [logs, h.id])
  const days = lastDays(28)
  const byDate = new Map(mine.map((l) => [l.date, l]))
  const last30 = mine.filter((l) => l.date >= addDaysIso(today(), -29))
  const rate = last30.length ? last30.filter((l) => l.success).length / 30 : 0
  const streak = habitStreak(mine, h.id)
  const best = bestStreak(mine.filter((l) => l.success).map((l) => l.date))
  const target = h.target ? `${h.direction === 'at_most' ? (h.type === 'time' ? 'by' : '≤') : (h.type === 'time' ? 'after' : '≥')} ${h.target}${h.unit ? ` ${h.unit}` : ''}` : null

  return (
    <div className={cn('px-5 py-4', !h.active && 'opacity-50')}>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
        <button onClick={onEdit} className="min-w-36 flex-1 text-left">
          <p className="text-sm font-medium">{h.name}{!h.active && <Badge className="ml-2">Paused</Badge>}</p>
          <p className="text-xs text-muted">{target ?? 'Daily'} · {pct(rate)} last 30 days</p>
        </button>
        <div className="flex items-center gap-3 text-xs">
          <span className="flex items-center gap-1" title="Current streak"><Flame className={cn('size-3.5', streak ? 'text-warn' : 'text-faint')} /><b className="num">{streak}</b></span>
          <span className="text-faint" title="Best streak">best <b className="num text-muted">{best}</b></span>
        </div>
        <div className="flex gap-[3px]" aria-label="Recent days (28 on larger screens, 14 on phones)">
          {days.map((d, i) => {
            const l = byDate.get(d)
            return <span key={d} title={`${nice(d)}${l?.value ? `: ${l.value === 'true' ? 'done' : l.value === 'false' ? 'skipped' : l.value}` : ''}`}
              className={cn('size-3 rounded-[3px]', i < 14 && 'max-sm:hidden', l?.success ? 'bg-good' : l ? 'bg-bad/40' : 'bg-surface-3', d === today() && 'ring-1 ring-fg/40')} />
          })}
        </div>
      </div>
    </div>
  )
}

export default function GoalsPage() {
  const { data: goals } = useRows('goals', { order: [{ col: 'created_at' }] })
  const { data: habits } = useRows('habits', { order: [{ col: 'sort' }] })
  const value = useGoalValues()
  const [goalForm, setGoalForm] = useState<Goal | 'new' | null>(null)
  const [habitForm, setHabitForm] = useState<Habit | 'new' | null>(null)
  const [showDone, setShowDone] = useState(false)
  const open = goals.filter((g) => !g.done)
  const done = goals.filter((g) => g.done)
  const gm = useMutate('goals')

  return (
    <div>
      <PageHeader title="Goals & habits" sub="The targets you’re chasing, and the daily habits that get you there." />

      <section className="mb-10">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-sm font-semibold">Goals</h2>
          <Button size="sm" variant="primary" onClick={() => setGoalForm('new')}><Plus />New goal</Button>
        </div>
        {open.length ? (
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {open.map((g) => <GoalCard key={g.id} g={g} value={value(g)} onEdit={() => setGoalForm(g)} />)}
          </div>
        ) : <Card><Empty icon={Target} title="No goals yet" className="py-12">E.g. £10k MRR by June, 300 messages a week, 20 books this year.</Empty></Card>}
        {done.length > 0 && (
          <div className="mt-4">
            <button onClick={() => setShowDone(!showDone)} className="text-xs text-muted hover:text-fg">{showDone ? 'Hide' : 'Show'} {done.length} achieved</button>
            {showDone && <ul className="mt-2 flex flex-col gap-1">{done.map((g) => (
              <li key={g.id} className="flex items-center gap-2 text-sm text-muted"><Trophy className="size-3.5 text-good" />{g.title}
                <button className="text-xs text-faint hover:text-fg" onClick={() => gm.update(g.id, { done: false })}>restore</button></li>
            ))}</ul>}
          </div>
        )}
      </section>

      <section className="grid gap-6 lg:grid-cols-[1fr_360px]">
        <Card>
          <CardHeader title="Habits" sub="Logged on your Home page each day. Green = hit, red = missed."
            action={<Button size="sm" variant="ghost" onClick={() => setHabitForm('new')}><Plus />Add</Button>} />
          <div className="divide-y divide-line">
            {habits.length ? habits.map((h) => <HabitRow key={h.id} h={h} onEdit={() => setHabitForm(h)} />)
              : <Empty title="No habits yet" className="py-10" />}
          </div>
        </Card>
        <Card className="h-fit">
          <CardHeader title="Log today" sub="Same as on Home, if you’re here anyway" />
          <div className="flex flex-col gap-2 px-4 pb-4">
            {habits.filter((h) => h.active).map((h) => <HabitInput key={h.id} habit={h} date={today()} />)}
          </div>
        </Card>
      </section>

      <Dialog open={!!goalForm} onOpenChange={(o) => !o && setGoalForm(null)} title={goalForm === 'new' ? 'New goal' : 'Edit goal'}>
        {goalForm && <>
          <GoalForm initial={goalForm === 'new' ? undefined : goalForm} onDone={() => setGoalForm(null)} />
          {goalForm !== 'new' && <button className="mt-4 text-xs text-bad hover:underline" onClick={async () => { await gm.remove(goalForm.id); setGoalForm(null) }}>Delete goal</button>}
        </>}
      </Dialog>
      <Dialog open={!!habitForm} onOpenChange={(o) => !o && setHabitForm(null)} title={habitForm === 'new' ? 'New habit' : 'Edit habit'}>
        {habitForm && <HabitForm initial={habitForm === 'new' ? undefined : habitForm} onDone={() => setHabitForm(null)} />}
      </Dialog>
    </div>
  )
}
