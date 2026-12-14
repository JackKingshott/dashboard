'use client'

import { useCallback, useMemo } from 'react'
import { useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { getDb, type Query } from './adapter'
import type { NewRow, Row, Table } from './types'

export const qk = (table: Table, q?: Query) => (q ? [table, q] : [table])

export function useRows<T extends Table>(table: T, q?: Query, opts: { enabled?: boolean } = {}) {
  const res = useQuery({
    queryKey: qk(table, q),
    queryFn: () => getDb().list(table, q),
    enabled: opts.enabled ?? true,
  })
  return { ...res, data: (res.data ?? []) as Row<T>[], loading: res.isPending && (opts.enabled ?? true) }
}

function patchCache<T extends Table>(qc: QueryClient, table: T, fn: (rows: Row<T>[]) => Row<T>[]) {
  qc.setQueriesData<Row<T>[]>({ queryKey: [table] }, (old) => (old ? fn(old) : old))
}

const fail = (e: unknown) => {
  const msg = e instanceof Error ? e.message : typeof e === 'object' && e && 'message' in e ? String((e as { message: unknown }).message) : 'Something went wrong'
  toast.error(msg)
  throw e
}

/** Create / update / delete with instant UI (optimistic) and automatic refresh. */
export function useMutate<T extends Table>(table: T) {
  const qc = useQueryClient()
  const refresh = useCallback(() => qc.invalidateQueries({ queryKey: [table] }), [qc, table])

  return useMemo(() => ({
    insert: async (rows: NewRow<T> | NewRow<T>[]) => {
      try { const r = await getDb().insert(table, rows); await refresh(); return r } catch (e) { return fail(e) }
    },
    update: async (id: string, patch: Partial<Row<T>>) => {
      patchCache(qc, table, (rows) => rows.map((r) => (r.id === id ? { ...r, ...patch } : r)))
      try { const r = await getDb().update(table, id, patch); refresh(); return r } catch (e) { refresh(); return fail(e) }
    },
    updateMany: async (ids: string[], patch: Partial<Row<T>>) => {
      const set = new Set(ids)
      patchCache(qc, table, (rows) => rows.map((r) => (set.has(r.id) ? { ...r, ...patch } : r)))
      try { await getDb().updateMany(table, ids, patch); refresh() } catch (e) { refresh(); return fail(e) }
    },
    remove: async (id: string | string[]) => {
      const set = new Set(Array.isArray(id) ? id : [id])
      patchCache(qc, table, (rows) => rows.filter((r) => !set.has(r.id)))
      try { await getDb().remove(table, id); refresh() } catch (e) { refresh(); return fail(e) }
    },
    upsert: async (rows: Partial<Row<T>> | Partial<Row<T>>[], onConflict: string) => {
      try { const r = await getDb().upsert(table, rows, onConflict); refresh(); return r } catch (e) { return fail(e) }
    },
  }), [qc, table, refresh])
}

/** Per-user settings stored as key → JSON. */
export function useSetting<V>(key: string, fallback: V) {
  const { data, loading } = useRows('settings')
  const m = useMutate('settings')
  const row = data.find((r) => r.key === key)
  const value = (row?.value ?? fallback) as V
  const set = useCallback((v: V) => m.upsert({ key, value: v } as Partial<Row<'settings'>>, 'user_id,key'), [m, key])
  return [value, set, loading] as const
}
