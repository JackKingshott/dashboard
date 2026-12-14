'use client'

import { createContext, useContext, useEffect, useState } from 'react'
import { isCloud } from '@/lib/env'
import { getDb } from '@/lib/db/adapter'
import { ensureDefaults, seedDemo } from '@/lib/db/seed'
import { createClient } from '@/lib/supabase/client'
import { Logo } from './logo'

export interface Session {
  mode: 'cloud' | 'demo'
  userId: string
  email: string | null
  name: string
  role: 'owner' | 'member'
  isOwner: boolean
}

const Ctx = createContext<Session | null>(null)

export function useSession() {
  const s = useContext(Ctx)
  if (!s) throw new Error('useSession outside SessionProvider')
  return s
}

const DEMO_FLAG = 'ss:demo:seeded'
/** Bump when the demo data's shape changes; old demo data is replaced. */
const DEMO_VERSION = '3'

// Shared across re-mounts so first-run setup can never run twice.
let boot: Promise<Session | null> | null = null
function loadSession() {
  boot ??= (async (): Promise<Session | null> => {
    if (!isCloud) {
      if (localStorage.getItem(DEMO_FLAG) && localStorage.getItem(DEMO_FLAG) !== DEMO_VERSION && localStorage.getItem(DEMO_FLAG) !== 'empty') {
        Object.keys(localStorage).filter((k) => k.startsWith('ss:demo:') && k !== 'ss:demo:name').forEach((k) => localStorage.removeItem(k))
      }
      if (!localStorage.getItem(DEMO_FLAG)) {
        await seedDemo(getDb())
        localStorage.setItem(DEMO_FLAG, DEMO_VERSION)
      } else await ensureDefaults(getDb())
      const name = localStorage.getItem('ss:demo:name') ?? ''
      return { mode: 'demo', userId: 'demo', email: null, name, role: 'owner', isOwner: true }
    }
    const sb = createClient()
    const { data } = await sb.auth.getUser()
    if (!data.user) { window.location.href = '/login'; return null }
    const { data: profile } = await sb.from('profiles').select('name, role').eq('id', data.user.id).single()
    const role = (profile?.role ?? 'member') as Session['role']
    if (role === 'owner') await ensureDefaults(getDb())
    return {
      mode: 'cloud', userId: data.user.id, email: data.user.email ?? null,
      name: profile?.name ?? data.user.email?.split('@')[0] ?? 'there', role, isOwner: role === 'owner',
    }
  })()
  boot.catch(() => { boot = null })
  return boot
}

export function SessionProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<Session | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    loadSession().then(
      (s) => { if (!cancelled && s) setSession(s) },
      (e) => { if (!cancelled) setError(e instanceof Error ? e.message : 'Could not load your workspace') },
    )
    return () => { cancelled = true }
  }, [])

  if (!session) {
    return (
      <div className="flex h-dvh flex-col items-center justify-center gap-4">
        <Logo className="size-10 animate-pulse" />
        {error && (
          <div className="max-w-sm text-center text-sm text-muted">
            <p className="font-medium text-bad">{error}</p>
            <p className="mt-1">Check your Supabase keys and that the schema has been run. See SETUP.md.</p>
          </div>
        )}
      </div>
    )
  }
  return <Ctx.Provider value={session}>{children}</Ctx.Provider>
}

export async function signOut() {
  if (isCloud) await createClient().auth.signOut()
  window.location.href = isCloud ? '/login' : '/'
}
