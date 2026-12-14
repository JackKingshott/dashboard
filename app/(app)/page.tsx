'use client'

import { useMemo, useState } from 'react'
import Link from 'next/link'
import { format, parseISO, subMonths } from 'date-fns'
import {
  AlertTriangle, ArrowUpRight, Briefcase, CalendarDays, Check, CheckCircle2, Circle, Flame, KanbanSquare, PiggyBank, Plus,
  Pin, Send, Sparkles, Sunrise, Target, User, Wallet,
} from 'lucide-react'
import { Button, Card, Empty, Input, Progress } from '@/components/ui'
import { InOutChart } from '@/components/charts'
import { FollowUpRow, LeadSheet } from '@/components/crm/lead-sheet'
import { TaskRow } from '@/components/task-row'
import { HabitInput } from '@/components/habit-input'
import { OutreachLogger } from '@/components/outreach-logger'
import { MoneyToday } from '@/components/home/money-today'
import { noteSnippet, noteTitle } from '@/components/notes'
import { RoutinesThisWeek } from '@/components/routines'
import { dueDateIn, mondayOf, routineStatus } from '@/lib/routines'
import { useSession } from '@/components/shell/session'
import { useMutate, useRows } from '@/lib/db/hooks'
import type { Lead } from '@/lib/db/types'
import { byCategory, checkinStreak, flows, followUpsDue, inRange, lastDays, monthly, mrr, pipeline } from '@/lib/metrics'
import { channelStats, STAGES } from '@/lib/outreach'
import { useChannels } from '@/lib/settings'
import { daysUntil, greeting, monthEnd, monthStart, nice, taxYear, today, weekStart } from '@/lib/dates'
import { money, moneyShort, pct, sum } from '@/lib/money'
import { estimateTax } from '@/lib/tax'
import { formatGoal, useGoalValues } from '@/lib/goals'
import { useCalendarEvents } from '@/lib/calendar-client'
import { useTaxSettings } from '@/lib/settings'
import { HEALTH, feeText } from '@/lib/clients'
import { cn } from '@/lib/utils'

// ─── Building blocks ────────────────────────────────────────────────
function Panel({ title, icon: Icon, href, action, children, className }: {
  title: string; icon?: React.ComponentType<{ className?: string }>; href?: string; action?: React.ReactNode; children: React.ReactNode; className?: string
}) {
  return (
    <Card className={cn('flex min-w-0 flex-col', className)}>
      <div className="flex items-center justify-between gap-2 px-4 pt-3.5 pb-2">
        <h3 className="flex items-center gap-2 text-[13px] font-semibold">{Icon && <Icon className="size-4 text-faint" />}{title}</h3>
        <div className="flex items-center gap-1">
          {action}
          {href && <Link href={href} aria-label={`Open ${title}`} className="rounded-md p-1 text-faint hover:bg-surface-2 hover:text-fg"><ArrowUpRight className="size-4" /></Link>}
        </div>
      </div>
      <div className="flex-1 px-4 pb-4">{children}</div>
    </Card>
  )
}

function Sub({ children, right }: { children: React.ReactNode; right?: React.ReactNode }) {
  return (
    <div className="mt-4 mb-1.5 flex items-center justify-between first:mt-0">
      <p className="text-[11px] font-semibold tracking-wider text-faint uppercase">{children}</p>
      {right}
    </div>
  )
}

function Kpi({ label, value, sub, tone, href }: { label: string; value: React.ReactNode; sub?: React.ReactNode; tone?: 'good' | 'bad' | 'warn'; href: string }) {
  return (
    <Link href={href} className="group rounded-xl px-3 py-2.5 transition-colors hover:bg-surface-2">
      <p className="truncate text-[11px] font-medium text-muted">{label}</p>
      <p className="num mt-0.5 truncate text-lg font-semibold tracking-tight">{value}</p>
      {sub && <p className={cn('num truncate text-[11px]', tone === 'good' ? 'text-good' : tone === 'bad' ? 'text-bad' : tone === 'warn' ? 'text-warn' : 'text-faint')}>{sub}</p>}
    </Link>
  )
}

function Step({ done, label, href }: { done: boolean; label: string; href?: string }) {
  const inner = (
    <span className={cn('flex h-7 items-center gap-1.5 rounded-full border px-2.5 text-xs font-medium whitespace-nowrap',
      done ? 'border-good/30 bg-good-soft text-good' : 'border-line text-muted')}>
      {done ? <CheckCircle2 className="size-3.5" /> : <Circle className="size-3.5" />}{label}
    </span>
  )
  return href ? <a href={href}>{inner}</a> : inner
}

// ─── Page ───────────────────────────────────────────────────────────
export default function HomePage() {
  const s = useSession()
  const t = today()
  const [open, setOpen] = useState<Lead | null>(null)
  const [taskTitle, setTaskTitle] = useState('')

  const { data: leads } = useRows('leads')
  const { data: clients } = useRows('clients')
  const { data: tasks } = useRows('tasks', { filters: [{ col: 'done', op: 'eq', value: false }] })
  const { data: meetings } = useRows('meetings', { filters: [{ col: 'starts_at', op: 'gte', value: new Date(`${t}T00:00:00`).toISOString() }], order: [{ col: 'starts_at' }] })
  const { data: checkins } = useRows('checkins')
  const { data: habits } = useRows('habits', { filters: [{ col: 'active', op: 'eq', value: true }], order: [{ col: 'sort' }] })
  const { data: habitLogs } = useRows('habit_logs', { filters: [{ col: 'date', op: 'gte', value: lastDays(7)[0] }] })
  const { data: logs } = useRows('outreach_logs', { filters: [{ col: 'date', op: 'gte', value: weekStart() }] })
  const { data: goals } = useRows('goals', { filters: [{ col: 'done', op: 'eq', value: false }] })
  const { data: notes } = useRows('notes', { order: [{ col: 'updated_at', asc: false }] })
  const pinned = notes.filter((n) => n.pinned)
  const { data: routines } = useRows('routines', { filters: [{ col: 'active', op: 'eq', value: true }], order: [{ col: 'sort' }] })
  const { data: routineLogs } = useRows('routine_logs', { filters: [{ col: 'week', op: 'gte', value: mondayOf(t) }] })
  const { data: txs } = useRows('transactions', { order: [{ col: 'date', asc: false }, { col: 'created_at', asc: false }] }, { enabled: s.isOwner })
  const { data: cats } = useRows('categories', { order: [{ col: 'sort' }] }, { enabled: s.isOwner })
  const { data: savings } = useRows('savings_goals', undefined, { enabled: s.isOwner })
  const { data: nw } = useRows('net_worth_items', undefined, { enabled: s.isOwner })
  const { data: subs } = useRows('subscriptions', undefined, { enabled: s.isOwner })
  const checkinM = useMutate('checkins')
  const taskM = useMutate('tasks')
  const [tax] = useTaxSettings()
  const goalValue = useGoalValues()
  const { data: calendar } = useCalendarEvents()

  // ── derived ──
  const doneToday = checkins.some((c) => c.date === t)
  const streak = checkinStreak(checkins)
  const [channels] = useChannels()
  const allDue = followUpsDue(leads)
  const due = allDue.filter((l) => l.stage !== 'sent')
  const nudges = channels.map((c) => ({ c, n: allDue.filter((l) => l.stage === 'sent' && l.source === c.id).length })).filter((x) => x.n > 0)
  const dueTasks = tasks.filter((x) => x.due_date && x.due_date <= t).sort((a, b) => (a.due_date! < b.due_date! ? -1 : 1))
  const habitsToday = habitLogs.filter((l) => l.date === t && l.value)
  const outreachToday = channelStats(channels, leads, logs, t, t).sent > 0
  const week = channelStats(channels, leads, logs, weekStart(), t)
  const pipe = pipeline(leads)

  const fin = (() => {
    const biz = txs.filter((x) => x.scope === 'business'), per = txs.filter((x) => x.scope === 'personal')
    const bizCats = cats.filter((c) => c.scope === 'business'), perCats = cats.filter((c) => c.scope === 'personal')
    const last = subMonths(new Date(), 1)
    const bm = flows(inRange(biz, monthStart(), monthEnd()), bizCats)
    const bl = flows(inRange(biz, monthStart(last), monthEnd(last)), bizCats)
    const pm = flows(inRange(per, monthStart(), monthEnd()), perCats)
    const ty = taxYear()
    const ytd = flows(inRange(biz, ty.start, ty.end), bizCats)
    const spend = new Map(byCategory(inRange(per, monthStart(), monthEnd()), perCats, 'expense').map((x) => [x.id, x.total]))
    const budgets = perCats.filter((c) => c.kind === 'expense' && !c.archived && c.budget_monthly)
      .map((c) => ({ c, spent: spend.get(c.id) ?? 0, budget: Number(c.budget_monthly) }))
      .sort((a, b) => b.spent / b.budget - a.spent / a.budget)
    const totalBudget = sum(budgets.map((b) => b.budget)), budgetSpent = sum(budgets.map((b) => b.spent))
    return {
      bm, bl, pm, ytd, ty, budgets, totalBudget, budgetSpent,
      months: monthly(biz, bizCats, 6),
      uncategorised: txs.filter((x) => !x.category_id).length,
      todayCount: txs.filter((x) => x.date === t).length,
    }
  })()

  const est = estimateTax(fin.ytd.net, tax.otherIncome)
  const netWorth = sum(nw.map((i) => (i.kind === 'asset' ? Number(i.balance) : -Number(i.balance))))
  const dayFrac = new Date().getDate() / new Date(new Date().getFullYear(), new Date().getMonth() + 1, 0).getDate()
  const renewing = clients.filter((c) => c.status === 'active' && c.contract_end && daysUntil(c.contract_end) <= 30)
  const upcomingSubs = subs.filter((x) => x.active && x.next_date && x.next_date >= t && daysUntil(x.next_date) <= 7)

  const upcoming = useMemo(() => {
    const mine = meetings.map((m) => ({ id: m.id, title: m.title, start: m.starts_at, where: m.location, cal: false }))
    const ext = (calendar ?? []).filter((e) => !mine.some((m) => m.title === e.title && Date.parse(m.start) === Date.parse(e.start)))
      .map((e) => ({ id: e.id, title: e.title, start: e.start, where: e.location, cal: true }))
    return [...mine, ...ext].sort((a, b) => (a.start < b.start ? -1 : 1)).slice(0, 4)
  }, [meetings, calendar])

  const steps = [
    ...(habits.length ? [{ done: habitsToday.length >= habits.length, label: `Habits ${habitsToday.length}/${habits.length}`, href: '#log' }] : []),
    { done: outreachToday, label: 'Outreach', href: '#log' },
    ...(s.isOwner ? [{ done: fin.todayCount > 0, label: 'Money', href: '#log' }] : []),
    { done: due.length === 0, label: due.length ? `${due.length} follow-ups` : 'Follow-ups', href: '#today' },
    { done: dueTasks.length === 0, label: dueTasks.length ? `${dueTasks.length} tasks` : 'Tasks', href: '#today' },
    // Weekly routines show up on their day (and stay until done)
    ...routines.map((r) => ({ r, st: routineStatus(r, routineLogs, t) }))
      .filter((x) => x.st === 'today' || x.st === 'overdue' || (x.st === 'done' && dueDateIn(x.r, t) <= t))
      .map((x) => ({ done: x.st === 'done', label: /bookkeep/i.test(x.r.title) ? 'Bookkeeping' : x.r.title.length <= 18 ? x.r.title : 'Weekly routine', href: '#today' })),
  ]
  const stepsDone = steps.filter((x) => x.done).length

  const addTask = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!taskTitle.trim()) return
    await taskM.insert({ title: taskTitle.trim(), due_date: t, client_id: null, lead_id: null, priority: 'normal', done: false, done_at: null, notes: null })
    setTaskTitle('')
  }

  const delta = (a: number, b: number) => (b ? `${a >= b ? '↑' : '↓'} ${pct(Math.abs(a - b) / b)} vs last month` : undefined)

  return (
    <div className="flex flex-col gap-4">
      {/* ── Header & day progress ── */}
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
        <div>
          <p className="text-sm text-muted">{format(new Date(), 'EEEE d MMMM yyyy')}</p>
          <h1 className="mt-0.5 text-2xl font-semibold tracking-tight">{greeting()}{s.name && <>, <span className="capitalize">{s.name}</span></>}</h1>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {steps.map((x) => <Step key={x.label} {...x} />)}
          <Button size="sm" variant={doneToday ? 'secondary' : 'primary'} className="ml-1 h-7 rounded-full"
            onClick={() => checkinM.upsert({ date: t, completed_at: new Date().toISOString(), note: null }, 'user_id,date')}>
            {doneToday ? <><Flame className="text-warn" />{streak}-day streak</> : <><Check />Close the day{streak > 0 && ` · 🔥${streak}`}</>}
          </Button>
        </div>
      </div>
      {!doneToday && <Progress value={stepsDone / steps.length} className="h-1" />}

      {/* ── Numbers at a glance ── */}
      <Card className="grid grid-cols-2 divide-line p-1.5 sm:grid-cols-4 lg:grid-cols-8 lg:divide-x">
        {s.isOwner ? (
          <>
            <Kpi label="MRR" value={money(mrr(clients), { whole: true })} sub={`${clients.filter((c) => c.status === 'active').length} active clients`} href="/clients" />
            <Kpi label="Cash collected" value={money(fin.bm.in, { whole: true })} sub={delta(fin.bm.in, fin.bl.in)} tone={fin.bm.in >= fin.bl.in ? 'good' : 'bad'} href="/finance" />
            <Kpi label="Business profit" value={money(fin.bm.net, { whole: true })} sub={`${money(fin.bm.out, { whole: true })} costs`} href="/finance" />
            <Kpi label="Tax to set aside" value={money(est.total, { whole: true })} sub={`${fin.ty.label} so far`} href="/finance" />
            <Kpi label="Personal spend" value={money(fin.pm.out, { whole: true })} sub={fin.totalBudget ? `${pct(fin.budgetSpent / fin.totalBudget)} of budget` : 'this month'}
              tone={fin.totalBudget && fin.budgetSpent / fin.totalBudget > dayFrac + 0.1 ? 'warn' : undefined} href="/finance" />
            <Kpi label="Left over" value={money(fin.pm.net, { whole: true })} sub={fin.pm.in ? `${pct(fin.pm.net / fin.pm.in)} saved` : 'this month'} tone={fin.pm.net < 0 ? 'bad' : undefined} href="/finance" />
            <Kpi label="Net worth" value={moneyShort(netWorth)} sub={`${money(sum(savings.map((x) => x.saved)), { whole: true })} in savings`} href="/finance" />
            <Kpi label="Pipeline" value={`${moneyShort(pipe.monthly)}/mo`} sub={`${pipe.count} open deals`} href="/pipeline" />
          </>
        ) : (
          <>
            <Kpi label="Pipeline" value={`${moneyShort(pipe.monthly)}/mo`} sub={`${pipe.count} open deals`} href="/pipeline" />
            <Kpi label="Follow-ups due" value={due.length} href="/pipeline" />
            <Kpi label="Tasks due" value={dueTasks.length} href="/tasks" />
            <Kpi label="Sent this week" value={week.sent} sub={`${pct(week.replyRate, 1)} reply rate`} href="/outreach" />
          </>
        )}
      </Card>

      {/* ── Today: log + what needs you ── */}
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        <Panel title="Log today" icon={Sunrise}>
          <div id="log" className="scroll-mt-24" />
          {habits.length > 0 && (
            <>
              <Sub right={<Link href="/goals" className="text-[11px] text-faint hover:text-fg">Edit</Link>}>Habits</Sub>
              <div className="flex flex-col">{habits.map((h) => <HabitInput key={h.id} habit={h} date={t} compact />)}</div>
            </>
          )}
          <Sub right={<span className="num text-[11px] text-faint">{week.sent} sent this week</span>}>Outreach</Sub>
          <OutreachLogger date={t} compact />
          {s.isOwner && (<><Sub>Money</Sub><MoneyToday /></>)}
        </Panel>

        <Panel title="Needs you today" icon={Sparkles}>
          <div id="today" className="scroll-mt-24" />
          <RoutinesThisWeek part="due" />
          <Sub right={<Link href="/pipeline" className="text-[11px] text-faint hover:text-fg">Pipeline</Link>}>Follow-ups {due.length > 0 && <span className="text-bad">· {due.length}</span>}</Sub>
          {due.length ? <div className="-my-1 divide-y divide-line">{due.slice(0, 5).map((l) => <FollowUpRow key={l.id} lead={l} onOpen={setOpen} />)}</div>
            : <p className="py-1 text-[13px] text-faint">Nobody waiting on you ✓</p>}
          {due.length > 5 && <Link href="/pipeline" className="text-xs text-muted hover:text-fg">+{due.length - 5} more</Link>}
          {nudges.length > 0 && (
            <p className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted">
              <span>No reply yet:</span>
              {nudges.map(({ c, n }) => <Link key={c.id} href={`/outreach#${c.id}`} className="rounded-md bg-warn-soft px-1.5 py-0.5 font-medium text-warn hover:underline">{c.label} {n}</Link>)}
            </p>
          )}

          <Sub right={<Link href="/tasks" className="text-[11px] text-faint hover:text-fg">All tasks</Link>}>Tasks</Sub>
          <div className="-my-1">{dueTasks.slice(0, 6).map((x) => <TaskRow key={x.id} task={x} clients={clients} />)}</div>
          {dueTasks.length > 6 && <Link href="/tasks" className="text-xs text-muted hover:text-fg">+{dueTasks.length - 6} more</Link>}
          <form onSubmit={addTask} className="relative mt-1.5">
            <Plus className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-faint" />
            <Input value={taskTitle} onChange={(e) => setTaskTitle(e.target.value)} placeholder="Add a task for today" className="h-8 pl-8 text-[13px]" />
          </form>

          <Sub right={<Link href="/meetings" className="text-[11px] text-faint hover:text-fg">Meetings</Link>}>Coming up</Sub>
          {upcoming.length ? (
            <ul className="flex flex-col gap-2">
              {upcoming.map((m) => (
                <li key={m.id} className="flex items-center gap-2.5 text-[13px]">
                  <span className="num w-16 shrink-0 text-xs text-muted">{nice(m.start.slice(0, 10)).replace('Tomorrow', 'Tmrw')} {format(parseISO(m.start), 'HH:mm')}</span>
                  <span className="min-w-0 flex-1 truncate">{m.title}</span>
                  {m.cal && <CalendarDays className="size-3.5 shrink-0 text-faint" />}
                </li>
              ))}
            </ul>
          ) : <p className="py-1 text-[13px] text-faint">No calls booked</p>}
          <RoutinesThisWeek part="upcoming" />
        </Panel>

        <Panel title="Goals, habits & notes" icon={Target} href="/goals" className="md:col-span-2 xl:col-span-1">
          {goals.length > 0 && (
            <ul className="flex flex-col gap-3">
              {goals.slice(0, 5).map((g) => {
                const v = goalValue(g)
                return (
                  <li key={g.id}>
                    <div className="mb-1 flex items-baseline justify-between gap-2 text-[13px]">
                      <span className="truncate">{g.title}</span>
                      <span className="num shrink-0 text-[11px] text-muted">{formatGoal(g, v)} / {formatGoal(g, g.target)}</span>
                    </div>
                    <Progress value={v / g.target} tone={v >= g.target ? 'good' : 'accent'} />
                  </li>
                )
              })}
            </ul>
          )}
          {habits.length > 0 && (
            <>
              <Sub>Last 7 days</Sub>
              <div className="flex flex-col gap-1.5">
                {habits.map((h) => (
                  <div key={h.id} className="flex items-center gap-2">
                    <span className="min-w-0 flex-1 truncate text-[13px] text-muted">{h.name}</span>
                    <div className="flex gap-1">
                      {lastDays(7).map((d) => {
                        const l = habitLogs.find((x) => x.habit_id === h.id && x.date === d)
                        return <span key={d} title={`${nice(d)}${l?.value ? `: ${l.value === 'true' ? 'done' : l.value === 'false' ? 'skipped' : l.value}` : ''}`}
                          className={cn('size-4 rounded', l?.success ? 'bg-good' : l?.value ? 'bg-bad/40' : 'bg-surface-3', d === t && 'ring-1 ring-fg/30')} />
                      })}
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}
          {pinned.length > 0 && (
            <>
              <Sub right={<Link href="/notes" className="text-[11px] text-faint hover:text-fg">All notes</Link>}>Pinned notes</Sub>
              <ul className="flex flex-col gap-1">
                {pinned.slice(0, 4).map((n) => (
                  <li key={n.id}>
                    <Link href={`/notes#${n.id}`} className="-mx-1.5 flex items-start gap-2 rounded-md px-1.5 py-1 hover:bg-surface-2">
                      <Pin className="mt-0.5 size-3 shrink-0 text-accent" />
                      <span className="min-w-0 flex-1"><span className="block truncate text-[13px]">{noteTitle(n)}</span><span className="block truncate text-[11px] text-faint">{noteSnippet(n)}</span></span>
                    </Link>
                  </li>
                ))}
              </ul>
            </>
          )}
          {!goals.length && !habits.length && <Empty icon={Target} title="No goals yet" className="py-6" />}
        </Panel>
      </div>

      {/* ── Business & personal ── */}
      <div className={cn('grid gap-4', s.isOwner && 'xl:grid-cols-2')}>
        <Panel title="Business" icon={Briefcase} href="/clients">
          <div className="grid gap-x-6 md:grid-cols-2">
            <div>
              <Sub right={<Link href="/pipeline" className="text-[11px] text-faint hover:text-fg">Board</Link>}>Pipeline</Sub>
              <ul className="flex flex-col gap-1.5">
                {STAGES.filter((x) => x.id !== 'lost' && x.id !== 'sent').map((st) => {
                  const items = leads.filter((l) => l.stage === st.id && (st.id !== 'won' || l.stage_changed_at.slice(0, 7) === t.slice(0, 7)))
                  const val = sum(items.map((l) => l.value))
                  return (
                    <li key={st.id} className="flex items-center gap-2 text-[13px]">
                      <span className={cn('size-1.5 rounded-full', st.id === 'won' ? 'bg-good' : 'bg-accent')} />
                      <span className="flex-1">{st.id === 'won' ? 'Won this month' : st.label}</span>
                      <span className="num text-xs text-faint">{items.length}</span>
                      <span className="num w-20 text-right text-xs font-medium">{val ? money(val, { whole: true }) : '–'}</span>
                    </li>
                  )
                })}
              </ul>
              <Sub right={<Link href="/outreach" className="text-[11px] text-faint hover:text-fg">Outreach</Link>}>This week</Sub>
              <div className="grid grid-cols-3 gap-1.5">
                {[['Sent', week.sent], ['Replies', week.replied], ['Calls', week.calls]].map(([l, v]) => (
                  <div key={l} className="rounded-lg bg-surface-2 px-2.5 py-1.5"><p className="text-[11px] text-muted">{l}</p><p className="num text-sm font-semibold">{v}</p></div>
                ))}
              </div>
            </div>
            <div>
              <Sub right={<Link href="/clients" className="text-[11px] text-faint hover:text-fg">All</Link>}>Clients</Sub>
              {clients.filter((c) => c.status === 'active').length ? (
                <ul className="flex flex-col">
                  {clients.filter((c) => c.status === 'active').slice(0, 6).map((c) => (
                    <li key={c.id}>
                      <Link href={`/clients/${c.id}`} className="-mx-1.5 flex items-center gap-2 rounded-md px-1.5 py-1 text-[13px] hover:bg-surface-2">
                        <span className={cn('size-1.5 rounded-full', HEALTH[c.health].tone === 'good' ? 'bg-good' : HEALTH[c.health].tone === 'warn' ? 'bg-warn' : 'bg-bad')} title={HEALTH[c.health].label} />
                        <span className="min-w-0 flex-1 truncate">{c.company || c.name}</span>
                        {c.contract_end && daysUntil(c.contract_end) <= 30 && <AlertTriangle className="size-3.5 text-warn" aria-label="Renewal due" />}
                        <span className="num text-xs text-muted">{feeText(c)}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              ) : <p className="text-[13px] text-faint">No active clients yet</p>}
              {renewing.length > 0 && <p className="mt-2 text-[11px] text-warn">Renewal within 30 days: {renewing.map((c) => c.company || c.name).join(', ')}</p>}
            </div>
          </div>
          {s.isOwner && fin.months.some((m) => m.in || m.out) && (
            <>
              <Sub right={<span className="num text-[11px] text-faint">{money(fin.ytd.in, { whole: true })} collected {fin.ty.label}</span>}>Cash in vs costs</Sub>
              <InOutChart data={fin.months} height={150} inLabel="Cash in" outLabel="Costs" />
            </>
          )}
        </Panel>

        {s.isOwner && (
          <Panel title="Personal" icon={User} href="/finance">
            <div className="grid gap-x-6 md:grid-cols-2">
              <div>
                <Sub right={<span className="num text-[11px] text-faint">{money(fin.budgetSpent, { whole: true })} / {money(fin.totalBudget, { whole: true })}</span>}>Budgets this month</Sub>
                {fin.budgets.length ? (
                  <ul className="flex flex-col gap-2.5">
                    {fin.budgets.slice(0, 6).map(({ c, spent, budget }) => {
                      const r = spent / budget
                      return (
                        <li key={c.id}>
                          <div className="mb-1 flex justify-between text-[13px]"><span>{c.name}</span><span className={cn('num text-xs', r > 1 ? 'text-bad' : 'text-muted')}>{money(spent, { whole: true })} / {money(budget, { whole: true })}</span></div>
                          <Progress value={r} tone={r > 1 ? 'bad' : r > dayFrac + 0.1 ? 'warn' : 'good'} />
                        </li>
                      )
                    })}
                  </ul>
                ) : <p className="text-[13px] text-faint">Set budgets in Finance → Personal → Budgets</p>}
              </div>
              <div>
                <Sub right={<Link href="/finance" className="text-[11px] text-faint hover:text-fg">Savings</Link>}>Savings goals</Sub>
                {savings.length ? (
                  <ul className="flex flex-col gap-2.5">
                    {savings.map((g) => (
                      <li key={g.id}>
                        <div className="mb-1 flex justify-between text-[13px]"><span className="truncate">{g.name}</span><span className="num text-xs text-muted">{moneyShort(g.saved)} / {moneyShort(g.target)}</span></div>
                        <Progress value={g.saved / g.target} tone={g.saved >= g.target ? 'good' : 'accent'} />
                      </li>
                    ))}
                  </ul>
                ) : <p className="text-[13px] text-faint">No savings goals yet</p>}

                <Sub>Coming out this week</Sub>
                {upcomingSubs.length ? (
                  <ul className="flex flex-col gap-1">
                    {upcomingSubs.sort((a, b) => (a.next_date! < b.next_date! ? -1 : 1)).map((x) => (
                      <li key={x.id} className="flex justify-between text-[13px]"><span className="truncate">{x.name} <span className="text-faint capitalize">· {x.scope}</span></span><span className="num text-xs text-muted">{nice(x.next_date)} · {money(x.amount)}</span></li>
                    ))}
                  </ul>
                ) : <p className="text-[13px] text-faint">No subscriptions due</p>}
              </div>
            </div>
            {fin.uncategorised > 0 && (
              <Link href="/finance" className="mt-4 flex items-center gap-2 rounded-lg bg-warn-soft px-3 py-2 text-xs">
                <Wallet className="size-3.5 text-warn" /><span className="flex-1">{fin.uncategorised} transactions need a category</span><span className="font-medium">Review →</span>
              </Link>
            )}
          </Panel>
        )}
      </div>

      <div className="flex flex-wrap justify-center gap-x-5 gap-y-1 pt-2 text-xs text-faint">
        <span className="flex items-center gap-1"><KanbanSquare className="size-3.5" />{leads.filter((l) => !['won', 'lost'].includes(l.stage)).length} open leads</span>
        <span className="flex items-center gap-1"><Send className="size-3.5" />{week.sent} messages this week</span>
        {s.isOwner && <span className="flex items-center gap-1"><PiggyBank className="size-3.5" />{money(fin.ytd.net, { whole: true })} profit this tax year</span>}
        <span className="hidden lg:inline">Press N to add anything</span>
      </div>

      <LeadSheet lead={open} onClose={() => setOpen(null)} />
    </div>
  )
}
