'use client'

import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useTheme } from 'next-themes'
import { toast } from 'sonner'
import { Archive, CalendarDays, Check, Database, Download, Landmark, Plus, Repeat, RotateCcw, Trash2, Users, X } from 'lucide-react'
import { Badge, Button, Card, CardHeader, Field, Input, PageHeader, Segmented, Select, Checkbox } from '@/components/ui'
import { useSession } from '@/components/shell/session'
import { useMenuExtras, type MenuExtra } from '@/components/shell/app-shell'
import { getDb } from '@/lib/db/adapter'
import { useMutate, useRows } from '@/lib/db/hooks'
import { TABLES, type Category, type Scope, type Table } from '@/lib/db/types'
import { createClient } from '@/lib/supabase/client'
import { useCalendarEvents } from '@/lib/calendar-client'
import { channelKind, channelMode, useCalendarUrl, useChannels } from '@/lib/settings'
import type { Channel, ChannelKind } from '@/lib/finance/defaults'
import { cn } from '@/lib/utils'
import { WEEKDAYS } from '@/lib/routines'

const SWATCHES = ['#34d399', '#4ade80', '#2dd4bf', '#38bdf8', '#60a5fa', '#818cf8', '#a78bfa', '#c084fc', '#e879f9', '#f472b6', '#f87171', '#fb923c', '#fbbf24', '#94a3b8', '#64748b']

function Section({ id, title, sub, icon: Icon, children }: { id?: string; title: string; sub?: string; icon?: React.ComponentType<{ className?: string }>; children: React.ReactNode }) {
  return (
    <section id={id} className="scroll-mt-20">
      <Card>
        <CardHeader title={<span className="flex items-center gap-2">{Icon && <Icon className="size-4 text-muted" />}{title}</span>} sub={sub} />
        <div className="px-5 pb-5">{children}</div>
      </Card>
    </section>
  )
}

function Profile() {
  const s = useSession()
  const { resolvedTheme, setTheme } = useTheme()
  const [name, setName] = useState(s.name)
  const save = async () => {
    if (s.mode === 'demo') localStorage.setItem('ss:demo:name', name)
    else await createClient().from('profiles').update({ name }).eq('id', s.userId)
    toast.success('Saved. Refresh to see it everywhere.')
  }
  return (
    <Section title="You">
      <div className="flex flex-wrap items-end gap-3">
        <Field label="First name" className="w-56"><Input value={name} onChange={(e) => setName(e.target.value)} /></Field>
        <Button onClick={save}>Save</Button>
        <div className="ml-auto">
          <span className="mb-1.5 block text-xs font-medium text-muted">Theme</span>
          <Segmented value={resolvedTheme === 'light' ? 'light' : 'dark'} onChange={setTheme} options={[{ value: 'dark', label: 'Dark' }, { value: 'light', label: 'Light' }]} />
        </div>
      </div>
      {s.email && <p className="mt-3 text-xs text-faint">Signed in as {s.email}</p>}
    </Section>
  )
}

function Menu() {
  const s = useSession()
  const [extras, setExtras] = useMenuExtras()
  const rows: { key: MenuExtra; label: string; sub: string; owner?: boolean }[] = [
    { key: 'sales', label: 'Sales', sub: 'Pipeline board and per-channel outreach stats' },
    { key: 'money', label: 'Money', sub: 'Transactions, bank import, budgets, tax, net worth', owner: true },
  ]
  return (
    <Section id="menu" title="Menu" sub="Keep the menu short. Switch on extra sections if you start using them weekly.">
      <div className="flex flex-col divide-y divide-line">
        {rows.filter((r) => !r.owner || s.isOwner).map((r) => (
          <label key={r.key} className="flex cursor-pointer items-center gap-3 py-3">
            <div className="flex-1"><p className="text-sm font-medium">{r.label}</p><p className="text-xs text-muted">{r.sub}</p></div>
            <Checkbox checked={!!extras[r.key]} onChange={(v) => setExtras({ ...extras, [r.key]: v })} label={`Show ${r.label}`} />
          </label>
        ))}
      </div>
    </Section>
  )
}

function Channels() {
  const [channels, setChannels] = useChannels()
  const [draft, setDraft] = useState<Channel[] | null>(null)
  const list = draft ?? channels
  const edit = (i: number, patch: Partial<Channel>) => setDraft(list.map((c, j) => (j === i ? { ...c, ...patch } : c)))
  return (
    <Section id="outreach" title="Outreach channels" sub="Cold email is counted (a record starts when someone replies). Every other channel logs each message as a record, with a nudge if there’s no reply after the set days. Up to 3 keeps charts readable.">
      <div className="mb-1 hidden grid-cols-[1fr_8rem_5rem_5rem_2.25rem] gap-2 text-[11px] text-faint sm:grid">
        <span>Name</span><span>Type</span><span>Daily target</span><span>Nudge after</span><span />
      </div>
      <div className="flex flex-col gap-2">
        {list.map((c, i) => (
          <div key={c.id} className="grid grid-cols-[1fr_8rem] gap-2 sm:grid-cols-[1fr_8rem_5rem_5rem_2.25rem]">
            <Input value={c.label} onChange={(e) => edit(i, { label: e.target.value })} />
            <Select value={channelKind(c)} onChange={(e) => edit(i, { kind: e.target.value as ChannelKind })} aria-label="Channel type">
              <option value="email">Cold email</option><option value="upwork">Upwork</option><option value="linkedin">LinkedIn</option><option value="other">Other</option>
            </Select>
            <Input inputMode="numeric" value={c.target || ''} placeholder="Target" onChange={(e) => edit(i, { target: parseInt(e.target.value.replace(/\D/g, '')) || 0 })} aria-label="Daily target" />
            <Input inputMode="numeric" value={channelMode(c) === 'counter' ? '' : c.followUpDays ?? 3} disabled={channelMode(c) === 'counter'} placeholder="–"
              onChange={(e) => edit(i, { followUpDays: parseInt(e.target.value.replace(/\D/g, '')) || 0 })} aria-label="Nudge after days" />
            <Button variant="ghost" size="icon" aria-label="Remove" onClick={() => setDraft(list.filter((_, j) => j !== i))} disabled={list.length <= 1}><X /></Button>
          </div>
        ))}
      </div>
      <div className="mt-3 flex gap-2">
        {list.length < 4 && <Button size="sm" variant="ghost" onClick={() => setDraft([...list, { id: `ch-${Date.now().toString(36)}`, label: 'New channel', target: 0, kind: 'other', followUpDays: 3 }])}><Plus />Add channel</Button>}
        {draft && <Button size="sm" variant="primary" className="ml-auto" onClick={async () => { await setChannels(draft); setDraft(null); toast.success('Channels saved') }}><Check />Save</Button>}
      </div>
    </Section>
  )
}

function Routines() {
  const { data: routines } = useRows('routines', { order: [{ col: 'sort' }] })
  const m = useMutate('routines')
  const [f, setF] = useState({ title: '', weekday: '5', link: '' })
  const add = async () => {
    if (!f.title.trim()) return
    await m.insert({ title: f.title.trim(), weekday: parseInt(f.weekday), link: f.link.trim() || null, notes: null, active: true, sort: routines.length })
    setF({ title: '', weekday: f.weekday, link: '' })
  }
  return (
    <Section id="routines" title="Weekly routines" icon={Repeat} sub="Jobs you do on the same day every week. They show on Home that day and stay there until ticked off.">
      <div className="flex flex-col gap-2">
        {routines.map((r) => (
          <div key={r.id} className={cn('grid grid-cols-[1fr_8rem_2.25rem] gap-2 sm:grid-cols-[1fr_8rem_12rem_2.25rem_2.25rem]', !r.active && 'opacity-50')}>
            <Input defaultValue={r.title} onBlur={(e) => e.target.value.trim() && e.target.value !== r.title && m.update(r.id, { title: e.target.value.trim() })} aria-label="Routine" />
            <Select value={String(r.weekday)} onChange={(e) => m.update(r.id, { weekday: parseInt(e.target.value) })} aria-label="Day">
              {WEEKDAYS.map((d, i) => <option key={d} value={i}>{d}</option>)}
            </Select>
            <Input defaultValue={r.link ?? ''} placeholder="Link (optional)" className="hidden sm:block" aria-label="Link"
              onBlur={(e) => (e.target.value.trim() || null) !== r.link && m.update(r.id, { link: e.target.value.trim() || null })} />
            <Button variant="ghost" size="icon" className="hidden sm:flex" title={r.active ? 'Pause' : 'Resume'} onClick={() => m.update(r.id, { active: !r.active })}>{r.active ? <Archive /> : <RotateCcw />}</Button>
            <Button variant="ghost" size="icon" aria-label="Delete routine" onClick={() => { if (confirm(`Delete “${r.title}”?`)) m.remove(r.id) }}><Trash2 /></Button>
          </div>
        ))}
        {!routines.length && <p className="text-sm text-faint">No routines yet.</p>}
      </div>
      <form className="mt-4 flex flex-wrap gap-2 border-t border-line pt-4" onSubmit={(e) => { e.preventDefault(); add() }}>
        <Input value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} placeholder="e.g. Send client reports" className="min-w-48 flex-1" />
        <Select value={f.weekday} onChange={(e) => setF({ ...f, weekday: e.target.value })} className="w-36">
          {WEEKDAYS.map((d, i) => <option key={d} value={i}>{d}</option>)}
        </Select>
        <Button type="submit"><Plus />Add routine</Button>
      </form>
    </Section>
  )
}

function Categories() {
  const [scope, setScope] = useState<Scope>('business')
  const { data } = useRows('categories', { order: [{ col: 'sort' }] })
  const m = useMutate('categories')
  const [name, setName] = useState('')
  const [kind, setKind] = useState<Category['kind']>('expense')
  const [picking, setPicking] = useState<string | null>(null)
  const cats = data.filter((c) => c.scope === scope)
  const add = async () => {
    if (!name.trim()) return
    await m.insert({ scope, name: name.trim(), kind, color: SWATCHES[cats.length % SWATCHES.length], budget_monthly: null, sort: cats.length, archived: false })
    setName('')
  }
  return (
    <Section id="categories" title="Categories" sub="Transfers (e.g. paying yourself, moving to savings, HMRC payments) are left out of profit and spending.">
      <Segmented value={scope} onChange={setScope} className="mb-4" options={[{ value: 'business', label: 'Business' }, { value: 'personal', label: 'Personal' }]} />
      <div className="grid gap-x-6 md:grid-cols-2">
        {(['income', 'expense', 'transfer'] as const).map((k) => (
          <div key={k} className={k === 'expense' ? 'md:row-span-2' : ''}>
            <p className="mt-2 mb-1 text-xs font-semibold tracking-wide text-muted uppercase">{k === 'transfer' ? 'Transfers' : k === 'income' ? 'Money in' : 'Money out'}</p>
            {cats.filter((c) => c.kind === k).map((c) => (
              <div key={c.id} className={cn('group relative flex items-center gap-2 py-1', c.archived && 'opacity-40')}>
                <button className="size-4 shrink-0 rounded-full ring-2 ring-transparent hover:ring-line-strong" style={{ background: c.color ?? 'var(--faint)' }} onClick={() => setPicking(picking === c.id ? null : c.id)} aria-label="Colour" />
                <input defaultValue={c.name} onBlur={(e) => e.target.value.trim() && e.target.value !== c.name && m.update(c.id, { name: e.target.value.trim() })}
                  className="h-8 min-w-0 flex-1 rounded-md bg-transparent px-1.5 text-sm hover:bg-surface-2 focus:bg-surface-2 focus:outline-none" />
                <Button variant="ghost" size="icon-sm" title={c.archived ? 'Restore' : 'Archive (keeps history)'} onClick={() => m.update(c.id, { archived: !c.archived })}>
                  {c.archived ? <RotateCcw /> : <Archive />}
                </Button>
                {picking === c.id && (
                  <div className="absolute top-8 left-0 z-10 flex w-56 flex-wrap gap-1.5 rounded-xl border border-line bg-surface p-2 shadow-pop">
                    {SWATCHES.map((s) => <button key={s} className="size-6 rounded-full" style={{ background: s }} onClick={() => { m.update(c.id, { color: s }); setPicking(null) }} aria-label={s} />)}
                  </div>
                )}
              </div>
            ))}
          </div>
        ))}
      </div>
      <form className="mt-4 flex gap-2 border-t border-line pt-4" onSubmit={(e) => { e.preventDefault(); add() }}>
        <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="New category" className="flex-1" />
        <Select value={kind} onChange={(e) => setKind(e.target.value as Category['kind'])} className="w-36">
          <option value="expense">Money out</option><option value="income">Money in</option><option value="transfer">Transfer</option>
        </Select>
        <Button type="submit"><Plus />Add</Button>
      </form>
    </Section>
  )
}

function Rules() {
  const { data: rules } = useRows('category_rules', { order: [{ col: 'match' }] })
  const { data: cats } = useRows('categories')
  const { data: clients } = useRows('clients')
  const m = useMutate('category_rules')
  const [f, setF] = useState({ scope: 'personal' as Scope, match: '', category_id: '' })
  return (
    <Section id="rules" title="Auto-categorise rules" sub="When a bank line contains this text, it gets this category. Created for you when you tap “Yes, always” while reviewing.">
      {rules.length ? (
        <ul className="mb-4 divide-y divide-line rounded-xl border border-line">
          {rules.map((r) => (
            <li key={r.id} className="flex items-center gap-3 px-3 py-2 text-sm">
              <Badge className="capitalize">{r.scope}</Badge>
              <span className="min-w-0 flex-1 truncate">“{r.match}” → <b>{cats.find((c) => c.id === r.category_id)?.name ?? clients.find((c) => c.id === r.client_id)?.name ?? 'n/a'}</b></span>
              <Button variant="ghost" size="icon-sm" aria-label="Delete rule" onClick={() => m.remove(r.id)}><Trash2 /></Button>
            </li>
          ))}
        </ul>
      ) : <p className="mb-4 text-sm text-faint">No rules yet.</p>}
      <form className="flex flex-wrap gap-2" onSubmit={async (e) => {
        e.preventDefault()
        if (!f.match.trim() || !f.category_id) return
        await m.insert({ scope: f.scope, match: f.match.trim(), category_id: f.category_id, client_id: null })
        setF({ ...f, match: '' })
      }}>
        <Select value={f.scope} onChange={(e) => setF({ ...f, scope: e.target.value as Scope, category_id: '' })} className="w-32">
          <option value="personal">Personal</option><option value="business">Business</option>
        </Select>
        <Input value={f.match} onChange={(e) => setF({ ...f, match: e.target.value })} placeholder="e.g. TESCO" className="w-40 flex-1" />
        <Select value={f.category_id} onChange={(e) => setF({ ...f, category_id: e.target.value })} className="w-48">
          <option value="">Category…</option>
          {cats.filter((c) => c.scope === f.scope && !c.archived).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </Select>
        <Button type="submit"><Plus />Add rule</Button>
      </form>
    </Section>
  )
}

function Integrations() {
  const [url, setUrl] = useCalendarUrl()
  const [draft, setDraft] = useState<string | null>(null)
  const cal = useCalendarEvents()
  const starling = useQuery({ queryKey: ['starling-status'], queryFn: async () => (await fetch('/api/starling')).json() as Promise<{ business: boolean; personal: boolean }>, staleTime: Infinity })
  return (
    <>
      <Section id="calendar" title="Google Calendar" icon={CalendarDays} sub="Read-only. Shows your upcoming calls on Today and Meetings.">
        <ol className="mb-4 list-decimal space-y-1 pl-4 text-sm text-muted">
          <li>Open Google Calendar on a computer → ⚙️ Settings → click your calendar under “Settings for my calendars”.</li>
          <li>Scroll to <b className="text-fg">Integrate calendar</b> and copy the <b className="text-fg">Secret address in iCal format</b>.</li>
          <li>Paste it below. Keep it private: anyone with it can see your calendar.</li>
        </ol>
        <div className="flex gap-2">
          <Input type="password" value={draft ?? url} onChange={(e) => setDraft(e.target.value)} placeholder="https://calendar.google.com/calendar/ical/…/basic.ics" className="flex-1" />
          <Button variant="primary" onClick={async () => { await setUrl((draft ?? url).trim()); setDraft(null); toast.success('Calendar saved') }} disabled={draft == null}>Save</Button>
        </div>
        {url && <p className="mt-2 text-xs text-muted">{cal.isLoading ? 'Checking…' : cal.error ? <span className="text-bad">{(cal.error as Error).message}</span> : <span className="text-good">Connected · {cal.data?.length ?? 0} events in the next 2 weeks</span>}</p>}
      </Section>
      <Section id="starling" title="Starling Bank" icon={Landmark} sub="Read-only sync of transactions. Tokens are stored as server settings, never in the browser.">
        <div className="flex flex-wrap gap-2">
          {(['business', 'personal'] as const).map((k) => (
            <Badge key={k} tone={starling.data?.[k] ? 'good' : 'neutral'} className="h-7 px-2.5 text-xs capitalize">{k}: {starling.data?.[k] ? 'connected' : 'not set up'}</Badge>
          ))}
        </div>
        <p className="mt-3 text-sm text-muted">To connect, add <code className="rounded bg-surface-2 px-1 text-xs">STARLING_BUSINESS_TOKEN</code> and/or <code className="rounded bg-surface-2 px-1 text-xs">STARLING_PERSONAL_TOKEN</code> in Vercel. Step-by-step in <b className="text-fg">SETUP.md → Step 6</b>.</p>
      </Section>
    </>
  )
}

function Team() {
  const s = useSession()
  return (
    <Section id="team" title="Team" icon={Users} sub="Give a VA or team member access to the CRM, outreach, tasks and meetings.">
      <ul className="space-y-1.5 text-sm text-muted">
        <li>• Team members <b className="text-fg">never</b> see Finance, your goals, habits, daily streak or settings. The database enforces this, not just the screens.</li>
        <li>• To add someone: Supabase dashboard → <b className="text-fg">Authentication → Users → Invite user</b>. They set a password and sign in here.</li>
        <li>• To remove someone: delete them in the same place.</li>
      </ul>
      {s.mode === 'demo' && <p className="mt-3 text-xs text-faint">Available once you’ve connected your database.</p>}
    </Section>
  )
}

function Data() {
  const s = useSession()
  const [busy, setBusy] = useState(false)
  const exportAll = async () => {
    setBusy(true)
    try {
      const db = getDb()
      const out: Partial<Record<Table, unknown[]>> = {}
      for (const t of TABLES) out[t] = await db.list(t)
      const a = document.createElement('a')
      a.href = URL.createObjectURL(new Blob([JSON.stringify({ app: 'scale-storm', version: 1, exported_at: new Date().toISOString(), data: out }, null, 1)], { type: 'application/json' }))
      a.download = `scale-storm-backup-${new Date().toISOString().slice(0, 10)}.json`
      a.click()
    } finally { setBusy(false) }
  }
  return (
    <Section id="data" title="Your data" icon={Database} sub="Download everything as one file, any time. Do it monthly and keep it somewhere safe.">
      <div className="flex flex-wrap gap-2">
        <Button onClick={exportAll} disabled={busy}><Download />Download full backup</Button>
        {s.mode === 'demo' && (
          <Button variant="danger" onClick={() => {
            if (!confirm('Clear all demo data and start again with fresh sample data?')) return
            Object.keys(localStorage).filter((k) => k.startsWith('ss:demo')).forEach((k) => localStorage.removeItem(k))
            location.href = '/'
          }}><RotateCcw />Reset demo data</Button>
        )}
        {s.mode === 'demo' && (
          <Button variant="ghost" onClick={() => {
            if (!confirm('Remove the sample data and start with an empty workspace?')) return
            Object.keys(localStorage).filter((k) => k.startsWith('ss:demo:')).forEach((k) => localStorage.removeItem(k))
            localStorage.setItem('ss:demo:seeded', 'empty')
            location.href = '/'
          }}><Trash2 />Start empty</Button>
        )}
      </div>
    </Section>
  )
}

export default function SettingsPage() {
  const s = useSession()
  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-6">
      <PageHeader title="Settings" className="mb-0" />
      <Profile />
      <Menu />
      <Channels />
      <Routines />
      {s.isOwner && <Categories />}
      {s.isOwner && <Rules />}
      {s.isOwner && <Integrations />}
      {s.isOwner && <Team />}
      <Data />
    </div>
  )
}
