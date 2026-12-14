'use client'

import { useMemo, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { format, parseISO } from 'date-fns'
import { ArrowLeft, ArrowRight, Check, CheckCircle2, Flame, Plus, Sunrise, Send, Wallet, KanbanSquare, ListChecks, PartyPopper, Upload } from 'lucide-react'
import { Button, Card, Dialog, Empty, Progress, Segmented, Textarea } from '@/components/ui'
import { TransactionForm } from '@/components/forms/transaction-form'
import { LeadForm, TaskForm } from '@/components/forms/crm-forms'
import { FollowUpRow, LeadSheet } from '@/components/crm/lead-sheet'
import { TaskRow } from '@/components/task-row'
import { useSession } from '@/components/shell/session'
import { OutreachLogger } from '@/components/outreach-logger'
import { HabitInput } from '@/components/habit-input'
import { useMutate, useRows } from '@/lib/db/hooks'
import type { Lead } from '@/lib/db/types'
import { addDaysIso, today } from '@/lib/dates'
import { checkinStreak, followUpsDue } from '@/lib/metrics'
import { money } from '@/lib/money'
import { cn } from '@/lib/utils'

type StepId = 'habits' | 'outreach' | 'money' | 'pipeline' | 'tasks' | 'done'

// ─── Step 3: money ──────────────────────────────────────────────────
function MoneyStep({ date }: { date: string }) {
  const { data: txs } = useRows('transactions', { filters: [{ col: 'date', op: 'eq', value: date }] })
  const { data: cats } = useRows('categories')
  return (
    <div className="flex flex-col gap-4">
      {txs.length > 0 && (
        <Card className="divide-y divide-line">
          {txs.map((t) => (
            <div key={t.id} className="flex items-center gap-3 px-4 py-2.5">
              <span className="size-2 rounded-full" style={{ background: cats.find((c) => c.id === t.category_id)?.color ?? 'var(--faint)' }} />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm">{t.description || t.counterparty || 'Untitled'}</p>
                <p className="text-xs text-muted capitalize">{t.scope} · {cats.find((c) => c.id === t.category_id)?.name ?? 'Uncategorised'}</p>
              </div>
              <span className={cn('num text-sm font-medium', t.amount > 0 && 'text-good')}>{money(t.amount, { sign: true })}</span>
            </div>
          ))}
        </Card>
      )}
      <Card className="p-4"><TransactionForm key={txs.length} defaultDate={date} compact /></Card>
      <Link href="/finance/import" className="flex items-center gap-2 text-xs text-muted hover:text-fg">
        <Upload className="size-3.5" />Bank import catches anything you miss. Upload your Starling statement weekly.
      </Link>
    </div>
  )
}

// ─── Page ───────────────────────────────────────────────────────────
export default function CheckInPage() {
  const s = useSession()
  const router = useRouter()
  const [date, setDate] = useState(today())
  const [step, setStep] = useState(0)
  const [lead, setLead] = useState<Lead | null>(null)
  const [newLead, setNewLead] = useState(false)
  const [newTask, setNewTask] = useState(false)
  const [noteDraft, setNote] = useState<string | null>(null)

  const { data: habits } = useRows('habits', { filters: [{ col: 'active', op: 'eq', value: true }], order: [{ col: 'sort' }] })
  const { data: leads } = useRows('leads')
  const { data: tasks } = useRows('tasks')
  const { data: clients } = useRows('clients')
  const { data: checkins } = useRows('checkins')
  const checkinM = useMutate('checkins')

  const steps = useMemo(() => {
    const all: { id: StepId; title: string; sub: string; icon: React.ComponentType<{ className?: string }> }[] = [
      { id: 'habits', title: 'Morning', sub: 'How did today start?', icon: Sunrise },
      { id: 'outreach', title: 'Outreach', sub: 'Tap in today’s numbers.', icon: Send },
      { id: 'money', title: 'Money', sub: 'Anything in or out today?', icon: Wallet },
      { id: 'pipeline', title: 'Follow-ups', sub: 'Who needs a nudge?', icon: KanbanSquare },
      { id: 'tasks', title: 'Tasks', sub: 'Tick off what’s done. Plan tomorrow.', icon: ListChecks },
      { id: 'done', title: 'Wrap up', sub: 'Done for the day.', icon: PartyPopper },
    ]
    return all.filter((x) => (x.id !== 'money' || s.isOwner) && (x.id !== 'habits' || habits.length > 0))
  }, [s.isOwner, habits.length])

  const cur = steps[Math.min(step, steps.length - 1)]
  const due = followUpsDue(leads, date)
  const openTasks = tasks.filter((t) => (!t.done && t.due_date && t.due_date <= date) || (t.done && t.done_at?.startsWith(date)))
  const tomorrow = tasks.filter((t) => !t.done && t.due_date === addDaysIso(date, 1))
  const existing = checkins.find((c) => c.date === date)
  const streak = checkinStreak(checkins)
  const note = noteDraft ?? existing?.note ?? ''


  const finish = async () => {
    await checkinM.upsert({ date, completed_at: new Date().toISOString(), note: note.trim() || null }, 'user_id,date')
    router.push('/')
  }

  return (
    <div className="mx-auto max-w-2xl">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Daily check-in</h1>
          <p className="mt-1 flex items-center gap-1.5 text-sm text-muted">
            {format(parseISO(date), 'EEEE d MMMM')}
            {streak > 0 && <span className="flex items-center gap-1 text-fg"><Flame className="size-3.5 text-warn" />{streak}</span>}
          </p>
        </div>
        <Segmented size="sm" value={date === today() ? 'today' : 'yesterday'} onChange={(v) => setDate(v === 'today' ? today() : addDaysIso(today(), -1))}
          options={[{ value: 'yesterday', label: 'Yesterday' }, { value: 'today', label: 'Today' }]} />
      </div>

      {/* Step pills */}
      <div className="mb-6 flex gap-1.5">
        {steps.map((x, i) => (
          <button key={x.id} onClick={() => setStep(i)} aria-label={x.title} className="group flex-1">
            <div className={cn('h-1.5 rounded-full transition-colors', i < step ? 'bg-accent' : i === step ? 'bg-accent/60' : 'bg-surface-3 group-hover:bg-line-strong')} />
            <span className={cn('mt-1.5 hidden text-[11px] sm:block', i === step ? 'text-fg' : 'text-faint')}>{x.title}</span>
          </button>
        ))}
      </div>

      <div key={cur.id} className="animate-up">
        <div className="mb-5 flex items-center gap-3">
          <div className="flex size-10 items-center justify-center rounded-xl bg-accent-soft text-accent"><cur.icon className="size-5" /></div>
          <div>
            <h2 className="text-lg font-semibold tracking-tight">{cur.title}</h2>
            <p className="text-sm text-muted">{cur.sub}</p>
          </div>
        </div>

        {cur.id === 'habits' && <div className="flex flex-col gap-2">{habits.map((h) => <HabitInput key={h.id} habit={h} date={date} />)}</div>}
        {cur.id === 'outreach' && <OutreachLogger date={date} />}
        {cur.id === 'money' && <MoneyStep date={date} />}

        {cur.id === 'pipeline' && (
          <div className="flex flex-col gap-4">
            <Card className="px-4">
              {due.length ? <div className="divide-y divide-line">{due.map((l) => <FollowUpRow key={l.id} lead={l} onOpen={setLead} />)}</div>
                : <Empty icon={CheckCircle2} title="No follow-ups due" className="py-8">Nobody’s waiting on you.</Empty>}
            </Card>
            <Button variant="secondary" onClick={() => setNewLead(true)}><Plus />New lead from today’s replies</Button>
          </div>
        )}

        {cur.id === 'tasks' && (
          <div className="flex flex-col gap-4">
            <Card className="px-4 py-1">
              {openTasks.length ? openTasks.map((t) => <TaskRow key={t.id} task={t} clients={clients} />)
                : <Empty icon={CheckCircle2} title="Nothing due" className="py-6" />}
            </Card>
            <div>
              <div className="mb-2 flex items-center justify-between">
                <p className="text-sm font-medium">Tomorrow</p>
                <Button size="sm" variant="ghost" onClick={() => setNewTask(true)}><Plus />Add</Button>
              </div>
              <Card className="px-4 py-1">
                {tomorrow.length ? tomorrow.map((t) => <TaskRow key={t.id} task={t} clients={clients} />)
                  : <p className="py-4 text-center text-sm text-faint">Pick your top 3 for tomorrow.</p>}
              </Card>
            </div>
          </div>
        )}

        {cur.id === 'done' && (
          <div className="flex flex-col gap-4">
            <Card className="p-5 text-center">
              <div className="mx-auto mb-3 flex size-14 items-center justify-center rounded-2xl bg-warn-soft text-warn"><Flame className="size-7" /></div>
              <p className="text-lg font-semibold">{existing ? 'Checked in' : `That’ll be ${streak + 1} day${streak + 1 === 1 ? '' : 's'} in a row`}</p>
              <p className="mt-1 text-sm text-muted">Small inputs, every day. That’s how it compounds.</p>
              <Progress value={1} tone="good" className="mt-4" />
            </Card>
            <Textarea value={note} onChange={(e) => setNote(e.target.value)} placeholder="Win of the day, or a note to future you (optional)" />
          </div>
        )}
      </div>

      <div className="sticky bottom-20 z-10 mt-8 flex items-center justify-between gap-3 rounded-2xl border border-line bg-surface/90 p-2 shadow-pop backdrop-blur-xl lg:bottom-4">
        <Button variant="ghost" onClick={() => setStep(Math.max(0, step - 1))} disabled={step === 0}><ArrowLeft />Back</Button>
        <span className="num text-xs text-faint">{step + 1} / {steps.length}</span>
        {cur.id === 'done'
          ? <Button variant="primary" onClick={finish}><Check />{existing ? 'Save' : 'Complete check-in'}</Button>
          : <Button variant="primary" onClick={() => setStep(step + 1)}>Next<ArrowRight /></Button>}
      </div>

      <LeadSheet lead={lead} onClose={() => setLead(null)} />
      <Dialog open={newLead} onOpenChange={setNewLead} title="New lead"><LeadForm onDone={() => setNewLead(false)} /></Dialog>
      <Dialog open={newTask} onOpenChange={setNewTask} title="Task for tomorrow">
        <TaskForm defaultDue={addDaysIso(date, 1)} onDone={() => setNewTask(false)} />
      </Dialog>
    </div>
  )
}
