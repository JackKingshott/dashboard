'use client'

import { addDays, format, startOfMonth, subDays, subMonths } from 'date-fns'
import type { Db } from './adapter'
import type { Category, NewRow, Scope, Stage } from './types'
import { DEFAULT_CATEGORIES, DEFAULT_HABITS } from '@/lib/finance/defaults'
import { habitSuccess } from '@/lib/metrics'
import { DEFAULT_ROUTINES } from '@/lib/routines'

/** Creates default finance categories (and habits) the first time an owner signs in. */
export async function ensureDefaults(db: Db) {
  const cats = await db.list('categories', { limit: 1 })
  if (cats.length === 0) {
    const rows: NewRow<'categories'>[] = []
    for (const scope of ['business', 'personal'] as Scope[]) {
      DEFAULT_CATEGORIES[scope].forEach((d, i) =>
        rows.push({ scope, name: d.name, kind: d.kind, color: d.color, budget_monthly: d.budget ?? null, sort: i, archived: false }),
      )
    }
    await db.insert('categories', rows)
  }
  const flags = await db.list('settings', { filters: [{ col: 'key', op: 'eq', value: 'habits_seeded' }] })
  if (flags.length === 0) {
    const habits = await db.list('habits', { limit: 1 })
    if (habits.length === 0) await db.insert('habits', DEFAULT_HABITS.map((h, i) => ({ ...h, sort: i, active: true })))
    await db.upsert('settings', { key: 'habits_seeded', value: true }, 'user_id,key')
  }
  const routinesFlag = await db.list('settings', { filters: [{ col: 'key', op: 'eq', value: 'routines_seeded' }] })
  if (routinesFlag.length === 0) {
    const existing = await db.list('routines', { limit: 1 })
    if (existing.length === 0) await db.insert('routines', DEFAULT_ROUTINES.map((r, i) => ({ ...r, sort: i, active: true })))
    await db.upsert('settings', { key: 'routines_seeded', value: true }, 'user_id,key')
  }
}

// ─── Demo data (only used when Supabase isn't connected) ────────────
function rng(seed: number) {
  return () => {
    seed = (seed * 16807) % 2147483647
    return (seed - 1) / 2147483646
  }
}

const d = (date: Date) => format(date, 'yyyy-MM-dd')

export async function seedDemo(db: Db) {
  await ensureDefaults(db)
  const r = rng(42)
  const now = new Date()
  const cats = await db.list('categories')
  const cat = (scope: Scope, name: string) => cats.find((c: Category) => c.scope === scope && c.name === name)?.id ?? null

  const clients = await db.insert('clients', [
    { name: 'Sarah Mitchell', company: 'Northwind Dental', email: 'sarah@northwind.co.uk', phone: null, billing_type: 'retainer', monthly_fee: 1800, project_value: null, hourly_rate: null, start_date: d(subMonths(now, 7)), contract_end: d(addDays(now, 21)), status: 'active', health: 'good', match_text: 'NORTHWIND', notes: 'Paid ads + landing pages. Loves weekly Loom updates.' },
    { name: 'James Carter', company: 'Carter & Co Roofing', email: 'james@carterroofing.co.uk', phone: null, billing_type: 'retainer', monthly_fee: 1500, project_value: null, hourly_rate: null, start_date: d(subMonths(now, 4)), contract_end: d(addDays(now, 95)), status: 'active', health: 'watch', match_text: 'CARTER', notes: 'Lead gen for residential jobs.' },
    { name: 'Priya Shah', company: 'Glow Aesthetics', email: 'priya@glowclinic.uk', phone: null, billing_type: 'retainer', monthly_fee: 2200, project_value: null, hourly_rate: null, start_date: d(subMonths(now, 2)), contract_end: d(addDays(now, 150)), status: 'active', health: 'good', match_text: 'GLOW AESTHETICS', notes: null },
    { name: 'Tom Hughes', company: 'Peak Fitness', email: 'tom@peakfit.uk', phone: null, billing_type: 'project', monthly_fee: null, project_value: 3500, hourly_rate: null, start_date: d(subMonths(now, 1)), contract_end: null, status: 'active', health: 'good', match_text: 'PEAK FITNESS', notes: 'Website rebuild + booking funnel.' },
  ])

  // Hand-picked leads that the tasks, meetings and notes below refer to.
  const named: [string, string, string, Stage, number, number | null, number][] = [
    // name, company, channel, stage, value, follow-up (days from now), days since first contact
    ['Oliver Grant', 'Grant Plumbing', 'email', 'replied', 1200, 0, 3],
    ['Emma Wilson', 'Bloom Florists', 'linkedin', 'replied', 900, 1, 6],
    ['Daniel Price', 'Price Estate Agents', 'email', 'replied', 2000, -2, 8],
    ['Chloe Evans', 'Evans Law', 'linkedin', 'call', 2500, 0, 12],
    ['Ryan Cooper', 'Kitchen showroom funnel', 'upwork', 'call', 1500, 2, 9],
    ['Megan Lewis', 'Lewis Physio', 'email', 'proposal', 1800, -1, 15],
    ['Harry Ward', 'Ward Builders', 'linkedin', 'proposal', 3000, 3, 18],
    ['Sophie Turner', 'Turner Vets', 'email', 'won', 2200, null, 30],
    ['Jack Robinson', 'Robinson Cars', 'email', 'lost', 1000, null, 25],
  ]
  const ORDER: Stage[] = ['sent', 'replied', 'call', 'proposal', 'won']
  const stamps = (stage: Stage, startAgo: number, channel: string) => {
    const out: Partial<Record<'sent_at' | 'replied_at' | 'call_at' | 'proposal_at' | 'closed_at', string>> = {}
    const keys = ['sent_at', 'replied_at', 'call_at', 'proposal_at', 'closed_at'] as const
    const last = stage === 'lost' ? 2 : ORDER.indexOf(stage)
    let ago = startAgo
    for (let i = channel === 'email' ? 1 : 0; i <= last; i++) { out[keys[i]] = d(subDays(now, Math.max(0, ago))); ago -= 1 + Math.floor(r() * 4) }
    if (stage === 'lost') out.closed_at = d(subDays(now, Math.max(0, ago)))
    return out
  }
  const leads = await db.insert('leads', named.map(([name, company, source, stage, value, fu, ago]) => ({
    name: source === 'upwork' ? company : name, company: source === 'upwork' ? name : company, email: null, phone: null,
    website: source === 'linkedin' ? `linkedin.com/in/${name.toLowerCase().replace(' ', '-')}` : source === 'upwork' ? 'upwork.com/jobs/~01a2b3c4' : null,
    source, stage, value, value_type: source === 'upwork' ? 'one_off' as const : 'monthly' as const,
    next_follow_up: fu == null ? null : d(addDays(now, fu)), lost_reason: stage === 'lost' ? 'Went with a cheaper freelancer' : null,
    notes: null, client_id: null, stage_changed_at: subDays(now, Math.floor(r() * 5)).toISOString(),
    campaign: source === 'email' ? 'Local services UK' : null, template: source === 'email' ? 'Case study' : null,
    message_type: source === 'linkedin' ? 'dm' : null, connects: source === 'upwork' ? 16 : null,
    ...stamps(stage, ago, source),
  })))

  await db.insert('activities', [
    { lead_id: leads[3].id, client_id: null, type: 'call', body: 'Discovery call: wants 15 consults/month. Budget ~£2.5k. Send case study.', occurred_at: subDays(now, 2).toISOString() },
    { lead_id: leads[5].id, client_id: null, type: 'email', body: 'Sent proposal: 3-month retainer, £1,800/mo.', occurred_at: subDays(now, 4).toISOString() },
    { lead_id: null, client_id: clients[0].id, type: 'call', body: 'Monthly review. CPL down 18%. Renewal chat next month.', occurred_at: subDays(now, 6).toISOString() },
  ])

  // 60 days of outreach. Email = daily counters + a record per reply; Upwork & LinkedIn = a record per message.
  const FIRST = ['James', 'Olivia', 'Liam', 'Amelia', 'Noah', 'Isla', 'George', 'Ava', 'Arthur', 'Mia', 'Leo', 'Grace', 'Oscar', 'Freya', 'Henry', 'Lily', 'Jacob', 'Ella', 'Alfie', 'Poppy']
  const LAST = ['Smith', 'Jones', 'Taylor', 'Brown', 'Davies', 'Evans', 'Wilson', 'Thomas', 'Roberts', 'Walker', 'Wright', 'Hall', 'Green', 'Hughes', 'Clarke']
  const BIZ = ['Dental', 'Physio', 'Roofing', 'Aesthetics', 'Plumbing', 'Law', 'Estate Agents', 'Gym', 'Vets', 'Kitchens', 'Opticians', 'Electrical']
  const JOBS = ['Facebook ads manager for clinic', 'Google Ads setup for local trades', 'Landing page + funnel build', 'Lead gen for B2B SaaS', 'GoHighLevel automation expert', 'Shopify store CRO audit', 'Cold email infrastructure setup', 'Appointment setting for dental', 'Meta ads for e-commerce brand', 'Website redesign (Webflow)']
  const pick = <T,>(a: T[]) => a[Math.floor(r() * a.length)]
  const person = () => `${pick(FIRST)} ${pick(LAST)}`
  const company = () => `${pick(LAST)} ${pick(BIZ)}`
  const CAMPAIGNS = ['Dentists Q4', 'Roofers UK', 'Clinics: Loom audit']
  const TEMPLATES = ['Case study', 'Loom audit', 'Short question']
  const TYPES = ['connection', 'dm', 'dm', 'inmail']
  const FU: Record<string, number> = { upwork: 3, linkedin: 4 }

  const logs: NewRow<'outreach_logs'>[] = []
  const gen: NewRow<'leads'>[] = []
  const progress = (channel: string, base: Omit<NewRow<'leads'>, 'stage' | 'stage_changed_at' | 'next_follow_up' | 'lost_reason'>, sentDay: number, replyP: number) => {
    const at = (n: number) => d(subDays(now, Math.max(0, n)))
    const row: NewRow<'leads'> = { ...base, stage: 'sent', stage_changed_at: subDays(now, sentDay).toISOString(), next_follow_up: null, lost_reason: null }
    if (channel !== 'email') row.sent_at = at(sentDay)
    const replied = channel === 'email' || r() < replyP
    if (!replied) {
      if (sentDay > 8) Object.assign(row, { stage: 'lost', closed_at: at(sentDay - 8), lost_reason: 'No reply' })
      else {
        const fu = sentDay - FU[channel] // days ago the nudge became due (negative = future)
        row.next_follow_up = fu > 0 && r() < 0.75 ? d(addDays(now, 1 + Math.floor(r() * 3))) : d(subDays(now, fu))
      }
      gen.push(row); return
    }
    let day = sentDay - (channel === 'email' ? 0 : 1 + Math.floor(r() * 3))
    if (day < 0) { gen.push({ ...row, next_follow_up: d(addDays(now, 1)) }); return }
    Object.assign(row, { stage: 'replied', replied_at: at(day), next_follow_up: d(subDays(now, day - 2)) })
    const steps: [Stage, 'call_at' | 'proposal_at' | 'closed_at', number][] = [['call', 'call_at', 0.45], ['proposal', 'proposal_at', 0.6], ['won', 'closed_at', 0.45]]
    for (const [st, key, p] of steps) {
      const nd = day - (1 + Math.floor(r() * 5))
      if (nd < 0) break
      if (r() > p) { if (day > 6) Object.assign(row, { stage: 'lost', closed_at: at(day - 5), lost_reason: pick(['Went quiet', 'Budget', 'Chose someone else']), next_follow_up: null }); break }
      day = nd
      Object.assign(row, { stage: st, [key]: at(day), next_follow_up: st === 'won' ? null : d(subDays(now, day - 3)) })
    }
    row.stage_changed_at = subDays(now, Math.max(0, day)).toISOString()
    gen.push(row)
  }

  for (let i = 60; i >= 1; i--) {
    const day = subDays(now, i)
    if (day.getDay() === 0 || day.getDay() === 6) continue
    const e = 35 + Math.floor(r() * 25)
    logs.push({ date: d(day), channel: 'email', sent: e, replies: 0, calls_booked: 0 })
    for (let k = 0; k < Math.round(e * (0.02 + r() * 0.03)); k++) {
      progress('email', { name: person(), company: company(), email: null, phone: null, website: null, source: 'email', value: 1000 + Math.round(r() * 15) * 100, value_type: 'monthly', notes: null, client_id: null, campaign: pick(CAMPAIGNS), template: pick(TEMPLATES), message_type: null, connects: null }, i, 1)
    }
    for (let k = 0; k < 2 + Math.floor(r() * 3); k++) {
      progress('upwork', { name: pick(JOBS), company: null, email: null, phone: null, website: 'upwork.com/jobs/~0' + Math.floor(r() * 1e9).toString(16), source: 'upwork', value: 300 + Math.round(r() * 27) * 100, value_type: 'one_off', notes: null, client_id: null, campaign: null, template: null, message_type: null, connects: 8 + Math.floor(r() * 5) * 4 }, i, 0.14)
    }
    for (let k = 0; k < 6 + Math.floor(r() * 6); k++) {
      const n = person()
      progress('linkedin', { name: n, company: company(), email: null, phone: null, website: `linkedin.com/in/${n.toLowerCase().replace(' ', '-')}-${Math.floor(r() * 900 + 100)}`, source: 'linkedin', value: 900 + Math.round(r() * 15) * 100, value_type: 'monthly', notes: null, client_id: null, campaign: null, template: null, message_type: pick(TYPES), connects: null }, i, 0.08)
    }
  }
  // A few sent today so "Log today" isn't empty
  for (let k = 0; k < 2; k++) gen.push({ name: pick(JOBS), company: null, email: null, phone: null, website: null, source: 'upwork', stage: 'sent', value: 800, value_type: 'one_off', next_follow_up: d(addDays(now, 3)), lost_reason: null, notes: null, client_id: null, connects: 16, sent_at: d(now), stage_changed_at: now.toISOString() })
  await db.insert('outreach_logs', logs)
  await db.insert('leads', gen)

  // Transactions — 7 months
  const txs: NewRow<'transactions'>[] = []
  const tx = (scope: Scope, date: Date, amount: number, who: string, category: string | null, client_id: string | null = null) =>
    txs.push({ scope, date: d(date), amount: Math.round(amount * 100) / 100, description: who, counterparty: who, reference: null, category_id: category ? cat(scope, category) : null, client_id, source: 'manual', external_id: null, notes: null })
  for (let m = 6; m >= 0; m--) {
    const ms = startOfMonth(subMonths(now, m))
    const day = (n: number) => { const x = addDays(ms, n - 1); return x > now ? null : x }
    const pay = (n: number, a: number, who: string, c: string | null, cl?: string) => { const x = day(n); if (x) tx('business', x, a, who, c, cl ?? null) }
    if (m <= 6) pay(1, 1800, 'NORTHWIND DENTAL LTD', 'Client payments', clients[0].id)
    if (m <= 3) pay(3, 1500, 'CARTER & CO ROOFING', 'Client payments', clients[1].id)
    if (m <= 1) pay(5, 2200, 'GLOW AESTHETICS', 'Client payments', clients[2].id)
    if (m === 1) pay(12, 1750, 'PEAK FITNESS LTD', 'Client payments', clients[3].id)
    pay(2, -49, 'Notion', 'Software & tools'); pay(4, -97, 'GoHighLevel', 'Software & tools'); pay(6, -37, 'Instantly', 'Software & tools')
    pay(8, -20.4, 'Google Workspace', 'Software & tools'); pay(10, -(300 + r() * 400), 'Upwork contractor', 'Contractors')
    pay(14, -(150 + r() * 250), 'Meta Ads', 'Advertising'); pay(18, -18, 'Vodafone', 'Phone & internet')
    pay(25, -2000, 'Transfer to personal', 'Owner drawings'); pay(20, -(20 + r() * 40), 'Pret A Manger', 'Meals & entertainment')
    const p = (n: number, a: number, who: string, c: string | null) => { const x = day(n); if (x) tx('personal', x, a, who, c) }
    p(25, 2000, 'Scale Storm', 'Income'); p(1, -1150, 'Rent', 'Rent & mortgage'); p(3, -142, 'Octopus Energy', 'Bills')
    p(4, -32, 'Council tax', 'Bills'); p(6, -10.99, 'Spotify', 'Subscriptions'); p(7, -15.99, 'Netflix', 'Subscriptions'); p(9, -35, 'PureGym', 'Health & fitness')
    for (let w = 0; w < 4; w++) { p(2 + w * 7, -(45 + r() * 40), w % 2 ? 'Tesco' : 'Sainsburys', 'Groceries'); p(5 + w * 7, -(12 + r() * 35), ['Nandos', 'Dishoom', 'Wagamama', 'Deliveroo'][w], 'Eating out'); p(4 + w * 7, -(8 + r() * 20), 'TfL', 'Transport') }
    p(15, -(30 + r() * 120), 'Amazon', 'Shopping'); p(26, -300, 'To savings', 'Transfers & savings')
  }
  // A few uncategorised to show the review flow
  tx('personal', subDays(now, 1), -23.5, 'SQ *COFFEE LAB', null)
  tx('business', subDays(now, 2), -12, 'CANVA', null)
  await db.insert('transactions', txs)

  await db.insert('subscriptions', [
    { scope: 'business', name: 'GoHighLevel', amount: 97, cycle: 'monthly', next_date: d(addDays(now, 9)), category_id: cat('business', 'Software & tools'), active: true, notes: null },
    { scope: 'business', name: 'Notion', amount: 49, cycle: 'monthly', next_date: d(addDays(now, 3)), category_id: cat('business', 'Software & tools'), active: true, notes: null },
    { scope: 'business', name: 'Instantly', amount: 37, cycle: 'monthly', next_date: d(addDays(now, 12)), category_id: cat('business', 'Software & tools'), active: true, notes: null },
    { scope: 'personal', name: 'Netflix', amount: 15.99, cycle: 'monthly', next_date: d(addDays(now, 5)), category_id: cat('personal', 'Subscriptions'), active: true, notes: null },
    { scope: 'personal', name: 'Spotify', amount: 10.99, cycle: 'monthly', next_date: d(addDays(now, 2)), category_id: cat('personal', 'Subscriptions'), active: true, notes: null },
    { scope: 'personal', name: 'Amazon Prime', amount: 95, cycle: 'yearly', next_date: d(addDays(now, 80)), category_id: cat('personal', 'Subscriptions'), active: true, notes: null },
  ])

  await db.insert('savings_goals', [
    { name: 'Emergency fund', target: 10000, saved: 6400, target_date: d(addDays(now, 120)), color: '#34d399' },
    { name: 'House deposit', target: 30000, saved: 8200, target_date: d(addDays(now, 700)), color: '#818cf8' },
  ])
  await db.insert('net_worth_items', [
    { name: 'Starling personal', kind: 'asset', grp: 'cash', balance: 2840 },
    { name: 'Starling business', kind: 'asset', grp: 'cash', balance: 9120 },
    { name: 'Savings (Marcus)', kind: 'asset', grp: 'savings', balance: 14600 },
    { name: 'Stocks & shares ISA', kind: 'asset', grp: 'investments', balance: 11250 },
    { name: 'Car finance', kind: 'liability', grp: 'loans', balance: 6300 },
    { name: 'Credit card', kind: 'liability', grp: 'credit', balance: 450 },
  ])
  await db.insert('net_worth_snapshots', Array.from({ length: 6 }, (_, i) => ({
    month: d(startOfMonth(subMonths(now, 6 - i))), assets: 28000 + i * 1700 + Math.round(r() * 600), liabilities: 8200 - i * 250,
  })))

  await db.insert('goals', [
    { title: 'Hit £10k MRR', metric: 'mrr', target: 10000, current: 0, unit: '£', deadline: d(addDays(now, 180)), done: false },
    { title: 'Collect £8k this month', metric: 'cash_month', target: 8000, current: 0, unit: '£', deadline: null, done: false },
    { title: 'Send 300 cold messages this week', metric: 'outreach_week', target: 300, current: 0, unit: null, deadline: null, done: false },
    { title: 'Read 20 books this year', metric: 'manual', target: 20, current: 13, unit: 'books', deadline: d(new Date(now.getFullYear(), 11, 31)), done: false },
  ])

  // Habit history, last 30 days
  const habits = await db.list('habits')
  const hl: NewRow<'habit_logs'>[] = []
  for (let i = 30; i >= 1; i--) {
    const date = d(subDays(now, i))
    for (const h of habits) {
      if (r() < 0.1) continue
      const value = h.type === 'time' ? `0${5 + Math.floor(r() * 2.2)}:${String(Math.floor(r() * 6) * 10).padStart(2, '0')}` : h.type === 'number' ? String(Math.round((1 + r() * 4) * 2) / 2) : String(r() > 0.3)
      hl.push({ habit_id: h.id, date, value, success: habitSuccess(h, value) })
    }
  }
  await db.insert('habit_logs', hl)
  await db.insert('checkins', Array.from({ length: 12 }, (_, i) => ({ date: d(subDays(now, i + 1)), completed_at: subDays(now, i + 1).toISOString(), note: null })))

  await db.insert('tasks', [
    { title: 'Send Northwind monthly report', notes: null, due_date: d(now), priority: 'high', done: false, done_at: null, client_id: clients[0].id, lead_id: null },
    { title: 'New ad creatives for Carter & Co', notes: null, due_date: d(addDays(now, 1)), priority: 'normal', done: false, done_at: null, client_id: clients[1].id, lead_id: null },
    { title: 'Follow up proposal with Megan', notes: null, due_date: d(subDays(now, 1)), priority: 'high', done: false, done_at: null, client_id: null, lead_id: leads[5].id },
    { title: 'Peak Fitness: booking page QA', notes: null, due_date: d(addDays(now, 3)), priority: 'normal', done: false, done_at: null, client_id: clients[3].id, lead_id: null },
    { title: 'Write 3 new cold email variants', notes: null, due_date: null, priority: 'low', done: false, done_at: null, client_id: null, lead_id: null },
  ])
  await db.insert('notes', [
    { scope: 'business', title: 'Discovery call script', pinned: true, client_id: null, body: '1. What made you reply?\n2. How do you get customers today?\n3. What does a new customer make you?\n4. What have you tried that didn’t work?\n5. If we fixed this, what changes in 90 days?\n\nClose: “Want me to send a plan with numbers by Friday?”' },
    { scope: 'business', title: 'Offer ideas for Q1', pinned: false, client_id: null, body: 'Productise the dental funnel: £1.5k setup + £1.2k/mo.\nPerformance kicker: £50 per booked consult over 20/mo.\nCase study video with Northwind.' },
    { scope: 'business', title: 'Northwind: renewal prep', pinned: false, client_id: clients[0].id, body: 'CPL down 18% since Sep. Ask for 12-month term + 10% increase.\nThey want Loom updates weekly, not fortnightly.' },
    { scope: 'personal', title: '2027 goals', pinned: true, client_id: null, body: 'Run a half marathon (spring).\nHouse deposit £30k.\nTwo proper holidays, no laptop.' },
    { scope: 'personal', title: 'Books to read', pinned: false, client_id: null, body: '$100M Offers\nThe Mom Test\nAtomic Habits (re-read)\nShoe Dog' },
  ])
  const at = (days: number, h: number) => { const x = addDays(now, days); x.setHours(h, 0, 0, 0); return x.toISOString() }
  await db.insert('meetings', [
    { title: 'Discovery call: Cooper Kitchens', lead_id: leads[4].id, client_id: null, starts_at: at(1, 11), duration_min: 30, location: 'Google Meet', notes: null, outcome: null },
    { title: 'Monthly review: Glow Aesthetics', lead_id: null, client_id: clients[2].id, starts_at: at(2, 14), duration_min: 45, location: 'Zoom', notes: null, outcome: null },
    { title: 'Proposal walkthrough: Evans Law', lead_id: leads[3].id, client_id: null, starts_at: at(-3, 10), duration_min: 30, location: 'Google Meet', notes: 'Wants case studies from legal sector.', outcome: 'Moving to proposal' },
  ])
}
