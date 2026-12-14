'use client'

import { useRef, useState } from 'react'
import { MessageSquareReply, Plus } from 'lucide-react'
import { Button, Dialog, Stepper } from '@/components/ui'
import { LeadForm } from '@/components/forms/crm-forms'
import { useMutate, useRows } from '@/lib/db/hooks'
import type { Stage } from '@/lib/db/types'
import { channelKind, channelMode, useChannels } from '@/lib/settings'
import type { Channel } from '@/lib/finance/defaults'
import { cn } from '@/lib/utils'

const addLabel = (c: Channel) => (channelKind(c) === 'upwork' ? 'Proposal' : channelKind(c) === 'linkedin' ? 'Message' : 'Sent')

/**
 * Today's outreach, per channel.
 * Cold email: tap the sent counter; log a reply when one lands.
 * Upwork / LinkedIn: each proposal or DM is a record, added in a couple of seconds.
 */
export function OutreachLogger({ date, compact, only }: { date: string; compact?: boolean; only?: string }) {
  const [all] = useChannels()
  const channels = only ? all.filter((c) => c.id === only) : all
  const { data: logs } = useRows('outreach_logs', { filters: [{ col: 'date', op: 'eq', value: date }] })
  const { data: leads } = useRows('leads')
  const m = useMutate('outreach_logs')
  const [drafts, setDrafts] = useState<Record<string, number>>({})
  const timers = useRef<Record<string, ReturnType<typeof setTimeout>>>({})
  const [adding, setAdding] = useState<{ channel: string; stage: Stage } | null>(null)

  const counter = (ch: string) => drafts[ch] ?? logs.find((x) => x.channel === ch)?.sent ?? 0
  const setCounter = (ch: string, v: number) => {
    setDrafts((p) => ({ ...p, [ch]: v }))
    clearTimeout(timers.current[ch])
    timers.current[ch] = setTimeout(async () => {
      const prev = logs.find((x) => x.channel === ch)
      await m.upsert({ date, channel: ch, sent: v, replies: prev?.replies ?? 0, calls_booked: prev?.calls_booked ?? 0 }, 'user_id,date,channel')
      setDrafts((p) => {
        if (p[ch] !== v) return p
        const rest = { ...p }
        delete rest[ch]
        return rest
      })
    }, 500)
  }

  return (
    <>
      <div className={cn('flex flex-col', compact ? 'gap-2.5' : 'gap-3')}>
        {channels.map((c) => {
          const mode = channelMode(c)
          const mine = leads.filter((l) => l.source === c.id)
          const sent = mode === 'counter' ? counter(c.id) : mine.filter((l) => l.sent_at === date).length
          const replies = mine.filter((l) => l.replied_at === date).length
          const calls = mine.filter((l) => l.call_at === date).length
          return (
            <div key={c.id} className={cn(!compact && 'rounded-xl border border-line bg-surface p-3')}>
              <div className="flex items-center gap-2">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[13px] font-medium">{c.label}</p>
                  <p className="num text-[11px] text-faint">
                    <span className={cn(c.target && sent >= c.target && 'text-good')}>{sent}{c.target ? `/${c.target}` : ''} sent</span>
                    {replies > 0 && ` · ${replies} repl${replies > 1 ? 'ies' : 'y'}`}{calls > 0 && ` · ${calls} call${calls > 1 ? 's' : ''}`}
                  </p>
                </div>
                {mode === 'counter' ? (
                  <>
                    <div className="w-28"><Stepper size="sm" value={sent} onChange={(n) => setCounter(c.id, n)} label={`${c.label} Sent`} /></div>
                    <Button size="sm" variant="secondary" className="h-8" onClick={() => setAdding({ channel: c.id, stage: 'replied' })} title="Someone replied: add them">
                      <MessageSquareReply />Reply
                    </Button>
                  </>
                ) : (
                  <Button size="sm" variant="secondary" className="h-8" onClick={() => setAdding({ channel: c.id, stage: 'sent' })} aria-label={`Add ${addLabel(c)} on ${c.label}`}>
                    <Plus />{addLabel(c)}
                  </Button>
                )}
              </div>
            </div>
          )
        })}
      </div>
      <Dialog open={!!adding} onOpenChange={(o) => !o && setAdding(null)}
        title={adding ? (adding.stage === 'replied' ? `New reply · ${all.find((c) => c.id === adding.channel)?.label}` : `${addLabel(all.find((c) => c.id === adding.channel)!)} sent · ${all.find((c) => c.id === adding.channel)?.label}`) : ''}
        description={adding?.stage === 'sent' ? 'Saves and clears for the next one. Press Enter to save.' : undefined}>
        {adding && <LeadForm key={adding.channel + adding.stage} channel={adding.channel} stage={adding.stage} another={adding.stage === 'sent'} onDone={() => setAdding(null)} />}
      </Dialog>
    </>
  )
}
