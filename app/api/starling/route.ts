import { requireOwner } from '@/lib/supabase/server'
import { fromStarling, type StarlingFeedItem } from '@/lib/finance/import'

/**
 * Starling Bank sync, read-only.
 * Uses Personal Access Tokens from developer.starlingbank.com, stored only as
 * server environment variables (never sent to the browser).
 */
const API = 'https://api.starlingbank.com/api/v2'
const token = (scope: string) => (scope === 'business' ? process.env.STARLING_BUSINESS_TOKEN : process.env.STARLING_PERSONAL_TOKEN)

export async function GET() {
  if (!(await requireOwner())) return Response.json({ error: 'Not allowed' }, { status: 403 })
  return Response.json({ business: !!process.env.STARLING_BUSINESS_TOKEN, personal: !!process.env.STARLING_PERSONAL_TOKEN })
}

async function starling<T>(path: string, tok: string): Promise<T> {
  const r = await fetch(`${API}${path}`, {
    headers: { Authorization: `Bearer ${tok}`, Accept: 'application/json' },
    cache: 'no-store', signal: AbortSignal.timeout(20_000),
  })
  if (r.status === 401 || r.status === 403) throw new Error('Starling rejected the token. Check it has account:read and transaction:read access, and hasn’t expired.')
  if (!r.ok) throw new Error(`Starling error ${r.status}`)
  return r.json() as Promise<T>
}

export async function POST(req: Request) {
  if (!(await requireOwner())) return Response.json({ error: 'Not allowed' }, { status: 403 })
  const { scope, from } = (await req.json().catch(() => ({}))) as { scope?: string; from?: string }
  if (scope !== 'business' && scope !== 'personal') return Response.json({ error: 'Bad scope' }, { status: 400 })
  const tok = token(scope)
  if (!tok) return Response.json({ error: `No Starling ${scope} token set. See SETUP.md, step 6.` }, { status: 400 })

  const start = from && /^\d{4}-\d{2}-\d{2}$/.test(from) ? new Date(`${from}T00:00:00Z`) : new Date(Date.now() - 90 * 864e5)
  const end = new Date()
  try {
    const { accounts } = await starling<{ accounts: { accountUid: string; defaultCategory: string; currency: string; name?: string }[] }>('/accounts', tok)
    const items: StarlingFeedItem[] = []
    for (const a of accounts.filter((x) => x.currency === 'GBP')) {
      // Fetch in 90-day windows to keep responses small.
      for (let s = start.getTime(); s < end.getTime(); s += 90 * 864e5) {
        const min = new Date(s).toISOString()
        const max = new Date(Math.min(s + 90 * 864e5, end.getTime())).toISOString()
        const q = `minTransactionTimestamp=${encodeURIComponent(min)}&maxTransactionTimestamp=${encodeURIComponent(max)}`
        const r = await starling<{ feedItems: StarlingFeedItem[] }>(`/feed/account/${a.accountUid}/category/${a.defaultCategory}/transactions-between?${q}`, tok)
        items.push(...(r.feedItems ?? []))
      }
    }
    return Response.json({ lines: fromStarling(items) })
  } catch (e) {
    return Response.json({ error: e instanceof Error ? e.message : 'Starling sync failed' }, { status: 502 })
  }
}
