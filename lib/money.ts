const gbp = new Intl.NumberFormat('en-GB', { style: 'currency', currency: 'GBP' })
const gbp0 = new Intl.NumberFormat('en-GB', { style: 'currency', currency: 'GBP', maximumFractionDigits: 0 })

/** Round to whole pennies so sums never drift. */
export const pennies = (n: number) => Math.round((Number(n) || 0) * 100) / 100

export function sum(values: Iterable<number | null | undefined>) {
  let p = 0
  for (const v of values) p += Math.round((Number(v) || 0) * 100)
  return p / 100
}

/** £1,234.56 — pass whole: true for £1,235 */
export function money(n: number | null | undefined, opts: { whole?: boolean; sign?: boolean } = {}) {
  const v = Number(n) || 0
  const f = (opts.whole ? gbp0 : gbp).format(Math.abs(v))
  if (v < 0) return `−${f}`
  return opts.sign && v > 0 ? `+${f}` : f
}

/** £12.3k style for tight spaces. */
export function moneyShort(n: number) {
  const v = Math.abs(n), s = n < 0 ? '−' : ''
  if (v >= 1_000_000) return `${s}£${(v / 1_000_000).toFixed(1).replace(/\.0$/, '')}m`
  if (v >= 10_000) return `${s}£${Math.round(v / 1000)}k`
  if (v >= 1_000) return `${s}£${(v / 1000).toFixed(1).replace(/\.0$/, '')}k`
  return `${s}£${Math.round(v)}`
}

/** Parse what people type: "12", "£1,200.50", "-4.99" */
export function parseMoney(input: string): number | null {
  const cleaned = input.replace(/[£,\s]/g, '').replace(/^\((.*)\)$/, '-$1')
  if (!cleaned || !/^[-+]?\d*\.?\d+$/.test(cleaned)) return null
  return pennies(parseFloat(cleaned))
}

export const pct = (n: number, digits = 0) => `${(n * 100).toFixed(digits)}%`
