'use client'

import { useState } from 'react'
import { format, parseISO } from 'date-fns'
import { Check, ChevronDown, Flame, Plus, Repeat } from 'lucide-react'
import { Button, Checkbox, Input } from '@/components/ui'
import { FollowUpRow, LeadSheet } from '@/components/crm/lead-sheet'
import { TaskRow } from '@/components/task-row'
import { HabitInput } from '@/components/habit-input'
import { OutreachLogger } from '@/components/outreach-logger'
import { MoneyToday } from '@/components/home/money-today'
import { useSession } from '@/components/shell/session'
import { useMutate, useRows, useSetting } from '@/lib/db/hooks'
import type { Lead } from '@/lib/db/types'
import { byCategory, checkinStreak, flows, followUpsDue, habitSuccess, inRange, mrr } from '@/lib/metrics'
import { channelStats } from '@/lib/outreach'
import { channelKind, useChannels } from '@/lib/settings'
import { greeting, monthEnd, monthStart, nice, today } from '@/lib/dates'
import { money, pct, sum } from '@/lib/money'
import { mondayOf, routineStatus, WEEKDAYS } from '@/lib/routines'
import { useCalendarEvents } from '@/lib/calendar-client'
import { cn } from '@/lib/utils'

interface Item {
  id: string
  done: boolean
  title: string
  summary?: string
  /** Opens below the row when tapped */
  body?: React.ReactNode
  /** Tick straight from the row (weekly routines) */
  onCheck?: () => void
  /** A row that carries its own control (habits) */
  custom?: React.ReactNode
}

function Row({ item, open, next, onToggle }: { item: Item; open: boolean; next: boolean; onToggle: () => void }) {
  if (item.custom) return <div className="px-5 py-2.5">{item.custom}</div>
  const circle = (
    <span className={cn('flex size-[22px] shrink-0 items-center justify-center rounded-full border-[1.5px] transition-colors',
      item.done ? 'border-good bg-good text-white' : next ? 'border-accent' : 'border-line-strong')}>
      {item.done && <Check className="size-3" strokeWidth={3} />}
    </span>
  )
  const label = (
    <>
      <span className={cn('min-w-0 flex-1 text-[15px]', item.done ? 'text-muted' : 'font-medium')}>{item.title}</span>
      {next && <span className="rounded-full bg-accent px-2 py-0.5 text-[11px] font-medium text-white">Next</span>}
      {item.summary && <span className={cn('num shrink-0 text-[13px]', item.done ? 'text-faint' : 'text-muted')}>{item.summary}</span>}
    </>
  )
  if (item.onCheck) {
    return (
      <div className={cn('flex items-center gap-3 px-5 py-3.5', next && 'bg-accent-soft/60')}>
        <Checkbox checked={item.done} onChange={item.onCheck} label={item.title} className="size-[22px] rounded-full" />
        {label}
      </div>
    )
  }
  return (
    <div className={cn(next && !open && 'bg-accent-soft/60')}>
      <button onClick={onToggle} aria-expanded={open} className="flex w-full items-center gap-3 px-5 py-3.5 text-left transition-colors hover:bg-surface-2/50">
        {circle}{label}
        <ChevronDown className={cn('size-4 shrink-0 text-faint transition-transform', open && 'rotate-180')} />
      </button>
      {open && <div className="animate-in px-5 pt-1 pb-5 sm:pl-[3.4rem]">{item.body}</div>}
    </div>
  )
}

function Column({ title, stat, items, openId, nextId, setOpen }: {
  title: string; stat?: React.ReactNode; items: Item[]; openId: string | null; nextId: string | null; setOpen: (id: string | null) => void
}) {
  const done = items.filter((x) => x.done).length
  return (
    <section className="min-w-0">
      <div className="mb-3 flex items-baseline justify-between gap-3 px-1">
        <h2 className="text-lg font-semibold tracking-tight">{title}</h2>
        <span className="num text-sm text-muted">{done}/{items.length}</span>
      </div>
      {stat && <p className="mb-3 px-1 text-sm text-muted">{stat}</p>}
      <div className="min-w-0 divide-y divide-line overflow-hidden rounded-2xl bg-surface shadow-card ring-1 ring-line">
        {items.map((x) => (
          <Row key={x.id} item={x} open={openId === x.id} next={nextId === x.id} onToggle={() => setOpen(openId === x.id ? null : x.id)} />
        ))}
      </div>
    </section>
  )
}

export default function HomePage() {
  const s = useSession()
  const t = today()
  const [lead, setLead] = useState<Lead | null>(null)
  const [chosen, setChosen] = useState<string | null | undefined>(undefined)
  const [taskTitle, setTaskTitle] = useState('')
  const [now] = useState(() => Date.now())
  const [channels] = useChannels()

  const { data: leads } = useRows('leads')
  const { data: clients } = useRows('clients')
  const { data: tasks } = useRows('tasks', { filters: [{ col: 'done', op: 'eq', value: false }] })
  const { data: checkins } = useRows('checkins')
  const { data: habits } = useRows('habits', { filters: [{ col: 'active', op: 'eq', value: true }], order: [{ col: 'sort' }] })
  const { data: habitLogs } = useRows('habit_logs', { filters: [{ col: 'date', op: 'eq', value: t }] })
  const { data: logs } = useRows('outreach_logs', { filters: [{ col: 'date', op: 'eq', value: t }] })
  const { data: meetings } = useRows('meetings', { filters: [{ col: 'starts_at', op: 'gte', value: new Date(`${t}T00:00:00`).toISOString() }], order: [{ col: 'starts_at' }] })
  const { data: routines } = useRows('routines', { filters: [{ col: 'active', op: 'eq', value: true }], order: [{ col: 'sort' }] })
  const { data: routineLogs } = useRows('routine_logs', { filters: [{ col: 'week', op: 'gte', value: mondayOf(t) }] })
  const { data: txs } = useRows('transactions', { filters: [{ col: 'date', op: 'gte', value: monthStart() }] }, { enabled: s.isOwner })
  const { data: cats } = useRows('categories', undefined, { enabled: s.isOwner })
  const [noMoney, setNoMoney] = useSetting<Record<string, string>>('money_nothing', {})
  const { data: calendar } = useCalendarEvents()
  const checkinM = useMutate('checkins')
  const taskM = useMutate('tasks')
  const routineM = useMutate('routine_logs')

  // ── numbers (one line each) ──
  const biz = txs.filter((x) => x.scope === 'business'), per = txs.filter((x) => x.scope === 'personal')
  const bizCats = cats.filter((c) => c.scope === 'business'), perCats = cats.filter((c) => c.scope === 'personal')
  const bm = flows(inRange(biz, monthStart(), monthEnd()), bizCats)
  const pm = flows(inRange(per, monthStart(), monthEnd()), perCats)
  const spend = new Map(byCategory(per, perCats, 'expense').map((x) => [x.id, x.total]))
  const budget = sum(perCats.filter((c) => c.kind === 'expense' && !c.archived).map((c) => c.budget_monthly))
  const budgetSpent = sum(perCats.filter((c) => c.budget_monthly).map((c) => spend.get(c.id) ?? 0))

  const doneToday = checkins.some((c) => c.date === t)
  const streak = checkinStreak(checkins)
  const due = followUpsDue(leads).filter((l) => l.stage !== 'sent')
  const dueTasks = tasks.filter((x) => x.due_date && x.due_date <= t).sort((a, b) => (a.due_date! < b.due_date! ? -1 : 1))
  const todayCount = (scope: 'business' | 'personal') => txs.filter((x) => x.date === t && x.scope === scope).length

  const moneyItem = (scope: 'business' | 'personal'): Item => {
    const n = todayCount(scope), none = noMoney[scope] === t
    return {
      id: `money-${scope}`, done: n > 0 || none, title: scope === 'business' ? 'Business money in & out' : 'What you spent today',
      summary: n ? `${n} logged` : none ? 'Nothing today' : undefined,
      body: <><MoneyToday scope={scope} />{!n && !none && <button onClick={() => setNoMoney({ ...noMoney, [scope]: t })} className="mt-3 text-xs text-muted hover:text-fg">Nothing to log today</button>}</>,
    }
  }

  // ── Business list, in the order you'd do it ──
  const business: Item[] = [
    ...routines.map((r) => ({ r, st: routineStatus(r, routineLogs, t) }))
      .filter((x) => x.st === 'today' || x.st === 'overdue' || (x.st === 'done' && x.r.weekday === new Date().getDay()))
      .map(({ r, st }): Item => ({
        id: `routine-${r.id}`, done: st === 'done', title: r.title.replace(/\s*\(.*\)$/, ''),
        summary: st === 'overdue' ? `Missed ${WEEKDAYS[r.weekday]}` : undefined,
        onCheck: async () => {
          const week = mondayOf(t)
          const l = routineLogs.find((x) => x.routine_id === r.id && x.week === week)
          if (l) await routineM.remove(l.id)
          else await routineM.upsert({ routine_id: r.id, week, done_at: new Date().toISOString() }, 'routine_id,week')
        },
      })),
    ...(due.length ? [{
      id: 'followups', done: false, title: `Follow up with ${due.length === 1 ? due[0].name : `${due.length} people`}`,
      body: (
        <div className="-my-1 divide-y divide-line">
          {due.slice(0, 4).map((l) => <FollowUpRow key={l.id} lead={l} onOpen={setLead} />)}
          {due.length > 4 && <p className="pt-2 text-xs text-muted">+{due.length - 4} more</p>}
        </div>
      ),
    }] : []),
    ...channels.map((c): Item => {
      const st = channelStats([c], leads, logs, t, t)
      const kind = channelKind(c)
      const verb = kind === 'upwork' ? 'proposals' : kind === 'linkedin' ? 'LinkedIn messages' : kind === 'email' ? 'cold emails' : `${c.label} messages`
      return {
        id: `outreach-${c.id}`, done: c.target ? st.sent >= c.target : st.sent > 0,
        title: c.target ? `Send ${c.target} ${verb}` : `Send ${verb}`, summary: c.target ? `${st.sent}/${c.target}` : String(st.sent),
        body: <OutreachLogger date={t} only={c.id} compact />,
      }
    }),
    {
      id: 'tasks', done: dueTasks.length === 0, title: dueTasks.length === 1 ? dueTasks[0].title : dueTasks.length ? `${dueTasks.length} tasks to do` : 'Tasks',
      summary: dueTasks.length ? undefined : 'All done',
      body: (
        <>
          <div className="-my-1">{dueTasks.map((x) => <TaskRow key={x.id} task={x} clients={clients} />)}</div>
          <form className="relative mt-2" onSubmit={async (e) => {
            e.preventDefault()
            if (!taskTitle.trim()) return
            await taskM.insert({ title: taskTitle.trim(), due_date: t, client_id: null, lead_id: null, priority: 'normal', done: false, done_at: null, notes: null })
            setTaskTitle('')
          }}>
            <Plus className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-faint" />
            <Input value={taskTitle} onChange={(e) => setTaskTitle(e.target.value)} placeholder="Add a task for today" className="h-9 pl-8" />
          </form>
        </>
      ),
    },
    ...(s.isOwner ? [moneyItem('business')] : []),
  ]

  // ── Personal list ──
  const personal: Item[] = [
    ...habits.map((h): Item => {
      const l = habitLogs.find((x) => x.habit_id === h.id)
      return { id: `habit-${h.id}`, done: !!l?.value && habitSuccess(h, l.value), title: h.name, custom: <HabitInput habit={h} date={t} compact /> }
    }),
    ...(s.isOwner ? [moneyItem('personal')] : []),
  ]

  const all = [...business, ...personal]
  const nextId = doneToday ? null : all.find((x) => !x.done)?.id ?? null
  const openId = chosen === undefined ? (all.find((x) => x.id === nextId)?.body ? nextId : null) : chosen

  const upcoming = [
    ...meetings.filter((m) => Date.parse(m.starts_at) > now).map((m) => ({ id: m.id, title: m.title, start: m.starts_at })),
    ...(calendar ?? []).filter((e) => Date.parse(e.start) > now && !meetings.some((m) => m.title === e.title && Date.parse(m.starts_at) === Date.parse(e.start)))
      .map((e) => ({ id: e.id, title: e.title, start: e.start })),
  ].sort((a, b) => (a.start < b.start ? -1 : 1)).slice(0, 3)
  const nextRoutine = routines.find((r) => routineStatus(r, routineLogs, t) === 'upcoming')
  const allDone = all.length > 0 && all.every((x) => x.done)

  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-10 pt-2">
      <header className="flex items-end justify-between gap-4 px-1">
        <div>
          <p className="text-sm text-muted">{format(new Date(), 'EEEE d MMMM')}</p>
          <h1 className="mt-1 text-3xl font-semibold tracking-tight">{greeting()}{s.name && <>, <span className="capitalize">{s.name}</span></>}</h1>
        </div>
        {streak > 0 && <span className="flex items-center gap-1 text-sm font-medium text-muted"><Flame className="size-4 text-warn" />{streak} days</span>}
      </header>

      <div className="grid gap-8 md:grid-cols-2 md:gap-6">
        <Column title="Business" items={business} openId={openId} nextId={nextId} setOpen={setChosen}
          stat={s.isOwner ? <><b className="font-semibold text-fg">{money(mrr(clients), { whole: true })}</b> MRR · <b className="font-semibold text-fg">{money(bm.in, { whole: true })}</b> in this month</> : undefined} />
        <Column title="Personal" items={personal} openId={openId} nextId={nextId} setOpen={setChosen}
          stat={s.isOwner ? <><b className="font-semibold text-fg">{money(pm.out, { whole: true })}</b> spent this month{budget ? ` · ${pct(budgetSpent / budget)} of budget` : ''}</> : undefined} />
      </div>

      <div className="flex flex-col items-center gap-2">
        <Button size="lg" variant={doneToday ? 'secondary' : allDone ? 'primary' : 'outline'} className="w-full max-w-sm"
          onClick={() => checkinM.upsert({ date: t, completed_at: new Date().toISOString(), note: null }, 'user_id,date')}>
          {doneToday ? <><Flame className="text-warn" />Day closed</> : <><Check />Close the day</>}
        </Button>
        {!doneToday && !allDone && <p className="text-xs text-faint">You can close the day any time. Finished items count towards your streak.</p>}
      </div>

      {(upcoming.length > 0 || nextRoutine) && (
        <section className="px-1">
          <h2 className="mb-3 text-sm font-medium text-muted">Coming up</h2>
          <ul className="flex flex-col gap-2.5">
            {upcoming.map((m) => (
              <li key={m.id} className="flex items-baseline gap-4 text-[15px]">
                <span className="num w-28 shrink-0 text-sm text-muted">{nice(m.start.slice(0, 10))} {format(parseISO(m.start), 'HH:mm')}</span>
                <span className="min-w-0">{m.title}</span>
              </li>
            ))}
            {nextRoutine && (
              <li className="flex items-baseline gap-4 text-[15px] text-muted">
                <span className="w-28 shrink-0 text-sm">{WEEKDAYS[nextRoutine.weekday]}</span>
                <span className="flex min-w-0 items-start gap-1.5"><Repeat className="mt-1 size-3.5 shrink-0" />{nextRoutine.title.replace(/\s*\(.*\)$/, '')}</span>
              </li>
            )}
          </ul>
        </section>
      )}

      <LeadSheet lead={lead} onClose={() => setLead(null)} />
    </div>
  )
}
