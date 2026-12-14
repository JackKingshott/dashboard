'use client'

import { addDays, format, startOfMonth, subDays, subMonths } from 'date-fns'
import type { Db } from './adapter'
import type { Category, NewRow, Scope } from './types'
import { DEFAULT_CATEGORIES, DEFAULT_HABITS } from '@/lib/finance/defaults'
import { habitSuccess } from '@/lib/metrics'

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

  const leadRows: NewRow<'leads'>[] = [
    ['Oliver Grant', 'Grant Plumbing', 'email', 'lead', 1200, 0],
    ['Emma Wilson', 'Bloom Florists', 'linkedin', 'lead', 900, 1],
    ['Daniel Price', 'Price Estate Agents', 'email', 'lead', 2000, -2],
    ['Chloe Evans', 'Evans Law', 'linkedin', 'call', 2500, 0],
    ['Ryan Cooper', 'Cooper Kitchens', 'other', 'call', 1500, 2],
    ['Megan Lewis', 'Lewis Physio', 'email', 'proposal', 1800, -1],
    ['Harry Ward', 'Ward Builders', 'linkedin', 'proposal', 3000, 3],
    ['Sophie Turner', 'Turner Vets', 'email', 'won', 2200, null],
    ['Jack Robinson', 'Robinson Cars', 'email', 'lost', 1000, null],
  ].map(([name, company, source, stage, value, fu]) => ({
    name: name as string, company: company as string, email: null, phone: null, website: null,
    source: source as string, stage: stage as NewRow<'leads'>['stage'], value: value as number, value_type: 'monthly' as const,
    next_follow_up: fu == null ? null : d(addDays(now, fu as number)), lost_reason: stage === 'lost' ? 'Went with a cheaper freelancer' : null,
    notes: null, client_id: null, stage_changed_at: subDays(now, Math.floor(r() * 10)).toISOString(),
  }))
  const leads = await db.insert('leads', leadRows)

  await db.insert('activities', [
    { lead_id: leads[3].id, client_id: null, type: 'call', body: 'Discovery call: wants 15 consults/month. Budget ~£2.5k. Send case study.', occurred_at: subDays(now, 2).toISOString() },
    { lead_id: leads[5].id, client_id: null, type: 'email', body: 'Sent proposal: 3-month retainer, £1,800/mo.', occurred_at: subDays(now, 4).toISOString() },
    { lead_id: null, client_id: clients[0].id, type: 'call', body: 'Monthly review. CPL down 18%. Renewal chat next month.', occurred_at: subDays(now, 6).toISOString() },
  ])

  // Outreach for the last 60 days (weekdays)
  const logs: NewRow<'outreach_logs'>[] = []
  for (let i = 60; i >= 1; i--) {
    const day = subDays(now, i)
    if (day.getDay() === 0 || day.getDay() === 6) continue
    const e = 30 + Math.floor(r() * 30), l = 10 + Math.floor(r() * 15), o = Math.floor(r() * 6)
    logs.push(
      { date: d(day), channel: 'email', sent: e, replies: Math.floor(e * (0.02 + r() * 0.05)), calls_booked: r() > 0.75 ? 1 : 0 },
      { date: d(day), channel: 'linkedin', sent: l, replies: Math.floor(l * (0.05 + r() * 0.1)), calls_booked: r() > 0.85 ? 1 : 0 },
      { date: d(day), channel: 'other', sent: o, replies: Math.floor(o * r() * 0.5), calls_booked: r() > 0.9 ? 1 : 0 },
    )
  }
  await db.insert('outreach_logs', logs)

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
  const at = (days: number, h: number) => { const x = addDays(now, days); x.setHours(h, 0, 0, 0); return x.toISOString() }
  await db.insert('meetings', [
    { title: 'Discovery call: Cooper Kitchens', lead_id: leads[4].id, client_id: null, starts_at: at(1, 11), duration_min: 30, location: 'Google Meet', notes: null, outcome: null },
    { title: 'Monthly review: Glow Aesthetics', lead_id: null, client_id: clients[2].id, starts_at: at(2, 14), duration_min: 45, location: 'Zoom', notes: null, outcome: null },
    { title: 'Proposal walkthrough: Evans Law', lead_id: leads[3].id, client_id: null, starts_at: at(-3, 10), duration_min: 30, location: 'Google Meet', notes: 'Wants case studies from legal sector.', outcome: 'Moving to proposal' },
  ])
}
