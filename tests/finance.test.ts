import { describe, expect, it } from 'vitest'
import { estimateTax } from '@/lib/tax'
import { parseBankCsv, parseBankDate, fromStarling, prepareImport, applyRules } from '@/lib/finance/import'
import { money, parseMoney, sum } from '@/lib/money'
import { taxYear } from '@/lib/dates'
import type { Category, Client, Transaction } from '@/lib/db/types'

const STARLING_CSV = `Date,Counter Party,Reference,Type,Amount (GBP),Balance (GBP),Spending Category,Notes
01/12/2026,Acme Ltd,INV 0042,FASTER PAYMENT,"2,500.00",3100.00,INCOME,
02/12/2026,TESCO STORES 2041,TESCO STORES 2041,CONTACTLESS,-12.45,3087.55,GROCERIES,
02/12/2026,TESCO STORES 2041,TESCO STORES 2041,CONTACTLESS,-12.45,3075.10,GROCERIES,
03/12/2026,Notion,NOTION LABS,ONLINE PAYMENT,-8.00,3067.10,BILLS_AND_SERVICES,
`

describe('money', () => {
  it('sums without float drift', () => expect(sum([0.1, 0.2, 0.3])).toBe(0.6))
  it('formats GBP', () => {
    expect(money(1234.5)).toBe('£1,234.50')
    expect(money(-4.99)).toBe('−£4.99')
  })
  it('parses typed amounts', () => {
    expect(parseMoney('£1,200.50')).toBe(1200.5)
    expect(parseMoney('-4.99')).toBe(-4.99)
    expect(parseMoney('abc')).toBeNull()
  })
})

describe('tax', () => {
  it('no tax under the personal allowance', () => expect(estimateTax(12_000).total).toBe(0))
  it('basic rate band', () => {
    const t = estimateTax(30_000)
    expect(t.incomeTax).toBeCloseTo((30_000 - 12_570) * 0.2, 2)
    expect(t.ni).toBeCloseTo((30_000 - 12_570) * 0.06, 2)
  })
  it('higher rate band', () => {
    const t = estimateTax(60_000)
    expect(t.incomeTax).toBeCloseTo(37_700 * 0.2 + (60_000 - 50_270) * 0.4, 2)
    expect(t.ni).toBeCloseTo(37_700 * 0.06 + (60_000 - 50_270) * 0.02, 2)
  })
  it('tapers the allowance over £100k', () => {
    expect(estimateTax(125_140).personalAllowance).toBe(0)
    expect(estimateTax(110_000).personalAllowance).toBe(7_570)
  })
  it('tax year runs 6 April', () => {
    expect(taxYear(new Date(2026, 3, 5)).label).toBe('2025/26')
    expect(taxYear(new Date(2026, 3, 6)).label).toBe('2026/27')
  })
})

describe('bank import', () => {
  it('reads dates', () => {
    expect(parseBankDate('01/12/2026')).toBe('2026-12-01')
    expect(parseBankDate('2026-12-01')).toBe('2026-12-01')
    expect(parseBankDate('1 Dec 2026')).toBe('2026-12-01')
  })

  it('parses a Starling CSV', () => {
    const r = parseBankCsv(STARLING_CSV)
    expect(r.error).toBeUndefined()
    expect(r.lines).toHaveLength(4)
    expect(r.lines[0]).toMatchObject({ date: '2026-12-01', amount: 2500, counterparty: 'Acme Ltd', bankCategory: 'INCOME' })
    expect(r.lines[1].amount).toBe(-12.45)
    // two identical-looking Tesco rows stay distinct (different balance)
    expect(r.lines[1].external_id).not.toBe(r.lines[2].external_id)
  })

  it('gives the same ids on re-upload', () => {
    expect(parseBankCsv(STARLING_CSV).lines.map((l) => l.external_id)).toEqual(parseBankCsv(STARLING_CSV).lines.map((l) => l.external_id))
  })

  it('handles paid in / paid out columns', () => {
    const r = parseBankCsv('Date,Description,Paid out,Paid in\n05/01/2026,Shop,10.00,\n06/01/2026,Client,,500\n')
    expect(r.lines.map((l) => l.amount)).toEqual([-10, 500])
  })

  it('maps Starling API feed items', () => {
    const [l] = fromStarling([
      { feedItemUid: 'abc', amount: { currency: 'GBP', minorUnits: 1999 }, direction: 'OUT', transactionTime: '2026-06-30T23:30:00Z', status: 'SETTLED', counterPartyName: 'Adobe', spendingCategory: 'BILLS_AND_SERVICES' },
      { feedItemUid: 'x', amount: { currency: 'GBP', minorUnits: 100 }, direction: 'OUT', transactionTime: '2026-06-30T10:00:00Z', status: 'DECLINED' },
    ])
    expect(l).toMatchObject({ amount: -19.99, external_id: 'starling:abc', date: '2026-07-01' }) // BST
  })

  it('categorises and spots duplicates', () => {
    const cats = [
      { id: 'g', scope: 'personal', name: 'Groceries', kind: 'expense', archived: false },
      { id: 'b', scope: 'personal', name: 'Bills', kind: 'expense', archived: false },
    ] as Category[]
    const lines = parseBankCsv(STARLING_CSV).lines
    const existing = [{ scope: 'personal', date: '2026-12-03', amount: -8, counterparty: 'Notion', external_id: 'starling:zzz' }] as Transaction[]
    const p = prepareImport(lines, 'personal', { existing, rules: [], clients: [], categories: cats })
    expect(p[1].category_id).toBe('g')
    expect(p[3].category_id).toBe('b')
    expect(p[3].status).toBe('maybe')
    expect(p[1].status).toBe('new')
    const again = prepareImport(lines, 'personal', {
      existing: lines.map((l) => ({ scope: 'personal', external_id: l.external_id, date: l.date, amount: l.amount, counterparty: l.counterparty })) as Transaction[],
      rules: [], clients: [], categories: cats,
    })
    expect(again.every((x) => x.status === 'exists')).toBe(true)
  })

  it('matches client payments', () => {
    const clients = [{ id: 'c1', name: 'Jo Bloggs', company: 'Acme Ltd', match_text: null }] as Client[]
    expect(applyRules({ counterparty: 'ACME LTD', reference: 'INV' }, 'business', [], clients).client_id).toBe('c1')
    expect(applyRules({ counterparty: 'ACME LTD', reference: 'INV' }, 'personal', [], clients).client_id).toBeNull()
  })
})
