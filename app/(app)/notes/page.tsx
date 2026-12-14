'use client'

import { useMemo, useState } from 'react'
import { NotebookPen, Plus, Search } from 'lucide-react'
import { Button, Card, Empty, Input, Segmented } from '@/components/ui'
import { NoteEditor, NoteListItem } from '@/components/notes'
import { useMutate, useRows } from '@/lib/db/hooks'
import type { Scope } from '@/lib/db/types'
import { cn } from '@/lib/utils'

export default function NotesPage() {
  const { data: notes, loading } = useRows('notes', { order: [{ col: 'updated_at', asc: false }] })
  const { data: clients } = useRows('clients')
  const m = useMutate('notes')
  const [filter, setFilter] = useState<'all' | Scope>('all')
  const [q, setQ] = useState('')
  // /notes#<id> opens that note (used by pinned notes on Home)
  const [selected, setSelected] = useState<string | null>(() => window.location.hash.slice(1) || null)
  const [mobileOpen, setMobileOpen] = useState(() => !!window.location.hash.slice(1))

  const list = useMemo(() => {
    const term = q.trim().toLowerCase()
    return notes
      .filter((n) => (filter === 'all' || n.scope === filter) && (!term || `${n.title} ${n.body}`.toLowerCase().includes(term)))
      .sort((a, b) => Number(b.pinned) - Number(a.pinned) || ((a.updated_at ?? '') < (b.updated_at ?? '') ? 1 : -1))
  }, [notes, filter, q])

  // Default to the newest note on wide screens.
  const current = list.find((n) => n.id === selected) ?? list[0] ?? null

  const create = async () => {
    const [n] = await m.insert({ scope: filter === 'personal' ? 'personal' : 'business', title: '', body: '', pinned: false, client_id: null })
    setSelected(n.id)
    setMobileOpen(true)
  }

  const counts = { all: notes.length, business: notes.filter((n) => n.scope === 'business').length, personal: notes.filter((n) => n.scope === 'personal').length }

  return (
    <div className="-mx-4 -my-5 md:-mx-8 md:-my-7">
      <div className="grid h-[calc(100dvh-7.5rem)] lg:h-[calc(100dvh-2.25rem)] md:grid-cols-[280px_1fr] lg:grid-cols-[320px_1fr]">
        {/* List */}
        <aside className={cn('flex min-h-0 flex-col border-line md:border-r', mobileOpen && current && 'hidden md:flex')}>
          <div className="flex flex-col gap-3 border-b border-line p-4">
            <div className="flex items-center justify-between">
              <h1 className="text-xl font-semibold tracking-tight">Notes</h1>
              <Button size="sm" variant="primary" onClick={create}><Plus />New</Button>
            </div>
            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-faint" />
              <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search notes" className="h-8 pl-8 text-[13px]" />
            </div>
            <Segmented size="sm" value={filter} onChange={setFilter} className="flex"
              options={[{ value: 'all', label: `All ${counts.all}` }, { value: 'business', label: `Business ${counts.business}` }, { value: 'personal', label: `Personal ${counts.personal}` }]} />
          </div>
          <div className="flex-1 overflow-y-auto p-2">
            {list.map((n) => (
              <NoteListItem key={n.id} n={n} active={current?.id === n.id}
                clientName={clients.find((c) => c.id === n.client_id)?.company ?? clients.find((c) => c.id === n.client_id)?.name}
                onClick={() => { setSelected(n.id); setMobileOpen(true) }} />
            ))}
            {!loading && !list.length && (
              <Empty icon={NotebookPen} title={q ? 'No matches' : 'No notes yet'} className="py-12"
                action={!q && <Button size="sm" onClick={create}><Plus />Write one</Button>}>
                {!q && 'Ideas, call notes, SOPs, things to remember. Press N anywhere to jot one down.'}
              </Empty>
            )}
          </div>
        </aside>

        {/* Editor */}
        <section className={cn('min-h-0', !mobileOpen && 'hidden md:block')}>
          {current ? (
            <NoteEditor key={current.id} note={current} onBack={() => setMobileOpen(false)} onDeleted={() => { setSelected(null); setMobileOpen(false) }} />
          ) : (
            <Card className="m-6 hidden md:block"><Empty icon={NotebookPen} title="Pick a note, or start a new one" className="py-20" /></Card>
          )}
        </section>
      </div>
    </div>
  )
}
