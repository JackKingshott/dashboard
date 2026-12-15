'use client'

import { SubNav, PLANNER } from '@/components/sub-nav'
import { useState } from 'react'
import { CheckSquare, Plus } from 'lucide-react'
import { Button, Card, Dialog, Empty, Input, PageHeader, Select } from '@/components/ui'
import { TaskForm } from '@/components/forms/crm-forms'
import { TaskRow } from '@/components/task-row'
import { useMutate, useRows } from '@/lib/db/hooks'
import type { Task } from '@/lib/db/types'
import { addDaysIso, today } from '@/lib/dates'

export default function TasksPage() {
  const { data: tasks } = useRows('tasks', { order: [{ col: 'due_date' }, { col: 'created_at' }] })
  const { data: clients } = useRows('clients')
  const m = useMutate('tasks')
  const [adding, setAdding] = useState(false)
  const [title, setTitle] = useState('')
  const [client, setClient] = useState('')
  const t = today(), week = addDaysIso(t, 7)

  const filtered = tasks.filter((x) => !client || x.client_id === client)
  const open = filtered.filter((x) => !x.done)
  const groups: { title: string; items: Task[]; tone?: string }[] = [
    { title: 'Overdue', items: open.filter((x) => x.due_date && x.due_date < t), tone: 'text-bad' },
    { title: 'Today', items: open.filter((x) => x.due_date === t) },
    { title: 'Next 7 days', items: open.filter((x) => x.due_date && x.due_date > t && x.due_date <= week) },
    { title: 'Later', items: open.filter((x) => x.due_date && x.due_date > week) },
    { title: 'Someday', items: open.filter((x) => !x.due_date) },
    { title: 'Done recently', items: filtered.filter((x) => x.done && (x.done_at ?? '') >= addDaysIso(t, -7)).sort((a, b) => ((a.done_at ?? '') < (b.done_at ?? '') ? 1 : -1)) },
  ]

  const quickAdd = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!title.trim()) return
    await m.insert({ title: title.trim(), due_date: t, client_id: client || null, priority: 'normal', done: false, done_at: null, notes: null, lead_id: null })
    setTitle('')
  }

  return (
    <div className="mx-auto max-w-3xl">
      <SubNav items={PLANNER} />
      <PageHeader title="Tasks" sub="To-dos and client deliverables in one list."
        actions={<>
          <Select value={client} onChange={(e) => setClient(e.target.value)} className="w-44">
            <option value="">All clients</option>
            {clients.filter((c) => c.status !== 'churned').map((c) => <option key={c.id} value={c.id}>{c.company || c.name}</option>)}
          </Select>
          <Button variant="primary" onClick={() => setAdding(true)}><Plus />New task</Button>
        </>} />

      <form onSubmit={quickAdd} className="mb-6">
        <div className="relative">
          <Plus className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-faint" />
          <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Add a task for today and press Enter" className="h-11 pl-9 text-[15px]" />
        </div>
      </form>

      {open.length === 0 && groups[5].items.length === 0 ? (
        <Card><Empty icon={CheckSquare} title="All clear" className="py-14">Nothing on your plate. Enjoy it.</Empty></Card>
      ) : (
        <div className="flex flex-col gap-6">
          {groups.filter((g) => g.items.length).map((g) => (
            <section key={g.title}>
              <h2 className={`mb-1 flex items-center gap-2 text-xs font-semibold tracking-wide uppercase ${g.tone ?? 'text-muted'}`}>
                {g.title}<span className="num font-normal text-faint">{g.items.length}</span>
              </h2>
              <Card className="px-4 py-1">{g.items.map((x) => <TaskRow key={x.id} task={x} clients={clients} />)}</Card>
            </section>
          ))}
        </div>
      )}
      <Dialog open={adding} onOpenChange={setAdding} title="New task"><TaskForm clientId={client || undefined} onDone={() => setAdding(false)} /></Dialog>
    </div>
  )
}
