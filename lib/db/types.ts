export type Scope = 'business' | 'personal'
export type Stage = 'sent' | 'replied' | 'call' | 'proposal' | 'won' | 'lost'

interface Base {
  id: string
  user_id?: string | null
  created_at?: string
}

export interface Setting extends Base {
  key: string
  value: unknown
  updated_at?: string
}

export interface Client extends Base {
  name: string
  company: string | null
  email: string | null
  phone: string | null
  billing_type: 'retainer' | 'project' | 'hourly'
  monthly_fee: number | null
  project_value: number | null
  hourly_rate: number | null
  start_date: string | null
  contract_end: string | null
  status: 'active' | 'paused' | 'churned'
  health: 'good' | 'watch' | 'at_risk'
  match_text: string | null
  notes: string | null
  updated_at?: string
}

export interface Lead extends Base {
  name: string
  company: string | null
  email: string | null
  phone: string | null
  website: string | null
  source: string | null
  stage: Stage
  value: number | null
  value_type: 'monthly' | 'one_off'
  next_follow_up: string | null
  lost_reason: string | null
  notes: string | null
  client_id: string | null
  campaign?: string | null
  template?: string | null
  message_type?: string | null
  connects?: number | null
  sent_at?: string | null
  replied_at?: string | null
  call_at?: string | null
  proposal_at?: string | null
  closed_at?: string | null
  stage_changed_at: string
  updated_at?: string
}

export interface Activity extends Base {
  lead_id: string | null
  client_id: string | null
  type: 'note' | 'call' | 'email' | 'meeting' | 'stage'
  body: string
  occurred_at: string
}

export interface Meeting extends Base {
  title: string
  lead_id: string | null
  client_id: string | null
  starts_at: string
  duration_min: number
  location: string | null
  notes: string | null
  outcome: string | null
}

export interface Task extends Base {
  title: string
  notes: string | null
  due_date: string | null
  priority: 'low' | 'normal' | 'high'
  done: boolean
  done_at: string | null
  client_id: string | null
  lead_id: string | null
}

export interface OutreachLog extends Base {
  date: string
  channel: string
  sent: number
  replies: number
  calls_booked: number
}

export interface Category extends Base {
  scope: Scope
  name: string
  kind: 'income' | 'expense' | 'transfer'
  color: string | null
  budget_monthly: number | null
  sort: number
  archived: boolean
}

export interface Transaction extends Base {
  scope: Scope
  date: string
  amount: number
  description: string | null
  counterparty: string | null
  reference: string | null
  category_id: string | null
  client_id: string | null
  source: 'manual' | 'csv' | 'starling'
  external_id: string | null
  notes: string | null
}

export interface CategoryRule extends Base {
  scope: Scope
  match: string
  category_id: string | null
  client_id: string | null
}

export interface Subscription extends Base {
  scope: Scope
  name: string
  amount: number
  cycle: 'weekly' | 'monthly' | 'yearly'
  next_date: string | null
  category_id: string | null
  active: boolean
  notes: string | null
}

export interface SavingsGoal extends Base {
  name: string
  target: number
  saved: number
  target_date: string | null
  color: string | null
}

export interface NetWorthItem extends Base {
  name: string
  kind: 'asset' | 'liability'
  grp: string
  balance: number
  updated_at?: string
}

export interface NetWorthSnapshot extends Base {
  month: string
  assets: number
  liabilities: number
}

export interface Goal extends Base {
  title: string
  metric: string
  target: number
  current: number
  unit: string | null
  deadline: string | null
  done: boolean
}

export interface Habit extends Base {
  name: string
  type: 'check' | 'time' | 'number'
  target: string | null
  direction: 'at_least' | 'at_most'
  unit: string | null
  sort: number
  active: boolean
}

export interface HabitLog extends Base {
  habit_id: string
  date: string
  value: string | null
  success: boolean
}

export interface Checkin extends Base {
  date: string
  completed_at: string
  note: string | null
}

export interface Note extends Base {
  scope: Scope
  title: string
  body: string
  pinned: boolean
  client_id: string | null
  updated_at?: string
}

export interface Routine extends Base {
  title: string
  /** 0 = Sunday … 5 = Friday, 6 = Saturday */
  weekday: number
  link: string | null
  notes: string | null
  active: boolean
  sort: number
}

export interface RoutineLog extends Base {
  routine_id: string
  /** Monday of the week it was done */
  week: string
  done_at: string
}

export interface TableMap {
  settings: Setting
  clients: Client
  leads: Lead
  activities: Activity
  meetings: Meeting
  tasks: Task
  outreach_logs: OutreachLog
  categories: Category
  transactions: Transaction
  category_rules: CategoryRule
  subscriptions: Subscription
  savings_goals: SavingsGoal
  net_worth_items: NetWorthItem
  net_worth_snapshots: NetWorthSnapshot
  goals: Goal
  habits: Habit
  habit_logs: HabitLog
  checkins: Checkin
  notes: Note
  routines: Routine
  routine_logs: RoutineLog
}

export type Table = keyof TableMap
export type Row<T extends Table> = TableMap[T]
/** What you pass when creating a row: no id/user/timestamps needed. */
export type NewRow<T extends Table> = Omit<Row<T>, 'id' | 'user_id' | 'created_at' | 'updated_at'> & { id?: string }

export const TABLES: Table[] = [
  'settings', 'clients', 'leads', 'activities', 'meetings', 'tasks', 'outreach_logs', 'categories',
  'transactions', 'category_rules', 'subscriptions', 'savings_goals', 'net_worth_items',
  'net_worth_snapshots', 'goals', 'habits', 'habit_logs', 'checkins', 'notes', 'routines', 'routine_logs',
]

/** Tables whose rows carry a user_id that is part of a unique key. */
export const USER_KEYED: Table[] = ['settings', 'outreach_logs', 'net_worth_snapshots', 'checkins']
