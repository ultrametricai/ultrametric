// Tests for the waterfall analysis engine (waterfallAnalysis, waterfallBreakpoints,
// waterfallSweep, conversionEquilibrium). Published worked examples replayed number-for-number
// at the sources' own rounding:
// - Equidam, "Liquidation preference" (https://www.equidam.com/liquidation-preference/,
//   section "Exit waterfall examples at five exit values", data as of 18 October 2026):
//   four term structures at $8M / $15M / $30M / $60M / $150M, in $M to two decimals.
// - Hustle Fund, "Waterfall modeling for startup exits: A step-by-step guide"
//   (https://www.hustlefund.vc/post/exit-waterfall-modeling): senior capped participating
//   Series A over a junior non-participating Seed, five exits and five stated breakpoints.
// - Frank Kiepura, "Valuing Securities Using the Option Pricing Method", The CPA Journal,
//   September 2020 (https://www.cpajournal.com/2020/09/09/valuing-securities-using-the-option-pricing-method/),
//   Exhibits 1-3: the "Cotopaxi Tech" breakpoints and per-range participation percentages.
// - CRV, "Liquidation Preference: How It Works and How to Negotiate It"
//   (https://www.crv.com/content/liquidation-preference): the $5M-for-20% running example and
//   the "$20 million investment at six percent reaches roughly $23.6 million after three years".
// - YC Post-Money Safe User Guide Appendix II Example 1 Q3/Q4 (via the legacy engine).
// Carve-out, escrow, gross/net exercise and note interest have no reachable published worked
// example; their tests are hand-derived in comments and labeled so.
// Invariants (seeded random structures): rows sum to the equity value, no negative payouts,
// seniority respected, breakpoints monotonic, per-class payouts continuous and non-decreasing,
// and the breakpoint schedule agrees with the independent equilibrium solver.

import { describe, expect, it } from 'vitest'
import {
  accruedSeriesDividends,
  allocateAtEquityValue,
  conversionEquilibrium,
  earnoutWaterfall,
  liquidityWaterfall,
  safeSaleTreatment,
  SafeTreatmentNeedsReview,
  safeTreatmentReview,
  waterfallAnalysis,
  waterfallBreakpoints,
  waterfallScenarios,
  waterfallSweep,
  type AnalysisNote,
  type AnalysisPreferredWarrant,
  type AnalysisSeries,
  type WaterfallAnalysisInputs,
} from '../waterfall'

const M = 1_000_000
const classTotal = (r: ReturnType<typeof waterfallAnalysis>, c: string) => r.classes.find((x) => x.class === c)?.total ?? NaN
const inM = (x: number) => Math.round((x / M) * 100) / 100

// ---------------------------------------------------------------------------
// Equidam
// ---------------------------------------------------------------------------

// Common 5,500,000 (founders and pool); Seed 2,000,000 at $1.00 ($2M); Series A 2,500,000 at
// $4.00 ($10M). Conversion 1:1, pari passu shortfalls pro rata to preference amounts.
function equidam(seed: Partial<AnalysisSeries>, a: Partial<AnalysisSeries>): WaterfallAnalysisInputs {
  return {
    common: [{ name: 'Common', shares: 5_500_000 }],
    series: [
      { name: 'Seed', shares: 2_000_000, originalIssuePrice: 1, ...seed },
      { name: 'Series A', shares: 2_500_000, originalIssuePrice: 4, ...a },
    ],
  }
}
const EXITS = [8, 15, 30, 60, 150]
function replay(inputs: WaterfallAnalysisInputs, table: [number, number, number][]) {
  EXITS.forEach((exit, i) => {
    const r = waterfallAnalysis(inputs, exit * M)
    expect([inM(classTotal(r, 'Common')), inM(classTotal(r, 'Seed')), inM(classTotal(r, 'Series A'))], `exit $${exit}M`).toEqual(table[i])
  })
}

describe('Equidam "Exit waterfall examples at five exit values"', () => {
  it('1x non-participating, pari passu', () => {
    replay(equidam({}, {}), [
      [0, 1.33, 6.67],
      [3, 2, 10],
      [14.67, 5.33, 10],
      [33, 12, 15],
      [82.5, 30, 37.5],
    ])
  })

  it('stated break-evens: Seed converts above $17.5M, Series A above $40M', () => {
    const s = waterfallBreakpoints(equidam({}, {}))
    const join = (n: string) => s.securities.find((x) => x.name === n)?.joinsAtEquityValue
    expect(join('Seed')).toBeCloseTo(17.5 * M, 2)
    expect(join('Series A')).toBeCloseTo(40 * M, 2)
  })

  it('1x participating', () => {
    replay(equidam({ participation: 'participating' }, { participation: 'participating' }), [
      [0, 1.33, 6.67],
      [1.65, 2.6, 10.75],
      [9.9, 5.6, 14.5],
      [26.4, 11.6, 22],
      [75.9, 29.6, 44.5],
    ])
  })

  it('1x participating with a 3x total cap: "Seed hit its $6M cap at a $32M exit and converted above $40M"; "Series A hit its $30M cap at $90M and converted above $120M"', () => {
    const inputs = equidam(
      { participation: 'capped', participationCapMultiple: 3 },
      { participation: 'capped', participationCapMultiple: 3 },
    )
    replay(inputs, [
      [0, 1.33, 6.67],
      [1.65, 2.6, 10.75],
      [9.9, 5.6, 14.5],
      [27.5, 10, 22.5],
      [82.5, 30, 37.5],
    ])
    const s = waterfallBreakpoints(inputs)
    const sec = (n: string) => s.securities.find((x) => x.name === n)
    expect(sec('Seed')?.capReachedAtEquityValue).toBeCloseTo(32 * M, 2)
    expect(sec('Seed')?.joinsAtEquityValue).toBeCloseTo(40 * M, 2)
    expect(sec('Series A')?.capReachedAtEquityValue).toBeCloseTo(90 * M, 2)
    expect(sec('Series A')?.joinsAtEquityValue).toBeCloseTo(120 * M, 2)
  })

  it('Series A 2x non-participating senior, Seed 1x junior: common nothing until $22M, A converts above $80M', () => {
    const inputs = equidam({ seniority: 2 }, { seniority: 1, preferenceMultiple: 2 })
    replay(inputs, [
      [0, 0, 8],
      [0, 0, 15],
      [7.33, 2.67, 20],
      [29.33, 10.67, 20],
      [82.5, 30, 37.5],
    ])
    const s = waterfallBreakpoints(inputs)
    expect(s.tranches.find((t) => t.phase === 'residual')?.fromEquityValue).toBeCloseTo(22 * M, 2)
    expect(s.securities.find((x) => x.name === 'Series A')?.joinsAtEquityValue).toBeCloseTo(80 * M, 2)
  })

  it('1x senior variant: "at $8M, Series A takes all $8M ... and Seed gets nothing"', () => {
    const r = waterfallAnalysis(equidam({ seniority: 2 }, { seniority: 1 }), 8 * M)
    expect(classTotal(r, 'Series A')).toBe(8 * M)
    expect(classTotal(r, 'Seed')).toBe(0)
  })
})

// ---------------------------------------------------------------------------
// Hustle Fund
// ---------------------------------------------------------------------------

// Founders 5.4M common, employees 0.6M common-equivalents; Seed 2M preferred for $2M (1x
// non-participating, junior); Series A 2M preferred for $6M, senior, 1x participating with a
// 2x cap on its total payout ($12M). All convert 1:1.
const HUSTLE: WaterfallAnalysisInputs = {
  common: [
    { name: 'Founders', shares: 5_400_000 },
    { name: 'Employees', shares: 600_000 },
  ],
  series: [
    { name: 'Seed', shares: 2_000_000, originalIssuePrice: 1, seniority: 2, holders: [{ name: 'Angel', shares: 100_000 }, { name: 'Seed fund', shares: 1_900_000 }] },
    { name: 'Series A', shares: 2_000_000, originalIssuePrice: 3, seniority: 1, participation: 'capped', participationCapMultiple: 2 },
  ],
}

describe('Hustle Fund "Waterfall modeling for startup exits"', () => {
  const table: [number, number, number, number, number][] = [
    // exit, Series A, Seed, founders, employees
    [5, 5, 0, 0, 0],
    [10, 6.5, 2, 1.35, 0.15],
    [20, 8.8, 2.8, 7.56, 0.84],
    [45, 12, 8.25, 22.275, 2.475],
    [100, 20, 20, 54, 6],
  ]
  it.each(table)('exit $%dM: A %d, Seed %d, founders %d, employees %d', (exit, a, seed, founders, employees) => {
    const r = waterfallAnalysis(HUSTLE, exit * M)
    const row = (h: string) => r.rows.find((x) => x.holder === h)?.total ?? NaN
    expect(classTotal(r, 'Series A') / M).toBeCloseTo(a, 6)
    expect(classTotal(r, 'Seed') / M).toBeCloseTo(seed, 6)
    expect(row('Founders') / M).toBeCloseTo(founders, 6)
    expect(row('Employees') / M).toBeCloseTo(employees, 6)
  })

  it('the angel holding 5% of Seed: $0 / $100,000 / $140,000 / $412,500 / $1,000,000', () => {
    const got = table.map(([exit]) => waterfallAnalysis(HUSTLE, exit * M).rows.find((x) => x.holder === 'Angel')?.total)
    expect(got).toEqual([0, 100_000, 140_000, 412_500, 1_000_000])
  })

  it('stated breakpoints: $6M, $8M, $16M, $36M, $60M', () => {
    const bps = waterfallBreakpoints(HUSTLE).breakpoints.map((b) => Math.round(b.equityValue))
    expect(bps).toEqual([6 * M, 8 * M, 16 * M, 36 * M, 60 * M])
  })

  it('decisions at $45M: Series A capped, Seed converted', () => {
    const r = waterfallAnalysis(HUSTLE, 45 * M)
    expect(r.rows.find((x) => x.security === 'Series A')?.decision).toBe('capped')
    expect(r.rows.find((x) => x.security === 'Seed')?.decision).toBe('convert')
    expect(waterfallAnalysis(HUSTLE, 100 * M).rows.find((x) => x.security === 'Series A')?.decision).toBe('convert')
  })
})

// ---------------------------------------------------------------------------
// CPA Journal OPM example (Cotopaxi Tech): breakpoints and participation by range
// ---------------------------------------------------------------------------

// Exhibit 1: Series B $7.5M preference ($1.50, 5,000,000 shares), participating after its
// preference ("converts to common upon the receipt of their initial investment"); Series A
// cumulative dividend $6,000,000 "payable prior to the liquidation preference or conversion";
// Series A $19.5M ($1.30, 15,000,000 shares), non-participating; common 2,000,000; options
// 1,000,000 at $0.75; Warrants I 10,000,000 at $2.00; Warrants II 3,000,000 at $3.00.
export const COTOPAXI: WaterfallAnalysisInputs = {
  common: [{ name: 'Common', shares: 2_000_000 }],
  options: [
    { name: 'Options', shares: 1_000_000, exercisePrice: 0.75 },
    { name: 'Warrants I', kind: 'warrant', shares: 10_000_000, exercisePrice: 2, class: 'Warrants I' },
    { name: 'Warrants II', kind: 'warrant', shares: 3_000_000, exercisePrice: 3, class: 'Warrants II' },
  ],
  series: [
    { name: 'Series B', shares: 5_000_000, originalIssuePrice: 1.5, seniority: 1, participation: 'participating' },
    {
      name: 'Series A',
      shares: 15_000_000,
      originalIssuePrice: 1.3,
      seniority: 2,
      dividends: { annualRatePct: 10, cumulative: true, accruedAmount: 6_000_000, survivesConversion: true },
    },
  ],
}

describe('CPA Journal "Valuing Securities Using the Option Pricing Method", Exhibits 2-3', () => {
  const s = waterfallBreakpoints(COTOPAXI)

  it('Exhibit 2 breakpoints: $7.5M, $13.5M, $33M, $38.25M, $42.65M, $58.75M, $91.75M', () => {
    expect(s.breakpoints.map((b) => Math.round(b.equityValue))).toEqual([7_500_000, 13_500_000, 33_000_000, 38_250_000, 42_650_000, 58_750_000, 91_750_000])
  })

  it('Exhibit 3 participation percentages by range (one decimal, as printed)', () => {
    const order = ['Series B', 'Series A dividends', 'Series A', 'Common', 'Options', 'Warrants I', 'Warrants II']
    const pct = (t: (typeof s.tranches)[number]) =>
      order.map((c) => Math.round((t.classFractions.find((f) => f.class === c)?.fraction ?? 0) * 1000) / 10)
    expect(s.tranches.map(pct)).toEqual([
      [100, 0, 0, 0, 0, 0, 0],
      [0, 100, 0, 0, 0, 0, 0],
      [0, 0, 100, 0, 0, 0, 0],
      [71.4, 0, 0, 28.6, 0, 0, 0],
      [62.5, 0, 0, 25, 12.5, 0, 0],
      [21.7, 0, 65.2, 8.7, 4.3, 0, 0],
      [15.2, 0, 45.5, 6.1, 3, 30.3, 0],
      // Exhibit 3 prints common at 5.5% here and Exhibit 5 at 5.6%; 2/36 = 5.56%.
      [13.9, 0, 41.7, 5.6, 2.8, 27.8, 8.3],
    ])
  })
})

// ---------------------------------------------------------------------------
// CRV
// ---------------------------------------------------------------------------

describe('CRV "Liquidation Preference": $5M for 20%, 1x', () => {
  // 20% as 2,000,000 preferred of 10,000,000 (any split giving 20% replays the same figures).
  const crv = (p: Partial<AnalysisSeries>): WaterfallAnalysisInputs => ({
    common: [{ name: 'Common', shares: 8_000_000 }],
    series: [{ name: 'Investor', shares: 2_000_000, originalIssuePrice: 2.5, ...p }],
  })
  const pair = (inputs: WaterfallAnalysisInputs, exit: number) => {
    const r = waterfallAnalysis(inputs, exit * M)
    return [classTotal(r, 'Investor') / M, classTotal(r, 'Common') / M]
  }
  it('non-participating: $20M → 5 / 15; $50M → 10 / 40; converts above $25M', () => {
    expect(pair(crv({}), 20)).toEqual([5, 15])
    expect(pair(crv({}), 50)).toEqual([10, 40])
    expect(waterfallBreakpoints(crv({})).securities.find((x) => x.name === 'Investor')?.joinsAtEquityValue).toBeCloseTo(25 * M, 2)
  })
  it('full participation: $20M → 8 / 12; $50M → 14 / 36', () => {
    expect(pair(crv({ participation: 'participating' }), 20)).toEqual([8, 12])
    expect(pair(crv({ participation: 'participating' }), 50)).toEqual([14, 36])
  })
  it('2x cap: $20M → 8; $50M → 10 / 40 ("the cap holds the payout to $10 million")', () => {
    const c = crv({ participation: 'capped', participationCapMultiple: 2 })
    expect(pair(c, 20)[0]).toBe(8)
    expect(pair(c, 50)).toEqual([10, 40])
  })
  it('"a $20 million investment at six percent reaches roughly $23.6 million after three years" (simple accrual)', () => {
    const series = { name: 'Fund', shares: 20 * M, originalIssuePrice: 1, dividends: { annualRatePct: 6, cumulative: true, accruesFrom: '2025-01-01' } }
    const dividends = accruedSeriesDividends(series, '2028-01-01') // 1,095 days / 365 = 3 years
    expect(Math.round((20 * M + dividends) / 100_000) / 10).toBe(23.6)
    expect(dividends).toBeCloseTo(3_600_000, 6)
  })
})

// ---------------------------------------------------------------------------
// YC Appendix II through the new engine (agreement with liquidityWaterfall)
// ---------------------------------------------------------------------------

describe('YC Post-Money Safe User Guide Appendix II Ex. 1 through waterfallAnalysis', () => {
  const safes = [
    { name: 'Investor A', amount: 200_000, postMoneyCap: 4_000_000 },
    { name: 'Investor B', amount: 800_000, postMoneyCap: 8_000_000 },
  ]
  const inputs: WaterfallAnalysisInputs = {
    common: [{ name: 'Founders', shares: 9_250_000 }],
    options: [{ name: 'Options outstanding', shares: 300_000, exercisePrice: 0 }],
    safes,
    unissuedPoolShares: 450_000,
  }
  const legacy = {
    holders: [
      { name: 'Founders', shares: 9_250_000, group: 'common' as const },
      { name: 'Options outstanding', shares: 300_000, group: 'options' as const },
    ],
    safes,
    unissuedPoolShares: 450_000,
  }
  it.each([10 * M, 3 * M])('matches the legacy engine to the cent at %d', (price) => {
    const a = waterfallAnalysis(inputs, price)
    const b = liquidityWaterfall(legacy, price)
    for (const row of b.rows) expect(a.rows.find((r) => r.holder === row.name)?.total).toBeCloseTo(row.total, 2)
  })
  it('Q3 decisions convert at $10M; Q4 cash out at $3M', () => {
    expect(waterfallAnalysis(inputs, 10 * M).rows.filter((r) => r.kind === 'safe').map((r) => r.decision)).toEqual(['convert', 'convert'])
    expect(waterfallAnalysis(inputs, 3 * M).rows.filter((r) => r.kind === 'safe').map((r) => r.decision)).toEqual(['cash-out', 'cash-out'])
  })
})

// ---------------------------------------------------------------------------
// Pre-money and unelected MFN safes at a liquidity event
// ---------------------------------------------------------------------------
//
// Formula source: YC "Safe: Valuation Cap" (2016 pre-money form, archived at
// https://web.archive.org/web/20160414103913/http://www.ycombinator.com/docs/SAFE_Cap.rtf),
// §1(b) and §2: shares = Purchase Amount ÷ Liquidity Price; Liquidity Price = Valuation Cap ÷
// Liquidity Capitalization; the capitalization excludes the unissued pool, this safe, other
// safes and convertible notes. Published share counts: Ashurst Perkins Coie, "What is the
// Difference Between 'Pre-Money' and 'Post-Money' Valuation Cap SAFEs?" (June 15, 2021,
// https://www.ashurstperkinscoie.com/en/insights/what-is-the-difference-between-pre-money-and-post-money-valuation-cap-safes/),
// Company A: 8,000,000 founder shares, a 2,000,000-share option pool, SAFEs at a $10MM cap.
// Ashurst counts the pool in its capitalization; a liquidity event excludes unissued pool
// shares, so the replay treats all 2,000,000 as granted options to keep the same 10,000,000
// base. Exit payouts are hand-derived from the form's text and labeled so.

describe('pre-money and unelected MFN safes at a liquidity event', () => {
  const companyA = (safe: { amount: number; preMoneyCap?: number; postMoneyCap?: number }): WaterfallAnalysisInputs => ({
    common: [{ name: 'Founders', shares: 8_000_000 }],
    options: [{ name: 'Options', shares: 2_000_000, exercisePrice: 0 }],
    safes: [{ name: 'Safes', ...safe }],
  })
  const safeShares = (inputs: WaterfallAnalysisInputs, name = 'Safes') =>
    waterfallBreakpoints(inputs).securities.find((x) => x.name === name)?.shares

  it.each([
    [2_500_000, 2_500_000, 3_333_333],
    [4_000_000, 4_000_000, 6_666_666],
    [5_000_000, 5_000_000, 10_000_000],
  ])('Ashurst Company A: $%d at a $10MM cap converts into %d shares pre-money ($1.00) and %d post-money', (amount, pre, post) => {
    expect(safeShares(companyA({ amount, preMoneyCap: 10 * M }))).toBe(pre)
    expect(safeShares(companyA({ amount, postMoneyCap: 10 * M }))).toBe(post)
  })

  it('hand-derived: a $2.5M pre-money safe cashes out at $10M and converts at $30M; it joins at $12.5M (v = $1.00)', () => {
    const inputs = companyA({ amount: 2_500_000, preMoneyCap: 10 * M })
    // $10M: converting pays 2.5/12.5 × 10M = $2M < $2.5M, so the safe cashes out and the
    // remaining $7.5M goes to 10,000,000 common-equivalent shares at $0.75.
    const low = waterfallAnalysis(inputs, 10 * M)
    expect(low.rows.find((r) => r.kind === 'safe')).toMatchObject({ decision: 'cash-out', total: 2_500_000 })
    expect(low.commonValuePerShare).toBe(0.75)
    // $30M: 12,500,000 shares at $2.40; the safe takes 2,500,000 × $2.40 = $6,000,000.
    const high = waterfallAnalysis(inputs, 30 * M)
    expect(high.rows.find((r) => r.kind === 'safe')).toMatchObject({ decision: 'convert', total: 6_000_000 })
    expect(high.commonValuePerShare).toBe(2.4)
    const join = waterfallBreakpoints(inputs).securities.find((x) => x.kind === 'safe')?.joinsAtEquityValue
    expect(join).toBeCloseTo(12.5 * M, 6)
  })

  it('pre-money safes convert on one fixed base that excludes every other safe', () => {
    const inputs: WaterfallAnalysisInputs = {
      common: [{ name: 'Founders', shares: 10 * M }],
      safes: [
        { name: 'Pre A', amount: 1 * M, preMoneyCap: 10 * M },
        { name: 'Pre B', amount: 1 * M, preMoneyCap: 10 * M },
      ],
    }
    expect(safeShares(inputs, 'Pre A')).toBe(1_000_000)
    expect(safeShares(inputs, 'Pre B')).toBe(1_000_000)
  })

  it("pre-money conversion shares are Converting Securities in a post-money safe's capitalization: (10M + 1M) ÷ 90% × 10% → 1,222,222", () => {
    const inputs: WaterfallAnalysisInputs = {
      common: [{ name: 'Founders', shares: 10 * M }],
      safes: [
        { name: 'Pre', amount: 1 * M, preMoneyCap: 10 * M },
        { name: 'Post', amount: 1 * M, postMoneyCap: 10 * M },
      ],
    }
    expect(safeShares(inputs, 'Pre')).toBe(1_000_000)
    expect(safeShares(inputs, 'Post')).toBe(1_222_222)
  })

  it('convertible notes are excluded from the pre-money base and included in the post-money one', () => {
    const inputs: WaterfallAnalysisInputs = {
      exitDate: '2026-01-01',
      common: [{ name: 'Founders', shares: 10 * M }],
      notes: [{ name: 'Note', principal: 100_000, annualRatePct: 0, issuedOn: '2026-01-01', conversionShares: 1 * M }],
      safes: [
        { name: 'Pre', amount: 1 * M, preMoneyCap: 10 * M },
        { name: 'Post', amount: 1 * M, postMoneyCap: 10 * M },
      ],
    }
    expect(safeShares(inputs, 'Pre')).toBe(1_000_000)
    // (10M + 1M note + 1M pre-money) ÷ 90% × 10% = 1,333,333.3 → 1,333,333
    expect(safeShares(inputs, 'Post')).toBe(1_333_333)
  })

  it('an unelected MFN safe is a Purchase Amount cash-out claim with no conversion shares', () => {
    const inputs: WaterfallAnalysisInputs = {
      common: [{ name: 'Founders', shares: 9 * M }],
      safes: [
        { name: 'MFN', amount: 500_000, mfn: true },
        { name: 'Post', amount: 1 * M, postMoneyCap: 10 * M },
      ],
    }
    // The MFN safe is not a Converting Security: 9M ÷ 90% × 10% = 1,000,000 post-money shares.
    expect(safeShares(inputs, 'Post')).toBe(1_000_000)
    expect(safeShares(inputs, 'MFN')).toBe(0)
    const r = waterfallAnalysis(inputs, 100 * M)
    expect(r.rows.find((x) => x.security === 'MFN')).toMatchObject({ decision: 'cash-out', total: 500_000 })
    expect(r.schedule.notes.some((n) => n.includes('MFN'))).toBe(true)
  })

  // Discount-only: YC Post-Money Safe Discount Only §1(b) and "Liquidity Price" (FMV of the
  // common in the deal × the Discount Rate). Hand-derived from the text.
  it('hand-derived: a $1M discount-only safe at 20% off cashes out at $1M, takes $1.1M at $1.1M, and $1.25M once the common shares', () => {
    const inputs: WaterfallAnalysisInputs = {
      common: [{ name: 'Founders', shares: 10 * M }],
      safes: [{ name: 'Discount', amount: 1 * M, discountPct: 20 }],
    }
    const at = (exit: number) => waterfallAnalysis(inputs, exit)
    expect(at(1 * M).rows.find((r) => r.kind === 'safe')).toMatchObject({ decision: 'cash-out', total: 1 * M })
    expect(at(1.1 * M).rows.find((r) => r.kind === 'safe')).toMatchObject({ decision: 'convert', total: 1.1 * M })
    // $11.25M: v = $1.00, so the safe holds $1M ÷ (80% × $1.00) = 1,250,000 shares of 11,250,000,
    // and 1,250,000 × $1.00 = $1,250,000, which is the Conversion Amount the schedule pays.
    const r = at(11.25 * M)
    expect(r.commonValuePerShare).toBe(1)
    expect(r.rows.find((x) => x.kind === 'safe')?.total).toBe(1_250_000)
    expect(r.rows.find((x) => x.holder === 'Founders')?.total).toBe(10 * M)
  })

  it('discount-only safes join in Discount Rate order: 1M at 20% off and 1M at 10% off; the second converts at $2M + 0.9 × 1.25M − 1M', () => {
    const inputs: WaterfallAnalysisInputs = {
      common: [{ name: 'Founders', shares: 10 * M }],
      safes: [
        { name: 'D20', amount: 1 * M, discountPct: 20 },
        { name: 'D10', amount: 1 * M, discountPct: 10 },
      ],
    }
    const s = waterfallBreakpoints(inputs)
    expect(s.securities.find((x) => x.name === 'D20')?.joinsAtEquityValue).toBeCloseTo(2 * M, 6)
    expect(s.securities.find((x) => x.name === 'D10')?.joinsAtEquityValue).toBeCloseTo(2.125 * M, 6)
    for (const equity of [2.05 * M, 2.2 * M, 2.4 * M, 5 * M]) {
      const eq = conversionEquilibrium(inputs, equity)
      const bp = allocateAtEquityValue(s, equity)
      for (const sec of s.securities) expect(bp.get(sec.id) as number, `${sec.name} at ${equity}`).toBeCloseTo(eq.payouts[sec.id]!, 2)
    }
    // Above 1.25M + 1.1111M both hold their Conversion Amounts and the common shares the rest.
    expect(allocateAtEquityValue(s, 5 * M).get('D10')).toBeCloseTo(1 * M / 0.9, 4)
  })

  it('discount-only safes stay out of the post-money capitalization; invalid discount and MFN terms throw', () => {
    const mixed = waterfallBreakpoints({
      common: [{ name: 'F', shares: 9 * M }],
      safes: [
        { name: 'Discount', amount: 1 * M, discountPct: 20 },
        { name: 'Post', amount: 1 * M, postMoneyCap: 10 * M },
      ],
    })
    expect(mixed.securities.find((x) => x.name === 'Post')?.shares).toBe(1 * M)
    expect(() => waterfallBreakpoints({ common: [{ name: 'F', shares: M }], safes: [{ name: 'S', amount: 1, discountPct: 100 }] })).toThrow(/discountPct/)
    expect(() => waterfallBreakpoints({ common: [{ name: 'F', shares: M }], safes: [{ name: 'S', amount: 1, mfn: true, discountPct: 20 }] })).toThrow(/not both/)
  })

  it('a safe needs exactly one of postMoneyCap, preMoneyCap or mfn', () => {
    const base = { common: [{ name: 'F', shares: M }] }
    // The entry schema rejects a safe with no form; the function rejects one with two.
    expect(() => waterfallBreakpoints({ ...base, safes: [{ name: 'S', amount: 1 } as never] })).toThrow(/safes\[0\]/)
    expect(() => waterfallBreakpoints({ ...base, safes: [{ name: 'S', amount: 1, preMoneyCap: 10, postMoneyCap: 10 }] })).toThrow(/exactly one/)
    expect(() => waterfallBreakpoints({ ...base, safes: [{ name: 'S', amount: 1, preMoneyCap: 0 }] })).toThrow(/preMoneyCap/)
  })
})

// ---------------------------------------------------------------------------
// Safe form: YC standard forms keep YC's Liquidity Event terms; custom safes use the stated
// sale treatment and return needs_review without one. YC lists three post-money forms (Valuation
// Cap Only, Discount Only, MFN Only; https://www.ycombinator.com/documents) and none with both a
// cap and a discount. Examples hand-derived from the form texts cited in waterfall.ts.
// ---------------------------------------------------------------------------

describe('safe form and stated sale treatment', () => {
  type Treatment = { cashOutMultiple: number; conversion: 'none' | 'cap' | 'discount' | 'cap-or-discount' }
  const capAndDiscount = (form?: 'custom', saleTreatment?: Treatment): WaterfallAnalysisInputs => ({
    common: [{ name: 'Founders', shares: 10 * M }],
    safes: [{ name: 'S', amount: 1 * M, preMoneyCap: 10 * M, discountPct: 20, ...(form ? { form } : {}), ...(saleTreatment ? { saleTreatment } : {}) }],
  })

  it('a cap plus a discount with no stated form matches no modeled YC form and returns needs_review', () => {
    const inputs = capAndDiscount()
    expect(safeTreatmentReview(inputs)).toEqual({ status: 'needs_review', items: [{ safe: 'S', reason: expect.stringMatching(/no modeled YC form/) }] })
    expect(() => waterfallAnalysis(inputs, 5 * M)).toThrow(SafeTreatmentNeedsReview)
  })

  it('a custom safe with no stated sale treatment returns needs_review instead of YC terms', () => {
    const inputs = capAndDiscount('custom')
    expect(safeTreatmentReview(inputs).status).toBe('needs_review')
    expect(safeSaleTreatment(inputs.safes![0]!)).toMatchObject({ status: 'needs_review', reason: expect.stringMatching(/saleTreatment/) })
    expect(() => waterfallBreakpoints(inputs)).toThrow(SafeTreatmentNeedsReview)
    let thrown: unknown
    try {
      waterfallScenarios(inputs, [1 * M])
    } catch (e) {
      thrown = e
    }
    expect(thrown).not.toBeInstanceOf(RangeError)
    expect((thrown as SafeTreatmentNeedsReview).status).toBe('needs_review')
  })

  it("hand-derived: custom 'cap-or-discount' ($1M, $10M pre-money cap, 20% off) against 10,000,000 common", () => {
    // Cap shares: $1M x 10,000,000 / $10M = 1,000,000. Conversion Amount: $1M / 0.8 = $1,250,000.
    const inputs = capAndDiscount('custom', { cashOutMultiple: 1, conversion: 'cap-or-discount' })
    const at = (exit: number) => waterfallAnalysis(inputs, exit)
    const safe = (exit: number) => at(exit).rows.find((r) => r.kind === 'safe')
    expect(safe(1 * M)).toMatchObject({ decision: 'cash-out', total: 1 * M })
    // $5M: the discount route pays $1.25M; the cap route would pay 5M / 11 = $454,545.45.
    expect(safe(5 * M)).toMatchObject({ decision: 'convert', total: 1_250_000 })
    expect(at(5 * M).rows.find((r) => r.holder === 'Founders')?.total).toBe(3_750_000)
    // The cap route takes over at v = $1.25M / 1,000,000 = $1.25: equity $1.25M + $1.25 x 10M.
    const s = waterfallBreakpoints(inputs)
    expect(s.breakpoints.some((b) => Math.abs(b.equityValue - 13.75 * M) < 1e-6 && b.events.some((e) => e.includes('converts at its cap')))).toBe(true)
    // $25M: 1,000,000 of 11,000,000 shares, $25M / 11 = $2,272,727.27.
    expect(safe(25 * M)?.total).toBe(2_272_727.27)
    expect(at(25 * M).rows.find((r) => r.holder === 'Founders')?.total).toBe(22_727_272.73)
    for (const equity of [1.1 * M, 5 * M, 13 * M, 14 * M, 25 * M]) {
      const eq = conversionEquilibrium(inputs, equity)
      const bp = allocateAtEquityValue(s, equity)
      for (const sec of s.securities) expect(bp.get(sec.id) as number, `${sec.name} at ${equity}`).toBeCloseTo(eq.payouts[sec.id]!, 2)
    }
  })

  it("hand-derived: custom 'cap' pays the capped result for the same instrument", () => {
    // Only the cap route: $5M pays the greater of $1M and 5M / 11 = $454,545.45.
    const r = waterfallAnalysis(capAndDiscount('custom', { cashOutMultiple: 1, conversion: 'cap' }), 5 * M)
    expect(r.rows.find((x) => x.kind === 'safe')).toMatchObject({ decision: 'cash-out', total: 1 * M })
    expect(r.schedule.notes.some((n) => n.startsWith('Custom safes use the sale treatment'))).toBe(true)
  })

  it('hand-derived: a custom 2x cash-out with a $10M post-money cap ($1M against 9,000,000 common)', () => {
    // Post-money shares: 10% x 9,000,000 / 90% = 1,000,000. Claim $2M; converts above v = $2.
    const inputs: WaterfallAnalysisInputs = {
      common: [{ name: 'Founders', shares: 9 * M }],
      safes: [{ name: 'S', amount: 1 * M, postMoneyCap: 10 * M, form: 'custom', saleTreatment: { cashOutMultiple: 2, conversion: 'cap' } }],
    }
    const safe = (exit: number) => waterfallAnalysis(inputs, exit).rows.find((r) => r.kind === 'safe')
    expect(safe(10 * M)).toMatchObject({ decision: 'cash-out', total: 2 * M })
    expect(waterfallBreakpoints(inputs).securities.find((x) => x.name === 'S')?.joinsAtEquityValue).toBeCloseTo(20 * M, 6)
    expect(safe(30 * M)).toMatchObject({ decision: 'convert', total: 3 * M })
  })

  it("a custom 'none' safe is a cash-out claim; a discount route that never beats the cash-out is dropped", () => {
    const none = waterfallBreakpoints(capAndDiscount('custom', { cashOutMultiple: 1.5, conversion: 'none' })).securities.find((x) => x.name === 'S')
    expect(none).toMatchObject({ mode: 'claim-only', claim: 1.5 * M, shares: 0, safeForm: 'custom' })
    const dominated = waterfallBreakpoints(capAndDiscount('custom', { cashOutMultiple: 1.5, conversion: 'discount' })).securities.find((x) => x.name === 'S')
    expect(dominated).toMatchObject({ mode: 'claim-only', conversionAmount: null })
  })

  it('a stated YC form must carry exactly its own term; inferred forms are named in the notes', () => {
    const base = { common: [{ name: 'F', shares: 9 * M }] }
    expect(() => waterfallBreakpoints({ ...base, safes: [{ name: 'S', amount: M, postMoneyCap: 10 * M, discountPct: 20, form: 'yc-post-money-cap' }] })).toThrow(/carries postMoneyCap and no other/)
    expect(() => waterfallBreakpoints({ ...base, safes: [{ name: 'S', amount: M, postMoneyCap: 10 * M, form: 'yc-pre-money-cap' }] })).toThrow(/carries preMoneyCap/)
    expect(() => waterfallBreakpoints({ ...base, safes: [{ name: 'S', amount: M, postMoneyCap: 10 * M, saleTreatment: { cashOutMultiple: 1, conversion: 'cap' } }] })).toThrow(/only to form 'custom'/)
    expect(() => waterfallBreakpoints({ ...base, safes: [{ name: 'S', amount: M, form: 'custom', saleTreatment: { cashOutMultiple: 1, conversion: 'cap' } }] })).toThrow(/needs postMoneyCap or preMoneyCap/)
    const stated = waterfallBreakpoints({ ...base, safes: [{ name: 'S', amount: M, postMoneyCap: 10 * M, form: 'yc-post-money-cap' }] })
    expect(stated.securities.find((x) => x.name === 'S')).toMatchObject({ safeForm: 'yc-post-money-cap', safeFormInferred: false, shares: 1 * M })
    expect(stated.notes.some((n) => n.startsWith('No form stated'))).toBe(false)
    const inferred = waterfallBreakpoints({ ...base, safes: [{ name: 'S', amount: M, postMoneyCap: 10 * M }] })
    expect(inferred.securities.find((x) => x.name === 'S')).toMatchObject({ safeForm: 'yc-post-money-cap', safeFormInferred: true })
    expect(inferred.notes).toContain("No form stated for S (yc-post-money-cap): the YC standard form matching the recorded terms applies. State form 'custom' with a saleTreatment for a non-standard instrument.")
    const discount = waterfallBreakpoints({ ...base, safes: [{ name: 'D', amount: M, discountPct: 20 }] })
    expect(discount.notes.some((n) => n.includes('D (yc-post-money-discount or yc-pre-money-discount, the same Liquidity Event terms)'))).toBe(true)
  })
})

// ---------------------------------------------------------------------------
// Earnouts and escrow as contingent consideration; several exit values in one call
// ---------------------------------------------------------------------------
//
// John Demeter, WilmerHale Launch, "Liquidation Preference and Why it Matters" (2015-08-24,
// https://launch.wilmerhale.com/research/blog/liquidation-preference-matters): a $10 million
// sale, Investor X holds 20% through $5 million of 1x non-participating preferred, and 30%
// ($3 million) is held in escrow. Investor-friendly (the allocation "made with respect to the
// non-contingent consideration"): X takes its $5 million from the $7 million paid at closing
// and the common receive $2 million and bear the escrow. Founder-friendly (contingent
// consideration allocated "pro rata"): $3.5 million each at closing and $1.5 million each in
// escrow. Shares here: 8,000,000 common and 2,000,000 preferred at $2.50, giving 20%.

describe('contingent consideration (NVCA Model COI §2.3.4; WilmerHale escrow example)', () => {
  const inputs: WaterfallAnalysisInputs = {
    common: [{ name: 'Common', shares: 8 * M }],
    series: [{ name: 'Investor X', shares: 2 * M, originalIssuePrice: 2.5 }],
  }
  const escrow = { name: 'Escrow release', amount: 3 * M }
  const row = (r: ReturnType<typeof earnoutWaterfall>, holder: string) => r.rows.find((x) => x.holder === holder)!

  it('sequential: X takes $5M at closing and the common take $2M at closing plus the whole $3M release', () => {
    const r = earnoutWaterfall(inputs, { upfront: 7 * M, contingent: [escrow] })
    expect(row(r, 'Investor X')).toMatchObject({ atClosing: 5 * M, fromPayments: [0], allPaid: 5 * M })
    expect(row(r, 'Common')).toMatchObject({ atClosing: 2 * M, fromPayments: [3 * M], allPaid: 5 * M })
  })

  it('pro-rata: $3.5M each at closing and $1.5M each from the escrow', () => {
    const r = earnoutWaterfall(inputs, { upfront: 7 * M, contingent: [escrow], allocation: 'pro-rata' })
    expect(row(r, 'Investor X')).toMatchObject({ atClosing: 3.5 * M, fromPayments: [1.5 * M] })
    expect(row(r, 'Common')).toMatchObject({ atClosing: 3.5 * M, fromPayments: [1.5 * M] })
  })

  it('hand-derived: an earnout that lifts the deal to $30M converts X against the whole transaction (20% × $30M = $6M)', () => {
    const r = earnoutWaterfall(inputs, { upfront: 7 * M, contingent: [{ name: 'Earnout', amount: 23 * M }] })
    expect(row(r, 'Investor X')).toMatchObject({ atClosing: 5 * M, fromPayments: [1 * M], allPaid: 6 * M })
    expect(row(r, 'Common')).toMatchObject({ atClosing: 2 * M, fromPayments: [22 * M], allPaid: 24 * M })
    expect(row(r, 'Investor X').allPaid).toBe(waterfallAnalysis(inputs, 30 * M).rows.find((x) => x.holder === 'Investor X')?.total)
  })

  it('hand-derived expected values: a 50% release adds $1.5M to the common, or $1.5M / 1.1 discounted one year at 10%', () => {
    const r = earnoutWaterfall(inputs, { upfront: 7 * M, contingent: [{ ...escrow, probability: 0.5, yearsFromClose: 1 }], discountRatePct: 10 })
    expect(row(r, 'Investor X')).toMatchObject({ expected: 5 * M, expectedPresentValue: 5 * M })
    expect(row(r, 'Common').expected).toBe(3.5 * M)
    expect(row(r, 'Common').expectedPresentValue).toBe(Math.round((2 * M + (0.5 * 3 * M) / 1.1) * 100) / 100)
  })

  it('a missed milestone skips its payment and later ones still run in order', () => {
    // Two $5M milestones at 50% each on a $7M closing: outcomes total 7, 12, 12, 17 ($M).
    const r = earnoutWaterfall(inputs, { upfront: 7 * M, contingent: [
      { name: 'M1', amount: 5 * M, probability: 0.5 },
      { name: 'M2', amount: 5 * M, probability: 0.5 },
    ] })
    const x = (exit: number) => waterfallAnalysis(inputs, exit).rows.find((y) => y.holder === 'Investor X')!.total
    expect(row(r, 'Investor X').expected).toBeCloseTo(0.25 * (x(7 * M) + 2 * x(12 * M) + x(17 * M)), 2)
    for (const c of r.classes) expect(c.allPaid).toBe(waterfallAnalysis(inputs, 17 * M).classes.find((k) => k.class === c.class)?.total)
  })

  it('review regressions: duplicate holder names keep their rows, cents never go negative, and totals match waterfallAnalysis', () => {
    const dup: WaterfallAnalysisInputs = {
      common: [{ name: 'Founder', shares: 100 }],
      series: [{ name: 'Seed', shares: 100, originalIssuePrice: 1, holders: [{ name: 'Angel', shares: 25 }, { name: 'Angel', shares: 75 }] }],
    }
    expect(earnoutWaterfall(dup, { upfront: 100, contingent: [] }).rows.filter((r) => r.holder === 'Angel').map((r) => r.allPaid)).toEqual([25, 75])
    const odd: WaterfallAnalysisInputs = { common: [1500, 1500, 900, 500, 500, 200].map((shares, i) => ({ name: `C${i}`, shares })) }
    for (const allocation of ['sequential', 'pro-rata'] as const) {
      const r = earnoutWaterfall(odd, { upfront: 0.25, contingent: [{ name: 'E', amount: 0.01 }], allocation })
      for (const row of r.rows) for (const c of [row.atClosing, ...row.fromPayments]) expect(c).toBeGreaterThanOrEqual(0)
      expect(Math.round(r.rows.reduce((a, x) => a + x.allPaid, 0) * 100)).toBe(26)
    }
    // Sequential closing is waterfallAnalysis at the closing amount, [7, 7, 4, 3, 3, 1] cents; at
    // $0.26 the cumulative split is [8, 8, 5, 2, 2, 1], so the 500-share rows keep their third
    // cent and the payment's cent goes to a row still short.
    const seq = earnoutWaterfall(odd, { upfront: 0.25, contingent: [{ name: 'E', amount: 0.01, probability: 0 }] })
    expect(seq.rows.map((x) => x.atClosing)).toEqual(waterfallAnalysis(odd, 0.25).rows.map((x) => x.total))
    // A payment that never happens leaves closing unchanged: expected equals closing.
    for (const row of seq.rows) expect(row.expected).toBe(row.atClosing)
    const pair: WaterfallAnalysisInputs = { common: [{ name: 'A', shares: 1 }, { name: 'B', shares: 1 }] }
    const pr = earnoutWaterfall(pair, { upfront: 0.01, contingent: [{ name: 'E', amount: 0.01 }], allocation: 'pro-rata' })
    expect(pr.rows.map((x) => x.allPaid)).toEqual([0.01, 0.01])
    // Carve-out cents round separately from equity cents, as in waterfallAnalysis.
    const carved: WaterfallAnalysisInputs = {
      common: [{ name: 'A', shares: 1 }, { name: 'B', shares: 1 }, { name: 'C', shares: 1 }],
      deductions: { carveOut: { pctOfNet: 40, recipients: [{ name: 'M1', weight: 1 }, { name: 'M2', weight: 1 }] } },
    }
    for (const allocation of ['sequential', 'pro-rata'] as const) {
      const r = earnoutWaterfall(carved, { upfront: 0.02, contingent: [], allocation })
      expect(r.rows.map((x) => x.allPaid)).toEqual(waterfallAnalysis(carved, 0.02).rows.map((x) => x.total))
    }
  })

  it('rejects an escrow deduction (enter the release as a contingent payment) and bad probabilities', () => {
    expect(() => earnoutWaterfall({ ...inputs, deductions: { escrow: { amount: 1 } } }, { upfront: 1, contingent: [] })).toThrow(/contingent payments/)
    expect(() => earnoutWaterfall(inputs, { upfront: 1, contingent: [{ name: 'E', amount: 1, probability: 2 }] })).toThrow(/probability/)
  })
})

describe('waterfallScenarios', () => {
  it('returns per-holder rows at every exit value, each equal to waterfallAnalysis, and the schedule once', () => {
    const exits = [0, 8 * M, 16 * M, 45 * M, 100 * M]
    const r = waterfallScenarios(HUSTLE, exits)
    expect(r.schedule.breakpoints.map((b) => b.equityValue)).toEqual(waterfallBreakpoints(HUSTLE).breakpoints.map((b) => b.equityValue))
    r.scenarios.forEach((sc, i) => expect(sc.rows).toEqual(waterfallAnalysis(HUSTLE, exits[i]!).rows))
    expect(() => waterfallScenarios(HUSTLE, [])).toThrow(/1 to 1000/)
  })
})

// ---------------------------------------------------------------------------
// Hand-derived: options, unvested, notes, carve-out, escrow
// ---------------------------------------------------------------------------

describe('options, unvested handling, notes and deductions (hand-derived)', () => {
  const base: WaterfallAnalysisInputs = {
    exitDate: '2026-01-01',
    common: [{ name: 'Founder', shares: 900_000 }],
    options: [{ name: 'Grant 1', shares: 100_000, exercisePrice: 1, vestedShares: 50_000 }],
  }

  it('unvested shares require an explicit unvestedAtExit', () => {
    expect(() => waterfallAnalysis(base, 2 * M)).toThrow(/unvestedAtExit/)
  })

  it("acceleration counts all shares: v = (2,000,000 + 100,000 × 1) / 1,000,000 = $2.10, option net 100,000 × 1.10", () => {
    const r = waterfallAnalysis({ ...base, unvestedAtExit: 'accelerate', exerciseMode: 'gross' }, 2 * M)
    const opt = r.rows.find((x) => x.holder === 'Grant 1')
    expect(r.commonValuePerShare).toBe(2.1)
    expect(opt?.total).toBe(110_000)
    expect(opt?.exerciseCost).toBe(100_000)
    expect(opt?.grossProceeds).toBe(210_000) // 100,000 × $2.10
  })

  it("cancel excludes unvested: v = 2,050,000 / 950,000; net exercise withholds 50,000 × 1 / v shares", () => {
    const r = waterfallAnalysis({ ...base, unvestedAtExit: 'cancel' }, 2 * M)
    const v = 2_050_000 / 950_000
    const opt = r.rows.find((x) => x.holder === 'Grant 1')
    expect(opt?.total).toBeCloseTo(50_000 * (v - 1), 1)
    expect(opt?.sharesWithheld).toBeCloseTo(50_000 / v, 6)
    expect(r.schedule.excludedUnvestedOptionShares).toBe(50_000)
  })

  it('an out-of-the-money option receives nothing: at $0.5M v = $0.50 < $1', () => {
    const r = waterfallAnalysis({ ...base, unvestedAtExit: 'accelerate' }, 500_000)
    expect(r.rows.find((x) => x.holder === 'Grant 1')).toMatchObject({ total: 0, decision: 'out-of-the-money' })
  })

  it('a note repays principal + simple interest ahead of preferred: $1,000,000 at 8% for 365 days = $1,080,000', () => {
    const r = waterfallAnalysis(
      {
        exitDate: '2026-01-01',
        common: [{ name: 'Founder', shares: 1_000_000 }],
        series: [{ name: 'Series A', shares: 500_000, originalIssuePrice: 4 }],
        notes: [{ name: 'Bridge', principal: 1_000_000, annualRatePct: 8, issuedOn: '2025-01-01' }],
      },
      2_500_000,
    )
    expect(r.rows.find((x) => x.holder === 'Bridge')).toMatchObject({ total: 1_080_000, decision: 'repay' })
    expect(r.rows.find((x) => x.holder === 'Series A')?.total).toBe(1_420_000)
    expect(r.rows.find((x) => x.holder === 'Founder')?.total).toBe(0)
  })

  it('a note claim follows its stated day count, compounding and maturity stop (figures from capTableSchedules.noteAccruedInterest)', () => {
    const claim = (note: Partial<AnalysisNote>, exitDate: string) =>
      waterfallBreakpoints({
        exitDate,
        common: [{ name: 'Founder', shares: 1_000_000 }],
        notes: [{ name: 'Note', principal: 10_000, annualRatePct: 8, issuedOn: '2024-01-15', ...note }],
      }).securities.find((x) => x.kind === 'note')
    // 10,000 × 1.08² × (1 + 0.08 × 150/360) − 10,000 = 2,052.80 (30/360, annual compounding).
    expect(claim({ compounding: 'annual', dayCount: '30_360' }, '2026-06-15')).toMatchObject({ claim: 12_052.8, accruedInterest: 2_052.8 })
    // 10,000 × (1 + 0.08 × 366/365) × 1.08 × (1 + 0.08 × 181/365) − 10,000 = 2,129.19 (actual/365).
    expect(claim({ compounding: 'annual' }, '2026-07-15')?.claim).toBe(12_129.19)
    // 250,000 at 6% actual/360 from 2026-01-01 stops at the 2026-05-31 maturity: 150 days → 6,250.
    const stopped = claim({ principal: 250_000, annualRatePct: 6, issuedOn: '2026-01-01', dayCount: 'actual_360', maturityDate: '2026-05-31', stopAtMaturity: true }, '2027-01-01')
    expect(stopped).toMatchObject({ claim: 256_250, accruedInterest: 6_250 })
    // Without stated terms the claim stays on the actual/365 simple path: 10,000 × 8% × 365/365.
    expect(claim({ issuedOn: '2025-01-01' }, '2026-01-01')?.claim).toBe(10_800)
    expect(() => claim({ basisDays: 360, dayCount: '30_360' }, '2026-01-01')).toThrow(/basisDays or dayCount/)
    // A note issued after the exit is rejected on both paths.
    expect(() => claim({ dayCount: 'actual_365', issuedOn: '2027-01-01' }, '2026-01-01')).toThrow(/before fromIso/)
    expect(() => claim({ issuedOn: '2027-01-01' }, '2026-01-01')).toThrow(/before fromIso/)
  })

  it('debt, expenses, carve-out and escrow reconcile: $10M − 1M − 0.5M = 8.5M net; carve 10% = 0.85M; equity 7.65M; escrow 10% of exit = 1M', () => {
    const r = waterfallAnalysis(
      {
        common: [{ name: 'Founder', shares: 600_000 }],
        series: [{ name: 'Series A', shares: 400_000, originalIssuePrice: 10 }],
        deductions: {
          debtPayoff: 1 * M,
          transactionExpenses: 0.5 * M,
          carveOut: { pctOfNet: 10, recipients: [{ name: 'CEO', weight: 3 }, { name: 'CTO', weight: 1 }] },
          escrow: { pctOfExit: 10 },
        },
      },
      10 * M,
    )
    expect(r.reconciliation).toMatchObject({ netProceeds: 8.5 * M, carveOut: 850_000, equityValue: 7.65 * M, escrowHeld: 1 * M })
    // Series A 1x non-participating $4M: as-converted 40% of 7.65M = 3.06M < 4M → preference.
    expect(r.rows.find((x) => x.holder === 'Series A')).toMatchObject({ total: 4 * M, decision: 'preference' })
    expect(r.rows.find((x) => x.holder === 'Founder')?.total).toBe(3.65 * M)
    expect(r.rows.find((x) => x.holder === 'CEO')?.total).toBe(637_500)
    // Waterfall escrow: closing runs at 6.65M → Series A 4M, founder 2.65M; release all founder.
    expect(r.rows.find((x) => x.holder === 'Series A')).toMatchObject({ atClosing: 4 * M, escrow: 0 })
    expect(r.rows.find((x) => x.holder === 'Founder')).toMatchObject({ atClosing: 2.65 * M, escrow: 1 * M })
    const stack = r.rows.filter((x) => x.kind !== 'carve-out').reduce((a, x) => a + x.total, 0)
    expect(stack).toBeCloseTo(7.65 * M, 6)
  })

  it('pro-rata escrow withholds the same fraction from every holder', () => {
    const r = waterfallAnalysis(
      { common: [{ name: 'Founder', shares: 600_000 }], series: [{ name: 'Series A', shares: 400_000, originalIssuePrice: 10 }], deductions: { escrow: { amount: 1 * M, allocation: 'pro-rata' } } },
      10 * M,
    )
    // Series A converts at $10M (40% = $4M, equal to the preference: ties stay with the preference).
    expect(r.rows.find((x) => x.holder === 'Series A')).toMatchObject({ total: 4 * M, atClosing: 3.6 * M, escrow: 400_000 })
  })
})

describe('review regressions (PR #777)', () => {
  it('keeps a safe with zero rounded conversion shares as a finite cash-out claim', () => {
    const inputs: WaterfallAnalysisInputs = {
      common: [{ name: 'Common', shares: 100 }],
      safes: [{ name: 'Small safe', amount: 1000, postMoneyCap: 1_000_000 }],
    }
    const schedule = waterfallBreakpoints(inputs)
    expect(schedule.securities.find((s) => s.kind === 'safe')).toMatchObject({ shares: 0, mode: 'claim-only', joinsAtEquityValue: null })
    for (const tranche of schedule.tranches) {
      expect(Number.isFinite(tranche.fromEquityValue)).toBe(true)
      expect(tranche.toEquityValue === null || Number.isFinite(tranche.toEquityValue)).toBe(true)
    }
    for (const exit of [500, 10_000]) {
      const report = waterfallAnalysis(inputs, exit)
      expect(report.rows.find((r) => r.kind === 'safe')).toMatchObject({ decision: 'cash-out', total: Math.min(exit, 1000) })
      expect(report.rows.reduce((sum, r) => sum + r.total, 0)).toBe(exit)
      expect(Object.values(conversionEquilibrium(inputs, exit).payouts).reduce((sum, value) => sum + value, 0)).toBeCloseTo(exit, 8)
    }
  })

  it('accrual tranches accrue each issue date separately: 1,000,000 shares at $1, 8% simple, 365 and 0 days', () => {
    const series = {
      name: 'A',
      shares: 2_000_000,
      originalIssuePrice: 1,
      dividends: { annualRatePct: 8, cumulative: true, accrualTranches: [{ shares: 1_000_000, accruesFrom: '2025-01-01' }, { shares: 1_000_000, accruesFrom: '2026-01-01' }] },
    }
    expect(accruedSeriesDividends(series, '2026-01-01')).toBeCloseTo(80_000, 6)
    expect(() => accruedSeriesDividends({ ...series, shares: 3_000_000 }, '2026-01-01')).toThrow(/sum/)
  })

  it('converting notes count in the safe Liquidity Capitalization: 1,000,000 common + 1,000,000 note shares, 10% safe → 222,222', () => {
    const s = waterfallBreakpoints({
      exitDate: '2026-01-01',
      common: [{ name: 'Common', shares: 1_000_000 }],
      notes: [{ name: 'Note', principal: 100_000, annualRatePct: 0, issuedOn: '2026-01-01', conversionShares: 1_000_000 }],
      safes: [{ name: 'Safe', amount: 100_000, postMoneyCap: 1_000_000 }],
    })
    expect(s.securities.find((x) => x.name === 'Safe')?.shares).toBe(222_222)
  })

  it('option-only tables keep the starting share value: 100 options at $1, $100 exit → v = $2, 50 shares withheld', () => {
    const r = waterfallAnalysis({ common: [], options: [{ name: 'O', shares: 100, exercisePrice: 1 }] }, 100)
    expect(r.commonValuePerShare).toBe(2)
    expect(r.rows[0].sharesWithheld).toBeCloseTo(50, 9)
  })

  it('escrow rows reconcile to escrowHeld in cents', () => {
    const r = waterfallAnalysis(
      { common: [1500, 1500, 900, 500, 500, 200].map((n, i) => ({ name: `H${i}`, shares: n })), deductions: { escrow: { amount: 0.01 } } },
      0.26,
    )
    expect(Math.round(r.rows.reduce((a, x) => a + x.escrow, 0) * 100)).toBe(1)
    for (const row of r.rows) expect(Math.round((row.atClosing + row.escrow) * 100)).toBe(Math.round(row.total * 100))
  })

  it('escrow takes amount or pctOfExit, not both', () => {
    expect(() => waterfallAnalysis({ common: [{ name: 'A', shares: 1 }], deductions: { escrow: { amount: 1, pctOfExit: 1 } } }, 10)).toThrow(/not both/)
  })

  it('redistributes escrow cents when positive-weight holders exhaust their rounded totals', () => {
    const input: WaterfallAnalysisInputs = {
      common: Array.from({ length: 5 }, (_, i) => ({ name: `C${i}`, shares: 1 })),
      series: [{
        name: 'Preferred', shares: 4, originalIssuePrice: 0.00625,
        holders: Array.from({ length: 4 }, (_, i) => ({ name: `P${i}`, shares: 1 })),
      }],
      deductions: { escrow: { amount: 0.02 } },
    }
    // Total proceeds round to four preferred cents and one common cent; the exact
    // escrow weights belong entirely to common, so the second cent needs other capacity.
    const report = waterfallAnalysis(input, 0.05)
    expect(Math.round(report.rows.reduce((sum, row) => sum + row.total, 0) * 100)).toBe(5)
    expect(Math.round(report.rows.reduce((sum, row) => sum + row.atClosing, 0) * 100)).toBe(3)
    expect(Math.round(report.rows.reduce((sum, row) => sum + row.escrow, 0) * 100)).toBe(2)
    for (const row of report.rows) {
      expect(row.atClosing).toBeGreaterThanOrEqual(0)
      expect(row.escrow).toBeGreaterThanOrEqual(0)
      expect(Math.round((row.atClosing + row.escrow) * 100)).toBe(Math.round(row.total * 100))
    }
  })

  it('the equilibrium solver converts for a $0.50 gain just above the breakpoint', () => {
    const inputs: WaterfallAnalysisInputs = { common: [{ name: 'C', shares: 1_000_000 }], series: [{ name: 'P', shares: 1_000_000, originalIssuePrice: 10 }] }
    expect(conversionEquilibrium(inputs, 20_000_001).routes.P).toBe('convert')
    expect(conversionEquilibrium(inputs, 19_999_999).routes.P).toBe('claim')
    expect(waterfallAnalysis(inputs, 20_000_001).rows.find((x) => x.holder === 'P')?.total).toBe(10_000_000.5)
  })
})

// ---------------------------------------------------------------------------
// Invariants over seeded random structures
// ---------------------------------------------------------------------------

function rng(seed: number) {
  let s = seed >>> 0
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0
    return s / 2 ** 32
  }
}

function randomStructure(seed: number): WaterfallAnalysisInputs {
  const r = rng(seed)
  const pick = <T,>(xs: T[]) => xs[Math.floor(r() * xs.length)]
  const nSeries = 1 + Math.floor(r() * 4)
  const series: AnalysisSeries[] = Array.from({ length: nSeries }, (_, i) => {
    const participation = pick(['non-participating', 'participating', 'capped'] as const)
    return {
      name: `S${i}`,
      shares: Math.round(500_000 + r() * 3_000_000),
      originalIssuePrice: Math.round((0.5 + r() * 5) * 100) / 100,
      preferenceMultiple: pick([1, 1, 1.5, 2]),
      conversionRatio: pick([1, 1, 1.2]),
      participation,
      participationCapMultiple: participation === 'capped' ? pick([2, 3]) : undefined,
      seniority: 1 + Math.floor(r() * 3),
    }
  })
  return {
    common: [
      { name: 'F1', shares: Math.round(2_000_000 + r() * 5_000_000) },
      { name: 'F2', shares: Math.round(500_000 + r() * 2_000_000) },
    ],
    options: [
      { name: 'O1', shares: Math.round(100_000 + r() * 900_000), exercisePrice: Math.round(r() * 300) / 100 },
      { name: 'O2', shares: Math.round(100_000 + r() * 900_000), exercisePrice: Math.round(r() * 800) / 100 },
    ],
    series,
    safes:
      r() < 0.5
        ? [
            pick([
              { name: 'Safe', amount: 500_000, postMoneyCap: 10_000_000 },
              { name: 'Safe', amount: 500_000, preMoneyCap: 8_000_000 },
              { name: 'Safe', amount: 500_000, mfn: true },
              { name: 'Safe', amount: 500_000, discountPct: 20 },
              { name: 'Safe', amount: 500_000, preMoneyCap: 8_000_000, discountPct: 20, form: 'custom', saleTreatment: { cashOutMultiple: 1, conversion: 'cap-or-discount' } },
            ] as const),
          ]
        : undefined,
  }
}

describe('invariants (seeded random structures)', () => {
  const seeds = Array.from({ length: 40 }, (_, i) => 1000 + i * 7919)

  it('rows sum to the equity value in cents and no payout is negative', () => {
    for (const seed of seeds) {
      const inputs = randomStructure(seed)
      for (const exit of [0, 1e5, 3e6, 1.7e7, 6e7, 2.5e8]) {
        const r = waterfallAnalysis(inputs, exit)
        const sum = r.rows.reduce((a, x) => a + x.total, 0)
        expect(Math.round(sum * 100)).toBe(Math.round(r.reconciliation.equityValue * 100))
        for (const row of r.rows) expect(row.total, `seed ${seed} ${row.holder}`).toBeGreaterThanOrEqual(0)
      }
    }
  })

  it('breakpoints are strictly increasing and tranches tile [0, ∞)', () => {
    for (const seed of seeds) {
      const s = waterfallBreakpoints(randomStructure(seed))
      for (let i = 1; i < s.breakpoints.length; i++) expect(s.breakpoints[i].equityValue).toBeGreaterThan(s.breakpoints[i - 1].equityValue)
      expect(s.tranches[0].fromEquityValue).toBe(0)
      for (let i = 1; i < s.tranches.length; i++) expect(s.tranches[i].fromEquityValue).toBeCloseTo(s.tranches[i - 1].toEquityValue as number, 6)
      expect(s.tranches[s.tranches.length - 1].toEquityValue).toBeNull()
      for (const t of s.tranches) expect(t.participants.reduce((a, p) => a + p.fraction, 0)).toBeCloseTo(1, 12)
    }
  })

  it('seniority: no junior claim is paid while a senior claim is short', () => {
    for (const seed of seeds) {
      const inputs = randomStructure(seed)
      const s = waterfallBreakpoints(inputs)
      for (const exit of [1e6, 4e6, 9e6]) {
        const pay = allocateAtEquityValue(s, exit)
        const claimants = s.securities.filter((x) => x.claim > 0)
        for (const junior of claimants) {
          if ((pay.get(junior.id) ?? 0) <= 0) continue
          for (const senior of claimants.filter((x) => (x.tier as number) < (junior.tier as number))) {
            expect(pay.get(senior.id) as number, `seed ${seed}`).toBeGreaterThanOrEqual(senior.claim - 1e-6)
          }
        }
      }
    }
  })

  it('per-class payouts are continuous and non-decreasing across a fine sweep', () => {
    for (const seed of seeds.slice(0, 15)) {
      const { points } = waterfallSweep(randomStructure(seed), { from: 0, to: 1.5e8, steps: 600 })
      const step = 1.5e8 / 600
      for (let i = 1; i < points.length; i++) {
        let jump = 0
        points[i].byClass.forEach((c, j) => {
          const d = c.total - points[i - 1].byClass[j].total
          expect(d, `seed ${seed} ${c.class}`).toBeGreaterThanOrEqual(-0.02)
          jump += Math.abs(d)
        })
        // Continuity: the per-class increments over one step add up to at most the step.
        expect(jump).toBeLessThanOrEqual(step + 0.05 * points[i].byClass.length)
      }
    }
  })

  it('the breakpoint schedule agrees with the direct conversion-equilibrium solver', () => {
    for (const seed of seeds) {
      const inputs = randomStructure(seed)
      const s = waterfallBreakpoints(inputs)
      for (const equity of [2e6, 8e6, 2.5e7, 7e7, 2e8]) {
        const eq = conversionEquilibrium(inputs, equity)
        const bp = allocateAtEquityValue(s, equity)
        for (const sec of s.securities) {
          expect(bp.get(sec.id) as number, `seed ${seed} ${sec.name} at ${equity}`).toBeCloseTo(eq.payouts[sec.id], -1)
        }
      }
    }
  })

  it('every report carries needsReview', () => {
    expect(waterfallAnalysis(HUSTLE, 1).needsReview).toBe(true)
    expect(waterfallSweep(HUSTLE, [1, 2]).needsReview).toBe(true)
  })
})

// ---------------------------------------------------------------------------
// Warrants for preferred stock. Terms: Alimera Sciences / MidCap Funding III Warrant to
// Purchase Stock (Form 8-K Ex. 4.1, 2011), §1.1 cash exercise, §1.2 net exercise, §1.6.2(A)
// exercise or expire in a cash Acquisition, §1.6.2(C) assumption. No reachable published
// waterfall example includes a preferred warrant; these examples are hand-derived.
// ---------------------------------------------------------------------------

describe('warrants for preferred stock', () => {
  const structure = (warrant: Partial<AnalysisPreferredWarrant> = {}): WaterfallAnalysisInputs => ({
    exitDate: '2026-06-30',
    common: [{ name: 'Founders', shares: 8 * M }],
    series: [{ name: 'Series A', shares: 2 * M, originalIssuePrice: 1 }],
    preferredWarrants: [{ name: 'Lender', series: 'Series A', shares: 100_000, exercisePrice: 1, exercise: 'cash', onSale: 'exercise-or-expire', ...warrant }],
  })
  const row = (r: ReturnType<typeof waterfallAnalysis>, holder: string) => r.rows.find((x) => x.holder === holder)
  const round = (x: number) => Math.round(x * 100) / 100

  it('hand-derived: cash exercise at a $30M sale: v = $30.1M / 10.1M shares = $2.980198', () => {
    const r = waterfallAnalysis(structure(), 30 * M)
    // The $100,000 Warrant Price joins the proceeds; Series A and the warrant shares convert.
    expect(row(r, 'Lender')).toMatchObject({ kind: 'preferred-warrant', decision: 'exercise', shares: 100_000, grossProceeds: 298_019.8, exerciseCost: 100_000, total: 198_019.8 })
    expect(row(r, 'Founders')?.total).toBe(23_841_584.16)
    expect(row(r, 'Series A')?.total).toBe(5_960_396.04)
    expect(r.reconciliation).toMatchObject({ equityValue: 30 * M, warrantExerciseCash: 100_000 })
    expect(r.rows.reduce((a, x) => a + x.total, 0)).toBeCloseTo(30 * M, 6)
    expect(r.classes.find((c) => c.class === 'Series A warrants')).toMatchObject({ shares: 100_000, total: 198_019.8 })
  })

  it('hand-derived: net exercise at $30M receives 66,445.18 shares and the same $198,019.80', () => {
    // x = 100,000 x (1 − 1 / p) with p = $30M / (10M + x): x = (100,000 − 10M / 300) x 300 / 301.
    const r = waterfallAnalysis(structure({ exercise: 'net' }), 30 * M)
    const w = row(r, 'Lender')!
    expect(w.shares).toBeCloseTo(66_445.183, 2)
    expect(w.sharesWithheld).toBeCloseTo(33_554.817, 2)
    expect(w.total).toBe(198_019.8)
    expect(row(r, 'Founders')?.total).toBe(23_841_584.16)
    expect(r.reconciliation.warrantExerciseCash).toBe(0)
  })

  it('hand-derived: a $0.50 warrant is in the money while Series A takes its $1.00 preference ($5M sale)', () => {
    // Exercised shares carry the $1.00 preference: the warrant nets 100,000 x ($1.00 − $0.50).
    for (const exercise of ['cash', 'net'] as const) {
      const r = waterfallAnalysis(structure({ exercisePrice: 0.5, exercise }), 5 * M)
      expect(row(r, 'Lender')?.total, exercise).toBe(50_000)
      expect(row(r, 'Series A')?.total, exercise).toBe(2 * M)
      expect(row(r, 'Founders')?.total, exercise).toBe(2_950_000)
    }
  })

  it('at the Warrant Price, expired, or assumed, the warrant takes nothing and the rest is unchanged', () => {
    const without: WaterfallAnalysisInputs = { ...structure(), preferredWarrants: undefined }
    const base = waterfallAnalysis(without, 2 * M)
    // $2M: Series A takes its $2M preference; a share is worth exactly the $1.00 Warrant Price.
    const atPrice = waterfallAnalysis(structure(), 2 * M)
    expect(row(atPrice, 'Lender')).toMatchObject({ decision: 'out-of-the-money', total: 0 })
    expect(row(atPrice, 'Series A')?.total).toBe(row(base, 'Series A')?.total)
    const expired = waterfallAnalysis(structure({ expiresOn: '2026-06-29' }), 30 * M)
    expect(row(expired, 'Lender')).toMatchObject({ decision: 'expired', total: 0 })
    expect(row(expired, 'Founders')?.total).toBe(24 * M)
    expect(row(waterfallAnalysis(structure({ expiresOn: '2026-06-30' }), 30 * M), 'Lender')?.decision).toBe('exercise')
    expect(row(waterfallAnalysis(structure({ onSale: 'assumed' }), 30 * M), 'Lender')).toMatchObject({ decision: 'assumed', total: 0 })
  })

  it('inline terms, scenarios and sweeps resolve exercise at each exit value', () => {
    const inline = structure({ series: undefined, terms: { originalIssuePrice: 1, seniority: 1 } })
    expect(row(waterfallAnalysis(inline, 30 * M), 'Lender')?.total).toBe(198_019.8)
    const sc = waterfallScenarios(structure(), [2 * M, 30 * M])
    expect(sc.scenarios.map((s) => s.rows.find((x) => x.holder === 'Lender')?.decision)).toEqual(['out-of-the-money', 'exercise'])
    const sw = waterfallSweep(structure(), [2 * M, 30 * M])
    expect(sw.points.map((p) => p.byClass.find((c) => c.class === 'Series A warrants')?.total)).toEqual([0, 198_019.8])
    for (const p of sw.points) expect(p.byClass.reduce((a, c) => a + c.total, 0)).toBeCloseTo(p.equityValue, 6)
  })

  it('hand-derived: net exercise just in the money at $10.05M receives 492.61 shares worth $495.05', () => {
    // x = 100,000 x (1 − (10M + x) / 10.05M), so x = 5e9 / 10.15M = 492.6108; cash gives
    // 100,000 x ($10.15M / 10.1M − $1) = $495.05.
    const net = waterfallAnalysis(structure({ exercise: 'net' }), 10.05 * M)
    expect(row(net, 'Lender')?.shares).toBeCloseTo(492.6108, 3)
    expect(row(net, 'Lender')?.total).toBe(495.05)
    expect(row(waterfallAnalysis(structure(), 10.05 * M), 'Lender')?.total).toBe(495.05)
  })

  it('hand-derived: two identical net warrants on 1,000,000 shares each get equal payouts', () => {
    // 10,000 common, $20,000 exit: with both warrants exercised v = $2.02M / 2.01M = $1.004975,
    // so each receives 1,000,000 x (1 − 1 / 1.004975) = 4,950.25 shares worth $4,975.12.
    const inputs: WaterfallAnalysisInputs = {
      common: [{ name: 'Founders', shares: 10_000 }],
      preferredWarrants: ['W1', 'W2'].map((name) => ({ name, terms: { originalIssuePrice: 1 }, shares: 1 * M, exercisePrice: 1, exercise: 'net' as const, onSale: 'exercise-or-expire' as const })),
    }
    const r = waterfallAnalysis(inputs, 20_000)
    // Exact $4,975.1244 each; whole-cent allocation gives the remainder cent to one row.
    for (const w of ['W1', 'W2']) expect([4_975.12, 4_975.13]).toContain(row(r, w)?.total)
    expect(row(r, 'W1')?.shares).toBeCloseTo(row(r, 'W2')?.shares as number, 6)
  })

  it('a net-exercised warrant counts at its full share count in a pre-money safe capitalization', () => {
    // 100 common + two 100-share warrants = 300, so the $100 safe at a $100 cap takes 300 shares
    // whatever the warrants do; net exercise issues fewer than 100 shares but the base stays 300.
    const inputs: WaterfallAnalysisInputs = {
      common: [{ name: 'Founders', shares: 100 }],
      safes: [{ name: 'Safe', amount: 100, preMoneyCap: 100 }],
      preferredWarrants: [
        { name: 'Net', terms: { originalIssuePrice: 1 }, shares: 100, exercisePrice: 1, exercise: 'net', onSale: 'exercise-or-expire' },
        { name: 'Cash', terms: { originalIssuePrice: 1 }, shares: 100, exercisePrice: 1.4, exercise: 'cash', onSale: 'exercise-or-expire' },
      ],
    }
    for (const exit of [150, 550, 2000]) {
      expect(waterfallAnalysis(inputs, exit).schedule.securities.find((x) => x.name === 'Safe')?.shares, `${exit}`).toBe(300)
    }
  })

  it('escrow, shared class labels, cent rounding, names and empty sweeps', () => {
    // $27M pro-rata escrow at $30M: the warrant's $100,000 cost exceeds its closing payment.
    const escrowed = waterfallAnalysis({ ...structure(), deductions: { escrow: { amount: 27 * M, allocation: 'pro-rata' } } }, 30 * M)
    expect(escrowed.reconciliation.escrowHeld).toBe(27 * M)
    const w = row(escrowed, 'Lender')!
    expect(w.atClosing).toBeLessThan(0)
    expect(round(w.atClosing + w.escrow)).toBe(w.total)
    // A warrant labelled with its series' class adds to that class.
    const shared = waterfallAnalysis(structure({ class: 'Series A' }), 30 * M)
    expect(shared.classes.find((c) => c.class === 'Series A')).toMatchObject({ shares: 2_100_000, total: 5_960_396.04 + 198_019.8 })
    // Two one-share warrants at $0.004 pay in what their rows net: rows sum to the equity value.
    const tiny: WaterfallAnalysisInputs = {
      ...structure(),
      preferredWarrants: ['W1', 'W2'].map((name) => ({ name, series: 'Series A', shares: 1, exercisePrice: 0.004, exercise: 'cash' as const, onSale: 'exercise-or-expire' as const })),
    }
    const t = waterfallAnalysis(tiny, 1000)
    expect(round(t.rows.reduce((a, x) => a + x.total, 0))).toBe(t.reconciliation.equityValue)
    expect(t.reconciliation.equityValue).toBe(1000)
    expect(() => waterfallAnalysis(structure({ name: 'Series A', onSale: 'assumed' }), 30 * M)).toThrow(/duplicate security name Series A/)
    expect(waterfallSweep(structure(), []).points).toEqual([])
  })

  it('unexercised warrants count in a pre-money safe Liquidity Capitalization; other entrypoints reject them', () => {
    const inputs: WaterfallAnalysisInputs = { ...structure(), safes: [{ name: 'Safe', amount: 1 * M, preMoneyCap: 10.1 * M }] }
    // Base: 8M + 2M + 100,000 warrant shares = 10.1M, so the safe converts into 1,000,000 shares.
    expect(waterfallAnalysis(inputs, 2.5 * M).schedule.securities.find((s) => s.name === 'Safe')?.shares).toBe(1 * M)
    expect(waterfallAnalysis(inputs, 40 * M).schedule.securities.find((s) => s.name === 'Safe')?.shares).toBe(1 * M)
    expect(() => waterfallBreakpoints(structure())).toThrow(/preferred warrants/)
    expect(() => earnoutWaterfall(structure(), { upfront: 1, contingent: [] })).toThrow(/preferred warrants/)
    expect(() => conversionEquilibrium(structure(), 1)).toThrow(/preferred warrants/)
    expect(() => waterfallAnalysis(structure({ series: 'Series B' }), 1)).toThrow(/not in inputs.series/)
    expect(() => waterfallAnalysis(structure({ terms: { originalIssuePrice: 1 } }), 1)).toThrow(/not both/)
  })
})

describe('erasable TypeScript', () => {
  it('waterfall.ts loads under type stripping (no parameter properties, enums or namespaces)', async () => {
    const { stripTypeScriptTypes } = await import('node:module')
    const { readFileSync } = await import('node:fs')
    const source = readFileSync(new URL('../waterfall.ts', import.meta.url), 'utf8')
    expect(() => stripTypeScriptTypes(source)).not.toThrow()
  })
})
