'use client'

import { createContext, useCallback, useContext, useEffect, useState } from 'react'
import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { useTheme } from 'next-themes'
import {
  CheckSquare, ChevronRight, Home, KanbanSquare, LogOut, Menu, Moon, Plus, Settings, Sun, NotebookPen, Target, Users, Wallet,
} from 'lucide-react'
import { Badge, Button, Dialog, Kbd, Segmented } from '@/components/ui'
import { TransactionForm } from '@/components/forms/transaction-form'
import { LeadForm, MeetingForm, TaskForm } from '@/components/forms/crm-forms'
import { NoteQuickForm } from '@/components/notes'
import { useRows, useSetting } from '@/lib/db/hooks'
import { checkinStreak } from '@/lib/metrics'
import { today } from '@/lib/dates'
import { cn, initials } from '@/lib/utils'
import { signOut, useSession } from './session'
import { Wordmark } from './logo'

type QuickKind = 'money' | 'lead' | 'task' | 'meeting' | 'note'
const QuickCtx = createContext<(k?: QuickKind) => void>(() => {})
export const useQuickAdd = () => useContext(QuickCtx)

interface NavItem { href: string; label: string; icon: React.ComponentType<{ className?: string }>; owner?: boolean; also?: string[]; optional?: MenuExtra }
export type MenuExtra = 'sales' | 'money'
/**
 * Only what's used every week. Sales and Money are hidden by default (you log
 * outreach and money on Home) and can be switched back on in Settings.
 */
const NAV: NavItem[] = [
  { href: '/', label: 'Home', icon: Home },
  { href: '/tasks', label: 'Planner', icon: CheckSquare, also: ['/meetings'] },
  { href: '/clients', label: 'Clients', icon: Users },
  { href: '/goals', label: 'Goals', icon: Target },
  { href: '/notes', label: 'Notes', icon: NotebookPen },
  { href: '/pipeline', label: 'Sales', icon: KanbanSquare, also: ['/outreach'], optional: 'sales' },
  { href: '/finance', label: 'Money', icon: Wallet, owner: true, optional: 'money' },
]
export function useMenuExtras() {
  return useSetting<Record<MenuExtra, boolean>>('menu_extras', { sales: false, money: false })
}
function useNav() {
  const s = useSession()
  const [extras] = useMenuExtras()
  return NAV.filter((n) => (!n.owner || s.isOwner) && (!n.optional || extras[n.optional]))
}
const ALSO = Object.fromEntries(NAV.map((n) => [n.href, n.also ?? []]))

const isActive = (path: string, href: string) => (href === '/' ? path === '/' : [href, ...(ALSO[href] ?? [])].some((h) => path === h || path.startsWith(h + '/')))

function ThemeToggle() {
  const { resolvedTheme, setTheme } = useTheme()
  return (
    <Button variant="ghost" size="icon-sm" aria-label="Toggle theme" onClick={() => setTheme(resolvedTheme === 'dark' ? 'light' : 'dark')}>
      {resolvedTheme === 'dark' ? <Sun /> : <Moon />}
    </Button>
  )
}

function CheckinBadge() {
  const { data } = useRows('checkins')
  const done = data.some((c) => c.date === today())
  const s = checkinStreak(data)
  if (done) return <Badge tone="good" className="num">🔥 {s}</Badge>
  return <span className="size-2 rounded-full bg-accent" aria-label="Not done today" />
}

function Sidebar({ onQuick }: { onQuick: () => void }) {
  const path = usePathname()
  const s = useSession()
  const nav = useNav()
  return (
    <aside className="fixed inset-y-0 left-0 z-30 hidden w-60 flex-col border-r border-line bg-bg px-3 py-4 lg:flex">
      <div className="flex items-center justify-between px-2 pb-5">
        <Link href="/"><Wordmark /></Link>
        <ThemeToggle />
      </div>
      <Button variant="primary" className="mb-4 w-full justify-between" onClick={onQuick}>
        <span className="flex items-center gap-2"><Plus />Quick add</span>
        <span className="rounded bg-white/15 px-1.5 font-mono text-[10px]">N</span>
      </Button>
      <nav className="flex flex-1 flex-col gap-5 overflow-y-auto">
        {[nav].map((group, i) => (
          <div key={i} className="flex flex-col gap-0.5">
            {group.map((n) => (
              <Link key={n.href} href={n.href}
                className={cn(
                  'flex h-8 items-center gap-2.5 rounded-lg px-2.5 text-[13px] font-medium transition-colors',
                  isActive(path, n.href) ? 'bg-surface-2 text-fg' : 'text-muted hover:bg-surface-2/60 hover:text-fg',
                )}>
                <n.icon className="size-4" />
                <span className="flex-1">{n.label}</span>
                {n.href === '/' && <CheckinBadge />}
              </Link>
            ))}
          </div>
        ))}
      </nav>
      <div className="mt-4 flex items-center gap-2 border-t border-line px-1 pt-3">
        <div className="flex size-7 items-center justify-center rounded-full bg-surface-3 text-[11px] font-semibold">{initials(s.name || 'You')}</div>
        <div className="min-w-0 flex-1">
          <p className="truncate text-[13px] font-medium capitalize">{s.name || 'You'}</p>
          <p className="truncate text-[11px] text-faint">{s.mode === 'demo' ? 'Demo mode' : s.role === 'owner' ? 'Owner' : 'Team member'}</p>
        </div>
        <Link href="/settings" aria-label="Settings" className={cn('rounded-md p-1.5 hover:bg-surface-2', isActive(path, '/settings') ? 'text-fg' : 'text-muted')}><Settings className="size-4" /></Link>
        {s.mode === 'cloud' && <button aria-label="Sign out" onClick={signOut} className="rounded-md p-1.5 text-muted hover:bg-surface-2 hover:text-fg"><LogOut className="size-4" /></button>}
      </div>
    </aside>
  )
}

function MobileNav({ onQuick }: { onQuick: () => void }) {
  const path = usePathname()
  const nav = useNav()
  const s = useSession()
  const [more, setMore] = useState(false)
  const tabs = [
    { href: '/', label: 'Home', icon: Home },
    { href: '/tasks', label: 'Planner', icon: CheckSquare },
    { href: '#quick', label: 'Add', icon: Plus, center: true },
    { href: '/notes', label: 'Notes', icon: NotebookPen },
  ]
  const rest = nav.filter((n) => !tabs.some((t) => t.href === n.href))
  return (
    <>
      <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-line bg-bg/85 px-4 backdrop-blur-xl lg:hidden">
        <Link href="/"><Wordmark /></Link>
        <div className="flex items-center gap-1">
          <ThemeToggle />
        </div>
      </header>
      <nav className="pb-safe fixed inset-x-0 bottom-0 z-30 border-t border-line bg-bg/90 backdrop-blur-xl lg:hidden">
        <div className="grid h-16 grid-cols-5">
          {tabs.map((t) => t.center ? (
            <button key={t.href} onClick={onQuick} aria-label="Quick add" className="flex items-center justify-center">
              <span className="-mt-1 flex size-11 items-center justify-center rounded-2xl bg-accent text-white shadow-lg shadow-accent/30"><t.icon className="size-5" /></span>
            </button>
          ) : (
            <Link key={t.href} href={t.href} className={cn('flex flex-col items-center justify-center gap-1 text-[10px] font-medium', isActive(path, t.href) ? 'text-fg' : 'text-faint')}>
              <t.icon className="size-5" />{t.label}
            </Link>
          ))}
          <button onClick={() => setMore(true)} className="flex flex-col items-center justify-center gap-1 text-[10px] font-medium text-faint">
            <Menu className="size-5" />More
          </button>
        </div>
      </nav>
      <Dialog open={more} onOpenChange={setMore} title="More">
        <div className="-mx-2 flex flex-col">
          {[...rest, { href: '/settings', label: 'Settings', icon: Settings }].map((n) => (
            <Link key={n.href} href={n.href} onClick={() => setMore(false)} className="flex h-12 items-center gap-3 rounded-lg px-2 text-[15px] hover:bg-surface-2">
              <n.icon className="size-5 text-muted" /><span className="flex-1">{n.label}</span><ChevronRight className="size-4 text-faint" />
            </Link>
          ))}
          {s.mode === 'cloud' && (
            <button onClick={signOut} className="flex h-12 items-center gap-3 rounded-lg px-2 text-[15px] text-muted hover:bg-surface-2"><LogOut className="size-5" />Sign out</button>
          )}
        </div>
      </Dialog>
    </>
  )
}

function QuickAdd({ open, kind, setKind, onClose }: { open: boolean; kind: QuickKind; setKind: (k: QuickKind) => void; onClose: () => void }) {
  const s = useSession()
  const options = [
    ...(s.isOwner ? [{ value: 'money' as const, label: 'Money' }] : []),
    { value: 'lead' as const, label: 'Lead' }, { value: 'task' as const, label: 'Task' }, { value: 'meeting' as const, label: 'Meeting' }, { value: 'note' as const, label: 'Note' },
  ]
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()} title="Quick add"
      description={<span className="hidden sm:inline">Press <Kbd>N</Kbd> anywhere to open this.</span>}>
      <Segmented value={kind} onChange={setKind} options={options} className="mb-5 flex w-full" />
      {kind === 'money' && <TransactionForm onDone={onClose} compact />}
      {kind === 'lead' && <LeadForm onDone={onClose} />}
      {kind === 'task' && <TaskForm onDone={onClose} />}
      {kind === 'meeting' && <MeetingForm onDone={onClose} />}
      {kind === 'note' && <NoteQuickForm onDone={onClose} />}
    </Dialog>
  )
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const s = useSession()
  const router = useRouter()
  const [quick, setQuick] = useState<{ open: boolean; kind: QuickKind }>({ open: false, kind: s.isOwner ? 'money' : 'lead' })
  const openQuick = useCallback((k?: QuickKind) => setQuick((q) => ({ open: true, kind: k ?? q.kind })), [])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement
      if (e.metaKey || e.ctrlKey || e.altKey || t.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(t.tagName)) return
      if (document.querySelector('[role="dialog"]')) return
      if (e.key === 'n' || e.key === 'N') { e.preventDefault(); openQuick() }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [openQuick, router])

  return (
    <QuickCtx.Provider value={openQuick}>
      <Sidebar onQuick={() => openQuick()} />
      <MobileNav onQuick={() => openQuick()} />
      <main className="min-h-dvh pb-24 lg:pb-10 lg:pl-60">
        {s.mode === 'demo' && (
          <div className="border-b border-line bg-accent-soft px-4 py-2 text-center text-xs text-muted">
            <b className="text-fg">Demo mode</b>: sample data, saved only in this browser. Follow <b className="text-fg">SETUP.md</b> to connect your database.
          </div>
        )}
        <div className="mx-auto w-full max-w-7xl px-4 py-5 md:px-8 md:py-7">{children}</div>
      </main>
      <QuickAdd open={quick.open} kind={quick.kind} setKind={(k) => setQuick({ open: true, kind: k })} onClose={() => setQuick((q) => ({ ...q, open: false }))} />
    </QuickCtx.Provider>
  )
}
