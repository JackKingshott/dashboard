'use client'

import { useState } from 'react'
import Link from 'next/link'
import { format, parseISO, subMonths } from 'date-fns'
import { Check, ChevronDown, Flame, Plus, Repeat } from 'lucide-react'
import { Button, Card, Checkbox, Input } from '@/components/ui'
import { FollowUpRow, LeadSheet } from '@/components/crm/lead-sheet'
import { TaskRow } from '@/components/task-row'
import { HabitInput } from '@/components/habit-input'
import { OutreachLogger } from '@/components/outreach-logger'
import { MoneyToday } from '@/components/home/money-today'
import { useSession } from '@/components/shell/session'
import { useMutate, useRows, useSetting } from '@/lib/db/hooks'
import type { Lead } from '@/lib/db/types'
import { byCategory, checkinStreak, flows, followUpsDue, inRange, mrr } from '@/lib/metrics'
import { channelStats } from '@/lib/outreach'
import { useChannels } from '@/lib/settings'
import { greeting, monthEnd, monthStart, nice, today } from '@/lib/dates'
import { money, pct, sum } from '@/lib/money'
import { mondayOf, routineStatus, WEEKDAYS } from '@/lib/routines'
import { useCalendarEvents } from '@/lib/calendar-client'
import { cn } from '@/lib/utils'

// ─── Pieces ─────────────────────────────────────────────────────────
function Number_({ label, value, sub, tone, href }: { label: string; value: string; sub?: string; tone?: 'good' | 'bad'; href: string }) {
  return (
    <Link href={href} className="rounded-xl px-1 py-1 transition-opacity hover:opacity-80">
      <p className="text-xs text-muted">{label}</p>
      <p className="num mt-1 text-xl font-semibold tracking-tight sm:text-2xl">{value}</p>
      {sub && <p className={cn('num mt-0.5 text-xs', tone === 'good' ? 'text-good' : tone === 'bad' ? 'text-bad' : 'text-faint')}>{sub}</p>}
    </Link>
  )
}

/** One line of the daily checklist. Tap to open it in place. */
function Step({ done, title, summary, open, onToggle, children }: {
  done: boolean; title: string; summary?: string; open: boolean; onToggle: () => void; children?: React.ReactNode
}) {
  return (
    <div className="border-b border-line last:border-0">
      <button onClick={onToggle} className="flex w-full items-center gap-3 px-4 py-3.5 text-left sm:px-5" aria-expanded={open}>
        <span className={cn('flex size-6 shrink-0 items-center justify-center rounded-full border-2 transition-colors',
          done ? 'border-good bg-good text-white' : 'border-line-strong')}>
          {done && <Check className="size-3.5" strokeWidth={3} />}
        </span>
        <span className={cn('flex-1 text-[15px] font-medium', done && 'text-muted')}>{title}</span>
        {summary && <span className="num text-xs text-muted">{summary}</span>}
        <ChevronDown className={cn('size-4 text-faint transition-transform', open && 'rotate-180')} />
      </button>
      {open && <div className="animate-in px-4 pb-5 sm:px-5 sm:pl-14">{children}</div>}
    </div>
  )
}

// ─── Page ───────────────────────────────────────────────────────────
export default function HomePage() {
  const s = useSession()
  const t = today()
  const [lead, setLead] = useState<Lead | null>(null)
  const [openStep, setOpenStep] = useState<string | null | undefined>(undefined)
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
  const { data: txs } = useRows('transactions', { filters: [{ col: 'date', op: 'gte', value: monthStart(subMonths(new Date(), 1)) }] }, { enabled: s.isOwner })
  const { data: cats } = useRows('categories', undefined, { enabled: s.isOwner })
  const [noMoney, setNoMoney] = useSetting<string>('money_nothing_day', '')
  const { data: calendar } = useCalendarEvents()
  const checkinM = useMutate('checkins')
  const taskM = useMutate('tasks')
  const routineM = useMutate('routine_logs')

  // ── Numbers ──
  const biz = txs.filter((x) => x.scope === 'business'), per = txs.filter((x) => x.scope === 'personal')
  const bizCats = cats.filter((c) => c.scope === 'business'), perCats = cats.filter((c) => c.scope === 'personal')
  const last = subMonths(new Date(), 1)
  const bm = flows(inRange(biz, monthStart(), monthEnd()), bizCats)
  const bl = flows(inRange(biz, monthStart(last), monthEnd(last)), bizCats)
  const pm = flows(inRange(per, monthStart(), monthEnd()), perCats)
  const spend = new Map(byCategory(inRange(per, monthStart(), monthEnd()), perCats, 'expense').map((x) => [x.id, x.total]))
  const budget = sum(perCats.filter((c) => c.kind === 'expense' && !c.archived).map((c) => c.budget_monthly))
  const budgetSpent = sum(perCats.filter((c) => c.budget_monthly).map((c) => spend.get(c.id) ?? 0))

  // ── Today ──
  const doneToday = checkins.some((c) => c.date === t)
  const streak = checkinStreak(checkins)
  const habitsDone = habitLogs.filter((l) => l.value).length
  const sentToday = channelStats(channels, leads, logs, t, t)
  const moneyToday = txs.filter((x) => x.date === t).length
  const due = followUpsDue(leads).filter((l) => l.stage !== 'sent')
  const nudges = followUpsDue(leads).filter((l) => l.stage === 'sent').length
  const dueTasks = tasks.filter((x) => x.due_date && x.due_date <= t).sort((a, b) => (a.due_date! < b.due_date! ? -1 : 1))
  const routinesDue = routines.map((r) => ({ r, st: routineStatus(r, routineLogs, t) })).filter((x) => x.st !== 'upcoming' && !(x.st === 'done' && x.r.weekday !== new Date().getDay()))

  const steps: { id: string; done: boolean; title: string; summary?: string; body?: React.ReactNode; onCheck?: () => void }[] = [
    ...routinesDue.map(({ r, st }) => ({
      id: `routine-${r.id}`, done: st === 'done', title: r.title.replace(/\s*\(.*\)$/, ''),
      summary: st === 'overdue' ? `Missed ${WEEKDAYS[r.weekday]}` : st === 'today' ? 'Today' : undefined,
      onCheck: async () => {
        const week = mondayOf(t)
        const l = routineLogs.find((x) => x.routine_id === r.id && x.week === week)
        if (l) await routineM.remove(l.id)
        else await routineM.upsert({ routine_id: r.id, week, done_at: new Date().toISOString() }, 'routine_id,week')
      },
    })),
    ...(habits.length ? [{
      id: 'habits', done: habitsDone >= habits.length, title: 'Habits', summary: `${habitsDone} of ${habits.length}`,
      body: <div className="flex flex-col gap-1">{habits.map((h) => <HabitInput key={h.id} habit={h} date={t} compact />)}</div>,
    }] : []),
    {
      id: 'outreach', done: sentToday.sent > 0, title: 'Outreach', summary: sentToday.sent ? `${sentToday.sent} sent${sentToday.replied ? ` · ${sentToday.replied} replied` : ''}` : 'Nothing yet',
      body: <><OutreachLogger date={t} compact />{nudges > 0 && <Link href="/outreach" className="mt-3 block text-xs text-warn hover:underline">{nudges} message{nudges > 1 ? 's' : ''} with no reply yet. Review →</Link>}</>,
    },
    ...(s.isOwner ? [{
      id: 'money', done: moneyToday > 0 || noMoney === t, title: 'Money in & out', summary: moneyToday ? `${moneyToday} logged` : noMoney === t ? 'Nothing today' : undefined,
      body: <><MoneyToday />{!moneyToday && noMoney !== t && <button onClick={() => setNoMoney(t)} className="mt-3 text-xs text-muted hover:text-fg">Nothing to log today</button>}</>,
    }] : []),
    {
      id: 'followups', done: due.length === 0, title: 'Follow-ups', summary: due.length ? `${due.length} due` : 'All clear',
      body: due.length ? (
        <div className="-my-1 divide-y divide-line">
          {due.slice(0, 5).map((l) => <FollowUpRow key={l.id} lead={l} onOpen={setLead} />)}
          {due.length > 5 && <Link href="/pipeline" className="block pt-2 text-xs text-muted hover:text-fg">+{due.length - 5} more in Sales →</Link>}
        </div>
      ) : <p className="text-sm text-muted">Nobody’s waiting on you.</p>,
    },
    {
      id: 'tasks', done: dueTasks.length === 0, title: 'Tasks', summary: dueTasks.length ? `${dueTasks.length} to do` : 'All done',
      body: (
        <>
          <div className="-my-1">{dueTasks.slice(0, 6).map((x) => <TaskRow key={x.id} task={x} clients={clients} />)}</div>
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
  ]
  const doneCount = steps.filter((x) => x.done).length
  // Open the first unfinished step until you choose one yourself.
  const active = openStep === undefined ? (doneToday ? null : steps.find((x) => !x.done && x.body)?.id ?? null) : openStep

  const upcoming = [
    ...meetings.filter((m) => Date.parse(m.starts_at) > now).map((m) => ({ id: m.id, title: m.title, start: m.starts_at })),
    ...(calendar ?? []).filter((e) => !meetings.some((m) => m.title === e.title && Date.parse(m.starts_at) === Date.parse(e.start)) && Date.parse(e.start) > now)
      .map((e) => ({ id: e.id, title: e.title, start: e.start })),
  ].sort((a, b) => (a.start < b.start ? -1 : 1)).slice(0, 3)

  const cashDelta = bl.in ? (bm.in - bl.in) / bl.in : null

  return (
    <div className="mx-auto flex max-w-2xl flex-col gap-8">
      {/* Greeting */}
      <div className="flex items-end justify-between gap-4">
        <div>
          <p className="text-sm text-muted">{format(new Date(), 'EEEE d MMMM')}</p>
          <h1 className="mt-1 text-3xl font-semibold tracking-tight">{greeting()}{s.name && <>, <span className="capitalize">{s.name}</span></>}</h1>
        </div>
        {streak > 0 && <span className="flex items-center gap-1 rounded-full bg-warn-soft px-3 py-1 text-sm font-medium text-warn"><Flame className="size-4" />{streak}</span>}
      </div>

      {/* Four numbers */}
      <div className="grid grid-cols-2 gap-x-4 gap-y-5 sm:grid-cols-4">
        {s.isOwner ? (
          <>
            <Number_ label="MRR" value={money(mrr(clients), { whole: true })} sub={`${clients.filter((c) => c.status === 'active').length} clients`} href="/clients" />
            <Number_ label="Cash in this month" value={money(bm.in, { whole: true })} sub={cashDelta != null ? `${cashDelta >= 0 ? '↑' : '↓'} ${pct(Math.abs(cashDelta))} on last month` : undefined} tone={cashDelta == null ? undefined : cashDelta >= 0 ? 'good' : 'bad'} href="/finance" />
            <Number_ label="Profit this month" value={money(bm.net, { whole: true })} sub="business" href="/finance" />
            <Number_ label="You’ve spent" value={money(pm.out, { whole: true })} sub={budget ? `${pct(budgetSpent / budget)} of budget` : 'this month'} tone={budget && budgetSpent > budget ? 'bad' : undefined} href="/finance" />
          </>
        ) : (
          <>
            <Number_ label="Follow-ups due" value={String(due.length)} href="/pipeline" />
            <Number_ label="Tasks today" value={String(dueTasks.length)} href="/tasks" />
            <Number_ label="Sent today" value={String(sentToday.sent)} href="/outreach" />
            <Number_ label="Active clients" value={String(clients.filter((c) => c.status === 'active').length)} href="/clients" />
          </>
        )}
      </div>

      {/* Today */}
      <section>
        <div className="mb-3 flex items-baseline justify-between">
          <h2 className="text-lg font-semibold tracking-tight">Today</h2>
          <span className="num text-sm text-muted">{doneCount} of {steps.length} done</span>
        </div>
        <Card className="overflow-hidden">
          {steps.map((x) => x.onCheck ? (
            <div key={x.id} className="flex items-center gap-3 border-b border-line bg-accent-soft/40 px-4 py-3.5 sm:px-5">
              <Checkbox checked={x.done} onChange={x.onCheck} label={x.title} className="size-6 rounded-full" />
              <span className={cn('flex-1 text-[15px] font-medium', x.done && 'text-muted line-through')}>{x.title}</span>
              {x.summary && <span className={cn('text-xs', x.summary.startsWith('Missed') ? 'text-warn' : 'text-accent')}>{x.summary}</span>}
            </div>
          ) : (
            <Step key={x.id} done={x.done} title={x.title} summary={x.summary} open={active === x.id} onToggle={() => setOpenStep(active === x.id ? null : x.id)}>
              {x.body}
            </Step>
          ))}
        </Card>
        <Button size="lg" variant={doneToday ? 'secondary' : 'primary'} className="mt-4 w-full"
          onClick={() => checkinM.upsert({ date: t, completed_at: new Date().toISOString(), note: null }, 'user_id,date')}>
          {doneToday ? <><Flame className="text-warn" />Day closed · {streak}-day streak</> : <><Check />Close the day</>}
        </Button>
      </section>

      {/* Coming up */}
      <section>
        <h2 className="mb-3 text-lg font-semibold tracking-tight">Coming up</h2>
        <ul className="flex flex-col gap-3">
          {upcoming.map((m) => (
            <li key={m.id} className="flex items-baseline gap-4 text-[15px]">
              <span className="num w-24 shrink-0 text-sm text-muted sm:w-28">{nice(m.start.slice(0, 10))} {format(parseISO(m.start), 'HH:mm')}</span>
              <span className="min-w-0 truncate">{m.title}</span>
            </li>
          ))}
          {routines.filter((r) => routineStatus(r, routineLogs, t) === 'upcoming').map((r) => (
            <li key={r.id} className="flex items-baseline gap-4 text-[15px] text-muted">
              <span className="w-24 shrink-0 text-sm sm:w-28">{WEEKDAYS[r.weekday]}</span>
              <span className="flex min-w-0 items-start gap-1.5"><Repeat className="mt-1 size-3.5 shrink-0" />{r.title.replace(/\s*\(.*\)$/, '')}</span>
            </li>
          ))}
          {!upcoming.length && !routines.some((r) => routineStatus(r, routineLogs, t) === 'upcoming') && <li className="text-sm text-faint">Nothing booked.</li>}
        </ul>
      </section>

      <LeadSheet lead={lead} onClose={() => setLead(null)} />
    </div>
  )
}
