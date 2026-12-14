import type { Category, Scope } from '@/lib/db/types'

type Def = Pick<Category, 'name' | 'kind' | 'color'> & { budget?: number; starling?: string[] }

/** Sensible UK defaults. Rename, add or archive them any time in Settings. */
export const DEFAULT_CATEGORIES: Record<Scope, Def[]> = {
  business: [
    { name: 'Client payments', kind: 'income', color: '#34d399', starling: ['REVENUE', 'INCOME'] },
    { name: 'Other income', kind: 'income', color: '#6ee7b7', starling: ['OTHER_INCOME', 'INTEREST'] },
    { name: 'Software & tools', kind: 'expense', color: '#818cf8', starling: ['SOFTWARE', 'IT_AND_SOFTWARE', 'SUBSCRIPTIONS', 'BILLS_AND_SERVICES'] },
    { name: 'Advertising', kind: 'expense', color: '#f472b6', starling: ['MARKETING', 'ADVERTISING'] },
    { name: 'Contractors', kind: 'expense', color: '#fb923c', starling: ['CONTRACTORS', 'STAFF', 'PAYROLL', 'WAGES'] },
    { name: 'Equipment', kind: 'expense', color: '#60a5fa', starling: ['EQUIPMENT'] },
    { name: 'Travel', kind: 'expense', color: '#38bdf8', starling: ['TRAVEL', 'TRANSPORT'] },
    { name: 'Meals & entertainment', kind: 'expense', color: '#fbbf24', starling: ['EATING_OUT', 'ENTERTAINMENT'] },
    { name: 'Phone & internet', kind: 'expense', color: '#a78bfa', starling: ['UTILITIES', 'TELECOMS', 'PHONE'] },
    { name: 'Training', kind: 'expense', color: '#2dd4bf', starling: ['TRAINING', 'EDUCATION'] },
    { name: 'Professional fees', kind: 'expense', color: '#c084fc', starling: ['PROFESSIONAL_SERVICES', 'LEGAL', 'ACCOUNTANCY'] },
    { name: 'Bank fees', kind: 'expense', color: '#94a3b8', starling: ['BANK_CHARGES', 'FEES'] },
    { name: 'Other expenses', kind: 'expense', color: '#9ca3af', starling: ['GENERAL', 'EXPENSES', 'OTHER', 'SHOPPING'] },
    { name: 'Owner drawings', kind: 'transfer', color: '#64748b', starling: ['TRANSFERS', 'SAVING', 'PAYMENTS'] },
    { name: 'Tax paid (HMRC)', kind: 'transfer', color: '#475569', starling: ['TAX'] },
  ],
  personal: [
    { name: 'Income', kind: 'income', color: '#34d399', starling: ['INCOME', 'REVENUE'] },
    { name: 'Rent & mortgage', kind: 'expense', color: '#f87171', starling: ['HOME', 'MORTGAGE', 'RENT'] },
    { name: 'Bills', kind: 'expense', color: '#a78bfa', budget: 250, starling: ['BILLS_AND_SERVICES', 'UTILITIES'] },
    { name: 'Groceries', kind: 'expense', color: '#4ade80', budget: 300, starling: ['GROCERIES'] },
    { name: 'Eating out', kind: 'expense', color: '#fbbf24', budget: 150, starling: ['EATING_OUT'] },
    { name: 'Transport', kind: 'expense', color: '#38bdf8', budget: 120, starling: ['TRANSPORT', 'TRAVEL'] },
    { name: 'Shopping', kind: 'expense', color: '#f472b6', budget: 150, starling: ['SHOPPING', 'GIFTS'] },
    { name: 'Entertainment', kind: 'expense', color: '#fb923c', budget: 80, starling: ['ENTERTAINMENT', 'LIFESTYLE'] },
    { name: 'Subscriptions', kind: 'expense', color: '#818cf8', budget: 60, starling: ['SUBSCRIPTIONS'] },
    { name: 'Health & fitness', kind: 'expense', color: '#2dd4bf', budget: 60, starling: ['HEALTH', 'PERSONAL_CARE', 'FITNESS'] },
    { name: 'Holidays', kind: 'expense', color: '#60a5fa', starling: ['HOLIDAYS'] },
    { name: 'Gifts & charity', kind: 'expense', color: '#e879f9', starling: ['CHARITY', 'FAMILY'] },
    { name: 'Other', kind: 'expense', color: '#9ca3af', starling: ['GENERAL', 'OTHER', 'EXPENSES', 'PETS'] },
    { name: 'Transfers & savings', kind: 'transfer', color: '#64748b', starling: ['TRANSFERS', 'SAVING', 'PAYMENTS'] },
  ],
}

export const DEFAULT_HABITS = [
  { name: 'Wake up', type: 'time' as const, target: '06:30', direction: 'at_most' as const, unit: null },
  { name: 'Workout', type: 'check' as const, target: null, direction: 'at_least' as const, unit: null },
  { name: 'Deep work', type: 'number' as const, target: '3', direction: 'at_least' as const, unit: 'hours' },
  { name: 'Read', type: 'check' as const, target: null, direction: 'at_least' as const, unit: null },
]

export type ChannelKind = 'email' | 'upwork' | 'linkedin' | 'other'
export interface Channel {
  id: string
  label: string
  /** Daily "sent" target */
  target: number
  kind?: ChannelKind
  /** Days after sending to nudge if there's no reply (record channels only) */
  followUpDays?: number
}
export const DEFAULT_CHANNELS: Channel[] = [
  { id: 'email', label: 'Cold email', target: 50, kind: 'email' },
  { id: 'upwork', label: 'Upwork', target: 5, kind: 'upwork', followUpDays: 3 },
  { id: 'linkedin', label: 'LinkedIn', target: 20, kind: 'linkedin', followUpDays: 4 },
]

export const channelKind = (c: Pick<Channel, 'id' | 'kind'> | undefined): ChannelKind =>
  c?.kind ?? (c?.id === 'email' || c?.id === 'upwork' || c?.id === 'linkedin' ? c.id : 'other')

/**
 * 'counter': you tap a number for messages sent; a record starts when someone replies (cold email).
 * 'records': every message sent is a record (Upwork proposals, LinkedIn DMs).
 */
export const channelMode = (c: Pick<Channel, 'id' | 'kind'> | undefined) => (channelKind(c) === 'email' ? 'counter' : 'records')


/** Normalise a bank spending category so "Bills & Services" matches BILLS_AND_SERVICES. */
export const normCat = (s: string) => s.toUpperCase().replace(/\bAND\b|&/g, '').replace(/[^A-Z]/g, '')

export function categoryForStarling(spending: string | null | undefined, scope: Scope, cats: Category[]) {
  if (!spending) return null
  const key = normCat(spending)
  const def = DEFAULT_CATEGORIES[scope].find((d) => d.starling?.some((s) => normCat(s) === key))
  const byDefault = def && cats.find((c) => c.scope === scope && !c.archived && c.name === def.name)
  if (byDefault) return byDefault.id
  // Or a category the user created with the same name as the bank's.
  return cats.find((c) => c.scope === scope && !c.archived && normCat(c.name) === key)?.id ?? null
}
