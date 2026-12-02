// Rule 701 tracking. Duties: (1) every ruleId resolves to a committed US-FED rule with
// primary sources; (2) the SEC staff's published examples replay (Securities Act Rules
// C&DIs 271.08, 271.10, 271.11, 271.26, 271.27); (3) the period and balance-sheet
// conventions hold at their boundaries. Fixtures are fictional.

import { describe, expect, it } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import { RULE_701_RULE_IDS, rule701Report, type Rule701BalanceSheet, type Rule701Sale } from '../rule701'

function loadRule(jurisdiction: string, ruleId: string) {
  const dir = path.join(process.cwd(), 'open-law', jurisdiction)
  for (const file of fs.readdirSync(dir).filter((f) => f.endsWith('.json'))) {
    const rule = JSON.parse(fs.readFileSync(path.join(dir, file), 'utf8')) as {
      id: string
      kind: string
      jurisdiction: string
      source_ids: string[]
    }
    if (rule.id === ruleId) return rule
  }
  return null
}

const option = (id: string, date: string, shares: number, price: number, extra: Partial<Rule701Sale> = {}): Rule701Sale => ({
  id,
  kind: 'option',
  date,
  shares,
  aggregateSalesPrice: shares * price,
  ...extra,
})

const largeSheets: Rule701BalanceSheet[] = ['2022-12-31', '2023-12-31', '2024-12-31'].map((date) => ({
  date,
  totalAssets: 80_000_000,
  outstandingClassShares: 20_000_000,
}))

describe('rule cards', () => {
  it('every ruleId resolves to a committed US-FED rule with sources', () => {
    for (const { ruleId, jurisdiction } of Object.values(RULE_701_RULE_IDS)) {
      const rule = loadRule(jurisdiction, ruleId)
      expect(rule, ruleId).not.toBeNull()
      expect(rule!.kind).toBe('legal')
      expect(rule!.jurisdiction).toBe(jurisdiction)
      expect(rule!.source_ids.length).toBeGreaterThan(0)
    }
  })
})

describe('C&DI 271.26 and 271.27: $9.9M, $10.1M and $9.6M of options over three fixed periods', () => {
  const sales = [
    option('period-1', '2023-06-01', 9_900_000, 1),
    option('period-2', '2024-06-01', 10_100_000, 1),
    option('period-3', '2025-06-01', 9_600_000, 1),
  ]
  const report = rule701Report({
    sales,
    balanceSheets: largeSheets,
    asOf: '2025-12-31',
    fiscalYearEnd: '12-31',
    fixedPeriodStart: '2023-01-01',
  })

  it('requires the 701(e) disclosure only for the second period', () => {
    expect(report.method).toBe('fixed')
    expect(report.salesRequiringDisclosure).toEqual(['period-2'])
    expect(report.firstDisclosureRequiredOn).toBe('2024-06-01')
    expect(report.exceptions.map((p) => [p.periodStart, p.periodEnd, p.aggregateSalesPrice])).toEqual([
      ['2024-01-01', '2024-12-31', 10_100_000],
    ])
  })

  it('reports the third period as the current one, under the threshold', () => {
    expect(report.current).toMatchObject({
      periodStart: '2025-01-01',
      periodEnd: '2025-12-31',
      aggregateSalesPrice: 9_600_000,
      disclosureRequired: false,
      disclosureHeadroom: 400_000,
      withinLimit: true,
      dollarLimit: 12_000_000,
      dollarHeadroom: 2_400_000,
      shareLimit: 3_000_000,
    })
    expect(report.warnings).toContain('An earlier period required the Rule 701(e) disclosure: confirm it was delivered.')
  })

  it('a rolling period that straddles the fixed periods can cross $10M where the fixed periods do not', () => {
    const split = [
      option('a', '2023-06-01', 5_000_000, 1),
      option('b', '2023-12-01', 4_900_000, 1),
      option('c', '2024-03-01', 5_000_000, 1),
    ]
    const fixed = rule701Report({ sales: split, balanceSheets: largeSheets, asOf: '2024-03-01', fiscalYearEnd: '12-31', fixedPeriodStart: '2023-01-01' })
    const rolling = rule701Report({ sales: split, balanceSheets: largeSheets, asOf: '2024-03-01', fiscalYearEnd: '12-31' })
    expect(fixed.firstDisclosureRequiredOn).toBeNull()
    expect(rolling.firstDisclosureRequiredOn).toBe('2024-03-01')
    expect(rolling.current.aggregateSalesPrice).toBe(14_900_000)
    expect(rolling.salesRequiringDisclosure).toEqual(['a', 'b', 'c'])
  })
})

describe('C&DI 271.08: $1,000,000 is available regardless of the percentage tests', () => {
  const smallSheet = [{ date: '2025-12-31', totalAssets: 2_000_000, outstandingClassShares: 5_000_000 }]

  it('allows exactly $1,000,000 when 15% of assets is $300,000', () => {
    const r = rule701Report({
      sales: [{ id: 's1', kind: 'restricted_stock', date: '2026-02-01', shares: 1_000_000, aggregateSalesPrice: 1_000_000 }],
      balanceSheets: smallSheet,
      asOf: '2026-03-01',
      fiscalYearEnd: '12-31',
    })
    expect(r.current.dollarLimit).toBe(1_000_000)
    expect(r.current.dollarHeadroom).toBe(0)
    expect(r.current.shareLimit).toBe(750_000)
    expect(r.current.withinLimit).toBe(true)
  })

  it('one cent more exceeds every limit when the share test also fails', () => {
    const r = rule701Report({
      sales: [{ id: 's1', kind: 'stock', date: '2026-02-01', shares: 1_000_000, aggregateSalesPrice: 1_000_000.01 }],
      balanceSheets: smallSheet,
      asOf: '2026-03-01',
      fiscalYearEnd: '12-31',
    })
    expect(r.current.withinLimit).toBe(false)
    expect(r.current.dollarHeadroom).toBe(-0.01)
    expect(r.salesOverLimit).toEqual(['s1'])
    expect(r.firstLimitExceededOn).toBe('2026-02-01')
  })

  it('the 15%-of-class share test alone keeps a sale within the limit', () => {
    const r = rule701Report({
      sales: [option('o1', '2026-02-01', 700_000, 2)],
      balanceSheets: smallSheet,
      asOf: '2026-03-01',
      fiscalYearEnd: '12-31',
    })
    expect(r.current.aggregateSalesPrice).toBe(1_400_000)
    expect(r.current.dollarHeadroom).toBe(-400_000)
    expect(r.current.shareHeadroom).toBe(50_000)
    expect(r.current.withinLimit).toBe(true)
  })
})

describe('C&DI 271.10 and 271.11: repriced and cancelled options', () => {
  const sheets = [{ date: '2025-12-31', totalAssets: 1_000_000, outstandingClassShares: 1_000_000 }]

  it('a repricing removes the original grant and counts the repriced option as a new sale', () => {
    const sales = [
      option('original', '2026-01-15', 600_000, 1, { removals: [{ date: '2026-06-01', shares: 600_000, reason: 'repriced' }] }),
      option('repriced', '2026-06-01', 600_000, 0.5),
    ]
    const before = rule701Report({ sales, balanceSheets: sheets, asOf: '2026-05-31', fiscalYearEnd: '12-31' })
    const after = rule701Report({ sales, balanceSheets: sheets, asOf: '2026-07-01', fiscalYearEnd: '12-31' })
    expect(before.current.aggregateSalesPrice).toBe(600_000)
    expect(after.current.saleIds).toEqual(['repriced'])
    expect(after.current.aggregateSalesPrice).toBe(300_000)
    expect(after.current.sharesSold).toBe(600_000)
  })

  it('cancelled shares stop counting from the cancellation date, pro rata to price', () => {
    const sales = [option('g', '2026-01-15', 400_000, 1.25, { removals: [{ date: '2026-04-01', shares: 100_000, reason: 'cancelled' }] })]
    const r = rule701Report({ sales, balanceSheets: sheets, asOf: '2026-04-01', fiscalYearEnd: '12-31' })
    expect(r.current.sharesSold).toBe(300_000)
    expect(r.current.aggregateSalesPrice).toBe(375_000)
  })
})

describe('rolling period boundaries', () => {
  const sales = [option('x', '2025-03-15', 100, 1)]

  it('a sale counts through the day before its 12-month anniversary', () => {
    expect(rule701Report({ sales, balanceSheets: [], asOf: '2026-03-14' }).current.saleIds).toEqual(['x'])
    const r = rule701Report({ sales, balanceSheets: [], asOf: '2026-03-15' })
    expect(r.current.saleIds).toEqual([])
    expect(r.current.periodStart).toBe('2025-03-16')
  })

  it('clamps February 29 to February 28 one year earlier', () => {
    expect(rule701Report({ sales: [], balanceSheets: [], asOf: '2024-02-29' }).current.periodStart).toBe('2023-03-01')
    expect(rule701Report({ sales: [], balanceSheets: [], asOf: '2025-02-28' }).current.periodStart).toBe('2024-02-29')
  })

  it('$10,000,000 exactly does not trigger the disclosure; above it does', () => {
    const at = rule701Report({ sales: [option('a', '2026-01-02', 10_000_000, 1)], balanceSheets: largeSheets.slice(-1).map((b) => ({ ...b, date: '2025-12-31' })), asOf: '2026-02-01', fiscalYearEnd: '12-31' })
    expect(at.current.disclosureRequired).toBe(false)
    const over = rule701Report({ sales: [option('a', '2026-01-02', 10_000_001, 1)], balanceSheets: [{ date: '2025-12-31', totalAssets: 80_000_000, outstandingClassShares: 20_000_000 }], asOf: '2026-02-01', fiscalYearEnd: '12-31' })
    expect(over.current.disclosureRequired).toBe(true)
    expect(over.salesRequiringDisclosure).toEqual(['a'])
  })
})

describe('balance-sheet age', () => {
  const sales = [option('o', '2026-02-01', 1_000, 1)]
  const sheet = [{ date: '2025-09-30', totalAssets: 50_000_000, outstandingClassShares: 10_000_000 }]

  it('a sheet older than the last fiscal year end falls back to $1,000,000', () => {
    const r = rule701Report({ sales, balanceSheets: sheet, asOf: '2026-03-01', fiscalYearEnd: '12-31' })
    expect(r.current.balanceSheetCurrent).toBe(false)
    expect(r.current.dollarLimit).toBe(1_000_000)
    expect(r.current.shareLimit).toBeNull()
    expect(r.warnings[0]).toMatch(/predates the last fiscal year end/)
  })

  it('a sheet after the last fiscal year end supports the percentage tests', () => {
    const r = rule701Report({ sales, balanceSheets: sheet, asOf: '2026-03-01', fiscalYearEnd: '06-30' })
    expect(r.current.balanceSheetCurrent).toBe(true)
    expect(r.current.dollarLimit).toBe(7_500_000)
    expect(r.current.shareLimit).toBe(1_500_000)
  })

  it('without fiscalYearEnd the age test is not run and is reported', () => {
    const r = rule701Report({ sales, balanceSheets: sheet, asOf: '2026-03-01' })
    expect(r.current.balanceSheetCurrent).toBeNull()
    expect(r.current.dollarLimit).toBe(7_500_000)
    expect(r.warnings).toContain('fiscalYearEnd not supplied: the balance-sheet age test was not run.')
  })

  it('ignores sales and balance sheets after asOf', () => {
    const r = rule701Report({
      sales: [...sales, option('later', '2026-06-01', 5, 1)],
      balanceSheets: [...sheet, { date: '2026-03-31', totalAssets: 1, outstandingClassShares: 1 }],
      asOf: '2026-03-01',
    })
    expect(r.current.saleIds).toEqual(['o'])
    expect(r.current.balanceSheetDate).toBe('2025-09-30')
  })
})

describe('input validation', () => {
  const base = { sales: [] as Rule701Sale[], balanceSheets: [] as Rule701BalanceSheet[], asOf: '2026-01-01' }
  it('rejects malformed inputs with named errors', () => {
    expect(() => rule701Report({ ...base, asOf: '2026-02-30' })).toThrow(/invalid calendar date/)
    expect(() => rule701Report({ ...base, sales: [option('a', '2025-01-01', 0, 1)] })).toThrow(/positive integer/)
    expect(() => rule701Report({ ...base, sales: [option('a', '2025-01-01', 1, 1), option('a', '2025-01-02', 1, 1)] })).toThrow(/duplicate/)
    expect(() =>
      rule701Report({ ...base, sales: [option('a', '2025-01-01', 1, 1, { removals: [{ date: '2025-02-01', shares: 2, reason: 'forfeited' }] })] }),
    ).toThrow(/exceed/)
    expect(() =>
      rule701Report({
        ...base,
        sales: [{ id: 'rs', kind: 'restricted_stock', date: '2025-01-01', shares: 9, aggregateSalesPrice: 9, removals: [{ date: '2025-03-01', shares: 9, reason: 'forfeited' }] }],
      }),
    ).toThrow(/removals apply only to options/)
    expect(() => rule701Report({ ...base, fiscalYearEnd: '02-29' })).toThrow(/fiscalYearEnd/)
    expect(() => rule701Report({ ...base, fixedPeriodStart: '2025-01-01', sales: [option('a', '2024-12-31', 1, 1)] })).toThrow(/before fixedPeriodStart/)
    expect(() => rule701Report({ ...base, sales: [{ id: 'a' }] as unknown as Rule701Sale[] })).toThrow(RangeError)
  })

  it('marks every result needsReview with the cited rules', () => {
    const r = rule701Report(base)
    expect(r.needsReview).toBe(true)
    expect(r.ruleIds).toEqual(Object.values(RULE_701_RULE_IDS).map((x) => x.ruleId))
    expect(r.current.withinLimit).toBe(true)
    expect(r.warnings[0]).toMatch(/No balance sheet/)
  })
})
