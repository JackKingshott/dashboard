'use client'

import { useMemo } from 'react'
import { useRows } from '@/lib/db/hooks'
import type { Category, Scope, Transaction } from '@/lib/db/types'

/** All transactions + categories for one side of the books. */
export function useBooks(scope: Scope) {
  const { data: all, loading } = useRows('transactions', { order: [{ col: 'date', asc: false }, { col: 'created_at', asc: false }] })
  const { data: allCats } = useRows('categories', { order: [{ col: 'sort' }] })
  return useMemo(() => {
    const txs = all.filter((t) => t.scope === scope)
    const cats = allCats.filter((c) => c.scope === scope)
    const byId = new Map(cats.map((c) => [c.id, c]))
    return { txs, cats, byId, loading }
  }, [all, allCats, scope, loading])
}

export function CatDot({ cat }: { cat?: Category | null }) {
  return <span className="size-2 shrink-0 rounded-full" style={{ background: cat?.color ?? 'var(--faint)' }} />
}

export const isTransfer = (t: Transaction, byId: Map<string, Category>) => !!t.category_id && byId.get(t.category_id)?.kind === 'transfer'
