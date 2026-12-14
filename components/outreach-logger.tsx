'use client'

import { useEffect, useRef, useState } from 'react'
import { Badge, Stepper } from '@/components/ui'
import { useMutate, useRows } from '@/lib/db/hooks'
import type { OutreachLog } from '@/lib/db/types'
import { useChannels } from '@/lib/settings'

/** Tap-to-count outreach for one day. Saves itself half a second after you stop tapping. */
export function OutreachLogger({ date }: { date: string }) {
  const [channels] = useChannels()
  const { data: logs } = useRows('outreach_logs', { filters: [{ col: 'date', op: 'eq', value: date }] })
  const m = useMutate('outreach_logs')
  const [vals, setVals] = useState<Record<string, Pick<OutreachLog, 'sent' | 'replies' | 'calls_booked'>>>({})
  const timers = useRef<Record<string, ReturnType<typeof setTimeout>>>({})
  const loaded = useRef('')

  useEffect(() => {
    const key = date + logs.map((l) => l.id).join()
    if (loaded.current === key) return
    loaded.current = key
    setVals(Object.fromEntries(logs.map((l) => [l.channel, { sent: l.sent, replies: l.replies, calls_booked: l.calls_booked }])))
  }, [logs, date])

  const set = (ch: string, k: 'sent' | 'replies' | 'calls_booked', v: number) => {
    const next = { ...(vals[ch] ?? { sent: 0, replies: 0, calls_booked: 0 }), [k]: v }
    setVals((p) => ({ ...p, [ch]: next }))
    clearTimeout(timers.current[ch])
    timers.current[ch] = setTimeout(() => m.upsert({ date, channel: ch, ...next }, 'user_id,date,channel'), 500)
  }

  return (
    <div className="flex flex-col gap-3">
      {channels.map((c) => {
        const v = vals[c.id] ?? { sent: 0, replies: 0, calls_booked: 0 }
        return (
          <div key={c.id} className="rounded-xl border border-line bg-surface p-4">
            <div className="mb-3 flex items-center justify-between gap-2">
              <p className="font-medium">{c.label}</p>
              {c.target > 0 && <Badge tone={v.sent >= c.target ? 'good' : 'neutral'} className="num">{v.sent}/{c.target} sent</Badge>}
            </div>
            <div className="grid grid-cols-3 gap-2 max-sm:grid-cols-1">
              {([['sent', 'Sent'], ['replies', 'Replies'], ['calls_booked', 'Calls booked']] as const).map(([k, l]) => (
                <div key={k} className="flex items-center justify-between gap-2 sm:flex-col sm:items-start">
                  <span className="text-xs text-muted">{l}</span>
                  <Stepper value={v[k]} onChange={(n) => set(c.id, k, n)} label={`${c.label} ${l}`} />
                </div>
              ))}
            </div>
          </div>
        )
      })}
      <p className="text-xs text-muted">Got a reply worth chasing? Add them as a lead in the Pipeline step.</p>
    </div>
  )
}
