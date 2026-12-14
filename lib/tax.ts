/**
 * Rough UK self-assessment estimate for a sole trader (England, Wales, NI).
 * Thresholds are frozen until April 2031. Not tax advice; it tells you how much to set aside.
 */
export const TAX = {
  personalAllowance: 12_570,
  basicLimit: 50_270,
  higherLimit: 125_140,
  taperStart: 100_000,
  rates: { basic: 0.2, higher: 0.4, additional: 0.45 },
  class4: { lower: 12_570, upper: 50_270, main: 0.06, upperRate: 0.02 },
}

export interface TaxEstimate {
  profit: number
  incomeTax: number
  ni: number
  total: number
  effectiveRate: number
  personalAllowance: number
}

/** `otherIncome` = salary/other taxable income already using your allowance and bands. */
export function estimateTax(profit: number, otherIncome = 0): TaxEstimate {
  const p = Math.max(0, profit)
  const totalIncome = p + Math.max(0, otherIncome)

  const taper = Math.max(0, Math.floor((totalIncome - TAX.taperStart) / 2))
  const pa = Math.max(0, TAX.personalAllowance - taper)

  const tax = (income: number) => {
    const taxable = Math.max(0, income - pa)
    const basicBand = TAX.basicLimit - TAX.personalAllowance
    const basic = Math.min(taxable, basicBand)
    const higherTop = TAX.higherLimit - pa
    const higher = Math.min(Math.max(0, taxable - basicBand), Math.max(0, higherTop - basicBand))
    const additional = Math.max(0, taxable - Math.max(basicBand, higherTop))
    return basic * TAX.rates.basic + higher * TAX.rates.higher + additional * TAX.rates.additional
  }
  // Only the extra tax caused by the business profit.
  const incomeTax = tax(totalIncome) - tax(Math.max(0, otherIncome))

  const c = TAX.class4
  const ni = Math.max(0, Math.min(p, c.upper) - c.lower) * c.main + Math.max(0, p - c.upper) * c.upperRate

  const r = (n: number) => Math.round(n * 100) / 100
  const total = r(incomeTax + ni)
  return { profit: r(p), incomeTax: r(incomeTax), ni: r(ni), total, effectiveRate: p ? total / p : 0, personalAllowance: pa }
}
