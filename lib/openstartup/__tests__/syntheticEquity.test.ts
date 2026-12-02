// Phantom units and profits interests: waterfall payouts, OPM treatment, the profits-interest
// safe-harbor checklist and the § 409A checklist. Fixtures are fictional.
//
// Published examples replayed:
// - Foreman and Kabel, "Profits interests: The most tax-efficient equity grant to employees",
//   The Tax Adviser, Jan 2025
//   (https://www.thetaxadviser.com/issues/2025/jan/profits-interests-the-most-tax-efficient-equity-grant-to-employees/):
//   Partnership P valued at $1,000 (the hurdle); X and Y Class A, Z a Class B profits interest
//   taking 20% above the hurdle. Sale at $1,200: X and Y $580 each ($500 + $80), Z $40. Sale at
//   $900: X and Y $450, Z nothing. Full catch-up, sale at $1,750: Z takes the next $250, then
//   $500 pro rata ($200, $200, $100). 30% catch-up, sale at $4,000: Z takes 30% of the next
//   $2,000 ($600), X and Y 35% each ($700), then $1,000 pro rata ($400, $400, $200). Second
//   example: a 10% interest above $100 granted when the value was $500 "was in fact worth $40".
// - Faloppa, "Phantom Shares vs Stock Options for European Startups", Equidam
//   (https://www.equidam.com/phantom-shares-vs-stock-options/): 10,000,000 shares, 50,000 units
//   with a EUR 1.00 base, exit at EUR 50M (EUR 5.00 per share): appreciation units pay 200,000,
//   full-value units 250,000; at EUR 8M the appreciation units pay 0 and full-value 40,000.
// - Kiepura, "Valuing Securities Using the Option Pricing Method", The CPA Journal, Sept 2020:
//   the forward OPM example, with its options tranche held as profits interests struck at the
//   same $0.75 (Exhibit 6: $759,759).

import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { opmAllocate, blackScholesCall } from '../valuation409a'
import {
  phantomPlan409a,
  profitsInterestSafeHarbor,
  profitsInterestThreshold,
  SYNTHETIC_EQUITY_RULE_IDS,
  unitAwardsDilution,
} from '../syntheticEquity'
import { waterfallAnalysis, waterfallBreakpoints, waterfallSweep, type WaterfallAnalysisInputs } from '../waterfall'

const M = 1_000_000

/** X and Y hold 500 Class A units each; Z's 250 Class B units take 20% above the hurdle. */
function partnershipP(catchUpPct?: number): WaterfallAnalysisInputs {
  return {
    common: [
      { name: 'X', shares: 500, class: 'Class A' },
      { name: 'Y', shares: 500, class: 'Class A' },
    ],
    profitsInterests: [{ name: 'Z', units: 250, thresholdPerUnit: 1, class: 'Class B', ...(catchUpPct ? { catchUpPct } : {}) }],
  }
}
const payout = (inputs: WaterfallAnalysisInputs, exit: number) => Object.fromEntries(waterfallAnalysis(inputs, exit).rows.map((r) => [r.holder, r.total]))

describe('The Tax Adviser (Jan 2025): profits interest hurdle and catch-ups', () => {
  it('the hurdle is the grant-date value per Class A unit: $1,000 over 1,000 units', () => {
    expect(profitsInterestThreshold({ common: partnershipP().common }, 1000).thresholdPerUnit).toBe(1)
  })

  it('sale at $1,200: X and Y $580 each, Z $40', () => {
    expect(payout(partnershipP(), 1200)).toEqual({ X: 580, Y: 580, Z: 40 })
  })

  it('sale at $900: below the hurdle, Z receives nothing and X and Y $450 each', () => {
    const r = waterfallAnalysis(partnershipP(), 900)
    expect(Object.fromEntries(r.rows.map((x) => [x.holder, x.total]))).toEqual({ X: 450, Y: 450, Z: 0 })
    expect(r.rows.find((x) => x.holder === 'Z')?.decision).toBe('below-threshold')
  })

  it('full catch-up, sale at $1,750: Z takes the next $250, then $500 pro rata', () => {
    expect(payout(partnershipP(100), 1750)).toEqual({ X: 700, Y: 700, Z: 350 })
    // Inside the catch-up the Class A value per unit holds at the hurdle.
    const mid = waterfallAnalysis(partnershipP(100), 1100)
    expect(Object.fromEntries(mid.rows.map((x) => [x.holder, x.total]))).toEqual({ X: 500, Y: 500, Z: 100 })
    expect(mid.commonValuePerShare).toBe(1)
  })

  it('30% catch-up, sale at $4,000: Z $600 then $200; X and Y $700 then $400 each', () => {
    expect(payout(partnershipP(30), 4000)).toEqual({ X: 1600, Y: 1600, Z: 800 })
    // The catch-up ends at $3,000, where Z holds 20% of everything distributed.
    expect(payout(partnershipP(30), 3000)).toEqual({ X: 1200, Y: 1200, Z: 600 })
    const s = waterfallBreakpoints(partnershipP(30))
    expect(s.breakpoints.map((b) => Math.round(b.equityValue * 1e6) / 1e6)).toEqual([1000, 3000])
    expect(s.tranches.map((t) => t.phase)).toEqual(['residual', 'catch-up', 'residual'])
  })

  it('a catch-up that cannot reach parity takes its percent of every dollar above the threshold', () => {
    // 20% equals Z's pro rata share, so Z's value per unit never reaches a Class A unit's.
    expect(payout(partnershipP(20), 900)).toEqual({ X: 450, Y: 450, Z: 0 })
    expect(payout(partnershipP(20), 2000)).toEqual({ X: 900, Y: 900, Z: 200 })
    expect(waterfallBreakpoints(partnershipP(20)).tranches.at(-1)).toMatchObject({ phase: 'catch-up', toEquityValue: null })
  })

  it('a grant-date value inside an earlier catch-up is reported, and a catch-up grant there takes value', () => {
    const structure: WaterfallAnalysisInputs = {
      ...partnershipP(100),
      profitsInterests: [
        { name: 'Z', units: 250, thresholdPerUnit: 1, catchUpPct: 100, class: 'Class B' },
        { name: 'W', units: 250, thresholdPerUnit: 1, catchUpPct: 100, class: 'Class B' },
      ],
    }
    expect(profitsInterestThreshold(partnershipP(100), 1100)).toMatchObject({ thresholdPerUnit: 1, withinCatchUp: true })
    const check = profitsInterestSafeHarbor({ structure, grant: 'W', equityValueAtGrant: 1100, unvestedAtGrant: false })
    expect(check.liquidationValueAtGrant).toBe(50)
    expect(check.findings[0]?.note).toContain('catch-up')
  })

  it('the second example: a 10% interest above $100, granted when the value was $500, is worth $40', () => {
    const structure: WaterfallAnalysisInputs = {
      common: [{ name: 'Members', shares: 900 }],
      profitsInterests: [{ name: 'Grant', units: 100, thresholdPerUnit: 100 / 900 }],
    }
    const check = profitsInterestSafeHarbor({ structure, grant: 'Grant', equityValueAtGrant: 500, unvestedAtGrant: false })
    expect(check.liquidationValueAtGrant).toBe(40)
    expect(check.status).toBe('outside-safe-harbor')
    expect(check.minimumThresholdPerUnit).toBe(0.555556)
    expect(check.findings[0]).toMatchObject({ check: 'liquidation-value', level: 'fail', ruleId: SYNTHETIC_EQUITY_RULE_IDS.profitsInterest })
  })
})

describe('profits interests behind preferred units', () => {
  const structure: WaterfallAnalysisInputs = {
    common: [{ name: 'Founders', shares: 6 * M }],
    series: [{ name: 'Preferred units', shares: 2 * M, originalIssuePrice: 2 }],
    profitsInterests: [{ name: 'Incentive units', units: 1 * M, thresholdPerUnit: 1.5 }],
  }

  it('the threshold read at a $13M grant value is the common value per unit after the preference', () => {
    // $4M preference; the preferred converts only above v = $2, so v = $9M / 6M common units.
    expect(profitsInterestThreshold({ ...structure, profitsInterests: [] }, 13 * M).thresholdPerUnit).toBeCloseTo(1.5, 12)
  })

  it('a threshold at or above that value passes the liquidation test, and an unvested grant needs the 2001-43 facts', () => {
    const check = profitsInterestSafeHarbor({
      structure,
      grant: 'Incentive units',
      equityValueAtGrant: 13 * M,
      unvestedAtGrant: true,
      facts: { predictableIncomeStream: false, disposedWithinTwoYears: false, publiclyTradedPartnership: false, ownerFromGrant: true, noDeductionTaken: true },
    })
    expect(check.liquidationValueAtGrant).toBe(0)
    expect(check.status).toBe('within-safe-harbor')
    expect(check.election83b).toBe('not-required')
    const failed = profitsInterestSafeHarbor({
      structure,
      grant: 'Incentive units',
      equityValueAtGrant: 13 * M,
      unvestedAtGrant: true,
      facts: { predictableIncomeStream: true, disposedWithinTwoYears: false, publiclyTradedPartnership: false, ownerFromGrant: true, noDeductionTaken: true },
    })
    expect(failed).toMatchObject({ status: 'outside-safe-harbor', election83b: 'needs_review' })
    const missing = profitsInterestSafeHarbor({ structure, grant: 'Incentive units', equityValueAtGrant: 13 * M, unvestedAtGrant: true })
    expect(missing.status).toBe('needs_review')
    expect(missing.election83b).toBe('needs_review')
  })

  it('payouts are continuous and sum to the equity value across a sweep', () => {
    const sweep = waterfallSweep(structure, { from: 0, to: 40 * M, steps: 80 })
    for (const p of sweep.points) expect(p.byClass.reduce((a, c) => a + c.total, 0)).toBeCloseTo(p.equityValue, 2)
  })

  it('unvested units need an explicit unvestedAtExit; cancel excludes them', () => {
    const unvested = { ...structure, profitsInterests: [{ name: 'Incentive units', units: 1 * M, vestedUnits: 250_000, thresholdPerUnit: 1.5 }] }
    expect(() => waterfallAnalysis(unvested, 20 * M)).toThrow(/unvestedAtExit/)
    const r = waterfallAnalysis({ ...unvested, unvestedAtExit: 'cancel' }, 20 * M)
    expect(r.rows.find((x) => x.holder === 'Incentive units')?.shares).toBe(250_000)
    expect(r.notes.some((n) => n.includes('750,000 unvested'))).toBe(true)
  })

  it('profits interests with safes outstanding are rejected', () => {
    expect(() => waterfallBreakpoints({ ...structure, safes: [{ name: 'S', amount: 1, postMoneyCap: 10 }] })).toThrow(/safes/)
  })
})

describe('OPM: profits interests are calls struck at the threshold', () => {
  it('CPA Journal forward OPM with the options held as profits interests at $0.75 gives Exhibit 6 $759,759', () => {
    const structure: WaterfallAnalysisInputs = {
      common: [{ name: 'Common', shares: 2_000_000 }],
      options: [
        { name: 'Warrants I', kind: 'warrant', shares: 10_000_000, exercisePrice: 2, class: 'Warrants I' },
        { name: 'Warrants II', kind: 'warrant', shares: 3_000_000, exercisePrice: 3, class: 'Warrants II' },
      ],
      profitsInterests: [{ name: 'Options', units: 1_000_000, thresholdPerUnit: 0.75, class: 'Options' }],
      series: [
        { name: 'Series B', shares: 5_000_000, originalIssuePrice: 1.5, seniority: 1, participation: 'participating' },
        { name: 'Series A', shares: 15_000_000, originalIssuePrice: 1.3, seniority: 2, dividends: { annualRatePct: 10, cumulative: true, accruedAmount: 6_000_000, survivesConversion: true } },
      ],
    }
    const opm = opmAllocate(waterfallBreakpoints(structure), 40 * M, { volatility: 0.8, termYears: 3, riskFreeRate: 0.02 })
    expect(Math.round(opm.classes.find((c) => c.class === 'Options')?.value ?? NaN)).toBe(759_759)
    expect(Math.round(opm.classes.find((c) => c.class === 'Common')?.value ?? NaN)).toBe(1_923_585)
  })

  it('one class of common plus a grant: the grant is n/(S+n) of the call struck at threshold × S', () => {
    const structure: WaterfallAnalysisInputs = { common: [{ name: 'Common', shares: 9 * M }], profitsInterests: [{ name: 'PI', units: 1 * M, thresholdPerUnit: 2 }] }
    const p = { volatility: 0.6, termYears: 4, riskFreeRate: 0.04 }
    const opm = opmAllocate(waterfallBreakpoints(structure), 25 * M, p)
    expect(opm.classes.find((c) => c.class === 'Profits interests')?.value).toBeCloseTo(0.1 * blackScholesCall(25 * M, 18 * M, p), 4)
  })

  it('a full catch-up tranche goes to the grant alone', () => {
    const s = waterfallBreakpoints(partnershipP(100))
    const t = s.tranches.find((x) => x.phase === 'catch-up')
    expect(t).toMatchObject({ fromEquityValue: 1000, toEquityValue: 1250, participatingShares: null })
    expect(t?.classFractions).toEqual([{ class: 'Class B', fraction: 1 }])
  })
})

describe('phantom units in the waterfall', () => {
  const equidam = (basePrice: number, exit: number) =>
    waterfallAnalysis(
      { common: [{ name: 'Shareholders', shares: 10 * M }], phantomUnits: [{ name: 'Employee', units: 50_000, basePrice, payout: 'before', referenceShares: 10 * M }] },
      exit,
    )

  it('Equidam: EUR 50M exit, 50,000 units: appreciation units pay 200,000, full-value units 250,000', () => {
    const a = equidam(1, 50 * M)
    expect(a.rows.find((r) => r.holder === 'Employee')).toMatchObject({ kind: 'phantom', decision: 'payout', total: 200_000 })
    expect(a.reconciliation).toMatchObject({ phantomPayout: 200_000, equityValue: 49_800_000 })
    expect(equidam(0, 50 * M).rows.find((r) => r.holder === 'Employee')?.total).toBe(250_000)
  })

  it('Equidam: EUR 8M exit: appreciation units pay 0, full-value units 40,000', () => {
    expect(equidam(1, 8 * M).rows.find((r) => r.holder === 'Employee')).toMatchObject({ total: 0, decision: 'out-of-the-money' })
    expect(equidam(0, 8 * M).rows.find((r) => r.holder === 'Employee')?.total).toBe(40_000)
  })

  const stack: WaterfallAnalysisInputs = {
    common: [{ name: 'Founders', shares: 8 * M }],
    series: [{ name: 'Series A', shares: 2 * M, originalIssuePrice: 5 }],
  }

  it("'alongside' pays the fixed point: v = (E − P)/S with P = n(v − K), the same as an option struck at K", () => {
    const n = 500_000
    const K = 1
    const withPhantom = waterfallAnalysis({ ...stack, phantomUnits: [{ name: 'VSOP', units: n, basePrice: K }] }, 30 * M)
    const withOption = waterfallAnalysis({ ...stack, options: [{ name: 'VSOP', shares: n, exercisePrice: K }] }, 30 * M)
    const paid = withPhantom.rows.find((r) => r.holder === 'VSOP')!
    expect(paid.total).toBe(withOption.rows.find((r) => r.holder === 'VSOP')!.total)
    expect(paid.decision).toBe('payout')
    // Series A takes its $10M preference (it converts only above v = $5); the $20M residual
    // gives v = (20M + nK) / (8M + n).
    const v = (20 * M + n * K) / (8 * M + n)
    expect(paid.total).toBeCloseTo(n * (v - K), 2)
    expect(paid.total).toBeCloseTo(n * ((20 * M - paid.total) / (8 * M) - K), 2)
  })

  it("'alongside' sits behind the preference; 'before' is paid ahead of it", () => {
    const along = waterfallAnalysis({ ...stack, phantomUnits: [{ name: 'VSOP', units: 1 * M, basePrice: 0 }] }, 10 * M)
    const before = waterfallAnalysis({ ...stack, phantomUnits: [{ name: 'VSOP', units: 1 * M, basePrice: 0, payout: 'before', referenceShares: 10 * M }] }, 10 * M)
    // $10M: Series A takes its $10M preference; nothing is left for common or alongside units.
    expect(along.rows.find((r) => r.holder === 'VSOP')?.total).toBe(0)
    // 'before': 1M × $10M / 10M = $1M from proceeds; Series A takes the remaining $9M.
    expect(before.rows.find((r) => r.holder === 'VSOP')?.total).toBe(1 * M)
    expect(before.rows.find((r) => r.holder === 'Series A')?.total).toBe(9 * M)
  })

  it('sweeps report before-stack payouts with the classes', () => {
    const inputs: WaterfallAnalysisInputs = { common: [{ name: 'Shareholders', shares: 10 * M }], phantomUnits: [{ name: 'Employee', units: 50_000, basePrice: 1, payout: 'before', referenceShares: 10 * M }] }
    const tiny: WaterfallAnalysisInputs = {
      common: [{ name: 'One', shares: 1 }],
      phantomUnits: [
        { name: 'P1', units: 1, basePrice: 0, payout: 'before', referenceShares: 10, class: 'A' },
        { name: 'P2', units: 1, basePrice: 0, payout: 'before', referenceShares: 10, class: 'B' },
      ],
    }
    const cents = waterfallSweep(tiny, [0.06]).points[0]!.byClass.reduce((a, c) => a + c.total, 0)
    expect(Math.round(cents * 100)).toBe(6)
    const carved: WaterfallAnalysisInputs = {
      common: [{ name: 'One', shares: 1 }],
      phantomUnits: [{ name: 'P', units: 1, basePrice: 0, payout: 'before', referenceShares: 7 }],
      deductions: { carveOut: { fixed: 0.006, recipients: [{ name: 'M', weight: 1 }] } },
    }
    const escrowed: WaterfallAnalysisInputs = {
      common: [{ name: 'One', shares: 1 }],
      phantomUnits: [{ name: 'P', units: 3, basePrice: 0, payout: 'before', referenceShares: 8 }],
      deductions: { carveOut: { fixed: 0.007, recipients: [{ name: 'M', weight: 1 }] }, escrow: { amount: 0.02 } },
    }
    const held = waterfallAnalysis(escrowed, 0.02)
    expect(held.reconciliation.escrowHeld).toBeLessThanOrEqual(held.reconciliation.equityValue)
    for (const exit of [0.014, 0.02, 0.031]) {
      const point = waterfallSweep(carved, [exit]).points[0]!
      expect(point.byClass.every((c) => c.total >= 0)).toBe(true)
      const r = waterfallAnalysis(carved, exit)
      expect(r.rows.every((x) => x.total >= 0)).toBe(true)
      expect(Math.round(r.rows.reduce((a, x) => a + x.total, 0) * 100)).toBe(Math.round(r.reconciliation.netProceeds * 100))
    }
    const point = waterfallSweep(inputs, [50 * M]).points[0]!
    expect(point.byClass).toEqual([
      { class: 'Common', total: 49_800_000 },
      { class: 'Phantom units', total: 200_000 },
    ])
  })

  it("'before' breakpoints map back to exit values that reproduce their equity values", () => {
    const inputs: WaterfallAnalysisInputs = {
      ...stack,
      phantomUnits: [
        { name: 'P1', units: 400_000, basePrice: 2, payout: 'before', referenceShares: 10 * M },
        { name: 'P2', units: 300_000, basePrice: 0.5, payout: 'before', referenceShares: 8 * M },
      ],
      deductions: { transactionExpenses: 500_000, carveOut: { pctOfNet: 5, recipients: [{ name: 'Mgmt', weight: 1 }] } },
    }
    const s = waterfallBreakpoints(inputs)
    for (const b of s.breakpoints) expect(waterfallAnalysis(inputs, b.exitValue).reconciliation.equityValue).toBeCloseTo(b.equityValue, 2)
    for (const exit of [1 * M, 7 * M, 25 * M, 90 * M]) {
      const r = waterfallAnalysis(inputs, exit)
      const sum = r.rows.reduce((a, x) => a + x.total, 0)
      expect(sum).toBeCloseTo(r.reconciliation.netProceeds, 2)
    }
  })

  it('rejects stock settlement before the stack, missing referenceShares, and an OPM with a before payout', () => {
    expect(() => waterfallBreakpoints({ ...stack, phantomUnits: [{ name: 'P', units: 1, basePrice: 0, payout: 'before', settlement: 'stock', referenceShares: 1 }] })).toThrow(/stock-settled/)
    expect(() => waterfallBreakpoints({ ...stack, phantomUnits: [{ name: 'P', units: 1, basePrice: 0, payout: 'before' }] })).toThrow(/referenceShares/)
    expect(() => waterfallBreakpoints({ ...stack, phantomUnits: [{ name: 'P', units: 6 * M, basePrice: 0, payout: 'before', referenceShares: 5 * M }] })).toThrow(/below 1/)
    const before = waterfallBreakpoints({ ...stack, phantomUnits: [{ name: 'P', units: 1, basePrice: 0, payout: 'before', referenceShares: 10 }] })
    expect(() => opmAllocate(before, 30 * M, { volatility: 0.5, termYears: 2, riskFreeRate: 0.03 })).toThrow(/before/)
  })
})

describe('§ 409A checklist for phantom plans', () => {
  const base = { taxJurisdiction: 'US-FED', settlement: 'cash' as const, basePrice: 1, holderExercises: false, forfeitureLapse: 'time' as const, paymentEvents: ['change-in-control' as const] }

  it('a holder-exercised right at grant-date FMV on service recipient stock is a stock right', () => {
    expect(phantomPlan409a({ ...base, holderExercises: true, fmvAtGrant: 1, serviceRecipientStock: true, noOtherDeferralFeature: true }).classification).toBe('stock-right-exclusion')
    expect(phantomPlan409a({ ...base, holderExercises: true, fmvAtGrant: 1, serviceRecipientStock: true }).classification).toBe('needs_review')
    const below = phantomPlan409a({ ...base, holderExercises: true, basePrice: 0, fmvAtGrant: 1, serviceRecipientStock: true, noOtherDeferralFeature: true })
    expect(below.findings[0]).toMatchObject({ check: 'stock-right-exclusion', level: 'fail', ruleId: SYNTHETIC_EQUITY_RULE_IDS.sarExclusion })
  })

  it('exit-only vesting paid within the window is a short-term deferral', () => {
    expect(phantomPlan409a({ ...base, forfeitureLapse: 'exit', paidWithinShortTermWindow: true }).classification).toBe('short-term-deferral')
    expect(phantomPlan409a({ ...base, forfeitureLapse: 'exit' }).classification).toBe('needs_review')
    expect(phantomPlan409a({ ...base, paidWithinShortTermWindow: true }).classification).toBe('short-term-deferral')
    expect(phantomPlan409a({ ...base, holderExercises: true, forfeitureLapse: 'exit', paidWithinShortTermWindow: true }).classification).toBe('short-term-deferral')
  })

  it('time-vested units paid at an exit are deferred compensation; an IPO trigger fails', () => {
    const r = phantomPlan409a({ ...base, paymentEvents: ['change-in-control', 'ipo'], shareholderSchedule: true })
    expect(r.classification).toBe('deferred-compensation')
    expect(r.findings.find((f) => f.check === 'payment-event-ipo')?.level).toBe('fail')
    expect(r.findings.find((f) => f.check === 'transaction-based-schedule')?.level).toBe('flag')
    const owned = phantomPlan409a({ ...base, shareholderSchedule: true, changeInControlKind: 'ownership' })
    expect(owned.findings.find((f) => f.check === 'transaction-based-schedule')?.level).toBe('pass')
    const control = phantomPlan409a({ ...base, shareholderSchedule: true, changeInControlKind: 'effective-control' })
    expect(control.findings.find((f) => f.check === 'transaction-based-schedule')?.level).toBe('fail')
    const death = phantomPlan409a({ ...base, paymentEvents: ['death', 'disability', 'unforeseeable-emergency', 'other'] })
    expect(death.findings.filter((f) => f.check.startsWith('payment-event')).map((f) => f.level)).toEqual(['pass', 'pass', 'pass', 'flag'])
  })

  it('a non-US plan returns unsupported', () => {
    expect(phantomPlan409a({ ...base, taxJurisdiction: 'DE' }).classification).toBe('unsupported')
  })

  it('every cited rule resolves to a committed US-FED card', () => {
    const dir = path.join(process.cwd(), 'open-law', 'US-FED')
    const ids = new Set(fs.readdirSync(dir).map((f) => (JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')) as { id: string }).id))
    for (const id of Object.values(SYNTHETIC_EQUITY_RULE_IDS)) expect(ids.has(id), id).toBe(true)
  })
})

describe('fully diluted view', () => {
  it('phantom units stay out of equity fully diluted and are shown beside it', () => {
    const d = unitAwardsDilution(9 * M, [{ name: 'VSOP', units: 1 * M, vestedUnits: 400_000, basePrice: 0 }], [{ name: 'PI', units: 500_000, thresholdPerUnit: 2 }])
    expect(d).toMatchObject({ fullyDilutedShares: 9 * M, phantomUnits: 1 * M, phantomUnitsVested: 400_000, phantomEconomicPct: 10 })
    expect(d.profitsInterests).toEqual([{ name: 'PI', units: 500_000, thresholdPerUnit: 2 }])
    const before = unitAwardsDilution(9 * M, [{ name: 'Bonus', units: 1 * M, basePrice: 0, payout: 'before', referenceShares: 9 * M }])
    expect(before).toMatchObject({ phantomEconomicPct: 0, beforeStackPctOfNet: 11.111111 })
    expect(() => unitAwardsDilution(9 * M, [{ name: 'Bad', units: -1, basePrice: 0 }])).toThrow(/units/)
    expect(() => unitAwardsDilution(9 * M, [], [{ name: 'Bad', units: 1, vestedUnits: 2, thresholdPerUnit: 1 }])).toThrow(/vestedUnits/)
  })
})
