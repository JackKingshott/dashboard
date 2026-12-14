import 'server-only'
import { createServerClient } from '@supabase/ssr'
import { cookies } from 'next/headers'
import { isCloud } from '@/lib/env'

export async function createClient() {
  const cookieStore = await cookies()
  return createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    cookies: {
      getAll: () => cookieStore.getAll(),
      setAll(list) {
        try {
          list.forEach(({ name, value, options }) => cookieStore.set(name, value, options))
        } catch {
          // Called from a Server Component: the proxy refreshes the session instead.
        }
      },
    },
  })
}

/**
 * For API routes: returns true when the caller may use owner-only features.
 * In demo mode (no Supabase) there are no accounts, so access is allowed.
 */
export async function requireOwner(): Promise<boolean> {
  if (!isCloud) return true
  const sb = await createClient()
  const { data } = await sb.auth.getUser()
  if (!data.user) return false
  const { data: profile } = await sb.from('profiles').select('role').eq('id', data.user.id).single()
  return profile?.role === 'owner'
}
