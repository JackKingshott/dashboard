import type { Client } from '@/lib/db/types'
import type { Tone } from '@/components/ui'
import { money } from '@/lib/money'

export const HEALTH: Record<Client['health'], { label: string; tone: Tone }> = {
  good: { label: 'Healthy', tone: 'good' },
  watch: { label: 'Watch', tone: 'warn' },
  at_risk: { label: 'At risk', tone: 'bad' },
}

export function feeText(c: Client) {
  if (c.billing_type === 'retainer') return c.monthly_fee ? `${money(c.monthly_fee, { whole: true })}/mo` : 'Retainer'
  if (c.billing_type === 'hourly') return c.hourly_rate ? `${money(c.hourly_rate, { whole: true })}/hr` : 'Hourly'
  return c.project_value ? `${money(c.project_value, { whole: true })} project` : 'Project'
}
