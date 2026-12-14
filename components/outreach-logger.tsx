'use client'

import { useRef, useState } from 'react'
import { Badge, Stepper } from '@/components/ui'
import { useMutate, useRows } from '@/lib/db/hooks'
import type { OutreachLog } from '@/lib/db/types'
import { useChannels } from '@/lib/settings'

type Counts = Pick<OutreachLog, 'sent' | 'replies' | 'calls_booked'>
const ZERO: Counts = { sent: 0, replies: 0, calls_booked: 0 }
const FIELDS = [['sent', 'Sent'], ['replies', 'Replies'], ['calls_booked', 'Calls']] as const

/** Tap-to-count outreach for one day. Saves itself half a second after you stop tapping. */
export function OutreachLogger({ date, compact }: { date: string; compact?: boolean }) {
  const [channels] = useChannels()
  const { data: logs } = useRows('outreach_logs', { filters: [{ col: 'date', op: 'eq', value: date }] })
  const m = useMutate('outreach_logs')
  // Local taps win until they've been saved; then the stored numbers show.
  const [drafts, setDrafts] = useState<Record<string, Counts>>({})
  const timers = useRef<Record<string, ReturnType<typeof setTimeout>>>({})

  const valueOf = (ch: string): Counts => {
    if (drafts[ch]) return drafts[ch]
    const l = logs.find((x) => x.channel === ch)
    return l ? { sent: l.sent, replies: l.replies, calls_booked: l.calls_booked } : ZERO
  }

  const set = (ch: string, k: keyof Counts, v: number) => {
    const next = { ...valueOf(ch), [k]: v }
    setDrafts((p) => ({ ...p, [ch]: next }))
    clearTimeout(timers.current[ch])
    timers.current[ch] = setTimeout(async () => {
      await m.upsert({ date, channel: ch, ...next }, 'user_id,date,channel')
      setDrafts((p) => {
        if (p[ch] !== next) return p
        const rest = { ...p }
        delete rest[ch]
        return rest
      })
    }, 500)
  }

  if (compact) {
    return (
      <div className="flex flex-col gap-2.5">
        {channels.map((c) => {
          const v = valueOf(c.id)
          return (
            <div key={c.id}>
              <div className="mb-1 flex items-baseline justify-between gap-2">
                <p className="truncate text-[13px] font-medium">{c.label}</p>
                {c.target > 0 && <p className={`num text-[11px] ${v.sent >= c.target ? 'text-good' : 'text-faint'}`}>{v.sent}/{c.target} sent</p>}
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                {FIELDS.map(([k, l]) => (
                  <div key={k} className="flex flex-col gap-0.5">
                    <Stepper size="sm" value={v[k]} onChange={(n) => set(c.id, k, n)} label={`${c.label} ${l}`} />
                    <span className="text-center text-[10px] text-faint">{l}</span>
                  </div>
                ))}
              </div>
            </div>
          )
        })}
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-3">
      {channels.map((c) => {
        const v = valueOf(c.id)
        return (
          <div key={c.id} className="rounded-xl border border-line bg-surface p-4">
            <div className="mb-3 flex items-center justify-between gap-2">
              <p className="font-medium">{c.label}</p>
              {c.target > 0 && <Badge tone={v.sent >= c.target ? 'good' : 'neutral'} className="num">{v.sent}/{c.target} sent</Badge>}
            </div>
            <div className="grid grid-cols-3 gap-2 max-sm:grid-cols-1">
              {FIELDS.map(([k, l]) => (
                <div key={k} className="flex items-center justify-between gap-2 sm:flex-col sm:items-start">
                  <span className="text-xs text-muted">{l}</span>
                  <Stepper value={v[k]} onChange={(n) => set(c.id, k, n)} label={`${c.label} ${l}`} />
                </div>
              ))}
            </div>
          </div>
        )
      })}
    </div>
  )
}
