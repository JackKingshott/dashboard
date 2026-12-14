import ical, { type VEvent } from 'node-ical'
import { requireOwner } from '@/lib/supabase/server'

const ALLOWED_HOSTS = ['calendar.google.com', 'outlook.office365.com', 'outlook.live.com', 'p01-caldav.icloud.com']

const text = (v: unknown): string =>
  v == null ? '' : typeof v === 'string' ? v : typeof v === 'object' && 'val' in (v as object) ? String((v as { val: unknown }).val) : String(v)

/**
 * Reads upcoming events (next 14 days) from a private iCal address.
 * Read-only: nothing is ever written back to your calendar.
 */
export async function POST(req: Request) {
  if (!(await requireOwner())) return Response.json({ error: 'Not allowed' }, { status: 403 })
  const { url } = (await req.json().catch(() => ({}))) as { url?: string }
  let parsed: URL
  try { parsed = new URL(String(url).replace(/^webcal:/, 'https:')) } catch { return Response.json({ error: 'That calendar link isn’t valid' }, { status: 400 }) }
  if (parsed.protocol !== 'https:' || !ALLOWED_HOSTS.some((h) => parsed.hostname === h || parsed.hostname.endsWith('.icloud.com')))
    return Response.json({ error: 'Use the private iCal address from Google Calendar settings' }, { status: 400 })

  const res = await fetch(parsed, { cache: 'no-store', signal: AbortSignal.timeout(10_000) }).catch(() => null)
  if (!res?.ok) return Response.json({ error: 'Couldn’t reach your calendar' }, { status: 502 })
  const data = ical.sync.parseICS(await res.text())

  const from = new Date(), to = new Date(Date.now() + 14 * 864e5)
  from.setHours(0, 0, 0, 0)
  const events: { id: string; title: string; start: string; end: string; location: string | null; allDay: boolean }[] = []
  for (const c of Object.values(data)) {
    if (!c || c.type !== 'VEVENT') continue
    const ev = c as VEvent
    if (ev.status === 'CANCELLED') continue
    try {
      for (const i of ical.expandRecurringEvent(ev, { from, to, expandOngoing: true, maxIterations: 5000 })) {
        if (i.isFullDay) continue // skip all-day items (birthdays, holidays)
        events.push({
          id: `${ev.uid}:${new Date(i.start).toISOString()}`,
          title: text(i.summary) || 'Busy',
          start: new Date(i.start).toISOString(),
          end: new Date(i.end ?? i.start).toISOString(),
          location: text(i.event.location) || null,
          allDay: i.isFullDay,
        })
      }
    } catch { /* skip malformed recurrence */ }
  }
  events.sort((a, b) => (a.start < b.start ? -1 : 1))
  return Response.json({ events: events.slice(0, 50) }, { headers: { 'cache-control': 'private, max-age=300' } })
}
