'use client'

import { useQuery } from '@tanstack/react-query'
import { useCalendarUrl } from '@/lib/settings'

export interface CalEvent { id: string; title: string; start: string; end: string; location: string | null; allDay: boolean }

/** Upcoming events from your Google Calendar's private iCal address (read-only). */
export function useCalendarEvents() {
  const [url] = useCalendarUrl()
  return useQuery({
    queryKey: ['calendar', url],
    enabled: !!url,
    staleTime: 5 * 60_000,
    queryFn: async (): Promise<CalEvent[]> => {
      const r = await fetch('/api/calendar', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ url }) })
      const j = await r.json()
      if (!r.ok) throw new Error(j.error ?? 'Calendar failed')
      return j.events
    },
  })
}
