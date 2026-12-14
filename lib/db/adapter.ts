'use client'

import type { SupabaseClient } from '@supabase/supabase-js'
import { createClient } from '@/lib/supabase/client'
import { isCloud } from '@/lib/env'
import { USER_KEYED, type NewRow, type Row, type Table } from './types'

export type Op = 'eq' | 'neq' | 'gte' | 'lte' | 'gt' | 'lt' | 'in' | 'is'
export interface Filter { col: string; op: Op; value: unknown }
export interface Query {
  filters?: Filter[]
  order?: { col: string; asc?: boolean }[]
  limit?: number
}

export interface Db {
  readonly mode: 'cloud' | 'demo'
  list<T extends Table>(table: T, q?: Query): Promise<Row<T>[]>
  insert<T extends Table>(table: T, rows: NewRow<T> | NewRow<T>[]): Promise<Row<T>[]>
  update<T extends Table>(table: T, id: string, patch: Partial<Row<T>>): Promise<Row<T>>
  updateMany<T extends Table>(table: T, ids: string[], patch: Partial<Row<T>>): Promise<void>
  remove(table: Table, id: string | string[]): Promise<void>
  upsert<T extends Table>(table: T, rows: Partial<Row<T>> | Partial<Row<T>>[], onConflict: string): Promise<Row<T>[]>
}

const touch = (table: Table) =>
  ['clients', 'leads', 'settings', 'outreach_logs', 'net_worth_items', 'notes'].includes(table)
    ? { updated_at: new Date().toISOString() }
    : {}

/** Postgres returns "…+00:00" timestamps; use the same ISO "…Z" form as the rest of the app. */
function normalise<R>(row: R): R {
  const r = row as Record<string, unknown>
  for (const k in r) {
    const v = r[k]
    if (typeof v === 'string' && k.endsWith('_at') && v.length > 10) r[k] = new Date(v).toISOString()
  }
  return row
}

// ─── Supabase (cloud) ───────────────────────────────────────────────
class SupabaseDb implements Db {
  readonly mode = 'cloud' as const
  private sb: SupabaseClient
  private uid: string | null = null
  constructor() { this.sb = createClient() }

  private async userId() {
    if (!this.uid) {
      const { data } = await this.sb.auth.getSession()
      this.uid = data.session?.user.id ?? null
    }
    return this.uid
  }

  async list<T extends Table>(table: T, q: Query = {}) {
    // Supabase caps a response at 1000 rows, so page through.
    const out: Row<T>[] = []
    const page = 1000
    for (let from = 0; ; from += page) {
      let req = this.sb.from(table).select('*')
      for (const f of q.filters ?? []) {
        if (f.op === 'in') req = req.in(f.col, f.value as unknown[])
        else if (f.op === 'is') req = req.is(f.col, f.value as null)
        else req = req.filter(f.col, f.op, f.value)
      }
      for (const o of q.order ?? []) req = req.order(o.col, { ascending: o.asc ?? true })
      const to = q.limit ? Math.min(from + page, q.limit) - 1 : from + page - 1
      const { data, error } = await req.range(from, to)
      if (error) throw error
      out.push(...(data as Row<T>[]).map(normalise))
      if (!data || data.length < page || (q.limit && out.length >= q.limit)) break
    }
    return out
  }

  async insert<T extends Table>(table: T, rows: NewRow<T> | NewRow<T>[]) {
    const { data, error } = await this.sb.from(table).insert(rows as object).select()
    if (error) throw error
    return (data as Row<T>[]).map(normalise)
  }

  async update<T extends Table>(table: T, id: string, patch: Partial<Row<T>>) {
    const { data, error } = await this.sb.from(table).update({ ...patch, ...touch(table) }).eq('id', id).select().single()
    if (error) throw error
    return data as Row<T>
  }

  async updateMany<T extends Table>(table: T, ids: string[], patch: Partial<Row<T>>) {
    for (let i = 0; i < ids.length; i += 200) {
      const { error } = await this.sb.from(table).update({ ...patch, ...touch(table) }).in('id', ids.slice(i, i + 200))
      if (error) throw error
    }
  }

  async remove(table: Table, id: string | string[]) {
    const ids = Array.isArray(id) ? id : [id]
    for (let i = 0; i < ids.length; i += 200) {
      const { error } = await this.sb.from(table).delete().in('id', ids.slice(i, i + 200))
      if (error) throw error
    }
  }

  async upsert<T extends Table>(table: T, rows: Partial<Row<T>> | Partial<Row<T>>[], onConflict: string) {
    const list = (Array.isArray(rows) ? rows : [rows]).map((r) => ({ ...r, ...touch(table) }))
    if (USER_KEYED.includes(table)) {
      const uid = await this.userId()
      for (const r of list) (r as Record<string, unknown>).user_id ??= uid
    }
    const { data, error } = await this.sb.from(table).upsert(list as object[], { onConflict }).select()
    if (error) throw error
    return data as Row<T>[]
  }
}

// ─── Demo (this browser only) ───────────────────────────────────────
const KEY = (t: Table) => `ss:demo:${t}`
const uuid = () => crypto.randomUUID()

function match(row: Record<string, unknown>, f: Filter) {
  const v = row[f.col] as never
  switch (f.op) {
    case 'eq': return v === f.value
    case 'neq': return v !== f.value
    case 'gte': return v != null && v >= (f.value as never)
    case 'lte': return v != null && v <= (f.value as never)
    case 'gt': return v != null && v > (f.value as never)
    case 'lt': return v != null && v < (f.value as never)
    case 'in': return (f.value as unknown[]).includes(v)
    case 'is': return v == null
  }
}

export class LocalDb implements Db {
  readonly mode = 'demo' as const
  read<T extends Table>(t: T): Row<T>[] {
    if (typeof window === 'undefined') return []
    try { return JSON.parse(localStorage.getItem(KEY(t)) ?? '[]') } catch { return [] }
  }
  write(t: Table, rows: unknown[]) { localStorage.setItem(KEY(t), JSON.stringify(rows)) }

  async list<T extends Table>(table: T, q: Query = {}) {
    let rows = this.read(table).filter((r) => (q.filters ?? []).every((f) => match(r as never, f)))
    for (const o of [...(q.order ?? [])].reverse()) {
      rows = [...rows].sort((a, b) => {
        const x = (a as never)[o.col] as string | number, y = (b as never)[o.col] as string | number
        if (x === y) return 0
        if (x == null) return 1
        if (y == null) return -1
        return (x < y ? -1 : 1) * (o.asc === false ? -1 : 1)
      })
    }
    return q.limit ? rows.slice(0, q.limit) : rows
  }

  async insert<T extends Table>(table: T, input: NewRow<T> | NewRow<T>[]) {
    const now = new Date().toISOString()
    const created = (Array.isArray(input) ? input : [input]).map(
      (r) => ({ id: uuid(), user_id: 'demo', created_at: now, ...touch(table), ...r }) as unknown as Row<T>,
    )
    this.write(table, [...this.read(table), ...created])
    return created
  }

  async update<T extends Table>(table: T, id: string, patch: Partial<Row<T>>) {
    let updated: Row<T> | undefined
    const rows = this.read(table).map((r) => (r.id === id ? (updated = { ...r, ...patch, ...touch(table) }) : r))
    this.write(table, rows)
    if (!updated) throw new Error('Not found')
    return updated
  }

  async updateMany<T extends Table>(table: T, ids: string[], patch: Partial<Row<T>>) {
    const set = new Set(ids)
    this.write(table, this.read(table).map((r) => (set.has(r.id) ? { ...r, ...patch, ...touch(table) } : r)))
  }

  async remove(table: Table, id: string | string[]) {
    const ids = new Set(Array.isArray(id) ? id : [id])
    this.write(table, this.read(table).filter((r) => !ids.has(r.id)))
  }

  async upsert<T extends Table>(table: T, input: Partial<Row<T>> | Partial<Row<T>>[], onConflict: string) {
    const cols = onConflict.split(',').map((c) => c.trim()).filter((c) => c !== 'user_id')
    const rows = this.read(table)
    const out: Row<T>[] = []
    for (const r of Array.isArray(input) ? input : [input]) {
      const i = rows.findIndex((x) => cols.every((c) => (x as never)[c] === (r as never)[c]))
      const merged = (i >= 0
        ? { ...rows[i], ...r, ...touch(table) }
        : { id: uuid(), user_id: 'demo', created_at: new Date().toISOString(), ...touch(table), ...r }) as Row<T>
      if (i >= 0) rows[i] = merged
      else rows.push(merged)
      out.push(merged)
    }
    this.write(table, rows)
    return out
  }
}

let instance: Db | null = null
export function getDb(): Db {
  if (!instance) instance = isCloud ? new SupabaseDb() : new LocalDb()
  return instance
}
