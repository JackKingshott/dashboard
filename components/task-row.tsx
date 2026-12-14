'use client'

import { useState } from 'react'
import Link from 'next/link'
import { Flag } from 'lucide-react'
import { Checkbox, Dialog } from '@/components/ui'
import { TaskForm } from '@/components/forms/crm-forms'
import { useMutate } from '@/lib/db/hooks'
import type { Client, Task } from '@/lib/db/types'
import { nice, today } from '@/lib/dates'
import { cn } from '@/lib/utils'

export function TaskRow({ task, clients = [], showClient = true }: { task: Task; clients?: Client[]; showClient?: boolean }) {
  const m = useMutate('tasks')
  const [edit, setEdit] = useState(false)
  const client = clients.find((c) => c.id === task.client_id)
  const overdue = !task.done && task.due_date && task.due_date < today()
  return (
    <>
      <div className="group flex items-center gap-3 py-2">
        <Checkbox checked={task.done} label={task.title}
          onChange={(v) => m.update(task.id, { done: v, done_at: v ? new Date().toISOString() : null })} />
        <button onClick={() => setEdit(true)} className="min-w-0 flex-1 text-left">
          <p className={cn('truncate text-sm', task.done && 'text-faint line-through')}>{task.title}</p>
          {(task.due_date || (showClient && client)) && (
            <p className="flex items-center gap-1.5 text-xs text-muted">
              {task.due_date && <span className={cn(overdue && 'text-bad')}>{nice(task.due_date)}</span>}
              {task.due_date && showClient && client && <span className="text-faint">·</span>}
              {showClient && client && <Link href={`/clients/${client.id}`} onClick={(e) => e.stopPropagation()} className="hover:text-fg">{client.company || client.name}</Link>}
            </p>
          )}
        </button>
        {task.priority === 'high' && !task.done && <Flag className="size-3.5 shrink-0 text-warn" aria-label="High priority" />}
      </div>
      <Dialog open={edit} onOpenChange={setEdit} title="Edit task">
        <TaskForm initial={task} onDone={() => setEdit(false)} />
        <button className="mt-4 text-xs text-bad hover:underline" onClick={async () => { await m.remove(task.id); setEdit(false) }}>Delete task</button>
      </Dialog>
    </>
  )
}
