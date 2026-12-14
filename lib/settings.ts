'use client'

import { useSetting } from '@/lib/db/hooks'
import { DEFAULT_CHANNELS, type Channel } from '@/lib/finance/defaults'
export { channelKind, channelMode } from '@/lib/finance/defaults'

export function useChannels() {
  const [channels, setChannels] = useSetting<Channel[]>('outreach_channels', DEFAULT_CHANNELS)
  return [channels.length ? channels : DEFAULT_CHANNELS, setChannels] as const
}

export const channelLabel = (channels: Channel[], id: string | null | undefined) =>
  channels.find((c) => c.id === id)?.label ?? (id ? id : 'Unknown')

export interface TaxSettings { otherIncome: number; enabled: boolean }
export function useTaxSettings() {
  return useSetting<TaxSettings>('tax', { otherIncome: 0, enabled: true })
}

export function useCalendarUrl() {
  return useSetting<string>('calendar_ics_url', '')
}
