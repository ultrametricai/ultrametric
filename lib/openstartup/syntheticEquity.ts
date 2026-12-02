// Phantom units and LLC profits interests: grant-date threshold, the profits-interest safe
// harbor checklist, the § 409A classification checklist for phantom plans, and the fully
// diluted view that keeps phantom units out of equity.
//
// The exit payout mechanics live in waterfall.ts (`phantomUnits` and `profitsInterests` on
// WaterfallAnalysisInputs), so the waterfall, its breakpoint schedule and the 409A prototype's
// option-pricing method all price these grants from the same schedule: a profits interest is a
// call on equity value struck at its threshold, a phantom unit paid alongside is a call struck
// at its base price.
//
// Sources (each function's doc comment names the one it applies; the law rule cards in
// open-law/US-FED/ carry the dated propositions and their locators):
// - Rev. Proc. 93-27, 1993-2 C.B. 343, §§ 2.01, 2.02, 4.01, 4.02. irs.gov does not host the
//   1993 bulletin; the text was read from a Tax Notes printout at
//   https://wcginc.com/wp-content/documents/taxcourt/Rev.Proc.93-27.pdf, and Rev. Proc. 2001-43
//   § 2 (irs.gov) restates § 4.01 and the § 2.01/2.02 definitions.
// - Rev. Proc. 2001-43, 2001-34 I.R.B. 191 (https://www.irs.gov/pub/irs-irbs/irb01-34.pdf),
//   §§ 3 and 4 (pp. 191-192).
// - 26 CFR § 1.409A-1(b)(4)(i)(A) and (D), (b)(5)(i)(B)-(C), (b)(5)(iii)(A), (d)(1), and
//   § 1.409A-3(a), (i)(5)(i), (iv)(A), read from the eCFR renderer API
//   (https://www.ecfr.gov/current/title-26/section-1.409A-1 and section-1.409A-3).
//
// Every result carries needsReview: true. The checklists apply stated facts to the cited text;
// they do not decide plan terms, valuations, elections or tax positions. Non-US plans (for
// example a German VSOP) use the same waterfall mechanics; their tax treatment is outside this
// module and returns 'unsupported'. Educational model, not legal or tax advice.
// ---------------------------------------------------------------------------

import { z } from 'zod'
import { entrySpec } from './entryValidation'
import {
  allocateAtEquityValue,
  commonValuePerShareAt,
  waterfallBreakpoints,
  WaterfallAnalysisInputsSchema,
  type AnalysisPhantomGrant,
  type AnalysisProfitsInterest,
  type WaterfallAnalysisInputs,
} from './waterfall'

/** The rule cards this module cites; the tests assert each resolves in open-law/US-FED/. */
export const SYNTHETIC_EQUITY_RULE_IDS = {
  profitsInterest: 'us-fed.profits-interest-safe-harbor',
  profitsInterestExceptions: 'us-fed.profits-interest-safe-harbor-exceptions',
  unvestedProfitsInterest: 'us-fed.profits-interest-unvested-grant',
  shortTermDeferral: 'us-fed.409a-short-term-deferral',
  sarExclusion: 'us-fed.409a-sar-exclusion',
  paymentEvents: 'us-fed.409a-permissible-payment-events',
  changeInControl: 'us-fed.409a-change-in-control-event',
  transactionBased: 'us-fed.409a-transaction-based-compensation',
  penaltyAdditions: 'us-fed.409a-penalty-additions',
} as const

export type FindingLevel = 'pass' | 'flag' | 'fail'

export interface Finding {
  check: string
  /** pass: the stated condition is met on the stated facts. flag: a fact is missing or needs
   * judgment. fail: the stated condition is not met as computed or stated. */
  level: FindingLevel
  ruleId: string
  note: string
}

const EPS = 1e-9

// ---------------------------------------------------------------------------
// Profits interests
// ---------------------------------------------------------------------------

/**
 * The distribution threshold per unit for a new profits interest: the value one existing common
 * unit receives if the company's assets were sold at `equityValueAtGrant` and the proceeds
 * distributed in a complete liquidation (Rev. Proc. 93-27 § 2.01, the capital-interest test).
 * Read off the waterfall breakpoint schedule of the structure before the grant, so preferred
 * units and earlier profits interests take their liquidation shares first. `withinCatchUp` is
 * true when the grant-date value falls inside an earlier grant's catch-up: a new grant with a
 * catch-up at this threshold would join that catch-up and take value at grant, so it needs a
 * higher threshold; a new grant without a catch-up takes nothing at this threshold.
 */
export function profitsInterestThreshold(structure: WaterfallAnalysisInputs, equityValueAtGrant: number): { equityValueAtGrant: number; thresholdPerUnit: number; withinCatchUp: boolean; needsReview: true } {
  if (!(equityValueAtGrant >= 0) || !Number.isFinite(equityValueAtGrant)) throw new RangeError('equityValueAtGrant must be a finite number >= 0')
  const schedule = waterfallBreakpoints(structure)
  const withinCatchUp = schedule.tranches.some(
    (t) => t.phase === 'catch-up' && equityValueAtGrant > t.fromEquityValue && (t.toEquityValue === null || equityValueAtGrant < t.toEquityValue),
  )
  return { equityValueAtGrant, thresholdPerUnit: commonValuePerShareAt(schedule, equityValueAtGrant), withinCatchUp, needsReview: true }
}

export interface ProfitsInterestGrantCheck {
  /** The capital structure at the grant date, with the grant in `profitsInterests`. */
  structure: WaterfallAnalysisInputs
  /** Name of the grant in structure.profitsInterests. */
  grant: string
  /** Fair market value of the company's equity at the grant date (an input; not computed). */
  equityValueAtGrant: number
  /** Whether the grant is substantially nonvested at grant (§ 1.83-3(b)). */
  unvestedAtGrant: boolean
  /** Stated facts; an omitted fact is flagged. */
  facts?: {
    /** Rev. Proc. 93-27 § 4.02(1). */
    predictableIncomeStream?: boolean
    /** § 4.02(2). */
    disposedWithinTwoYears?: boolean
    /** § 4.02(3). */
    publiclyTradedPartnership?: boolean
    /** Rev. Proc. 2001-43 § 4.01: holder treated as owner from grant and reports the distributive share. */
    ownerFromGrant?: boolean
    /** § 4.02: no deduction by the partnership or any partner for the interest's value. */
    noDeductionTaken?: boolean
  }
}

const ProfitsInterestGrantCheckSchema = z.object({
  structure: WaterfallAnalysisInputsSchema,
  grant: z.string(),
  equityValueAtGrant: z.number(),
  unvestedAtGrant: z.boolean(),
  facts: z
    .object({
      predictableIncomeStream: z.boolean().optional(),
      disposedWithinTwoYears: z.boolean().optional(),
      publiclyTradedPartnership: z.boolean().optional(),
      ownerFromGrant: z.boolean().optional(),
      noDeductionTaken: z.boolean().optional(),
    })
    .optional(),
})

/** Registered entrypoint arguments (open-modules/registry.json). */
export const profitsInterestSafeHarborEntry = entrySpec('profitsInterestSafeHarbor', [{ name: 'check', schema: ProfitsInterestGrantCheckSchema }])

export interface ProfitsInterestSafeHarborResult {
  grant: string
  equityValueAtGrant: number
  /** What the grant receives in the hypothetical liquidation at the grant-date value (§ 2.01),
   * counting every unit of the grant as vested. Zero for a profits interest. */
  liquidationValueAtGrant: number
  thresholdPerUnit: number
  /** Value per existing common unit at the grant-date value: the lowest threshold that gives zero
   * to a grant without a catch-up (see profitsInterestThreshold for catch-up grants). */
  minimumThresholdPerUnit: number
  status: 'within-safe-harbor' | 'outside-safe-harbor' | 'needs_review'
  /** § 83(b) position on the stated facts. */
  election83b: 'not-applicable' | 'not-required' | 'needs_review'
  findings: Finding[]
  needsReview: true
}

/**
 * Profits-interest safe-harbor checklist.
 * 1. Liquidation value (Rev. Proc. 93-27 §§ 2.01-2.02): run the waterfall at the grant-date equity
 *    value with the whole grant counted; a profits interest receives nothing. A positive amount
 *    is a capital interest share, outside § 4.01.
 * 2. Exceptions (§ 4.02(1)-(3)): each must be stated false.
 * 3. Unvested grants (Rev. Proc. 2001-43 § 4.01-4.03): with both stated conditions met the grant
 *    is treated as received at grant, and § 3 says those taxpayers "need not file an election
 *    under section 83(b)". Otherwise the § 83(b) position is flagged for counsel.
 */
export function profitsInterestSafeHarbor(check: ProfitsInterestGrantCheck): ProfitsInterestSafeHarborResult {
  profitsInterestSafeHarborEntry.validate(check)
  const E = check.equityValueAtGrant
  if (!(E >= 0) || !Number.isFinite(E)) throw new RangeError('equityValueAtGrant must be a finite number >= 0')
  const pis = check.structure.profitsInterests ?? []
  const grant = pis.find((g) => g.name === check.grant)
  if (!grant) throw new RangeError(`grant ${check.grant} is not in structure.profitsInterests`)
  const withGrantVested = { ...check.structure, profitsInterests: pis.map((g) => (g === grant ? { ...g, vestedUnits: g.units } : g)) }
  const liquidation = allocateAtEquityValue(waterfallBreakpoints(withGrantVested), E).get(grant.name) ?? 0
  const before = { ...check.structure, profitsInterests: pis.filter((g) => g !== grant) }
  const { thresholdPerUnit: minimum, withinCatchUp } = profitsInterestThreshold(before, E)
  const catchUpNote = withinCatchUp && (grant.catchUpPct ?? 0) > 0 ? ' The grant-date value falls inside an earlier grant\u2019s catch-up, so a catch-up grant needs a threshold above that value.' : ''
  const R = SYNTHETIC_EQUITY_RULE_IDS
  const findings: Finding[] = []
  const zero = liquidation <= EPS * Math.max(1, E)
  findings.push({
    check: 'liquidation-value',
    level: zero ? 'pass' : 'fail',
    ruleId: R.profitsInterest,
    note: zero
      ? `In a liquidation at $${E} the grant receives $0: threshold $${grant.thresholdPerUnit} per unit is at or above the $${round6(minimum)} an existing common unit receives.`
      : `In a liquidation at $${E} the grant receives $${round2(liquidation)}: that share is a capital interest (Rev. Proc. 93-27 sec. 2.01). A threshold of at least $${round6(minimum)} per unit gives $0 without a catch-up.${catchUpNote}`,
  })
  const f = check.facts ?? {}
  const exceptions: [keyof NonNullable<ProfitsInterestGrantCheck['facts']>, string][] = [
    ['predictableIncomeStream', 'sec. 4.02(1): relates to a substantially certain and predictable stream of income from partnership assets'],
    ['disposedWithinTwoYears', 'sec. 4.02(2): disposed of within two years of receipt'],
    ['publiclyTradedPartnership', 'sec. 4.02(3): a limited partnership interest in a publicly traded partnership (sec. 7704(b))'],
  ]
  for (const [key, text] of exceptions) {
    const v = f[key]
    findings.push({ check: key, level: v === false ? 'pass' : v === true ? 'fail' : 'flag', ruleId: R.profitsInterestExceptions, note: `${v === undefined ? 'Not stated' : v ? 'Stated true' : 'Stated false'}: ${text}.` })
  }
  let election83b: ProfitsInterestSafeHarborResult['election83b'] = 'not-applicable'
  if (check.unvestedAtGrant) {
    const conds: [keyof NonNullable<ProfitsInterestGrantCheck['facts']>, string][] = [
      ['ownerFromGrant', 'Rev. Proc. 2001-43 sec. 4.01: the partnership and holder treat the holder as owner from grant and the holder reports the distributive share for the whole period'],
      ['noDeductionTaken', 'sec. 4.02: neither the partnership nor any partner deducts the fair market value of the interest at grant or vesting'],
    ]
    for (const [key, text] of conds) {
      const v = f[key]
      findings.push({ check: key, level: v === true ? 'pass' : v === false ? 'fail' : 'flag', ruleId: R.unvestedProfitsInterest, note: `${v === undefined ? 'Not stated' : v ? 'Stated true' : 'Stated false'}: ${text}.` })
    }
  }
  const status = findings.some((x) => x.level === 'fail') ? 'outside-safe-harbor' : findings.some((x) => x.level === 'flag') ? 'needs_review' : 'within-safe-harbor'
  // Rev. Proc. 2001-43 sec. 4.03 requires every Rev. Proc. 93-27 condition as well.
  if (check.unvestedAtGrant) election83b = status === 'within-safe-harbor' ? 'not-required' : 'needs_review'
  return {
    grant: grant.name,
    equityValueAtGrant: E,
    liquidationValueAtGrant: round2(liquidation),
    thresholdPerUnit: grant.thresholdPerUnit,
    minimumThresholdPerUnit: round6(minimum),
    status,
    election83b,
    findings,
    needsReview: true,
  }
}

// ---------------------------------------------------------------------------
// Phantom plans and § 409A
// ---------------------------------------------------------------------------

export type PhantomPaymentEvent =
  | 'change-in-control'
  | 'ipo'
  | 'separation'
  | 'fixed-date'
  | 'death'
  | 'disability'
  | 'unforeseeable-emergency'
  | 'other'

export interface PhantomPlan409aFacts {
  /** 'US-FED' applies the § 409A checklist; any other value returns 'unsupported'. */
  taxJurisdiction: string
  settlement: 'cash' | 'stock'
  basePrice: number
  /** Fair market value per underlying share at grant (§ 1.409A-1(b)(5)(iv)); needed for the SAR test. */
  fmvAtGrant?: number
  /** The units reference service recipient stock (§ 1.409A-1(b)(5)(iii)). */
  serviceRecipientStock?: boolean
  /** The holder chooses when to exercise (a stock appreciation right); false when the plan pays
   * only on stated events. */
  holderExercises: boolean
  /** What makes the right no longer subject to a substantial risk of forfeiture: 'exit' when the
   * units vest only on the payment event itself (an exit or IPO condition), 'time' for service
   * vesting with payment later, 'vested' when nothing remains. */
  forfeitureLapse: 'exit' | 'time' | 'vested'
  paymentEvents: PhantomPaymentEvent[]
  /** Holder-exercised rights: the right has no feature for deferral beyond the exercise date
   * (§ 1.409A-1(b)(5)(i)(B)(3)). */
  noOtherDeferralFeature?: boolean
  /** The plan requires payment by the end of the applicable 2½ month period, and permits no
   * later payment (§ 1.409A-1(b)(4)(i)(A), (D)). */
  paidWithinShortTermWindow?: boolean
  /** Exit payments follow the shareholders' schedule and terms and end within five years. */
  shareholderSchedule?: boolean
  /** The change in control event the plan pays on: a change in ownership, a change in ownership
   * of a substantial portion of assets, or a change in effective control (§ 1.409A-3(i)(5)(v)-(vii)). */
  changeInControlKind?: 'ownership' | 'assets' | 'effective-control'
}

export interface PhantomPlan409aResult {
  classification: 'stock-right-exclusion' | 'short-term-deferral' | 'deferred-compensation' | 'needs_review' | 'unsupported'
  findings: Finding[]
  needsReview: true
}

/**
 * § 409A classification checklist for a phantom-unit or SAR plan.
 * 1. Stock-right exclusion (§ 1.409A-1(b)(5)(i)(B)): a holder-exercised right on service recipient
 *    stock whose exercise price is never below grant-date FMV and pays no more than the spread
 *    does not defer compensation. Full-value phantom stock (base below FMV) does not qualify.
 * 2. Short-term deferral (§ 1.409A-1(b)(4)(i)(A)): a payment made by the 15th day of the third
 *    month after the year the right stops being subject to a substantial risk of forfeiture. An
 *    exit or IPO condition can be such a risk (§ 1.409A-1(d)(1) lists "completion of an initial
 *    public offering").
 * 3. Otherwise deferred compensation: payment only on § 1.409A-3(a) events. A change in control
 *    event is defined in § 1.409A-3(i)(5); an IPO is not among those definitions, so an IPO
 *    payment trigger is flagged. Transaction-based payments on the shareholders' schedule within
 *    five years are covered by § 1.409A-3(i)(5)(iv)(A).
 */
export function phantomPlan409a(facts: PhantomPlan409aFacts): PhantomPlan409aResult {
  if (facts.taxJurisdiction !== 'US-FED') {
    return { classification: 'unsupported', findings: [], needsReview: true }
  }
  if (!(facts.basePrice >= 0)) throw new RangeError('basePrice must be >= 0')
  const R = SYNTHETIC_EQUITY_RULE_IDS
  const findings: Finding[] = []
  if (facts.holderExercises) {
    const fmvKnown = facts.fmvAtGrant !== undefined
    const priceOk = fmvKnown && facts.basePrice >= (facts.fmvAtGrant as number)
    const stated = fmvKnown && facts.serviceRecipientStock !== undefined && facts.noOtherDeferralFeature !== undefined
    const level: FindingLevel = !stated ? 'flag' : priceOk && facts.serviceRecipientStock && facts.noOtherDeferralFeature ? 'pass' : 'fail'
    findings.push({
      check: 'stock-right-exclusion',
      level,
      ruleId: R.sarExclusion,
      note:
        level === 'pass'
          ? `Base price $${facts.basePrice} is at least grant-date FMV $${facts.fmvAtGrant} on service recipient stock, with no other deferral feature.`
          : level === 'flag'
            ? 'State grant-date FMV, whether the units reference service recipient stock, and whether the right has any deferral feature beyond exercise.'
            : 'The exclusion needs a base price at least equal to grant-date FMV on service recipient stock and no deferral feature beyond exercise.',
    })
    if (level === 'pass') return { classification: 'stock-right-exclusion', findings, needsReview: true }
  }
  const exclusionOpen = findings.some((f) => f.check === 'stock-right-exclusion' && f.level === 'flag')
  const window = facts.paidWithinShortTermWindow
  if (window !== undefined || facts.forfeitureLapse === 'exit') {
    findings.push({
      check: 'short-term-deferral',
      level: window === true ? 'pass' : window === false ? 'fail' : 'flag',
      ruleId: R.shortTermDeferral,
      note: 'Payment within the applicable 2 1/2 month period after the year the forfeiture condition lapses, with no plan provision permitting later payment.',
    })
    if (window === true) return { classification: 'short-term-deferral', findings, needsReview: true }
    if (window === undefined) return { classification: 'needs_review', findings, needsReview: true }
  }
  if (exclusionOpen) return { classification: 'needs_review', findings, needsReview: true }
  const allowed = new Set<PhantomPaymentEvent>(['change-in-control', 'separation', 'fixed-date', 'death', 'disability', 'unforeseeable-emergency'])
  for (const e of facts.paymentEvents) {
    if (e === 'other') {
      findings.push({ check: 'payment-event-other', level: 'flag', ruleId: R.paymentEvents, note: 'Compare the event with the sec. 1.409A-3(a) list; this checklist cannot assess it.' })
    } else if (allowed.has(e)) {
      findings.push({
        check: `payment-event-${e}`,
        level: e === 'change-in-control' ? 'flag' : 'pass',
        ruleId: e === 'change-in-control' ? R.changeInControl : R.paymentEvents,
        note: e === 'change-in-control' ? "Confirm the plan's exit definition matches a sec. 1.409A-3(i)(5) change in control event." : `A ${e} payment is a sec. 1.409A-3(a) event.`,
      })
    } else {
      findings.push({
        check: `payment-event-${e}`,
        level: 'fail',
        ruleId: R.changeInControl,
        note: 'An IPO is not among the sec. 1.409A-3(i)(5) change in control definitions.',
      })
    }
  }
  if (facts.paymentEvents.includes('change-in-control')) {
    const v = facts.shareholderSchedule
    const kind = facts.changeInControlKind
    // The (iv)(A) rule covers a change in ownership and an asset sale, not effective control.
    const covered = kind === 'ownership' || kind === 'assets'
    findings.push({
      check: 'transaction-based-schedule',
      level: v === true && covered ? 'pass' : kind === 'effective-control' && v === true ? 'fail' : 'flag',
      ruleId: R.transactionBased,
      note: 'Escrow and earn-out payments on the shareholders’ schedule and terms, paid within five years of a change in ownership or asset sale, follow sec. 1.409A-3(i)(5)(iv)(A).',
    })
  }
  findings.push({ check: 'penalty', level: 'flag', ruleId: R.penaltyAdditions, note: 'A failure includes the deferred amount in income with the sec. 409A(a)(1)(B) additions.' })
  return { classification: 'deferred-compensation', findings, needsReview: true }
}

// ---------------------------------------------------------------------------
// Fully diluted view
// ---------------------------------------------------------------------------

export interface UnitAwardsDilution {
  /** Equity fully diluted shares as given: phantom units are not capital stock and stay out. */
  fullyDilutedShares: number
  phantomUnits: number
  phantomUnitsVested: number
  /** Units paid 'alongside' ÷ (fully diluted + those units) × 100: their share of the residual
   * at a zero base price. Shown beside, not inside, the equity percentages. */
  phantomEconomicPct: number
  /** Σ units ÷ referenceShares × 100 over grants paid 'before' the stack: their share of net
   * proceeds at a zero base price. */
  beforeStackPctOfNet: number
  /** Issued LLC units; the caller's fully diluted count includes them. Listed with thresholds. */
  profitsInterests: { name: string; units: number; thresholdPerUnit: number }[]
  needsReview: true
}

/** Phantom units beside the equity fully diluted count, and profits interests listed with their thresholds. */
export function unitAwardsDilution(fullyDilutedShares: number, phantom: readonly AnalysisPhantomGrant[], profitsInterests: readonly AnalysisProfitsInterest[] = []): UnitAwardsDilution {
  if (!(fullyDilutedShares >= 0) || !Number.isFinite(fullyDilutedShares)) throw new RangeError('fullyDilutedShares must be a finite number >= 0')
  const finite = (x: number | undefined) => x === undefined || (Number.isFinite(x) && x >= 0)
  for (const g of [...phantom, ...profitsInterests]) {
    if (!(g.units > 0) || !Number.isFinite(g.units)) throw new RangeError(`${g.name}: units must be a finite number > 0`)
    if (!finite(g.vestedUnits) || (g.vestedUnits ?? 0) > g.units) throw new RangeError(`${g.name}: vestedUnits must be in [0, units]`)
  }
  for (const g of phantom) if (!finite(g.basePrice) || g.basePrice === undefined) throw new RangeError(`${g.name}: basePrice must be a finite number >= 0`)
  for (const g of profitsInterests) if (!finite(g.thresholdPerUnit) || g.thresholdPerUnit === undefined) throw new RangeError(`${g.name}: thresholdPerUnit must be a finite number >= 0`)
  const units = phantom.reduce((a, g) => a + g.units, 0)
  const vested = phantom.reduce((a, g) => a + (g.vestedUnits ?? g.units), 0)
  const before = phantom.filter((g) => g.payout === 'before')
  for (const g of before) if (!(g.referenceShares !== undefined && g.referenceShares > 0)) throw new RangeError(`phantom grant ${g.name}: payout 'before' needs referenceShares > 0`)
  const alongside = phantom.filter((g) => g.payout !== 'before').reduce((a, g) => a + g.units, 0)
  const denom = fullyDilutedShares + alongside
  return {
    fullyDilutedShares,
    phantomUnits: units,
    phantomUnitsVested: vested,
    phantomEconomicPct: denom > 0 ? round6((alongside / denom) * 100) : 0,
    beforeStackPctOfNet: round6(before.reduce((a, g) => a + (g.units / (g.referenceShares as number)) * 100, 0)),
    profitsInterests: profitsInterests.map((g) => ({ name: g.name, units: g.units, thresholdPerUnit: g.thresholdPerUnit })),
    needsReview: true,
  }
}

function round2(x: number): number {
  return Math.round(x * 100) / 100
}

function round6(x: number): number {
  return Math.round(x * 1e6) / 1e6
}
