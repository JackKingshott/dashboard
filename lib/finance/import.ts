import type { Category, CategoryRule, Client, Scope, Transaction } from '@/lib/db/types'
import { categoryForStarling } from './defaults'

/** A bank line, before it becomes a Transaction. */
export interface BankLine {
  date: string // yyyy-MM-dd
  amount: number // + in, − out
  counterparty: string
  reference: string
  bankCategory: string | null
  external_id: string
}

// ─── CSV ────────────────────────────────────────────────────────────
export function parseCsv(text: string): string[][] {
  const rows: string[][] = []
  let row: string[] = [], field = '', quoted = false
  const src = text.replace(/^﻿/, '')
  for (let i = 0; i < src.length; i++) {
    const ch = src[i]
    if (quoted) {
      if (ch === '"' && src[i + 1] === '"') { field += '"'; i++ }
      else if (ch === '"') quoted = false
      else field += ch
    } else if (ch === '"') quoted = true
    else if (ch === ',') { row.push(field); field = '' }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && src[i + 1] === '\n') i++
      row.push(field); field = ''
      if (row.some((c) => c.trim())) rows.push(row)
      row = []
    } else field += ch
  }
  row.push(field)
  if (row.some((c) => c.trim())) rows.push(row)
  return rows
}

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec']

/** UK bank date formats: 31/01/2026, 31-01-2026, 2026-01-31, 31 Jan 2026 */
export function parseBankDate(s: string): string | null {
  const t = s.trim()
  let m = t.match(/^(\d{4})-(\d{2})-(\d{2})/)
  if (m) return `${m[1]}-${m[2]}-${m[3]}`
  m = t.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})$/)
  if (m) {
    const y = m[3].length === 2 ? `20${m[3]}` : m[3]
    return `${y}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`
  }
  m = t.match(/^(\d{1,2})\s+([A-Za-z]{3})[a-z]*\s+(\d{4})$/)
  if (m) {
    const mi = MONTHS.indexOf(m[2].toLowerCase())
    if (mi >= 0) return `${m[3]}-${String(mi + 1).padStart(2, '0')}-${m[1].padStart(2, '0')}`
  }
  return null
}

const num = (s: string | undefined) => {
  if (s == null) return NaN
  const c = s.replace(/[£,\s]/g, '').replace(/^\((.*)\)$/, '-$1')
  return c === '' ? NaN : parseFloat(c)
}

/** Small stable hash, so re-uploading the same CSV never duplicates rows. */
export function hash(s: string) {
  let h1 = 0x811c9dc5, h2 = 0x01000193
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i)
    h1 = Math.imul(h1 ^ c, 0x01000193) >>> 0
    h2 = Math.imul(h2 ^ c, 0x5bd1e995) >>> 0
  }
  return h1.toString(16).padStart(8, '0') + h2.toString(16).padStart(8, '0')
}

export interface CsvResult { lines: BankLine[]; skipped: number; error?: string }

/** Reads a Starling CSV export (and most other UK bank CSVs). */
export function parseBankCsv(text: string): CsvResult {
  const rows = parseCsv(text)
  const hi = rows.findIndex((r) => {
    const l = r.map((c) => c.trim().toLowerCase())
    return l.some((c) => c.includes('date')) && l.some((c) => /amount|paid in|paid out|money in|debit|credit/.test(c))
  })
  if (hi < 0) return { lines: [], skipped: 0, error: "Couldn't find a header row with Date and Amount columns." }

  const head = rows[hi].map((c) => c.trim().toLowerCase())
  const col = (...names: string[]) => head.findIndex((h) => names.some((n) => h === n || h.startsWith(n)))
  const iDate = col('date', 'transaction date')
  const iCp = col('counter party', 'counterparty', 'name', 'payee', 'description', 'merchant')
  const iRef = col('reference', 'memo', 'details')
  const iAmt = col('amount (gbp)', 'amount', 'value')
  const iIn = col('paid in', 'money in', 'credit')
  const iOut = col('paid out', 'money out', 'debit')
  const iBal = col('balance')
  const iCat = col('spending category', 'category')
  if (iDate < 0 || (iAmt < 0 && iIn < 0 && iOut < 0)) return { lines: [], skipped: 0, error: 'Missing a Date or Amount column.' }

  const lines: BankLine[] = []
  const seen = new Map<string, number>()
  let skipped = 0
  for (const r of rows.slice(hi + 1)) {
    const date = parseBankDate(r[iDate] ?? '')
    let amount = iAmt >= 0 ? num(r[iAmt]) : NaN
    if (Number.isNaN(amount)) {
      const a = num(r[iIn]), b = num(r[iOut])
      if (!Number.isNaN(a) && a !== 0) amount = Math.abs(a)
      else if (!Number.isNaN(b) && b !== 0) amount = -Math.abs(b)
    }
    if (!date || Number.isNaN(amount) || amount === 0) { skipped++; continue }
    amount = Math.round(amount * 100) / 100
    const counterparty = (r[iCp] ?? '').trim()
    const reference = iRef >= 0 && iRef !== iCp ? (r[iRef] ?? '').trim() : ''
    const balance = iBal >= 0 ? (r[iBal] ?? '').trim() : ''
    const base = [date, amount.toFixed(2), counterparty.toLowerCase(), reference.toLowerCase(), balance].join('|')
    const n = (seen.get(base) ?? 0) + 1
    seen.set(base, n)
    lines.push({
      date, amount, counterparty, reference,
      bankCategory: iCat >= 0 ? (r[iCat] ?? '').trim() || null : null,
      external_id: `csv:${hash(base)}:${n}`,
    })
  }
  return { lines, skipped }
}

// ─── Starling API ───────────────────────────────────────────────────
export interface StarlingFeedItem {
  feedItemUid: string
  amount: { currency: string; minorUnits: number }
  direction: 'IN' | 'OUT'
  transactionTime: string
  status: string
  counterPartyName?: string
  reference?: string
  spendingCategory?: string
}

const londonDate = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/London', year: 'numeric', month: '2-digit', day: '2-digit' })

export function fromStarling(items: StarlingFeedItem[]): BankLine[] {
  return items
    .filter((i) => i.status === 'SETTLED' && i.amount?.minorUnits)
    .map((i) => ({
      date: londonDate.format(new Date(i.transactionTime)),
      amount: ((i.direction === 'IN' ? 1 : -1) * i.amount.minorUnits) / 100,
      counterparty: i.counterPartyName ?? '',
      reference: i.reference ?? '',
      bankCategory: i.spendingCategory ?? null,
      external_id: `starling:${i.feedItemUid}`,
    }))
}

// ─── Turning bank lines into transactions ───────────────────────────
export function applyRules(
  line: Pick<BankLine, 'counterparty' | 'reference'> & { description?: string | null },
  scope: Scope, rules: CategoryRule[], clients: Client[],
) {
  const hay = `${line.counterparty} ${line.reference} ${line.description ?? ''}`.toLowerCase()
  const rule = rules
    .filter((r) => r.scope === scope && r.match.trim() && hay.includes(r.match.trim().toLowerCase()))
    .sort((a, b) => b.match.length - a.match.length)[0]
  const client = scope === 'business'
    ? clients.find((c) => {
        const keys = [c.match_text, c.company, c.name].filter((k): k is string => !!k && k.trim().length > 2)
        return keys.some((k) => hay.includes(k.trim().toLowerCase()))
      })
    : undefined
  return { category_id: rule?.category_id ?? null, client_id: rule?.client_id ?? client?.id ?? null }
}

export interface Prepared {
  line: BankLine
  category_id: string | null
  client_id: string | null
  status: 'new' | 'exists' | 'maybe'
}

const norm = (s: string | null | undefined) => (s ?? '').toLowerCase().replace(/[^a-z0-9]/g, '')

/**
 * Works out category/client for each line, and spots duplicates:
 * 'exists' = already imported (same id), 'maybe' = same date + amount + payee already there.
 */
export function prepareImport(
  lines: BankLine[], scope: Scope,
  ctx: { existing: Transaction[]; rules: CategoryRule[]; clients: Client[]; categories: Category[] },
): Prepared[] {
  const ids = new Set(ctx.existing.filter((t) => t.scope === scope).map((t) => t.external_id).filter(Boolean))
  const incoming = new Set(lines.map((l) => l.external_id))
  const fuzzy = new Map<string, number>()
  for (const t of ctx.existing) {
    if (t.scope !== scope || (t.external_id && incoming.has(t.external_id))) continue
    const k = `${t.date}|${Number(t.amount).toFixed(2)}|${norm(t.counterparty ?? t.description).slice(0, 12)}`
    fuzzy.set(k, (fuzzy.get(k) ?? 0) + 1)
  }
  const income = ctx.categories.find((c) => c.scope === scope && c.kind === 'income' && !c.archived)

  return lines.map((line) => {
    const { category_id, client_id } = applyRules(line, scope, ctx.rules, ctx.clients)
    let cat = category_id ?? categoryForStarling(line.bankCategory, scope, ctx.categories)
    if (!cat && client_id && line.amount > 0 && income) cat = income.id
    let status: Prepared['status'] = 'new'
    if (ids.has(line.external_id)) status = 'exists'
    else {
      const k = `${line.date}|${line.amount.toFixed(2)}|${norm(line.counterparty).slice(0, 12)}`
      const n = fuzzy.get(k) ?? 0
      if (n > 0) { status = 'maybe'; fuzzy.set(k, n - 1) }
    }
    return { line, category_id: cat, client_id, status }
  })
}

export function toTransaction(p: Prepared, scope: Scope, source: 'csv' | 'starling') {
  return {
    scope, source,
    date: p.line.date,
    amount: p.line.amount,
    counterparty: p.line.counterparty || null,
    reference: p.line.reference || null,
    description: p.line.counterparty || p.line.reference || null,
    category_id: p.category_id,
    client_id: p.client_id,
    external_id: p.line.external_id,
    notes: null,
  }
}
