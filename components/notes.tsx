'use client'

import { useEffect, useRef, useState } from 'react'
import { formatDistanceToNow, parseISO } from 'date-fns'
import { toast } from 'sonner'
import { ArrowLeft, Pin, PinOff, Trash2 } from 'lucide-react'
import { Button, Field, Input, Segmented, Select, Textarea } from '@/components/ui'
import { useMutate, useRows } from '@/lib/db/hooks'
import type { Note, Scope } from '@/lib/db/types'
import { cn } from '@/lib/utils'

/** First line of the body when there's no title. */
export const noteTitle = (n: Pick<Note, 'title' | 'body'>) => n.title.trim() || n.body.trim().split('\n')[0]?.slice(0, 80) || 'Untitled'

export function noteSnippet(n: Pick<Note, 'title' | 'body'>) {
  const lines = n.body.trim().split('\n').filter(Boolean)
  return (n.title.trim() ? lines : lines.slice(1)).join(' ').slice(0, 140)
}

/** Full editor. Saves itself as you type. */
export function NoteEditor({ note, onBack, onDeleted }: { note: Note; onBack?: () => void; onDeleted?: () => void }) {
  const m = useMutate('notes')
  const { data: clients } = useRows('clients')
  const [title, setTitle] = useState(note.title)
  const [body, setBody] = useState(note.body)
  const [state, setState] = useState<'saved' | 'saving'>('saved')
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const latest = useRef({ title: note.title, body: note.body })

  const queue = (patch: { title?: string; body?: string }) => {
    latest.current = { ...latest.current, ...patch }
    setState('saving')
    clearTimeout(timer.current)
    timer.current = setTimeout(async () => {
      await m.update(note.id, latest.current)
      setState('saved')
    }, 600)
  }
  // Save anything pending if you switch note or leave the page.
  useEffect(() => () => {
    if (timer.current) { clearTimeout(timer.current); m.update(note.id, latest.current) }
  }, [note.id, m])

  return (
    <div className="flex h-full flex-col">
      <div className="flex flex-wrap items-center gap-2 border-b border-line px-4 py-2.5">
        {onBack && <Button variant="ghost" size="icon-sm" onClick={onBack} aria-label="Back to notes" className="lg:hidden"><ArrowLeft /></Button>}
        <Segmented size="sm" value={note.scope} onChange={(scope) => m.update(note.id, { scope })}
          options={[{ value: 'business', label: 'Business' }, { value: 'personal', label: 'Personal' }]} />
        {note.scope === 'business' && (
          <Select value={note.client_id ?? ''} onChange={(e) => m.update(note.id, { client_id: e.target.value || null })} className="w-40 [&_select]:h-8 [&_select]:text-xs" aria-label="Link to client">
            <option value="">No client</option>
            {clients.map((c) => <option key={c.id} value={c.id}>{c.company || c.name}</option>)}
          </Select>
        )}
        <span className="ml-auto text-[11px] text-faint">{state === 'saving' ? 'Saving…' : note.updated_at ? `Saved · ${formatDistanceToNow(parseISO(note.updated_at), { addSuffix: true })}` : 'Saved'}</span>
        <Button variant="ghost" size="icon-sm" aria-label={note.pinned ? 'Unpin' : 'Pin'} title={note.pinned ? 'Unpin' : 'Pin to top'} onClick={() => m.update(note.id, { pinned: !note.pinned })}>
          {note.pinned ? <PinOff /> : <Pin />}
        </Button>
        <Button variant="ghost" size="icon-sm" aria-label="Delete note" className="hover:text-bad"
          onClick={async () => { if (confirm('Delete this note?')) { clearTimeout(timer.current); timer.current = undefined; await m.remove(note.id); onDeleted?.() } }}>
          <Trash2 />
        </Button>
      </div>
      <div className="flex flex-1 flex-col overflow-y-auto px-5 py-4 md:px-8 md:py-6">
        <input value={title} onChange={(e) => { setTitle(e.target.value); queue({ title: e.target.value }) }} placeholder="Title"
          className="w-full bg-transparent text-2xl font-semibold tracking-tight placeholder:text-faint focus:outline-none" />
        <textarea value={body} onChange={(e) => { setBody(e.target.value); queue({ body: e.target.value }) }}
          placeholder="Start writing… ideas, meeting notes, SOPs, things to remember."
          className="mt-3 min-h-[50vh] w-full flex-1 resize-none bg-transparent text-[15px] leading-relaxed placeholder:text-faint focus:outline-none" />
      </div>
    </div>
  )
}

/** Small form for Quick add. */
export function NoteQuickForm({ onDone }: { onDone?: () => void }) {
  const m = useMutate('notes')
  const [scope, setScope] = useState<Scope>(() => (localStorage.getItem('ss:note-scope') as Scope) || 'business')
  const [title, setTitle] = useState('')
  const [body, setBody] = useState('')
  const save = async () => {
    if (!title.trim() && !body.trim()) return
    localStorage.setItem('ss:note-scope', scope)
    await m.insert({ scope, title: title.trim(), body, pinned: false, client_id: null })
    toast.success('Note saved')
    onDone?.()
  }
  return (
    <form className="flex flex-col gap-4" onSubmit={(e) => { e.preventDefault(); save() }}>
      <Segmented value={scope} onChange={setScope} options={[{ value: 'business', label: 'Business' }, { value: 'personal', label: 'Personal' }]} />
      <Field label="Title"><Input autoFocus value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Optional" /></Field>
      <Field label="Note"><Textarea value={body} onChange={(e) => setBody(e.target.value)} className="min-h-36"
        onKeyDown={(e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) save() }} /></Field>
      <div className="flex justify-end"><Button type="submit" variant="primary">Save note</Button></div>
    </form>
  )
}

export function NoteListItem({ n, active, onClick, clientName }: { n: Note; active?: boolean; onClick: () => void; clientName?: string }) {
  return (
    <button onClick={onClick} className={cn('w-full rounded-xl px-3 py-2.5 text-left transition-colors', active ? 'bg-surface-2' : 'hover:bg-surface-2/60')}>
      <div className="flex items-center gap-1.5">
        {n.pinned && <Pin className="size-3 shrink-0 text-accent" />}
        <p className="min-w-0 flex-1 truncate text-[13px] font-medium">{noteTitle(n)}</p>
        <span className={cn('size-1.5 shrink-0 rounded-full', n.scope === 'business' ? 'bg-[var(--series-1)]' : 'bg-[var(--series-3)]')} title={n.scope} />
      </div>
      <p className="mt-0.5 line-clamp-2 text-xs text-muted">{noteSnippet(n) || <span className="text-faint">No more text</span>}</p>
      <p className="mt-1 text-[11px] text-faint">
        {n.updated_at ? formatDistanceToNow(parseISO(n.updated_at), { addSuffix: true }) : ''}{clientName ? ` · ${clientName}` : ''}
      </p>
    </button>
  )
}
