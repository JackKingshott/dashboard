'use client'

import { useMemo, useState } from 'react'
import Link from 'next/link'
import { format, parseISO, subMonths } from 'date-fns'
import { ArrowRight, CalendarDays, CheckCircle2, Flame, KanbanSquare, PiggyBank, Send, Target, TrendingUp, Users, Wallet, Zap } from 'lucide-react'
import { Button, Card, CardHeader, Empty, Progress, Stat } from '@/components/ui'
import { FollowUpRow, LeadSheet } from '@/components/crm/lead-sheet'
import { TaskRow } from '@/components/task-row'
import { useQuickAdd } from '@/components/shell/app-shell'
import { useSession } from '@/components/shell/session'
import { useRows } from '@/lib/db/hooks'
import type { Lead } from '@/lib/db/types'
import { checkinStreak, flows, followUpsDue, inRange, mrr, outreachTotals, pipeline } from '@/lib/metrics'
import { greeting, monthEnd, monthStart, today, weekStart, iso } from '@/lib/dates'
import { money, pct } from '@/lib/money'
import { formatGoal, useGoalValues } from '@/lib/goals'
import { useCalendarEvents } from '@/lib/calendar-client'

export default function TodayPage() {
  const s = useSession()
  const quick = useQuickAdd()
  const [open, setOpen] = useState<Lead | null>(null)
  const { data: leads } = useRows('leads')
  const { data: clients } = useRows('clients')
  const { data: tasks } = useRows('tasks', { filters: [{ col: 'done', op: 'eq', value: false }] })
  const { data: meetings } = useRows('meetings', { filters: [{ col: 'starts_at', op: 'gte', value: new Date(`${today()}T00:00:00`).toISOString() }], order: [{ col: 'starts_at' }] })
  const { data: checkins } = useRows('checkins')
  const { data: logs } = useRows('outreach_logs', { filters: [{ col: 'date', op: 'gte', value: weekStart() }] })
  const { data: txs } = useRows('transactions', { filters: [{ col: 'date', op: 'gte', value: iso(subMonths(new Date(), 2)) }] }, { enabled: s.isOwner })
  const { data: cats } = useRows('categories', undefined, { enabled: s.isOwner })
  const { data: goals } = useRows('goals', { filters: [{ col: 'done', op: 'eq', value: false }] })
  const goalValue = useGoalValues()
  const { data: calendar } = useCalendarEvents()

  const t = today()
  const doneToday = checkins.some((c) => c.date === t)
  const streak = checkinStreak(checkins)
  const due = followUpsDue(leads)
  const todays = tasks.filter((x) => x.due_date && x.due_date <= t).sort((a, b) => (a.due_date ?? '9') < (b.due_date ?? '9') ? -1 : 1)
  const pipe = pipeline(leads)
  const week = outreachTotals(logs)

  const money_ = useMemo(() => {
    const biz = txs.filter((x) => x.scope === 'business')
    const thisM = flows(inRange(biz, monthStart(), monthEnd()), cats)
    const last = subMonths(new Date(), 1)
    // Same point last month, for a fair comparison
    const lastM = flows(inRange(biz, monthStart(last), iso(new Date(last.getFullYear(), last.getMonth(), Math.min(new Date().getDate(), 28)))), cats)
    return { thisM, lastM }
  }, [txs, cats])

  const upcoming = useMemo(() => {
    const mine = meetings.slice(0, 5).map((m) => ({ id: m.id, title: m.title, start: m.starts_at, where: m.location, from: 'crm' as const }))
    const cal = (calendar ?? []).filter((e) => !mine.some((m) => m.title === e.title && m.start === e.start))
      .map((e) => ({ id: e.id, title: e.title, start: e.start, where: e.location, from: 'cal' as const }))
    return [...mine, ...cal].sort((a, b) => (a.start < b.start ? -1 : 1)).slice(0, 5)
  }, [meetings, calendar])

  const cashDelta = money_.lastM.in ? (money_.thisM.in - money_.lastM.in) / money_.lastM.in : null

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-sm text-muted">{format(new Date(), 'EEEE d MMMM')}</p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight md:text-3xl">{greeting()}{s.name && <>, <span className="capitalize">{s.name}</span></>}</h1>
        </div>
      </div>

      {/* Check-in banner */}
      <Card className={doneToday ? '' : 'relative overflow-hidden border-accent/30'}>
        {!doneToday && <div className="pointer-events-none absolute -top-24 -right-24 size-64 rounded-full bg-[radial-gradient(closest-side,var(--accent-soft),transparent)]" />}
        <div className="relative flex flex-wrap items-center gap-4 p-5">
          <div className={`flex size-11 items-center justify-center rounded-xl ${doneToday ? 'bg-good-soft text-good' : 'bg-accent text-white'}`}>
            {doneToday ? <CheckCircle2 className="size-5" /> : <Zap className="size-5" />}
          </div>
          <div className="min-w-0 flex-1">
            <p className="font-semibold">{doneToday ? 'Check-in done. Nice work.' : 'Your daily check-in'}</p>
            <p className="text-sm text-muted">
              {doneToday ? 'Everything’s logged for today.' : `Outreach, money, follow-ups, habits. About 5 minutes.`}
              {streak > 0 && <span className="ml-1.5 inline-flex items-center gap-1 font-medium text-fg"><Flame className="size-3.5 text-warn" />{streak}-day streak</span>}
            </p>
          </div>
          <Link href="/check-in" className="w-full sm:w-auto"><Button variant={doneToday ? 'secondary' : 'primary'} size="lg" className="w-full">{doneToday ? 'Review' : 'Start check-in'}<ArrowRight /></Button></Link>
        </div>
      </Card>

      {/* KPIs */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {s.isOwner ? (
          <>
            <Stat label="MRR" icon={TrendingUp} value={money(mrr(clients), { whole: true })} sub={`${clients.filter((c) => c.status === 'active' && c.billing_type === 'retainer').length} retainers`} href="/clients" />
            <Stat label="Cash collected" icon={Wallet} value={money(money_.thisM.in, { whole: true })}
              delta={cashDelta != null ? { value: `${cashDelta >= 0 ? '+' : ''}${pct(cashDelta)}`, good: cashDelta >= 0 } : null} sub="vs last month" href="/finance" />
            <Stat label="Profit this month" icon={PiggyBank} value={money(money_.thisM.net, { whole: true })} sub={`${money(money_.thisM.out, { whole: true })} spent`} href="/finance" />
          </>
        ) : (
          <>
            <Stat label="Follow-ups due" icon={KanbanSquare} value={due.length} href="/pipeline" />
            <Stat label="Tasks due" icon={CheckCircle2} value={todays.length} href="/tasks" />
            <Stat label="Active clients" icon={Users} value={clients.filter((c) => c.status === 'active').length} href="/clients" />
          </>
        )}
        <Stat label="Pipeline" icon={KanbanSquare} value={`${money(pipe.monthly, { whole: true })}/mo`} sub={`${pipe.count} open deals`} href="/pipeline" />
      </div>

      <div className="grid gap-6 lg:grid-cols-[1.4fr_1fr]">
        <div className="flex flex-col gap-6">
          <Card>
            <CardHeader title="Follow-ups due" sub={due.length ? `${due.length} lead${due.length > 1 ? 's' : ''} waiting on you` : undefined}
              action={<Link href="/pipeline" className="text-xs text-muted hover:text-fg">Pipeline →</Link>} />
            <div className="divide-y divide-line px-5 pb-2">
              {due.length ? due.slice(0, 6).map((l) => <FollowUpRow key={l.id} lead={l} onOpen={setOpen} />)
                : <Empty icon={KanbanSquare} title="No follow-ups due" className="py-6">You’re on top of your pipeline.</Empty>}
            </div>
          </Card>

          <Card>
            <CardHeader title="Today’s tasks" action={<Button size="sm" variant="ghost" onClick={() => quick('task')}>+ Add</Button>} />
            <div className="px-5 pb-3">
              {todays.length ? todays.slice(0, 8).map((x) => <TaskRow key={x.id} task={x} clients={clients} />)
                : <Empty icon={CheckCircle2} title="Nothing due today" className="py-6" />}
              {todays.length > 8 && <Link href="/tasks" className="block pt-1 text-xs text-muted hover:text-fg">+{todays.length - 8} more</Link>}
            </div>
          </Card>
        </div>

        <div className="flex flex-col gap-6">
          <Card>
            <CardHeader title="Coming up" action={<Link href="/meetings" className="text-xs text-muted hover:text-fg">Meetings →</Link>} />
            <div className="px-5 pb-4">
              {upcoming.length ? (
                <ul className="flex flex-col gap-3">
                  {upcoming.map((m) => (
                    <li key={m.id} className="flex items-center gap-3">
                      <div className="flex w-11 shrink-0 flex-col items-center rounded-lg bg-surface-2 py-1">
                        <span className="text-[10px] font-medium text-muted uppercase">{format(parseISO(m.start), 'EEE')}</span>
                        <span className="num text-sm font-semibold">{format(parseISO(m.start), 'd')}</span>
                      </div>
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium">{m.title}</p>
                        <p className="truncate text-xs text-muted">{format(parseISO(m.start), 'HH:mm')}{m.where ? ` · ${m.where}` : ''}{m.from === 'cal' ? ' · Calendar' : ''}</p>
                      </div>
                    </li>
                  ))}
                </ul>
              ) : <Empty icon={CalendarDays} title="No meetings booked" className="py-4" />}
            </div>
          </Card>

          <Card>
            <CardHeader title="Outreach this week" action={<Link href="/outreach" className="text-xs text-muted hover:text-fg">Outreach →</Link>} />
            <div className="grid grid-cols-3 gap-2 px-5 pb-5">
              {[['Sent', week.sent], ['Replies', week.replies], ['Calls', week.calls]].map(([l, v]) => (
                <div key={l} className="rounded-xl bg-surface-2 px-3 py-2.5">
                  <p className="text-xs text-muted">{l}</p>
                  <p className="num text-lg font-semibold">{v}</p>
                </div>
              ))}
              <p className="col-span-3 flex items-center gap-1.5 text-xs text-muted"><Send className="size-3.5" />Reply rate {pct(week.replyRate, 1)}</p>
            </div>
          </Card>

          {goals.length > 0 && (
            <Card>
              <CardHeader title="Goals" action={<Link href="/goals" className="text-xs text-muted hover:text-fg">All goals →</Link>} />
              <ul className="flex flex-col gap-4 px-5 pb-5">
                {goals.slice(0, 4).map((g) => {
                  const v = goalValue(g)
                  return (
                    <li key={g.id}>
                      <div className="mb-1.5 flex items-baseline justify-between gap-2 text-sm">
                        <span className="flex min-w-0 items-center gap-1.5 truncate"><Target className="size-3.5 shrink-0 text-faint" />{g.title}</span>
                        <span className="num shrink-0 text-xs text-muted">{formatGoal(g, v)} / {formatGoal(g, g.target)}</span>
                      </div>
                      <Progress value={v / g.target} tone={v >= g.target ? 'good' : 'accent'} />
                    </li>
                  )
                })}
              </ul>
            </Card>
          )}
        </div>
      </div>
      <LeadSheet lead={open} onClose={() => setOpen(null)} />
    </div>
  )
}
