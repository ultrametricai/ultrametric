// Stock-based compensation expense under ASC 718 (with the IFRS 2 differences flagged), from
// grant records and their dated events: grant-date fair value, period expense, the option
// roll-forward and the ASC 718-10-50-2 disclosure tables an auditor asks for.
//
// Pure, client-safe and deterministic. Every valuation assumption (share price, volatility or
// the peer-set volatilities it is averaged from, risk-free rate, dividend yield, expected term
// or the method that sets it, forfeiture estimates, performance-condition probability,
// modification-date fair values) is an INPUT. Nothing is fetched from market data. Every report
// carries needsReview: the accounting policy elections and the judgments behind each input
// belong to the preparer and the auditor.
//
// What the module computes, with the paragraph each rule comes from:
// - Measurement at grant-date fair value: ASC 718-10-30-2 and 30-3. Options and stock-settled
//   SARs use the Black-Scholes (1973) call from valuation409a.ts (the same function the 409A
//   module's OPM uses, replayed there against Hull's printed example). RSUs are measured at the
//   share price; restricted stock at the share price less the purchase price. A
//   fairValuePerUnit input (an appraiser's or lattice figure) overrides the model, per grant or
//   per tranche. The forfeitability of unvested awards is not priced into fair value; it enters
//   by recognizing cost only for awards whose service is rendered (ASC 718-10-30-11).
// - Expected term: an input, or the SEC staff's "simplified" method for plain-vanilla options,
//   ((vesting term + original contractual term) / 2) with the vesting term weighted across the
//   tranches (SAB Topic 14.D.2, Question 6, as amended by SAB 110, footnote 77: 4-year graded
//   vesting and a 10-year term give 6.25 years), or the nonpublic-entity practical expedient,
//   the midpoint between the requisite service period and the contractual term
//   (ASC 718-10-30-20A(a), for awards meeting ASC 718-10-30-20B).
// - Attribution for service-only graded vesting: the ASC 718-10-35-8 policy election, either
//   (a) straight-line per separately vesting tranche ("graded") or (b) straight-line over the
//   whole award with cumulative cost at least the grant-date value of the tranches vested to
//   date ("straight-line"). Cliff vesting is the one-tranche case of both.
// - Forfeitures: the ASU 2016-09 election, recognized as they occur or estimated (an annual
//   forfeiture rate or an expected-to-vest count, revised by dated estimates and trued up to
//   actual at vesting), ASC 718-10-35-3.
// - Performance conditions: cost accrues only while the condition is probable, at the probable
//   outcome's quantity, with the cumulative effect of a changed assessment in the period it
//   changes (ASC 718-10-25-20; ASC 718-20-55-36 to 55-40).
// - Modifications: incremental cost is the excess, if any, of the modified award's fair value
//   over the original award's immediately before modification (ASC 718-20-35-3(a)); the
//   incremental cost of vested units is recognized at once and of unvested units over the
//   remaining service period (ASC 718-20-55-94 to 55-101). Improbable-to-probable
//   modifications measure the modified award at its modification-date fair value and drop the
//   original grant-date cost (ASC 718-20-55-116 to 55-117). Repricing, exercise-window or term
//   extension, acceleration and other modifications share this mechanism.
// - The four modification types of ASC 718-20-55-109 to 55-119 (Example 14), by the probability
//   of vesting before and after: Type I probable-to-probable and Type II probable-to-improbable
//   keep the original grant-date cost (the award is expensed if it vests under either the
//   original or the modified condition) and add any incremental value, measured on the greater
//   of the units expected to vest under either condition (55-114); Type III
//   improbable-to-probable and Type IV improbable-to-improbable drop the original cost and
//   measure the modified award at its modification-date fair value, which accrues only while
//   the modified condition is probable (55-117, 55-119).
// - Vesting-schedule changes ('change-vesting'): the unvested units move to new vest dates. Under
//   Type I the unrecognized original cost plus any incremental cost is spread over the new
//   remaining service period, and units forfeited after their original vest date but before the
//   new one keep their grant-date cost while the incremental cost is reversed: Method 2 of the
//   FASB Statement 123R Resource Group (May 26, 2005), as described in Grant Thornton §8.10.1.
//   The other acceptable method (Method 1) is a policy election this module does not model.
// - Share splits recorded after the grant date (input.splits): an equity restructuring
//   (ASC Master Glossary) whose award adjustments are modifications (ASC 718-20-35-6). When the
//   award's antidilution terms adjust units and exercise price so fair value, vesting
//   conditions and classification are unchanged, there is no modification accounting
//   (ASC 718-20-35-2A; Example 13, Case A, ASC 718-20-55-104). Units, exercise prices and
//   per-unit fair values are restated retroactively for every period presented (SAB Topic 4C;
//   ASC 260-10-55-12 for per-share data), so total cost is unchanged. A discretionary or
//   value-changing adjustment is recorded as a 'modify' event with its fair values
//   (ASC 718-20-55-105, 55-106). A grant listed in unadjustedGrantIds keeps its units and price.
// - Cancellations without a concurrent replacement: unrecognized cost is recognized at the
//   cancellation date (ASC 718-20-35-9).
// - Cash-settled SARs are liabilities remeasured at each reporting date until settlement
//   (ASC 718-30-35-4); an exercised unit's cost is its cash payout.
// - Exercises draw on vested units first-vested, first-exercised (ASC 718-20-55-34).
// - Early exercise of unvested options: "Such an exercise is not substantive for accounting
//   purposes" (ASC 718-10-55-31(a)), so cost keeps accruing over the original vesting and the
//   units stay unvested options until they vest, when they count as exercised. The exercise
//   price received is a liability until the shares vest, reclassified to equity as they vest
//   and released when unvested shares are repurchased (Equity Methods, "Stock Option Early
//   Exercises: Accounting Considerations", December 2021). The unvested shares are not
//   outstanding for basic EPS (ASC 260-10-45-13, as applied in PwC's Financial statement
//   presentation guide §7.4.3.5), so the report gives their count for the reconciliation of
//   issued shares to basic EPS shares. Early exercise draws on the earliest-vesting units, and
//   a forfeiture takes units not early-exercised before early-exercised ones (a repurchase).
// - Income tax effects (input.tax), with the enacted rate as an input: the cumulative cost of
//   an award that ordinarily yields a deduction is a deductible temporary difference, so a
//   deferred tax asset of rate × cumulative cost is recognized with the cost and reverses with
//   forfeitures (ASC 718-740-25-2, 25-4, 30-1). When the deduction arises (an NSO or SAR
//   exercise at the spread, an RSU settlement at the share value, a restricted-stock vesting at
//   the stated deduction) the asset for those units is written off and the current benefit is
//   rate × deduction; the difference, an excess benefit or a deficiency, goes to income tax
//   expense (ASC 718-740-35-2 as amended by ASU 2016-09). An expiry or a cancellation of vested
//   units writes the asset off with no deduction (ASC 718-20-55-23). Exercised units take the
//   cost of the units they draw on, first-vested first (ASC 718-20-55-34). ISOs ordinarily give
//   no deduction, so no asset is recognized; a disqualifying disposition's deduction is
//   recognized when it occurs (ASC 718-740-25-3). The modeled sale-gain cap requires the caller
//   to confirm lossWouldBeRecognized under 26 U.S.C. §422(c)(2)(B); other dispositions require
//   review. A disposition within two years of grant or one year of exercise is disqualifying
//   (26 U.S.C. §422(a)(1)). Valuation
//   allowances and deduction limits (such as 26 U.S.C. §162(m)) are the preparer's: the
//   report computes the gross asset (ASC 718-740-30-2).
// - Earnings per share (input.eps), with net income, weighted-average common shares, the
//   average share price and dividends as inputs per period. Diluted EPS uses the treasury
//   stock method per award (ASC 260-10-45-22, 45-23, 45-28A, 45-28B): options and nonvested
//   shares are outstanding from the grant date, weighted for the days outstanding (45-26);
//   assumed proceeds are the exercise price plus the average unrecognized cost of the units
//   actually outstanding (45-29, 45-29A; Example 8, ASC 260-10-55-68 to 55-70 as amended by
//   ASU 2016-09, which removed excess tax benefits from proceeds); an award whose proceeds buy
//   back at least the shares it issues is antidilutive and excluded (45-25), and in a loss
//   period no incremental shares are added (45-17 to 45-19). Unvested awards with
//   nonforfeitable dividends are participating securities (45-61A): basic EPS uses the
//   two-class method (45-60B), with dividends on awards not expected to vest left in
//   compensation cost and undistributed earnings shared 1:1 (45-68B; Example 9, Case D, ASC
//   260-10-55-76A to 55-76C); losses are not allocated to them (45-67). Diluted EPS takes the
//   more dilutive of the two-class and treasury stock results for one participating grant.
//   Periods with multiple participating grants require separate dilution comparisons and
//   are omitted with needs_review. Awards with performance
//   conditions are contingently issuable shares (45-31, 45-48 to 45-57) and stock-settled
//   SARs issue a spread-dependent number of shares: both are listed for review, not computed.
//   Early-exercised shares that have not vested stay in the treasury stock method, with
//   already-paid strike cash excluded from hypothetical proceeds (Equity Methods, December
//   2021, EPS Treatment); their remaining compensation cost stays in proceeds. Only unvested participating
//   awards are allocated earnings; vested awards that still carry dividend rights (45-61) are
//   expected in the weighted-average share input.
// - Disclosure tables: ASC 718-10-50-2(c) through (i) and (m).
//
// Published examples replayed in lib/openstartup/__tests__/stockComp.test.ts (ASC text as
// reproduced, with FASB permission, in Grant Thornton, "Share-based payments: Navigating the
// guidance in ASC 718", June 2019,
// https://grantthornton.com/-/media/content-page-files/audit/pdfs/2019/share-based-payments-navigating-guidance-in-ASC-718.ashx;
// the Codification itself is behind the FASB login):
// - ASC 718-20-55-10 / 55-123 (Example 1, Case A): 900,000 cliff options at $14.69, 3%
//   estimated annual forfeitures, 821,406 expected to vest, $4,022,151 a year; with the
//   estimate revised to 6%, 747,526 options vest and $10,981,157 is recognized (55-96).
// - ASC 718-20-55-25 to 55-32 (Example 1, Case B): graded vesting at $13.44 / $14.17 / $14.69
//   per tranche, $6,444,412 / $3,511,133 / $2,011,061 under graded attribution and
//   $3,988,868 a year under straight-line.
// - ASC 718-20-55-36 to 55-40 (Example 2): performance condition with a changed outcome,
//   cumulative cost $447,066 / $813,826 / $2,441,478.
// - ASC 718-20-55-94 to 55-101 (Example 12, Cases A and C): repricing of vested and unvested
//   options, $2,593,915 recognized at once; $3.23 incremental plus $9.79 unrecognized.
// - ASC 718-20-55-116 to 55-117 (Example 14, Case C): improbable-to-probable, $80,000.
// - ASC 718-20-55-113 to 55-115 (Example 14, Case B): probable-to-improbable, no incremental
//   cost, $146,900 if the original target is met; ASC 718-20-55-118 to 55-119 (Case D):
//   improbable-to-improbable, $80,000 if the modified target is met, $0 otherwise.
// - Grant Thornton §8.10.1 (Resource Group, Method 2): $8 options, four-year vesting, repriced
//   and extended to five years after two: $4 remaining plus $2 incremental over three years.
// - ASC 718-20-55-135 to 55-136: cash-settled SARs remeasured to $10, liability $2,738,020.
// - SAB 110 footnote 77: simplified expected term 6.25 years
//   (https://www.sec.gov/interps/account/sab110.htm).
// - ASC 718-10-55-136 (Example 9, Case A): the option activity roll-forward layout.
//
// IFRS 2 differences are listed in IFRS2_DIFFERENCES with their source (EY, "US GAAP versus
// IFRS Accounting Standards: The basics", January 2026). Under framework 'ifrs' the module
// requires graded attribution and estimated forfeitures and refuses improbable-to-probable
// modifications; the IFRS 2 text sits behind the IFRS Foundation's registration wall, so no
// IFRS 2 paragraph is quoted here.
//
// Conventions (stated): UTC ISO dates. A tranche's service runs from serviceStart through the
// day before its vestDate; cost is attributed by whole days, evaluated at the end of each day.
// Cumulative cost is rounded to cents and each period's expense is the difference of two
// rounded cumulatives, so periods sum exactly to the total. The published examples state
// whole-dollar figures, so their replays carry a $1 tolerance. Educational model, not
// accounting advice.
// ---------------------------------------------------------------------------

import { z } from 'zod'
import { addMonthsClamped, parseIso } from './calendar'
import { entrySpec } from './entryValidation'
import { roundPrice } from './rounding'
import { blackScholesCall } from './valuation409a'

const DAY_MS = 86_400_000
const round2 = (x: number): number => Math.round((x + Number.EPSILON * Math.sign(x)) * 100) / 100

function day(iso: string, field: string): number {
  return parseIso(iso, field).getTime() / DAY_MS
}
function iso(d: number): string {
  return new Date(d * DAY_MS).toISOString().slice(0, 10)
}
/** Calendar years between two dates: whole months / 12 plus the leftover days / 365. */
function yearsBetween(fromIso: string, toIso: string): number {
  const a = parseIso(fromIso, 'from')
  const b = parseIso(toIso, 'to')
  let months = (b.getUTCFullYear() - a.getUTCFullYear()) * 12 + (b.getUTCMonth() - a.getUTCMonth())
  if (addMonthsClamped(fromIso, Math.max(0, months)) > toIso) months -= 1
  if (months < 0) return (b.getTime() - a.getTime()) / DAY_MS / 365
  const anchor = day(addMonthsClamped(fromIso, months), 'anchor')
  return months / 12 + (b.getTime() / DAY_MS - anchor) / 365
}

// ---------------------------------------------------------------------------
// Inputs
// ---------------------------------------------------------------------------

export type AwardType = 'option' | 'sar' | 'rsu' | 'rsa'
export type Framework = 'us-gaap' | 'ifrs'

export type ExpectedTerm =
  /** A stated expected term in years. */
  | { years: number }
  /** SAB Topic 14.D.2 Q6 (SAB 110): ((weighted vesting term + contractual term) / 2). */
  | { method: 'simplified' }
  /** ASC 718-10-30-20A(a): midpoint of the requisite service period and the contractual term. */
  | { method: 'practical-expedient' }

export interface ValuationInputs {
  /** Fair value of one underlying share at the grant date (for a private company, typically
   * the 409A or appraisal figure). */
  sharePrice: number
  /** Annualized volatility as a decimal. Supply this or peerVolatilities. */
  volatility?: number
  /** Peer-set volatilities; the module uses their arithmetic mean. Peer selection and weighting
   * are the preparer's. */
  peerVolatilities?: number[]
  /** Risk-free rate, decimal, used as the continuously compounded r of Black-Scholes. */
  riskFreeRate?: number
  dividendYield?: number
  expectedTerm?: ExpectedTerm
  /** Original contractual term in years; defaults to grantDate → expirationDate. */
  contractualTermYears?: number
  /** Value each tranche with its own expected term (IFRS 2 measures each tranche separately;
   * US GAAP permits either). */
  perTranche?: boolean
}

export interface Tranche {
  /** The day the tranche's units vest (service runs through the day before; a vestDate equal
   * to serviceStart vests at grant). For a performance tranche, the estimated or actual
   * achievement date. */
  vestDate: string
  quantity: number
  /** Overrides the grant's fair value for this tranche (an appraiser's or lattice figure). */
  fairValuePerUnit?: number
  /** Performance condition id; the tranche accrues only while an assessment says probable. */
  conditionId?: string
}

export interface PerformanceAssessment {
  asOf: string
  /** Omit for a grant-level condition that governs every tranche without its own conditionId. */
  conditionId?: string
  probable: boolean
  /** Probable-outcome quantity (units of the grant, or of the condition's tranches). */
  quantity?: number
}

export interface ForfeitureEstimate {
  asOf: string
  /** Expected annual forfeiture rate (decimal); applied over each tranche's service years. */
  annualRate?: number
  /** Units expected to vest across the whole grant, after the probable performance outcome. */
  expectedToVest?: number
  /** Units expected to vest per tranche, in tranche order. */
  expectedToVestByTranche?: number[]
}

export interface StockCompGrant {
  id: string
  type: AwardType
  /** SARs only: 'cash' makes the award a remeasured liability. */
  settlement?: 'stock' | 'cash'
  grantDate: string
  /** Service inception; defaults to grantDate. */
  serviceStart?: string
  quantity: number
  /** Options and SARs. */
  exercisePrice?: number
  /** Restricted stock: the price the holder paid per share. */
  purchasePrice?: number
  /** Options and SARs: contractual expiration date. */
  expirationDate?: string
  tranches: Tranche[]
  /** A stated grant-date fair value per unit; overrides the model. */
  fairValuePerUnit?: number
  valuation?: ValuationInputs
  performance?: PerformanceAssessment[]
  /** Used only when the forfeiture policy is 'estimate'. */
  forfeitureEstimates?: ForfeitureEstimate[]
  /** Cash-settled SARs: fair value per unit at each reporting date. */
  remeasurements?: { date: string; fairValuePerUnit: number }[]
}

export interface ModificationValuation {
  sharePrice: number
  exercisePrice: number
  volatility: number
  riskFreeRate: number
  dividendYield?: number
  expectedTermYears: number
}

export type StockCompEvent =
  /** Unvested units forfeited because service was not rendered. Default: all unvested units
   * (a termination). */
  | {
      type: 'forfeit'
      grantId: string
      date: string
      quantity?: number
      /** How a partial forfeiture is spread over unvested tranches: 'pro-rata' (default; the
       * ASC 718-20-55-28 employee departures) or 'latest-first' (a cap-table cancellation that
       * keeps scheduled vesting up to the remaining balance). */
      allocation?: 'pro-rata' | 'latest-first'
      /** A termination's post-termination exercise deadline for the vested units (options and
       * SARs); it replaces the contractual expiration in the roll-forward from this date. */
      exerciseDeadline?: string
      /** The forfeiture is a repurchase of unvested early-exercised shares: it takes only those
       * shares. By default a forfeiture takes options not early-exercised first. */
      earlyExercised?: boolean
      /** With earlyExercised: only shares early-exercised on this date (a repurchase of one lot). */
      earlyExercisedOn?: string
    }
  /** Vested units exercised (options, SARs) or settled (RSUs). sharePrice gives the intrinsic
   * value disclosed and, for cash SARs, the payout. */
  | { type: 'exercise'; grantId: string; date: string; quantity: number; sharePrice?: number }
  /** Options: unvested units exercised before vesting (not substantive, ASC 718-10-55-31(a)).
   * The shares are subject to repurchase until they vest; sharePrice is the fair value of a
   * share on the exercise date, for the intrinsic value disclosed when they vest. */
  | { type: 'early-exercise'; grantId: string; date: string; quantity: number; sharePrice?: number }
  /** Vested, unexercised units lapse. Default: all of them. */
  | { type: 'expire'; grantId: string; date: string; quantity?: number }
  /** Cancellation without a concurrent replacement (ASC 718-20-35-9). Default: all outstanding. */
  | { type: 'cancel'; grantId: string; date: string; quantity?: number }
  | {
      type: 'modify'
      grantId: string
      date: string
      kind: 'reprice' | 'accelerate' | 'extend-term' | 'change-vesting' | 'other'
      /** ASC 718-20-55-109 to 55-119: Type I probable-to-probable (default), Type II
       * probable-to-improbable, Type III improbable-to-probable, Type IV
       * improbable-to-improbable. After a Type III or IV modification the grant's performance
       * assessments describe the modified condition. */
      probability?: ModificationProbability
      fairValueBefore?: number
      fairValueAfter?: number
      valuationBefore?: ModificationValuation
      valuationAfter?: ModificationValuation
      newExercisePrice?: number
      newExpirationDate?: string
      /** 'accelerate': units vesting on the modification date (default: all unvested),
       * taken from the latest-vesting tranches first. */
      quantity?: number
      /** 'change-vesting': the new schedule for every unvested unit, in units of the award at
       * the modification date. Quantities sum to the unvested units, which move in vesting
       * order (earliest-vesting units to the earliest new date). */
      newTranches?: { vestDate: string; quantity: number }[]
      /** The modified performance condition, when it differs from the original: the grant's
       * assessments with this conditionId decide whether the units vest from the modification
       * date. Under Types I and II the original condition's assessments keep deciding the
       * grant-date cost (cost is recognized if the award would vest under either condition,
       * 55-112 and 55-115); the incremental cost and, under Types III and IV, the replacement
       * cost follow the modified condition. */
      modifiedConditionId?: string
    }

export type ModificationProbability =
  | 'probable-to-probable'
  | 'probable-to-improbable'
  | 'improbable-to-probable'
  | 'improbable-to-improbable'

/** A share split (or reverse split, or stock dividend expressed as a ratio) recorded after
 * grant. Grants dated before the split are restated by `ratio` (new shares per old share);
 * events, assessments, estimates and remeasurements dated before the split are read in
 * pre-split units and restated with them. */
export interface StockSplit {
  date: string
  /** New shares per old share: 2 for a 2-for-1 split, 0.1 for a 1-for-10 reverse split. */
  ratio: number
  /** Grants whose terms were not adjusted for the split (no antidilution provision). */
  unadjustedGrantIds?: string[]
}

export interface StockCompPolicy {
  /** ASC 718-10-35-8 election for service-only graded vesting. */
  attribution: 'graded' | 'straight-line'
  /** ASU 2016-09 election (ASC 718-10-35-3). */
  forfeitures: 'as-occur' | 'estimate'
}

export interface StockCompReportSpec {
  from: string
  to: string
  frequency: 'month' | 'quarter' | 'year'
  /** First month (1-12) of the fiscal year, for quarter and year periods. Default 1. */
  fiscalYearStartMonth?: number
  /** Fair value of one share at `to`, for aggregate intrinsic values. */
  sharePriceAtEnd?: number
}

export interface StockCompInput {
  framework?: Framework
  policy: StockCompPolicy
  grants: StockCompGrant[]
  events?: StockCompEvent[]
  splits?: StockSplit[]
  tax?: TaxInputs
  eps?: EpsInputs
  report: StockCompReportSpec
}

export interface EpsPeriodInput {
  label?: string
  from: string
  to: string
  /** Net income (loss) available to common shareholders for the period. */
  netIncome: number
  /** Weighted-average common shares outstanding (excluding unvested shares, which are not
   * outstanding for basic EPS). */
  weightedAverageShares: number
  /** Average market price of a common share during the period. */
  averageSharePrice: number
  /** Dividends declared per common share in the period (two-class method). */
  dividendsPerShare?: number
  /** Dividends paid on common shares in the period. Needed when the common shares entitled
   * to a dividend differ from the weighted average; otherwise dividendsPerShare × shares. */
  dividendsToCommon?: number
  /** Dividends paid in the period on participating awards expected to vest (charged to
   * retained earnings). Needed when the participating balance changes during the period;
   * otherwise dividendsPerShare × the awards expected to vest. */
  dividendsToAwards?: number
}
export interface EpsInputs {
  periods: EpsPeriodInput[]
  /** Grants whose unvested units carry nonforfeitable dividends or dividend equivalents. */
  participatingGrantIds?: string[]
}

export type TaxTreatment = 'deductible' | 'iso' | 'nondeductible'

export interface TaxInputs {
  /** Enacted income tax rate (decimal) expected to apply when the deductions are taken. */
  rate?: number
  /** Per-grant treatment. Options need one ('deductible' for an NSO, 'iso' for an incentive
   * stock option); RSUs, SARs and restricted stock default to 'deductible'. For restricted
   * stock and deductible early-exercised options, confirm deductionTiming. Upfront elections
   * can create deferred tax liabilities, which this model does not compute. */
  treatments?: { grantId: string; treatment: TaxTreatment; deductionTiming?: 'vesting' | 'upfront-election' }[]
  /** Deductions stated by the preparer for modeled taxable events on their dates. Restricted
   * stock and early-exercised options need them at vesting. Positive unmatched deductions
   * require review; this model does not compute deferred tax liabilities. */
  deductions?: { grantId: string; date: string; amount: number }[]
  /** ISO disqualifying dispositions: shares sold before the holding periods end. */
  /** exercisePrice identifies the paid-price lot for a partial sale when that date has different exercise prices. */
  /** Confirm a sale/exchange where a loss, if sustained, would be recognized (§422(c)(2)(B)); other cases require review. */
  dispositions?: { grantId: string; date: string; exerciseDate: string; units: number; fairValueAtExercise: number; salePrice: number; exercisePrice?: number; lossWouldBeRecognized?: boolean }[]
}

// Structural schemas: the registry entry contract (value rules stay in the functions).
const ExpectedTermSchema = z.union([
  z.object({ years: z.number() }),
  z.object({ method: z.enum(['simplified', 'practical-expedient']) }),
])
const ValuationInputsSchema = z.object({
  sharePrice: z.number(),
  volatility: z.number().optional(),
  peerVolatilities: z.array(z.number()).optional(),
  riskFreeRate: z.number().optional(),
  dividendYield: z.number().optional(),
  expectedTerm: ExpectedTermSchema.optional(),
  contractualTermYears: z.number().optional(),
  perTranche: z.boolean().optional(),
})
const ModificationValuationSchema = z.object({
  sharePrice: z.number(),
  exercisePrice: z.number(),
  volatility: z.number(),
  riskFreeRate: z.number(),
  dividendYield: z.number().optional(),
  expectedTermYears: z.number(),
})
export const StockCompGrantSchema = z.object({
  id: z.string(),
  type: z.enum(['option', 'sar', 'rsu', 'rsa']),
  settlement: z.enum(['stock', 'cash']).optional(),
  grantDate: z.string(),
  serviceStart: z.string().optional(),
  quantity: z.number(),
  exercisePrice: z.number().optional(),
  purchasePrice: z.number().optional(),
  expirationDate: z.string().optional(),
  tranches: z.array(
    z.object({
      vestDate: z.string(),
      quantity: z.number(),
      fairValuePerUnit: z.number().optional(),
      conditionId: z.string().optional(),
    }),
  ),
  fairValuePerUnit: z.number().optional(),
  valuation: ValuationInputsSchema.optional(),
  performance: z
    .array(
      z.object({
        asOf: z.string(),
        conditionId: z.string().optional(),
        probable: z.boolean(),
        quantity: z.number().optional(),
      }),
    )
    .optional(),
  forfeitureEstimates: z
    .array(
      z.object({
        asOf: z.string(),
        annualRate: z.number().optional(),
        expectedToVest: z.number().optional(),
        expectedToVestByTranche: z.array(z.number()).optional(),
      }),
    )
    .optional(),
  remeasurements: z.array(z.object({ date: z.string(), fairValuePerUnit: z.number() })).optional(),
})
const base = { grantId: z.string(), date: z.string() }
export const StockCompEventSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('forfeit'),
    ...base,
    quantity: z.number().optional(),
    allocation: z.enum(['pro-rata', 'latest-first']).optional(),
    exerciseDeadline: z.string().optional(),
    earlyExercised: z.boolean().optional(),
    earlyExercisedOn: z.string().optional(),
  }),
  z.object({ type: z.literal('exercise'), ...base, quantity: z.number(), sharePrice: z.number().optional() }),
  z.object({ type: z.literal('early-exercise'), ...base, quantity: z.number(), sharePrice: z.number().optional() }),
  z.object({ type: z.literal('expire'), ...base, quantity: z.number().optional() }),
  z.object({ type: z.literal('cancel'), ...base, quantity: z.number().optional() }),
  z.object({
    type: z.literal('modify'),
    ...base,
    kind: z.enum(['reprice', 'accelerate', 'extend-term', 'change-vesting', 'other']),
    probability: z.enum(['probable-to-probable', 'probable-to-improbable', 'improbable-to-probable', 'improbable-to-improbable']).optional(),
    fairValueBefore: z.number().optional(),
    fairValueAfter: z.number().optional(),
    valuationBefore: ModificationValuationSchema.optional(),
    valuationAfter: ModificationValuationSchema.optional(),
    newExercisePrice: z.number().optional(),
    newExpirationDate: z.string().optional(),
    quantity: z.number().optional(),
    newTranches: z.array(z.object({ vestDate: z.string(), quantity: z.number() })).optional(),
    modifiedConditionId: z.string().optional(),
  }),
])
const StockSplitSchema = z.object({
  date: z.string(),
  ratio: z.number(),
  unadjustedGrantIds: z.array(z.string()).optional(),
})
export const StockCompInputSchema = z.object({
  framework: z.enum(['us-gaap', 'ifrs']).optional(),
  policy: z.object({
    attribution: z.enum(['graded', 'straight-line']),
    forfeitures: z.enum(['as-occur', 'estimate']),
  }),
  grants: z.array(StockCompGrantSchema),
  events: z.array(StockCompEventSchema).optional(),
  splits: z.array(StockSplitSchema).optional(),
  tax: z
    .object({
      rate: z.number().optional(),
      treatments: z.array(z.object({ grantId: z.string(), treatment: z.enum(['deductible', 'iso', 'nondeductible']), deductionTiming: z.enum(['vesting', 'upfront-election']).optional() })).optional(),
      deductions: z.array(z.object({ grantId: z.string(), date: z.string(), amount: z.number() })).optional(),
      dispositions: z
        .array(
          z.object({
            grantId: z.string(),
            date: z.string(),
            exerciseDate: z.string(),
            units: z.number(),
            lossWouldBeRecognized: z.boolean().optional(),
            fairValueAtExercise: z.number(),
            salePrice: z.number(),
            exercisePrice: z.number().optional(),
          }),
        )
        .optional(),
    })
    .optional(),
  eps: z
    .object({
      periods: z.array(
        z.object({
          label: z.string().optional(),
          from: z.string(),
          to: z.string(),
          netIncome: z.number(),
          weightedAverageShares: z.number(),
          averageSharePrice: z.number(),
          dividendsPerShare: z.number().optional(),
          dividendsToCommon: z.number().optional(),
          dividendsToAwards: z.number().optional(),
        }),
      ),
      participatingGrantIds: z.array(z.string()).optional(),
    })
    .optional(),
  report: z.object({
    from: z.string(),
    to: z.string(),
    frequency: z.enum(['month', 'quarter', 'year']),
    fiscalYearStartMonth: z.number().optional(),
    sharePriceAtEnd: z.number().optional(),
  }),
})

/** Registered entrypoint arguments (open-modules/registry.json). */
export const stockCompensationReportEntry = entrySpec('stockCompensationReport', [
  { name: 'input', schema: StockCompInputSchema },
])

// ---------------------------------------------------------------------------
// Schedules and expected term
// ---------------------------------------------------------------------------

/**
 * Tranches for a cliff + periodic schedule, matching the cap-table ledger's fields: nothing
 * vests before the cliff, the cliff date vests floor(quantity × cliff / months), and each
 * frequency anniversary after it vests up to floor(quantity × elapsed / months); the last date
 * takes the remainder (the cumulative-floor convention of vesting.ts and capTableSchedules.ts).
 */
export function tranchesFromSchedule(input: {
  quantity: number
  start: string
  months: number
  cliffMonths?: number
  frequencyMonths?: number
}): Tranche[] {
  const { quantity, start, months } = input
  const cliff = input.cliffMonths ?? 0
  const freq = input.frequencyMonths ?? 1
  if (!Number.isInteger(quantity) || quantity <= 0) throw new RangeError('quantity must be a positive integer')
  if (!Number.isInteger(months) || months <= 0) throw new RangeError('months must be a positive integer')
  if (!Number.isInteger(freq) || freq <= 0 || months % freq !== 0) throw new RangeError('months must be a multiple of frequencyMonths')
  if (!Number.isInteger(cliff) || cliff < 0 || cliff > months) throw new RangeError('cliffMonths must be in [0, months]')
  parseIso(start, 'start')
  const points: number[] = []
  if (cliff > 0) points.push(cliff)
  for (let m = freq; m <= months; m += freq) if (m > cliff) points.push(m)
  const out: Tranche[] = []
  let prev = 0
  for (const [i, m] of points.entries()) {
    const cum = i === points.length - 1 ? quantity : Math.floor((quantity * m) / months + 1e-9)
    if (cum > prev) out.push({ vestDate: addMonthsClamped(start, m), quantity: cum - prev })
    prev = cum
  }
  return out
}

/** SAB Topic 14.D.2 Q6 as amended by SAB 110 (footnote 77): ((Σ vesting years weighted by
 * tranche quantity) + contractual term) / 2. Four 25% annual tranches and a 10-year term give
 * (((1 + 2 + 3 + 4) / 4) + 10) / 2 = 6.25 years. */
export function simplifiedExpectedTerm(tranches: readonly { vestingYears: number; quantity: number }[], contractualTermYears: number): number {
  const total = tranches.reduce((s, t) => s + t.quantity, 0)
  if (!(total > 0)) throw new RangeError('tranches must carry a positive quantity')
  if (!(contractualTermYears > 0)) throw new RangeError('contractualTermYears must be > 0')
  const vesting = tranches.reduce((s, t) => s + t.vestingYears * t.quantity, 0) / total
  return (vesting + contractualTermYears) / 2
}

// ---------------------------------------------------------------------------
// Internal model
// ---------------------------------------------------------------------------

interface Segment {
  from: number
  fromFrac: number
  end: number
}
/** Attribution fraction at the end of day t, using only rebases known by day k. */
function fracAt(segs: readonly Segment[], t: number, k: number): number {
  let seg: Segment | undefined
  for (const s of segs) if (s.from <= t && s.from <= k) seg = s
  if (!seg) return 0
  if (seg.end <= seg.from) return 1
  return seg.fromFrac + (1 - seg.fromFrac) * Math.min(1, (t - seg.from + 1) / (seg.end - seg.from))
}

interface Layer {
  kind: 'original' | 'incremental' | 'replacement'
  fv: number
  start: number
  endedAt?: number | undefined
  /** Units fixed at creation (incremental cost on units already vested). */
  fixedUnits?: number | undefined
  /** With fixedUnits: the layer also covers early-exercised shares (the modification vested them). */
  coversEarly?: boolean | undefined
  /** 'vest': the layer's units follow the vesting condition (a modified condition) rather
   * than the original condition that governs grant-date cost. */
  condition?: 'vest' | undefined
  tranche: Segment[]
  award: Segment[]
}

interface Piece {
  origin: number
  originQuantity: number
  /** Units in the piece from each date on: a split leaves earlier dates unchanged. */
  grantedHistory: { from: number; granted: number }[]
  /** A piece split off by a cancellation or acceleration exists from that day. */
  activeFrom: number
  conditionId?: string | undefined
  vestHistory: { from: number; vestDay: number }[]
  /** Each movement keeps the exercise price in force when it was applied, so a same-day
   * repricing does not restate an earlier movement. */
  forfeits: { day: number; units: number; price?: number }[]
  /** `value`: the unit's recognized grant-date value when the movement was applied, so a later
   * same-day modification does not change it (the tax write-off of ASC 718-20-55-34). */
  exercises: { day: number; units: number; payout: number; sharePrice?: number | undefined; price?: number; value?: number }[]
  expiries: { day: number; units: number; price?: number; value?: number }[]
  /** 'forfeit' closes units forfeited after their original vest date under a Type I vesting
   * change (Method 2): their grant-date cost stays recognized. */
  closed?: { day: number; kind: 'cancel' | 'forfeit'; price?: number }
  cancelledVested: { day: number; units: number; price?: number; value?: number }[]
  layers: Layer[]
  /** Set by a probable-to-probable or probable-to-improbable vesting change. */
  vestingChanged?: boolean
  /** A modified performance condition that decides vesting from `from`. */
  vestConditions: { from: number; conditionId: string }[]
  /** A Type III or IV modification discarded the original condition from this day: later
   * cost follows the modified condition only. */
  conditionReplacedAt?: number
  /** Early-exercise entries, signed: a lot (positive), and the repurchases and transfers to a
   * split-off piece that reduce it (negative, carrying the lot's prices). */
  early: EarlyEntry[]
}

interface EarlyEntry {
  day: number
  units: number
  price: number
  sharePrice?: number | undefined
  lot: number
  /** 'lot' an early exercise; 'arrival' a lot moved in from a split piece; 'repurchase' and
   * 'transfer' reduce a lot. */
  kind: 'lot' | 'arrival' | 'repurchase' | 'transfer'
  /** The day the lot was exercised (kept through transfers and repurchases). */
  exercised: number
}

interface ModRecord {
  grantId: string
  date: string
  kind: string
  probability: ModificationProbability
  /** ASC 718-20-55-109 to 55-119. */
  modificationType: 'I' | 'II' | 'III' | 'IV'
  fairValueBefore: number
  fairValueAfter: number
  incrementalPerUnit: number
  unitsAffected: number
  incrementalCost: number
}

interface GrantModel {
  g: StockCompGrant
  liability: boolean
  serviceStart: number
  grantDay: number
  awardEnd: number
  fvByTranche: number[]
  termByTranche: (number | null)[]
  volatility: number | null
  pieces: Piece[]
  priceHistory: { from: number; price: number }[]
  expiryHistory: { from: number; day: number }[]
  mods: ModRecord[]
  grantedDay: number
  /** Next early-exercise lot id. */
  lotSeq: number
  /** Every piece of the grant: `pieces` can be narrowed to cost one piece, but a condition's
   * quantity always belongs to its whole cohort. Shares the array with `pieces`. */
  cohort: Piece[]
  /** Restated units per unit in force on day d (later splits). */
  splitFactor: (d: number) => number
  /** Units that lapsed when the award expired without being recorded as lapsed. */
  lapsed?: { day: number; unvested: number; total: number }
}

const sumUnits = (xs: readonly { day: number; units: number }[], k: number): number =>
  xs.reduce((s, x) => (x.day <= k ? s + x.units : s), 0)

function latestAt<T extends { from: number }>(h: readonly T[], k: number): T {
  let out = h[0]!
  for (const x of h) if (x.from <= k) out = x
  return out
}

/** The entry with the latest date on or before k (ties: the later entry in input order). */
function latestDated<T>(items: readonly T[], dateOf: (x: T) => string, field: string, k: number): T | undefined {
  let out: T | undefined
  let best = -Infinity
  for (const x of items) {
    const d = day(dateOf(x), field)
    if (d <= k && d >= best) {
      out = x
      best = d
    }
  }
  return out
}

function vestDayAt(p: Piece, k: number): number {
  return latestAt(p.vestHistory, k).vestDay
}
/** Service is complete at the end of the day before vestDate: cost is fully attributed then
 * (the ASC 718-20-55 examples true up to actual at that year end). */
function serviceComplete(p: Piece, k: number): boolean {
  if (p.closed && p.closed.day <= k) return true
  return vestDayAt(p, k) - 1 <= k
}
/** Units vest on vestDate itself: exercise eligibility and the share tables use this date. */
function isVested(p: Piece, k: number): boolean {
  if (p.closed && p.closed.day <= k) return true
  return vestDayAt(p, k) <= k
}
function grantedAt(p: Piece, k: number): number {
  if (k < p.activeFrom) return 0
  return latestAt(p.grantedHistory, k).granted
}
function baseUnits(p: Piece, k: number): number {
  return grantedAt(p, k) - sumUnits(p.forfeits, k)
}

/** 'vest' reads the condition that decides whether units vest, which a modification may
 * have replaced; 'cost' is the grant-date cost of Types I and II, kept when the award vests
 * under either the original or the modified condition (ASC 718-20-55-112, 55-115). */
type Mode = 'cost' | 'vest'

/** The modified condition in force on day k, if any. */
function vestConditionAt(p: Piece, k: number): string | undefined {
  let out: string | undefined
  for (const c of p.vestConditions) if (c.from <= k) out = c.conditionId
  return out
}

function performanceFactor(m: GrantModel, p: Piece, k: number, mode: Mode = 'cost'): number {
  const modified = vestConditionAt(p, k)
  if (modified === undefined) return conditionFactor(m, p, k, p.conditionId)
  const vest = conditionFactor(m, p, k, modified, true)
  if (mode === 'vest' || (p.conditionReplacedAt !== undefined && p.conditionReplacedAt <= k)) return vest
  return Math.max(vest, conditionFactor(m, p, k, p.conditionId))
}

function conditionFactor(m: GrantModel, p: Piece, k: number, cond: string | undefined, modified = false): number {
  const list = (m.g.performance ?? []).filter((a) => a.conditionId === cond)
  const conditioned = cond !== undefined || list.length > 0
  if (!conditioned) return 1
  const a = latestDated(list, (x) => x.asOf, 'performance.asOf', k)
  if (!a || !a.probable) return 0
  if (a.quantity === undefined) return 1
  if (modified && a.quantity > 0) {
    // The input does not allocate a quantified modified outcome across different original
    // condition groups. Reusing each group's denominator would count that outcome repeatedly.
    // Ignore pieces not yet created so later splits do not change earlier reporting periods.
    // A condition some units already had counts them too.
    const assigned = m.cohort.filter((x) => grantedAt(x, k) > 0 && (vestConditionAt(x, k) ?? x.conditionId) === cond)
    const originalGroups = new Set(assigned.map((x) => x.conditionId))
    if (originalGroups.size > 1)
      throw new RangeError(`grant ${m.g.id}: modified condition ${cond} has a quantity spanning multiple original condition groups; its allocation requires review`)
    // A partial acceleration can put only part of an original group under this condition.
    const modifiedUnits = assigned.reduce((sum, x) => sum + grantedAt(x, k), 0)
    if (a.quantity > modifiedUnits)
      throw new RangeError(`grant ${m.g.id}: modified condition ${cond} quantity must not exceed its ${modifiedUnits} modified units`)
    return a.quantity / modifiedUnits
  }
  // A grant-level assessment governs (and counts) only the tranches without their own condition.
  const denom = m.g.tranches.filter((t) => t.conditionId === p.conditionId).reduce((s, t) => s + t.quantity, 0)
  return Math.min(1, a.quantity / denom)
}

function estimatedUnits(m: GrantModel, p: Piece, factor: number, k: number): number | null {
  const e = latestDated(m.g.forfeitureEstimates ?? [], (x) => x.asOf, 'forfeitureEstimates.asOf', k)
  if (!e) return null
  const share = grantedAt(p, k) / p.originQuantity
  const t = m.g.tranches[p.origin]!
  if (e.expectedToVestByTranche) return (e.expectedToVestByTranche[p.origin] ?? t.quantity) * share
  if (e.expectedToVest !== undefined) {
    // The count is after the probable outcome, so units not probable of vesting take none of it.
    const weight = (x: Piece) => grantedAt(x, k) * (x === p ? factor : outcomeFactor(m, x, k))
    const total = m.cohort.reduce((s, x) => s + weight(x), 0)
    return total === 0 ? 0 : (e.expectedToVest * weight(p)) / total
  }
  const years = yearsBetween(iso(m.serviceStart), t.vestDate)
  // Whole units at the grant date, then restated: rounding again after a split changes cost.
  const f = m.splitFactor(m.grantDay)
  return Math.round((t.quantity / f) * factor * (1 - (e.annualRate ?? 0)) ** years) * f * share
}

/** Units carrying cost for a piece, known as of day k. */
function costUnits(m: GrantModel, p: Piece, k: number, estimate: boolean, mode: Mode = 'cost'): number {
  const factor = outcomeFactor(m, p, k, mode)
  const actual = Math.round(baseUnits(p, k) * factor * 1e6) / 1e6
  if (serviceComplete(p, k) && !(p.closed && p.closed.day <= k)) return wholeOutcome(m, p, k, serviceComplete, mode)
  if (serviceComplete(p, k) || !estimate) return actual
  const est = estimatedUnits(m, p, factor, k)
  return est === null ? actual : Math.min(est, actual)
}

function liabilityFv(m: GrantModel, k: number): number {
  const r = latestDated(m.g.remeasurements ?? [], (x) => x.date, 'remeasurements.date', k)
  return r ? r.fairValuePerUnit : (m.fvByTranche[0] ?? 0)
}

/** Cumulative cost of one grant at the end of day t, using facts known by day k. */
function grantCost(m: GrantModel, t: number, k: number, policy: StockCompPolicy): number {
  const estimate = policy.forfeitures === 'estimate'
  const straight = policy.attribution === 'straight-line'
  let attributed = 0
  let vestedFloor = 0
  for (const p of m.pieces) {
    const q = costUnits(m, p, k, estimate)
    const vested = serviceComplete(p, k) && (p.closed ? p.closed.day <= t : vestDayAt(p, k) - 1 <= t)
    if (m.liability) {
      // Cash-settled SAR: remeasured liability (ASC 718-30-35-4); exercised units cost their payout.
      const settled = p.exercises.filter((x) => x.day <= k)
      const out = Math.max(0, q - settled.reduce((s, x) => s + x.units, 0) - sumUnits(p.expiries, k))
      const paid = settled.reduce((s, x) => s + x.units * x.payout, 0)
      const l = p.layers[0]!
      if (l.start > k || l.start > t) continue
      const f = fracAt(straight ? l.award : l.tranche, t, k)
      attributed += paid + out * liabilityFv(m, k) * f
      if (vested) vestedFloor += paid + out * liabilityFv(m, k)
      continue
    }
    let qVest: number | undefined
    for (const l of p.layers) {
      if (l.start > k || l.start > t) continue
      if (l.endedAt !== undefined && l.endedAt <= k && l.endedAt <= t) continue
      if (l.condition === 'vest' && qVest === undefined) qVest = costUnits(m, p, k, estimate, 'vest')
      const amount = (l.fixedUnits ?? (l.condition === 'vest' ? qVest! : q)) * l.fv
      const f = fracAt(straight ? l.award : l.tranche, t, k)
      attributed += amount * f
      if (vested) vestedFloor += amount * (l.fixedUnits !== undefined ? 1 : fracAt(l.tranche, t, k))
    }
  }
  return straight ? Math.max(attributed, vestedFloor) : attributed
}

// ---------------------------------------------------------------------------
// Build: fair values, pieces, events
// ---------------------------------------------------------------------------

interface GrantValuation {
  grantId: string
  type: AwardType
  classification: 'equity' | 'liability'
  method: 'stated' | 'black-scholes' | 'share-price' | 'share-price-less-purchase-price'
  fairValuePerUnit: number[]
  expectedTermYears: (number | null)[]
  volatility: number | null
  riskFreeRate: number | null
  dividendYield: number | null
  grantDateFairValue: number
}

/** `splitFactor` > 1 (or < 1) when the grant was restated for later splits: valuation inputs
 * stay in grant-date terms (the exercise and purchase prices are scaled back) and each modeled
 * value is divided by the factor without re-rounding, so total cost is unchanged. */
function valueGrant(g: StockCompGrant, framework: Framework, splitFactor = 1): { fv: number[]; term: (number | null)[]; vol: number | null; method: GrantValuation['method'] } {
  const n = g.tranches.length
  const stated = g.tranches.map((t) => t.fairValuePerUnit ?? g.fairValuePerUnit)
  for (const v of stated) if (v !== undefined && !(v >= 0)) throw new RangeError(`${g.id}: fairValuePerUnit must be >= 0`)
  if (stated.every((v) => v !== undefined)) {
    return { fv: stated as number[], term: Array(n).fill(null), vol: null, method: 'stated' }
  }
  const v = g.valuation
  if (!v) throw new RangeError(`${g.id}: supply fairValuePerUnit or valuation inputs`)
  if (!(v.sharePrice >= 0)) throw new RangeError(`${g.id}: valuation.sharePrice must be >= 0`)
  const f = splitFactor
  if (g.type === 'rsu') return { fv: stated.map((s) => s ?? v.sharePrice / f), term: Array(n).fill(null), vol: null, method: 'share-price' }
  if (g.type === 'rsa') {
    const fv = Math.max(0, v.sharePrice - (g.purchasePrice ?? 0) * f) / f
    return { fv: stated.map((s) => s ?? fv), term: Array(n).fill(null), vol: null, method: 'share-price-less-purchase-price' }
  }
  let vol = v.volatility
  if (vol === undefined) {
    if (!v.peerVolatilities?.length) throw new RangeError(`${g.id}: supply valuation.volatility or peerVolatilities`)
    vol = v.peerVolatilities.reduce((s, x) => s + x, 0) / v.peerVolatilities.length
  }
  if (v.riskFreeRate === undefined) throw new RangeError(`${g.id}: valuation.riskFreeRate is required for an option model`)
  const contractual =
    v.contractualTermYears ?? (g.expirationDate ? yearsBetween(g.grantDate, g.expirationDate) : undefined)
  const start = g.serviceStart ?? g.grantDate
  const vestYears = g.tranches.map((t) => yearsBetween(start, t.vestDate))
  const et = v.expectedTerm
  if (!et) throw new RangeError(`${g.id}: valuation.expectedTerm is required for an option model`)
  if ('method' in et && et.method === 'practical-expedient' && framework === 'ifrs')
    throw new RangeError(`${g.id}: the ASC 718-10-30-20A practical expedient is a US GAAP election`)
  const perTranche = v.perTranche || framework === 'ifrs'
  const termFor = (i: number | null): number => {
    if ('years' in et) return et.years
    if (contractual === undefined) throw new RangeError(`${g.id}: expectedTerm method needs expirationDate or contractualTermYears`)
    if (i !== null) return (vestYears[i]! + contractual) / 2
    if (et.method === 'simplified')
      return simplifiedExpectedTerm(g.tranches.map((t, j) => ({ vestingYears: vestYears[j]!, quantity: t.quantity })), contractual)
    return (Math.max(...vestYears) + contractual) / 2
  }
  const terms = g.tranches.map((_, i) => termFor(perTranche ? i : null))
  const strike = (g.exercisePrice ?? 0) * f
  const fv = terms.map((T, i) => {
    const s = stated[i]
    if (s !== undefined) return s
    const value = roundPrice(blackScholesCall(v.sharePrice, strike, { volatility: vol!, termYears: T, riskFreeRate: v.riskFreeRate!, dividendYield: v.dividendYield ?? 0 }))
    return f === 1 ? value : value / f
  })
  return { fv, term: terms, vol, method: 'black-scholes' }
}

function trancheSegments(start: number, end: number): Segment[] {
  return [{ from: start, fromFrac: 0, end }]
}

function buildGrant(
  g: StockCompGrant,
  framework: Framework,
  splitFactor = 1,
  modifiedConditions: ReadonlySet<string> = new Set(),
): { model: GrantModel; valuation: GrantValuation } {
  const label = `grant ${g.id}`
  if (!Number.isInteger(g.quantity) || g.quantity <= 0) throw new RangeError(`${label}: quantity must be a positive integer`)
  const grantDay = day(g.grantDate, `${label}.grantDate`)
  const serviceStart = day(g.serviceStart ?? g.grantDate, `${label}.serviceStart`)
  if (g.tranches.length === 0) throw new RangeError(`${label}: at least one tranche`)
  if (g.tranches.reduce((s, t) => s + t.quantity, 0) !== g.quantity) throw new RangeError(`${label}: tranche quantities must sum to quantity`)
  for (const t of g.tranches) {
    if (!Number.isInteger(t.quantity) || t.quantity <= 0) throw new RangeError(`${label}: tranche quantity must be a positive integer`)
    // A vestDate equal to serviceStart is an award vested at grant: no service, cost at once.
    if (day(t.vestDate, `${label}.vestDate`) < serviceStart) throw new RangeError(`${label}: vestDate must be on or after serviceStart`)
  }
  if ((g.type === 'option' || g.type === 'sar') && !(g.exercisePrice !== undefined && g.exercisePrice >= 0))
    throw new RangeError(`${label}: exercisePrice is required for options and SARs`)
  if (g.settlement === 'cash' && g.type !== 'sar') throw new RangeError(`${label}: only SARs take settlement 'cash'`)
  const liability = g.type === 'sar' && g.settlement === 'cash'
  for (const e of g.forfeitureEstimates ?? []) {
    day(e.asOf, `${label}.forfeitureEstimates.asOf`)
    const given = [e.annualRate, e.expectedToVest, e.expectedToVestByTranche].filter((x) => x !== undefined).length
    if (given !== 1) throw new RangeError(`${label}: each forfeiture estimate gives exactly one of annualRate, expectedToVest, expectedToVestByTranche`)
    if (e.annualRate !== undefined && !(e.annualRate >= 0 && e.annualRate < 1)) throw new RangeError(`${label}: annualRate must be in [0, 1)`)
    if (e.expectedToVest !== undefined && !(e.expectedToVest >= 0 && e.expectedToVest <= g.quantity))
      throw new RangeError(`${label}: expectedToVest must be in [0, quantity]`)
    if (e.expectedToVestByTranche) {
      if (e.expectedToVestByTranche.length !== g.tranches.length) throw new RangeError(`${label}: expectedToVestByTranche needs one entry per tranche`)
      e.expectedToVestByTranche.forEach((x, i) => {
        if (!(x >= 0 && x <= g.tranches[i]!.quantity)) throw new RangeError(`${label}: expectedToVestByTranche[${i}] must be in [0, the tranche quantity]`)
      })
    }
  }
  for (const a of g.performance ?? []) {
    day(a.asOf, `${label}.performance.asOf`)
    const denom =
      g.tranches.filter((t) => t.conditionId === a.conditionId).reduce((s, t) => s + t.quantity, 0)
    const modified = denom === 0 && a.conditionId !== undefined && modifiedConditions.has(a.conditionId)
    if (denom === 0 && !modified)
      throw new RangeError(`${label}: performance conditionId ${a.conditionId} matches no tranche or modified condition`)
    // A modified condition's quantity is in units of the original condition it replaces, at
    // most the grant.
    const bound = modified ? g.quantity : denom
    if (a.quantity !== undefined && !(a.quantity >= 0 && a.quantity <= bound))
      throw new RangeError(`${label}: performance quantity must be in [0, ${bound}]`)
  }
  for (const r of g.remeasurements ?? []) {
    day(r.date, `${label}.remeasurements.date`)
    if (!(r.fairValuePerUnit >= 0)) throw new RangeError(`${label}: remeasured fairValuePerUnit must be >= 0`)
  }
  if (g.remeasurements?.length && !liability) throw new RangeError(`${label}: remeasurements apply only to cash-settled SARs`)
  const val = valueGrant(g, framework, splitFactor)
  const vestDays = g.tranches.map((t) => day(t.vestDate, 'vestDate'))
  const awardEnd = Math.max(...vestDays)
  const pieces: Piece[] = g.tranches.map((t, i) => ({
    origin: i,
    originQuantity: t.quantity,
    grantedHistory: [{ from: -Infinity, granted: t.quantity }],
    activeFrom: -Infinity,
    conditionId: t.conditionId,
    vestHistory: [{ from: -Infinity, vestDay: vestDays[i]! }],
    forfeits: [],
    exercises: [],
    expiries: [],
    cancelledVested: [],
    vestConditions: [],
    early: [],
    layers: [
      {
        kind: 'original',
        fv: val.fv[i]!,
        start: serviceStart,
        tranche: trancheSegments(serviceStart, vestDays[i]!),
        award: trancheSegments(serviceStart, awardEnd),
      },
    ],
  }))
  const model: GrantModel = {
    g,
    liability,
    serviceStart,
    grantDay,
    awardEnd,
    fvByTranche: val.fv,
    termByTranche: val.term,
    volatility: val.vol,
    pieces,
    priceHistory: [{ from: -Infinity, price: g.exercisePrice ?? 0 }],
    expiryHistory: [{ from: -Infinity, day: g.expirationDate ? day(g.expirationDate, `${label}.expirationDate`) : Infinity }],
    mods: [],
    grantedDay: grantDay,
    lotSeq: 0,
    cohort: pieces,
    splitFactor: () => 1,
  }
  const grantDateFairValue = round2(g.tranches.reduce((s, t, i) => s + t.quantity * val.fv[i]!, 0))
  return {
    model,
    valuation: {
      grantId: g.id,
      type: g.type,
      classification: liability ? 'liability' : 'equity',
      method: val.method,
      fairValuePerUnit: val.fv,
      expectedTermYears: val.term.map((x) => (x === null ? null : Math.round(x * 10_000) / 10_000)),
      volatility: val.vol,
      riskFreeRate: val.method === 'black-scholes' ? (g.valuation?.riskFreeRate ?? null) : null,
      dividendYield: val.method === 'black-scholes' ? (g.valuation?.dividendYield ?? 0) : null,
      grantDateFairValue,
    },
  }
}

/** Split `units` off piece p into a new piece sharing its history (proportional forfeits). */
/** Split `units` off piece p on day d. Both pieces keep p's history before d, so earlier
 * periods are unchanged: the new piece exists from d, and p's quantity drops from d. */
function splitPiece(m: GrantModel, p: Piece, units: number, d: number): Piece {
  if (units >= baseUnits(p, d)) return p
  const current = grantedAt(p, d)
  const np: Piece = {
    ...p,
    grantedHistory: [{ from: d, granted: units }],
    activeFrom: d,
    forfeits: [],
    exercises: [],
    expiries: [],
    cancelledVested: [],
    vestConditions: [...p.vestConditions],
    early: [],
    vestHistory: [...p.vestHistory],
    layers: p.layers.map((l) => ({ ...l, tranche: [...l.tranche], award: [...l.award] })),
  }
  // Early-exercised units stay with p as far as its surviving units allow; the rest move.
  const move = Math.max(0, earlyUnits(p, d) - (baseUnits(p, d) - units))
  p.grantedHistory.push({ from: d, granted: current - units })
  moveEarly(m, p, np, move, d)
  m.pieces.push(np)
  return np
}

/** Move `units` early-exercised shares from one piece to another on day d. */
function moveEarly(m: GrantModel, from: Piece, to: Piece, units: number, d: number, exercised?: number): void {
  for (const x of takeEarly(from, units, d, 'transfer', exercised)) to.early.push({ ...x, units: -x.units, lot: m.lotSeq++, kind: 'arrival' })
}

/** Reduce p's early-exercise lots by `units` on day d, oldest lot first; returns the
 * (negative) entries pushed. */
function takeEarly(p: Piece, units: number, d: number, kind: 'repurchase' | 'transfer', exercised?: number): EarlyEntry[] {
  const out: EarlyEntry[] = []
  let left = units
  // Oldest exercise first: a lot moved between pieces keeps its exercise date.
  const exercisedOn = new Map(p.early.map((x) => [x.lot, x.exercised]))
  const lots = [...new Set(p.early.filter((x) => exercised === undefined || x.exercised === exercised).map((x) => x.lot))].sort(
    (a, b) => exercisedOn.get(a)! - exercisedOn.get(b)! || a - b,
  )
  for (const lot of lots) {
    if (left <= 0) break
    const entries = p.early.filter((x) => x.lot === lot && x.day <= d)
    const remaining = entries.reduce((s, x) => s + x.units, 0)
    const take = Math.min(left, remaining)
    if (take <= 0) continue
    const first = entries[0]!
    const entry: EarlyEntry = { day: d, units: -take, price: first.price, sharePrice: first.sharePrice, lot, kind, exercised: first.exercised }
    p.early.push(entry)
    out.push(entry)
    left -= take
  }
  return out
}

/** The piece's units finish attribution on day `at` (cancellation or acceleration). */
function rebaseAll(l: Layer, at: number): void {
  l.tranche.push({ from: at, fromFrac: fracAt(l.tranche, at - 1, at - 1), end: at })
  l.award.push({ from: at, fromFrac: fracAt(l.award, at - 1, at - 1), end: at })
}

/** The performance outcome is fixed on the vest date (an assessment dated that day counts),
 * or on the cancellation date for cancelled units: later assessments do not change units
 * that have already vested, been forfeited or been cancelled. */
function outcomeFactor(m: GrantModel, p: Piece, k: number, mode: Mode = 'cost'): number {
  const fixedOn = p.closed && p.closed.day <= k ? p.closed.day : vestDayAt(p, k)
  return performanceFactor(m, p, Math.min(k, fixedOn), mode)
}
/** Units that vested: the outcome at the vest date in whole units. Pieces of one condition
 * are taken in vesting order and each gets the rounded cumulative outcome less the rounded
 * cumulative before it, so the total equals the rounded outcome and an earlier piece's
 * allocation never changes when a later one vests. */
function vestedUnits(m: GrantModel, p: Piece, k: number): number {
  return wholeOutcome(m, p, k, isVested, 'vest')
}
/** The whole-unit outcome of pieces that are `done` by day k (vested for the share tables,
 * service-complete for cost), so expense and the vested counts use the same units. */
function wholeOutcome(m: GrantModel, p: Piece, k: number, done: (x: Piece, k: number) => boolean, mode: Mode = 'cost'): number {
  if (!done(p, k)) return 0
  if (p.closed && p.closed.day <= k) return 0
  const group = m.cohort
    .map((x, i) => ({ x, i }))
    .filter(({ x }) => x.conditionId === p.conditionId && done(x, k) && !(x.closed && x.closed.day <= k))
    .sort((a, b) => vestDayAt(a.x, k) - vestDayAt(b.x, k) || a.i - b.i)
  let before = 0
  let cumulative = 0
  for (const { x } of group) {
    cumulative += baseUnits(x, k) * outcomeFactor(m, x, k, mode)
    // Whole units on the vest date; a later whole-ratio split restates them without rounding again.
    const f = m.splitFactor(vestDayAt(x, k))
    const step = Number.isInteger(f) ? f : 1
    // Never below what earlier tranches already took in coarser (pre-split) units.
    const after = Math.max(before, Math.round(cumulative / step + 1e-9) * step)
    if (x === p) return after - before
    before = after
  }
  return 0
}
function outstandingVested(m: GrantModel, p: Piece, k: number): number {
  const v = vestedUnits(m, p, k)
  if (v === 0) return 0
  return v - earlyAtVest(m, p, k) - sumUnits(p.exercises, k) - sumUnits(p.expiries, k) - sumUnits(p.cancelledVested, k)
}
function earlyUnits(p: Piece, k: number, exercised?: number): number {
  return p.early.reduce((s, x) => (x.day <= k && (exercised === undefined || x.exercised === exercised) ? s + x.units : s), 0)
}
/** Exercise prices received for the piece's early-exercised shares held at the end of day k. */
function earlyValue(p: Piece, k: number): number {
  return p.early.reduce((s, x) => (x.day <= k ? s + x.units * x.price : s), 0)
}
interface EarlyLot {
  lot: number
  exercised: number
  units: number
  price: number
  sharePrice?: number | undefined
}
/** The piece's early-exercise lots held at day k. At vesting, shares a performance shortfall
 * leaves unvested are repurchased from every lot in proportion. */
function earlyLots(m: GrantModel, p: Piece, k: number): EarlyLot[] {
  const vested = isVested(p, k) && !(p.closed && p.closed.day <= k)
  const at = vested ? vestDayAt(p, k) : k
  const held = earlyUnits(p, at)
  const keep = vested && held > 0 ? earlyAtVest(m, p, k) / held : 1
  const byLot = new Map<number, EarlyLot>()
  for (const x of p.early) {
    if (x.day > at) continue
    const l = byLot.get(x.lot) ?? { lot: x.lot, exercised: x.exercised, units: 0, price: x.price, sharePrice: x.sharePrice }
    l.units += x.units * keep
    byLot.set(x.lot, l)
  }
  return [...byLot.values()].filter((l) => l.units > 1e-9)
}
/** Early-exercised units still unvested (and not repurchased) at the end of day k. */
function earlyUnvested(_m: GrantModel, p: Piece, k: number): number {
  if (isVested(p, k)) return 0
  return earlyUnits(p, k)
}
/** Early-exercised units that vested by day k: they count as exercised from their vest date. */
function earlyAtVest(m: GrantModel, p: Piece, k: number): number {
  if (!isVested(p, k) || (p.closed && p.closed.day <= k)) return 0
  const e = earlyUnits(p, vestDayAt(p, k))
  return e > 0 ? Math.min(e, vestedUnits(m, p, k)) : 0
}
function outstandingUnvested(_m: GrantModel, p: Piece, k: number): number {
  if (isVested(p, k)) return 0
  return baseUnits(p, k)
}
/** Units a performance condition left unearned at the vest date. */
function performanceShortfall(m: GrantModel, p: Piece, k: number): number {
  if (!isVested(p, k) || (p.closed && p.closed.day <= k)) return 0
  return baseUnits(p, k) - vestedUnits(m, p, k)
}

/** Largest-remainder integer split of `total` across weights. */
function splitInteger(total: number, weights: readonly number[]): number[] {
  const sum = weights.reduce((s, w) => s + w, 0)
  if (sum <= 0) return weights.map(() => 0)
  const raw = weights.map((w) => (total * w) / sum)
  const out = raw.map((x) => Math.floor(x + 1e-9))
  let rest = total - out.reduce((s, x) => s + x, 0)
  const order = raw.map((x, i) => [x - out[i]!, i] as const).sort((a, b) => b[0] - a[0] || a[1] - b[1])
  for (const [, i] of order) {
    if (rest <= 0) break
    out[i] = out[i]! + 1
    rest -= 1
  }
  return out
}

/** splitInteger for an event on day d: whole units in force that day, restated for later
 * splits, so a split does not move units between tranches. */
function splitOn(m: GrantModel, d: number, total: number, weights: readonly number[]): number[] {
  const f = m.splitFactor(d)
  if (f === 1) return splitInteger(total, weights)
  const parts = splitInteger(Math.round(total / f), weights.map((w) => w / f)).map((x) => x * f)
  const whole = parts.map(Math.round)
  return parts.every((x, i) => Math.abs(x - whole[i]!) < 1e-6 && whole[i]! <= weights[i]!) ? whole : splitInteger(total, weights)
}

function modificationFairValue(v: ModificationValuation): number {
  return roundPrice(blackScholesCall(v.sharePrice, v.exercisePrice, { volatility: v.volatility, termYears: v.expectedTermYears, riskFreeRate: v.riskFreeRate, dividendYield: v.dividendYield ?? 0 }))
}

function fairValuesForMod(m: GrantModel, e: Extract<StockCompEvent, { type: 'modify' }>): { before: number; after: number } {
  const before = e.fairValueBefore ?? (e.valuationBefore ? modificationFairValue(e.valuationBefore) : undefined)
  const after = e.fairValueAfter ?? (e.valuationAfter ? modificationFairValue(e.valuationAfter) : undefined)
  if (before === undefined || after === undefined) {
    if ((e.kind === 'accelerate' || e.kind === 'change-vesting') && before === undefined && after === undefined) return { before: 0, after: 0 }
    throw new RangeError(`grant ${m.g.id}: modification on ${e.date} needs fair values (or valuation inputs) before and after`)
  }
  if (!(before >= 0) || !(after >= 0)) throw new RangeError(`grant ${m.g.id}: modification fair values must be >= 0`)
  return { before, after }
}

/** An option or SAR is outstanding through its expiration (or a termination's exercise
 * deadline). The next day its vested units expire and its unvested units are forfeited, whether
 * or not the ledger records it, so cost, taxes, EPS and every table see one set of outstanding
 * units. Early-exercised shares are shares already issued and stay until they vest. */
function lapse(m: GrantModel, by: number, framework: Framework): void {
  if (m.lapsed !== undefined || (m.g.type !== 'option' && m.g.type !== 'sar')) return
  const last = latestAt(m.expiryHistory, by).day
  if (!Number.isFinite(last) || last >= by) return
  const d = Math.max(last + 1, m.grantDay)
  const at = { grantId: m.g.id, date: iso(d) }
  const unvested = m.pieces.reduce((s, p) => s + outstandingUnvested(m, p, last) - earlyUnvested(m, p, last), 0)
  const vested = m.pieces.reduce((s, p) => s + outstandingVested(m, p, last), 0)
  if (unvested > 0) applyEvent(m, { type: 'forfeit', ...at, quantity: unvested }, framework, last)
  if (vested > 0) applyEvent(m, { type: 'expire', ...at, quantity: vested }, framework, last)
  m.lapsed = { day: d, unvested, total: unvested + vested }
}
/** A record of units that have already lapsed: any expiry, the lapse-day forfeiture of the
 * unvested units, or a forfeiture or cancellation no surviving early-exercised share explains. */
function recordsLapse(m: GrantModel, e: StockCompEvent, d: number): boolean {
  const lapsed = m.lapsed!
  if (e.type === 'expire') return (e.quantity ?? 0) <= lapsed.total
  if (e.type !== 'cancel' && !(e.type === 'forfeit' && !e.earlyExercised)) return false
  if (e.quantity === undefined || e.quantity > lapsed.total) return false
  if (d === lapsed.day && e.type === 'forfeit' && e.quantity === lapsed.unvested) return true
  return e.quantity > m.pieces.reduce((s, p) => s + earlyUnvested(m, p, d), 0)
}

function applyEvent(m: GrantModel, e: StockCompEvent, framework: Framework, eligibilityDay?: number): void {
  const d = day(e.date, `event ${e.type} ${e.grantId}.date`)
  const label = `event ${e.type} on ${e.date} for grant ${m.g.id}`
  // Automatic lapse records removals the next day, using eligibility at expiration.
  const eligible = eligibilityDay ?? d
  if (d < m.grantDay) throw new RangeError(`${label}: dated before the grant`)
  const live = () => m.pieces.filter((p) => !(p.closed && p.closed.day <= d))
  // The exercise price in force now, after the events already applied today.
  const strikeNow = m.g.type === 'rsu' || m.g.type === 'rsa' ? 0 : latestAt(m.priceHistory, d).price
  if (e.type === 'forfeit') {
    const unvested = live().filter((p) => outstandingUnvested(m, p, eligible) > 0)
    if (e.earlyExercisedOn !== undefined && !e.earlyExercised) throw new RangeError(`${label}: earlyExercisedOn needs earlyExercised`)
    const lotDay = e.earlyExercisedOn === undefined ? undefined : day(e.earlyExercisedOn, `${label}.earlyExercisedOn`)
    const held = (p: Piece) => (lotDay === undefined ? earlyUnvested(m, p, eligible) : isVested(p, eligible) ? 0 : earlyUnits(p, eligible, lotDay))
    const available = unvested.reduce((s, p) => s + (e.earlyExercised ? held(p) : outstandingUnvested(m, p, eligible)), 0)
    const qty = e.quantity ?? available
    if (!Number.isInteger(qty) || qty < 0 || qty > available)
      throw new RangeError(`${label}: forfeit quantity must be an integer up to the ${available} unvested ${e.earlyExercised ? 'early-exercised shares' : 'units'}`)
    // Units not early-exercised are forfeited first, across every tranche; early-exercised
    // shares only then, as repurchases.
    const allocate = (total: number, cap: (p: Piece) => number): number[] => {
      if (e.allocation === 'latest-first') {
        let left = total
        const out = unvested.map(() => 0)
        const order = unvested.map((p, i) => i).sort((a, b) => vestDayAt(unvested[b]!, d) - vestDayAt(unvested[a]!, d))
        for (const i of order) {
          const take = Math.min(left, cap(unvested[i]!))
          out[i] = take
          left -= take
        }
        return out
      }
      return splitOn(m, d, total, unvested.map(cap))
    }
    const earlyCap = (p: Piece) => (e.earlyExercised ? held(p) : earlyUnvested(m, p, eligible))
    const plainCap = (p: Piece) => outstandingUnvested(m, p, eligible) - earlyUnvested(m, p, eligible)
    const plainTotal = e.earlyExercised ? 0 : unvested.reduce((s, p) => s + plainCap(p), 0)
    const plainParts = allocate(Math.min(qty, plainTotal), plainCap)
    const tentative = allocate(qty - Math.min(qty, plainTotal), earlyCap)
    // A repricing can divide one tranche into pieces: within a tranche the oldest lots go first.
    const earlyParts = [...tentative]
    const oldest = (p: Piece) => Math.min(...p.early.filter((x) => x.day <= d).map((x) => x.exercised))
    const tranche = (p: Piece) => `${p.origin}:${vestDayAt(p, d)}`
    for (const key of new Set(unvested.map(tranche))) {
      const at = unvested.flatMap((p, i) => (tranche(p) === key && earlyCap(p) > 0 ? [i] : [])).sort((x, y) => oldest(unvested[x]!) - oldest(unvested[y]!))
      let left = at.reduce((n, i) => n + tentative[i]!, 0)
      for (const i of at) {
        earlyParts[i] = Math.min(left, earlyCap(unvested[i]!))
        left -= earlyParts[i]!
      }
    }
    unvested.forEach((p, i) => {
      const take = plainParts[i]! + earlyParts[i]!
      if (take === 0) return
      if (p.vestingChanged && p.vestHistory[0]!.vestDay <= eligible) {
        // Method 2: the units would have vested under the original schedule, so their
        // grant-date cost stays recognized and only the incremental cost reverses.
        const target = splitPiece(m, p, take, d)
        // The closed piece carries exactly the early-exercised shares this forfeiture takes
        // (of the named lot, when there is one).
        if (lotDay !== undefined) {
          moveEarly(m, target, p, earlyUnits(target, d), d)
          moveEarly(m, p, target, earlyParts[i]!, d, lotDay)
        } else {
          const short = earlyParts[i]! - earlyUnits(target, d)
          if (short > 0) moveEarly(m, p, target, short, d)
          else if (short < 0) moveEarly(m, target, p, -short, d)
        }
        target.closed = { day: d, kind: 'forfeit', price: ((take - earlyUnits(target, d)) * strikeNow + earlyValue(target, d)) / take }
        takeEarly(target, earlyUnits(target, d), d, 'repurchase')
        for (const l of target.layers) {
          if (l.kind === 'original') rebaseAll(l, d)
          else if (l.endedAt === undefined) l.endedAt = d
        }
        return
      }
      const removed = takeEarly(p, earlyParts[i]!, d, 'repurchase', lotDay)
      const paid = -removed.reduce((sum, x) => sum + x.units * x.price, 0)
      p.forfeits.push({ day: d, units: take, price: (plainParts[i]! * strikeNow + paid) / take })
    })
    if (e.exerciseDeadline !== undefined) {
      const deadline = day(e.exerciseDeadline, `${label}.exerciseDeadline`)
      if (deadline < d) throw new RangeError(`${label}: exerciseDeadline precedes the termination`)
      m.expiryHistory.push({ from: d, day: deadline })
    }
    return
  }
  if (e.type === 'exercise') {
    const vested = live()
      .filter((p) => outstandingVested(m, p, d) > 0)
      .sort((a, b) => vestDayAt(a, d) - vestDayAt(b, d) || a.origin - b.origin)
    const available = vested.reduce((s, p) => s + outstandingVested(m, p, d), 0)
    if (!Number.isInteger(e.quantity) || e.quantity <= 0 || e.quantity > available)
      throw new RangeError(`${label}: exercise quantity must be a positive integer up to the ${available} vested outstanding units`)
    if (m.liability && e.sharePrice === undefined) throw new RangeError(`${label}: a cash-settled SAR exercise needs sharePrice`)
    if (d > latestAt(m.expiryHistory, d).day) throw new RangeError(`${label}: exercised after expiration`)
    const strike = m.g.type === 'rsu' || m.g.type === 'rsa' ? 0 : latestAt(m.priceHistory, d).price
    const payout = e.sharePrice === undefined ? 0 : Math.max(0, e.sharePrice - strike)
    let left = e.quantity
    for (const p of vested) {
      const take = Math.min(left, outstandingVested(m, p, d))
      if (take > 0) p.exercises.push({ day: d, units: take, payout, sharePrice: e.sharePrice, price: strike, value: unitValue(p, d) })
      left -= take
      if (left === 0) break
    }
    return
  }
  if (e.type === 'early-exercise') {
    if (m.g.type !== 'option') throw new RangeError(`${label}: early exercise applies to options`)
    if (framework === 'ifrs') throw new RangeError(`${label}: the early-exercise treatment is US GAAP (ASC 718-10-55-31); IFRS 2 is not modeled`)
    if (d > latestAt(m.expiryHistory, d).day) throw new RangeError(`${label}: exercised after expiration`)
    const open = (p: Piece) => outstandingUnvested(m, p, d) - earlyUnvested(m, p, d)
    const unvested = live()
      .filter((p) => open(p) > 0)
      .sort((a, b) => vestDayAt(a, d) - vestDayAt(b, d) || a.origin - b.origin)
    const available = unvested.reduce((s, p) => s + open(p), 0)
    if (!Number.isInteger(e.quantity) || e.quantity <= 0 || e.quantity > available)
      throw new RangeError(`${label}: early-exercise quantity must be a positive integer up to the ${available} unvested units not already exercised`)
    let left = e.quantity
    for (const p of unvested) {
      const take = Math.min(left, open(p))
      if (take > 0) p.early.push({ day: d, units: take, price: strikeNow, sharePrice: e.sharePrice, lot: m.lotSeq++, kind: 'lot', exercised: d })
      left -= take
      if (left === 0) break
    }
    return
  }
  if (e.type === 'expire') {
    const vested = live().filter((p) => outstandingVested(m, p, eligible) > 0)
    const available = vested.reduce((s, p) => s + outstandingVested(m, p, eligible), 0)
    const qty = e.quantity ?? available
    if (!Number.isInteger(qty) || qty < 0 || qty > available)
      throw new RangeError(`${label}: expire quantity must be an integer up to the ${available} vested outstanding units`)
    const parts = splitOn(m, d, qty, vested.map((p) => outstandingVested(m, p, eligible)))
    vested.forEach((p, i) => parts[i]! > 0 && p.expiries.push({ day: d, units: parts[i]!, price: strikeNow, value: unitValue(p, d) }))
    return
  }
  if ((e.type === 'cancel' || e.type === 'modify') && m.liability)
    throw new RangeError(`${label}: cash-settled SARs are remeasured each period; record a remeasurement instead of a ${e.type}`)
  if (e.type === 'cancel') {
    const pieces = live()
    const unvestedTotal = pieces.reduce((s, p) => s + outstandingUnvested(m, p, d), 0)
    const vestedTotal = pieces.reduce((s, p) => s + outstandingVested(m, p, d), 0)
    const qty = e.quantity ?? unvestedTotal + vestedTotal
    if (!Number.isInteger(qty) || qty <= 0 || qty > unvestedTotal + vestedTotal)
      throw new RangeError(`${label}: cancel quantity must be a positive integer up to the ${unvestedTotal + vestedTotal} outstanding units`)
    // Unvested units first: their unrecognized cost is recognized now (ASC 718-20-35-9).
    let left = qty
    const unvested = pieces.filter((p) => outstandingUnvested(m, p, d) > 0).sort((a, b) => vestDayAt(b, d) - vestDayAt(a, d))
    for (const p of unvested) {
      if (left === 0) break
      const take = Math.min(left, outstandingUnvested(m, p, d))
      const target = splitPiece(m, p, take, d)
      target.closed = { day: d, kind: 'cancel', price: ((take - earlyUnits(target, d)) * strikeNow + earlyValue(target, d)) / take }
      takeEarly(target, earlyUnits(target, d), d, 'repurchase')
      for (const l of target.layers) rebaseAll(l, d)
      left -= take
    }
    const vested = pieces.filter((p) => outstandingVested(m, p, d) > 0)
    const parts = splitOn(m, d, left, vested.map((p) => outstandingVested(m, p, d)))
    vested.forEach((p, i) => parts[i]! > 0 && p.cancelledVested.push({ day: d, units: parts[i]!, price: strikeNow, value: unitValue(p, d) }))
    return
  }
  // modify
  const probability = e.probability ?? 'probable-to-probable'
  const originalImprobable = probability === 'improbable-to-probable' || probability === 'improbable-to-improbable'
  if (originalImprobable && framework === 'ifrs')
    throw new RangeError(`${label}: IFRS 2 measures a modification of an award not expected to vest differently (grant-date value plus incremental value, by ultimate outcome); not modeled`)
  if (originalImprobable && e.fairValueAfter === undefined && e.valuationAfter === undefined)
    throw new RangeError(`${label}: a Type ${probability === 'improbable-to-probable' ? 'III' : 'IV'} modification needs the modified award's fair value (ASC 718-20-55-116, 55-118)`)
  const { before, after } = fairValuesForMod(m, e)
  const modificationType = MOD_TYPE[probability]
  // Type III and IV replace the original award: its grant-date cost is dropped and the modified
  // award's modification-date fair value accrues while the modified condition is probable.
  const replace = originalImprobable
  const incremental = replace ? after : Math.max(0, after - before)
  if (e.newExercisePrice !== undefined) {
    if (!(e.newExercisePrice >= 0)) throw new RangeError(`${label}: newExercisePrice must be >= 0`)
    m.priceHistory.push({ from: d, price: e.newExercisePrice })
  }
  if (e.newExpirationDate !== undefined) m.expiryHistory.push({ from: d, day: day(e.newExpirationDate, `${label}.newExpirationDate`) })
  if (e.newTranches !== undefined && e.kind !== 'change-vesting') throw new RangeError(`${label}: newTranches apply only to kind 'change-vesting'`)
  // A modified condition reaches the units the modification covers that have not vested,
  // before any vest date moves (an acceleration covers only the units it accelerates).
  const condition = (p: Piece) => {
    if (e.modifiedConditionId === undefined || isVested(p, d)) return
    p.vestConditions.push({ from: d, conditionId: e.modifiedConditionId })
    // The earliest replacement stands: later ones do not revive the original condition.
    if (originalImprobable) p.conditionReplacedAt = Math.min(p.conditionReplacedAt ?? d, d)
  }
  if (e.kind !== 'accelerate') for (const p of live()) condition(p)
  // An acceleration modifies only the units it accelerates; other modifications reach every
  // outstanding unit.
  let targets: Piece[] | null = null
  if (e.kind === 'accelerate') {
    targets = []
    const unvested = live().filter((p) => outstandingUnvested(m, p, d) > 0).sort((a, b) => vestDayAt(b, d) - vestDayAt(a, d))
    const total = unvested.reduce((s, p) => s + outstandingUnvested(m, p, d), 0)
    const qty = e.quantity ?? total
    if (!Number.isInteger(qty) || qty < 0 || qty > total) throw new RangeError(`${label}: accelerate quantity must be an integer up to the ${total} unvested units`)
    let left = qty
    for (const p of unvested) {
      if (left === 0) break
      const take = Math.min(left, outstandingUnvested(m, p, d))
      const target = splitPiece(m, p, take, d)
      condition(target)
      target.vestHistory.push({ from: d, vestDay: d })
      for (const l of target.layers) rebaseAll(l, d)
      targets.push(target)
      left -= take
    }
  }
  // Pieces this modification vests today: their early-exercised shares are part of it.
  const vestedNowHere = new Set<Piece>(targets ?? [])
  if (e.kind === 'change-vesting') for (const p of changeVesting(m, e, d, label, !replace)) vestedNowHere.add(p)
  // A new price or term reaches options, not early-exercised shares already paid for.
  if ((e.kind === 'reprice' || e.kind === 'extend-term') && !replace)
    targets = live().flatMap((p) => {
      const early = earlyUnvested(m, p, d)
      if (early === 0) return [p]
      const options = outstandingUnvested(m, p, d) - early
      return options > 0 ? [splitPiece(m, p, options, d)] : []
    })
  let affected = 0
  let recorded = 0
  for (const p of targets ?? live()) {
    // Early-exercised shares vesting today (an acceleration) are modified with the award.
    const vestedUnits = outstandingVested(m, p, d) + (vestedNowHere.has(p) ? earlyAtVest(m, p, d) : 0)
    const unvestedUnits = outstandingUnvested(m, p, d)
    if (vestedUnits + unvestedUnits === 0) continue
    affected += vestedUnits + unvestedUnits
    const vd = vestDayAt(p, d)
    const vestedNow = isVested(p, d)
    // Units vested before this modification met their condition: only unvested units (and any
    // it vests) can be replaced; vested ones keep their cost and take any added value.
    const replaced = replace && (!vestedNow || vestedNowHere.has(p))
    const added = replaced ? after : Math.max(0, after - before)
    if (!(replaced && probability === 'improbable-to-improbable')) recorded += added * (vestedUnits + unvestedUnits)
    if (replaced) for (const l of p.layers) if (l.endedAt === undefined) l.endedAt = d
    if (added === 0) continue
    p.layers.push({
      kind: replaced ? 'replacement' : 'incremental',
      fv: added,
      start: d,
      fixedUnits: vestedNow ? vestedUnits : undefined,
      coversEarly: vestedNowHere.has(p) || undefined,
      // Types III and IV: the replacement follows the modified condition alone. Types I and II:
      // the incremental value is measured on the greater of the units qualifying under either
      // condition (55-114), which is the cost mode.
      condition: replaced && vestConditionAt(p, d) !== undefined ? 'vest' : undefined,
      tranche: [{ from: d, fromFrac: 0, end: vestedNow ? d : vd }],
      award: [{ from: d, fromFrac: 0, end: vestedNow ? d : Math.max(m.awardEnd, d) }],
    })
  }
  // Type IV: the modified award is not expected to vest at the modification date, so no cost
  // is expected then (55-118); its fair value is recognized if the condition becomes probable.
  const expectedPerUnit = probability === 'improbable-to-improbable' ? 0 : incremental
  m.mods.push({
    grantId: m.g.id,
    date: e.date,
    kind: e.kind,
    probability,
    modificationType,
    fairValueBefore: before,
    fairValueAfter: after,
    incrementalPerUnit: roundPrice(expectedPerUnit),
    unitsAffected: affected,
    incrementalCost: round2(recorded),
  })
}

const MOD_TYPE: Record<ModificationProbability, ModRecord['modificationType']> = {
  'probable-to-probable': 'I',
  'probable-to-improbable': 'II',
  'improbable-to-probable': 'III',
  'improbable-to-improbable': 'IV',
}

/** Move every unvested unit to the new schedule, earliest-vesting units first. With `rebase`
 * (Types I and II) each live cost layer spreads its unattributed fraction over the new
 * remaining service period (Resource Group Method 2); Types III and IV end the original layers
 * instead, and the replacement layer starts on the new schedule. */
function changeVesting(m: GrantModel, e: Extract<StockCompEvent, { type: 'modify' }>, d: number, label: string, rebase: boolean): Piece[] {
  const today: Piece[] = []
  const schedule = (e.newTranches ?? []).map((t) => ({ vestDay: day(t.vestDate, `${label}.newTranches.vestDate`), quantity: t.quantity }))
  if (schedule.length === 0) throw new RangeError(`${label}: 'change-vesting' needs newTranches`)
  for (const t of schedule) {
    if (!Number.isInteger(t.quantity) || t.quantity <= 0) throw new RangeError(`${label}: newTranches quantities must be positive integers`)
    if (t.vestDay < d) throw new RangeError(`${label}: a new vest date precedes the modification`)
  }
  schedule.sort((a, b) => a.vestDay - b.vestDay)
  const unvested = m.pieces
    .filter((p) => !(p.closed && p.closed.day <= d) && outstandingUnvested(m, p, d) > 0)
    .sort((a, b) => vestDayAt(a, d) - vestDayAt(b, d) || a.origin - b.origin)
  const total = unvested.reduce((s, p) => s + outstandingUnvested(m, p, d), 0)
  const wanted = schedule.reduce((s, t) => s + t.quantity, 0)
  if (wanted !== total) throw new RangeError(`${label}: newTranches must sum to the ${total} unvested units`)
  // The award's service now ends on the new schedule's last date (earlier or later).
  const newEnd = Math.max(d, ...schedule.map((t) => t.vestDay))
  let si = 0
  let leftInTranche = schedule[0]!.quantity
  for (const p of unvested) {
    let rest = outstandingUnvested(m, p, d)
    while (rest > 0) {
      const take = Math.min(rest, leftInTranche)
      // The last slice of the piece is the piece itself; earlier slices split off.
      const target = take === rest ? p : splitPiece(m, p, take, d)
      // Early-exercised shares hold the earliest positions: the earlier slice takes them first.
      if (target !== p) {
        const early = earlyUnits(p, d) + earlyUnits(target, d)
        const short = Math.min(take, early) - earlyUnits(target, d)
        if (short > 0) moveEarly(m, p, target, short, d)
      }
      const vestDay = schedule[si]!.vestDay
      target.vestHistory.push({ from: d, vestDay })
      if (vestDay === d) today.push(target)
      if (rebase) {
        target.vestingChanged = true
        for (const l of target.layers) {
          if (l.endedAt !== undefined || l.fixedUnits !== undefined) continue
          l.tranche.push({ from: d, fromFrac: fracAt(l.tranche, d - 1, d - 1), end: vestDay })
          l.award.push({ from: d, fromFrac: fracAt(l.award, d - 1, d - 1), end: newEnd })
        }
      }
      rest -= take
      leftInTranche -= take
      if (leftInTranche === 0 && si < schedule.length - 1) leftInTranche = schedule[++si]!.quantity
    }
  }
  m.awardEnd = newEnd
  return today
}

// ---------------------------------------------------------------------------
// Periods
// ---------------------------------------------------------------------------

export interface ExpensePeriod {
  label: string
  start: string
  end: string
  expense: number
  cumulative: number
}

function periodBounds(spec: StockCompReportSpec): { label: string; start: number; end: number }[] {
  const from = day(spec.from, 'report.from')
  const to = day(spec.to, 'report.to')
  if (to < from) throw new RangeError('report.to must be on or after report.from')
  const fy = spec.fiscalYearStartMonth ?? 1
  if (!Number.isInteger(fy) || fy < 1 || fy > 12) throw new RangeError('report.fiscalYearStartMonth must be 1-12')
  const step = spec.frequency === 'month' ? 1 : spec.frequency === 'quarter' ? 3 : 12
  const f = parseIso(spec.from, 'report.from')
  // First period boundary at or before `from`, aligned to the fiscal calendar.
  let y = f.getUTCFullYear()
  let mo = f.getUTCMonth() + 1
  const offset = (((mo - fy) % step) + step) % step
  mo -= offset
  while (mo < 1) {
    mo += 12
    y -= 1
  }
  const out: { label: string; start: number; end: number }[] = []
  let cursor = `${y}-${String(mo).padStart(2, '0')}-01`
  for (let guard = 0; guard < 2000; guard++) {
    const next = addMonthsClamped(cursor, step)
    const s = Math.max(day(cursor, 'period'), from)
    const e = Math.min(day(next, 'period') - 1, to)
    if (s > to) break
    const cy = Number(cursor.slice(0, 4))
    const cm = Number(cursor.slice(5, 7))
    const fyEndYear = fy === 1 ? cy : cm >= fy ? cy + 1 : cy
    const fyLabel = fy === 1 ? `${cy}` : `FY${fyEndYear}`
    const q = Math.floor((((cm - fy + 12) % 12) / 3)) + 1
    const label = step === 1 ? cursor.slice(0, 7) : step === 3 ? `${fyLabel}-Q${q}` : fyLabel
    out.push({ label, start: s, end: e })
    cursor = next
  }
  if (out.length > 1200) throw new RangeError('report spans more than 1,200 periods')
  return out
}

// ---------------------------------------------------------------------------
// Report
// ---------------------------------------------------------------------------

export interface OptionRollForwardRow {
  units: number
  weightedAverageExercisePrice: number | null
}
export interface OptionRollForward {
  awardType: 'option' | 'sar'
  outstandingBeginning: OptionRollForwardRow
  granted: OptionRollForwardRow
  exercised: OptionRollForwardRow
  forfeited: OptionRollForwardRow
  cancelled: OptionRollForwardRow
  expired: OptionRollForwardRow
  outstandingEnding: OptionRollForwardRow & { weightedAverageRemainingTermYears: number | null; aggregateIntrinsicValue: number | null }
  exercisableEnding: OptionRollForwardRow & { weightedAverageRemainingTermYears: number | null; aggregateIntrinsicValue: number | null }
  /** Units outstanding at each repricing in the period: the beginning row uses the old price,
   * the ending row the new. */
  repricedUnits: number
}
export interface NonvestedRow {
  units: number
  weightedAverageGrantDateFairValue: number | null
}
export interface NonvestedRollForward {
  awardTypes: AwardType[]
  nonvestedBeginning: NonvestedRow
  granted: NonvestedRow
  vested: NonvestedRow
  forfeited: NonvestedRow
  nonvestedEnding: NonvestedRow
}

export interface EarlyExerciseRow {
  grantId: string
  /** Units early-exercised in the period, and the exercise price received for them. */
  exercisedUnits: number
  cashReceived: number
  /** Liability for exercise prices received on unvested shares, at the start and end. */
  liabilityBeginning: number
  liabilityEnding: number
  /** Shares legally issued but unvested at `to`: excluded from basic EPS shares. */
  unvestedSharesEnding: number
  /** Units that vested in the period, and the liability reclassified to equity for them. */
  vestedUnits: number
  reclassifiedToEquity: number
  /** Unvested shares repurchased in the period, and the liability released. */
  repurchasedUnits: number
  liabilityReleased: number
}

export interface TaxPeriod {
  label: string
  /** Deferred tax benefit from cost recognized (negative when forfeitures reverse cost). */
  deferredTaxBenefit: number
  /** Deferred tax asset written off for units exercised, settled, vested (restricted stock),
   * expired or cancelled. */
  deferredTaxAssetWrittenOff: number
  /** Current tax benefit of the deductions taken. */
  currentTaxBenefit: number
  /** currentTaxBenefit − deferredTaxAssetWrittenOff for deductible awards: an excess benefit
   * (positive) or a deficiency (negative), in income tax expense. */
  excessTaxBenefit: number
  /** ISO disqualifying dispositions, recognized when they occur. */
  disqualifyingDispositionBenefit: number
  /** Total income tax benefit in the income statement from these awards. */
  incomeTaxBenefit: number
}
export interface TaxEffects {
  status: 'computed' | 'needs_review'
  /** Inputs the computation needs; a grant missing one is left out of the totals. */
  missing: string[]
  rate: number | null
  periods: TaxPeriod[]
  deferredTaxAssetBeginning: number
  deferredTaxAssetEnding: number
  grants: { grantId: string; treatment: TaxTreatment; deferredTaxAssetEnding: number; deductions: number; excessTaxBenefit: number }[]
  needsReview: true
}

export interface EpsGrantRow {
  grantId: string
  averageUnits: number
  assumedProceeds: number
  averageUnrecognizedCost: number
  repurchasedShares: number
  /** Zero when antidilutive. */
  incrementalShares: number
  antidilutive: boolean
}
export interface EpsPeriod {
  label: string
  from: string
  to: string
  basic: number
  diluted: number
  weightedAverageShares: number
  incrementalShares: number
  dilutedShares: number
  /** Which computation gave diluted EPS. */
  dilutedMethod: 'treasury-stock' | 'two-class' | 'basic'
  grants: EpsGrantRow[]
  twoClass: {
    participatingUnits: number
    unitsNotExpectedToVest: number
    distributedToCommon: number
    distributedToAwards: number
    undistributedEarnings: number
    undistributedPerShare: number
    awardsEps: number
  } | null
}
export interface EpsResult {
  status: 'computed' | 'needs_review'
  missing: string[]
  periods: EpsPeriod[]
  needsReview: true
}

export interface StockCompReport {
  framework: Framework
  policy: StockCompPolicy
  valuations: GrantValuation[]
  periods: ExpensePeriod[]
  grantPeriods: { grantId: string; label: string; expense: number }[]
  totalExpense: number
  modifications: ModRecord[]
  /** Share splits after grant, restated retroactively. */
  splits: SplitRestatement[]
  /** Early exercises of unvested options, per grant (only grants with any). */
  earlyExercise: EarlyExerciseRow[]
  taxEffects: TaxEffects
  eps: EpsResult
  optionRollForwards: OptionRollForward[]
  nonvestedRollForward: NonvestedRollForward | null
  disclosures: {
    paragraph: string
    item: string
    value: number | string | null
  }[]
  unrecognizedCost: number
  weightedAverageRecognitionYears: number | null
  ifrsDifferences: typeof IFRS2_DIFFERENCES
  needsReview: true
  notes: string[]
}

export const IFRS2_DIFFERENCES = [
  {
    topic: 'Forfeitures',
    usGaap: 'Policy election: account for service forfeitures as they occur or estimate them (ASC 718-10-35-3).',
    ifrs: 'No election: accruals use the estimated number of instruments expected to vest, revised as information changes.',
  },
  {
    topic: 'Graded vesting',
    usGaap: 'Policy election for service-only awards: straight-line per tranche or over the whole award (ASC 718-10-35-8).',
    ifrs: 'Accelerated method required; each tranche is measured separately.',
  },
  {
    topic: 'Improbable-to-probable modifications',
    usGaap: 'Cost is the modified award’s modification-date fair value; the original grant-date fair value is not recognized.',
    ifrs: 'Cost is the grant-date fair value plus any incremental fair value, applied by the ultimate outcome rather than modification-date probability.',
  },
  {
    topic: 'Performance period beyond service',
    usGaap: 'A performance target achievable after the requisite service period is a performance condition.',
    ifrs: 'Such a target is a non-vesting condition reflected in grant-date fair value.',
  },
  {
    topic: 'Deferred taxes',
    usGaap: 'Deferred tax assets follow cumulative book expense; excess benefits and deficiencies go to income tax expense.',
    ifrs: 'Deferred tax follows the estimated tax deduction at each reporting date; any excess over cumulative cost is credited to equity.',
  },
] as const
export const IFRS2_SOURCE =
  'EY, "US GAAP versus IFRS Accounting Standards: The basics" (January 2026), Share-based payments, pp. 49-51 — ' +
  'https://www.ey.com/content/dam/ey-unified-site/ey-com/en-us/technical/accountinglink/documents/ey-ifrs29540-261us-01-21-2026.pdf'

function weightedAverage(rows: readonly { units: number; value: number }[]): number | null {
  const n = rows.reduce((s, r) => s + r.units, 0)
  if (n === 0) return null
  return roundPrice(rows.reduce((s, r) => s + r.units * r.value, 0) / n)
}

function row(rows: readonly { units: number; value: number }[]): OptionRollForwardRow {
  return { units: rows.reduce((s, r) => s + r.units, 0), weightedAverageExercisePrice: weightedAverage(rows) }
}

function outstandingAll(m: GrantModel, p: Piece, k: number): number {
  if (k === -Infinity) return 0
  return outstandingUnvested(m, p, k) + outstandingVested(m, p, k)
}

function optionRollForward(models: GrantModel[], type: 'option' | 'sar', from: number, to: number, sharePriceAtEnd: number | undefined): OptionRollForward | null {
  const ms = models.filter((m) => m.g.type === type)
  if (ms.length === 0) return null
  const before = from - 1
  const price = (m: GrantModel, k: number) => latestAt(m.priceHistory, k).price
  // Paid early lots keep their own strikes. Keep them separate because intrinsic value
  // is nonlinear when the report price falls between two lot prices.
  const pricedOutstanding = (m: GrantModel, k: number): { units: number; value: number }[] => m.pieces.flatMap((p) => {
    const units = outstandingAll(m, p, k)
    if (units <= 0) return []
    const early = earlyUnvested(m, p, k)
    return [
      ...(units > early ? [{ units: units - early, value: price(m, k) }] : []),
      ...(early > 0 ? p.early.filter((x) => x.day <= k).map((x) => ({ units: x.units, value: x.price })) : []),
    ]
  })
  const beg: { units: number; value: number }[] = []
  const granted: typeof beg = []
  const exercised: typeof beg = []
  const forfeited: typeof beg = []
  const cancelled: typeof beg = []
  const expired: typeof beg = []
  const end: { units: number; value: number; years: number }[] = []
  const exercisable: typeof end = []
  let repriced = 0
  for (const m of ms) {
    const inRange = (d: number) => d >= from && d <= to
    if (m.grantDay <= before) beg.push(...pricedOutstanding(m, before))
    if (inRange(m.grantDay)) granted.push({ units: m.g.quantity, value: m.g.exercisePrice ?? 0 })
    for (const p of m.pieces) {
      for (const x of p.exercises) if (inRange(x.day)) exercised.push({ units: x.units, value: x.price ?? price(m, x.day) })
      for (const x of p.forfeits) if (inRange(x.day)) forfeited.push({ units: x.units, value: x.price ?? price(m, x.day) })
      for (const x of p.expiries) if (inRange(x.day)) expired.push({ units: x.units, value: x.price ?? price(m, x.day) })
      for (const x of p.cancelledVested) if (inRange(x.day)) cancelled.push({ units: x.units, value: x.price ?? price(m, x.day) })
      if (p.closed && inRange(p.closed.day))
        (p.closed.kind === 'forfeit' ? forfeited : cancelled).push({ units: baseUnits(p, p.closed.day), value: p.closed.price ?? price(m, p.closed.day) })
      const vd = vestDayAt(p, to)
      const short = inRange(vd) ? performanceShortfall(m, p, vd) : 0
      if (short > 0) {
        const held = earlyUnits(p, vd)
        const repurchased = held - earlyAtVest(m, p, vd)
        const paid = held > 0 ? earlyValue(p, vd) * repurchased / held : 0
        forfeited.push({ units: short, value: ((short - repurchased) * price(m, vd) + paid) / short })
      }
      // Early-exercised units count as exercised when they vest, at the price paid.
      const early = inRange(vd) ? earlyAtVest(m, p, vd) : 0
      if (early > 0) exercised.push({ units: early, value: earlyValue(p, vd) / earlyUnits(p, vd) })
    }
    for (const h of m.priceHistory)
      if (h.from >= from && h.from <= to) repriced += m.pieces.reduce((s, p) => s + outstandingAll(m, p, h.from) - earlyUnvested(m, p, h.from), 0)
    if (m.grantDay <= to) {
      const remaining = Math.max(0, (latestAt(m.expiryHistory, to).day - to) / 365.25)
      const ex = m.pieces.reduce((s, p) => s + outstandingVested(m, p, to), 0)
      end.push(...pricedOutstanding(m, to).map((x) => ({ ...x, years: remaining })))
      if (ex > 0) exercisable.push({ units: ex, value: price(m, to), years: remaining })
    }
  }
  const intrinsic = (rows: typeof end) =>
    sharePriceAtEnd === undefined ? null : round2(rows.reduce((s, r) => s + r.units * Math.max(0, sharePriceAtEnd - r.value), 0))
  const wart = (rows: typeof end) => {
    const n = rows.reduce((s, r) => s + r.units, 0)
    return n === 0 ? null : Math.round((rows.reduce((s, r) => s + r.units * r.years, 0) / n) * 100) / 100
  }
  return {
    awardType: type,
    outstandingBeginning: row(beg),
    granted: row(granted),
    exercised: row(exercised),
    forfeited: row(forfeited),
    cancelled: row(cancelled),
    expired: row(expired),
    outstandingEnding: { ...row(end), weightedAverageRemainingTermYears: wart(end), aggregateIntrinsicValue: intrinsic(end) },
    exercisableEnding: { ...row(exercisable), weightedAverageRemainingTermYears: wart(exercisable), aggregateIntrinsicValue: intrinsic(exercisable) },
    repricedUnits: repriced,
  }
}

function nonvestedRollForward(models: GrantModel[], from: number, to: number): NonvestedRollForward | null {
  const ms = models.filter((m) => m.g.type === 'rsu' || m.g.type === 'rsa')
  if (ms.length === 0) return null
  const before = from - 1
  const nb = (rows: { units: number; value: number }[]): NonvestedRow => ({
    units: rows.reduce((s, r) => s + r.units, 0),
    weightedAverageGrantDateFairValue: weightedAverage(rows),
  })
  const beg: { units: number; value: number }[] = []
  const granted: typeof beg = []
  const vested: typeof beg = []
  const forfeited: typeof beg = []
  const end: typeof beg = []
  for (const m of ms) {
    const inRange = (d: number) => d >= from && d <= to
    if (inRange(m.grantDay)) m.g.tranches.forEach((t, i) => granted.push({ units: t.quantity, value: m.fvByTranche[i]! }))
    for (const p of m.pieces) {
      const fv = m.fvByTranche[p.origin]!
      if (m.grantDay <= before) beg.push({ units: outstandingUnvested(m, p, before), value: fv })
      end.push({ units: m.grantDay <= to ? outstandingUnvested(m, p, to) : 0, value: fv })
      for (const x of p.forfeits) if (inRange(x.day)) forfeited.push({ units: x.units, value: fv })
      if (p.closed && inRange(p.closed.day)) forfeited.push({ units: baseUnits(p, p.closed.day), value: fv })
      const vd = vestDayAt(p, to)
      if (!(p.closed && p.closed.day <= to) && inRange(vd)) {
        vested.push({ units: vestedUnits(m, p, vd), value: fv })
        const short = performanceShortfall(m, p, vd)
        if (short > 0) forfeited.push({ units: short, value: fv })
      }
    }
  }
  return {
    awardTypes: [...new Set(ms.map((m) => m.g.type))],
    nonvestedBeginning: nb(beg),
    granted: nb(granted),
    vested: nb(vested),
    forfeited: nb(forfeited),
    nonvestedEnding: nb(end),
  }
}

// ---------------------------------------------------------------------------
// Earnings per share
// ---------------------------------------------------------------------------

/** Days on which a grant's outstanding units or exercise price can change. */
function changeDays(m: GrantModel): number[] {
  const out = [m.grantDay]
  for (const p of m.pieces) {
    out.push(p.activeFrom, ...p.vestHistory.map((v) => v.vestDay), ...p.vestHistory.map((v) => v.from))
    for (const x of [...p.forfeits, ...p.exercises, ...p.expiries, ...p.cancelledVested, ...p.early]) out.push(x.day)
    if (p.closed) out.push(p.closed.day)
  }
  for (const h of m.priceHistory) out.push(h.from)
  return out.filter((d) => Number.isFinite(d))
}

function computeEps(
  models: GrantModel[],
  policy: StockCompPolicy,
  eps: EpsInputs | undefined,
  splits: readonly StockSplit[],
  framework: Framework,
): EpsResult {
  if (framework === 'ifrs')
    return {
      status: 'needs_review',
      missing: ['IAS 33 governs earnings per share under IFRS; it is not modeled under framework ifrs'],
      periods: [],
      needsReview: true,
    }
  const missing: string[] = []
  if (!eps || eps.periods.length === 0)
    return {
      status: 'needs_review',
      missing: ['eps.periods: net income, weighted-average common shares and the average share price for each period'],
      periods: [],
      needsReview: true,
    }
  const ids = new Set(models.map((m) => m.g.id))
  const participating = new Set(eps.participatingGrantIds ?? [])
  for (const id of participating) if (!ids.has(id)) throw new RangeError(`eps.participatingGrantIds names unknown grant ${id}`)
  // Unrecognized cost of the units actually outstanding (ASC 260-10-45-29A): as-occur.
  const actual: StockCompPolicy = { attribution: policy.attribution, forfeitures: 'as-occur' }
  const conditioned = (m: GrantModel) =>
    m.g.tranches.some((t) => t.conditionId !== undefined) || (m.g.performance ?? []).length > 0 || m.pieces.some((p) => p.vestConditions.length > 0)
  for (const m of models) {
    if (m.liability) continue
    if (conditioned(m)) missing.push(`grant ${m.g.id}: performance-condition awards are contingently issuable shares (ASC 260-10-45-48 to 45-57); not computed`)
    else if (m.g.type === 'sar') missing.push(`grant ${m.g.id}: stock-settled SARs issue shares that depend on the spread; not computed`)
  }
  const periods: EpsPeriod[] = eps.periods.flatMap((ep, idx): EpsPeriod[] => {
    const label = ep.label ?? `${ep.from} to ${ep.to}`
    const a = day(ep.from, `eps.periods[${idx}].from`)
    const b = day(ep.to, `eps.periods[${idx}].to`)
    if (b < a) throw new RangeError(`eps period ${label}: to precedes from`)
    // Per-share inputs are restated for splits after the period (ASC 260-10-55-12).
    const f = splits.reduce((x, sp) => (sp.date > ep.to ? x * sp.ratio : x), 1)
    const W = ep.weightedAverageShares * f
    const price = ep.averageSharePrice / f
    const dps = (ep.dividendsPerShare ?? 0) / f
    if (!(W > 0)) throw new RangeError(`eps period ${label}: weightedAverageShares must be > 0`)
    if (!(price > 0)) throw new RangeError(`eps period ${label}: averageSharePrice must be > 0`)
    const N = b - a + 1
    const rows: (EpsGrantRow & { participating: boolean; vestedIncremental: number })[] = []
    let participatingUnits = 0
    let participatingGrants = 0
    let notExpected = 0
    let changedParticipating = false
    for (const m of models) {
      if (m.liability || m.grantDay > b || conditioned(m) || m.g.type === 'sar') continue
      const strikeOf = (d: number) => (m.g.type === 'option' ? latestAt(m.priceHistory, d).price : 0)
      const start = Math.max(a, m.grantDay)
      const points = [...new Set([start, ...changeDays(m).filter((d) => d > start && d <= b)])].sort((x, y) => x - y)
      let unitDays = 0
      let proceedDays = 0
      let unvestedDays = 0
      // Vested restricted stock is issued and outstanding (in weightedAverageShares); only its
      // unvested shares are potential shares.
      const potential = (p: Piece, pt: number) => (m.g.type === 'rsa' ? outstandingUnvested(m, p, pt) : outstandingAll(m, p, pt))
      const units = (pt: number) => m.pieces.reduce((s, p) => s + potential(p, pt), 0)
      let first = -1
      let last = -1
      let vestedDays = 0
      let vestedProceedDays = 0
      points.forEach((pt, i) => {
        const len = (points[i + 1] ?? b + 1) - pt
        const n = m.pieces.reduce((s, p) => s + outstandingUnvested(m, p, pt), 0)
        if (first < 0) first = n
        last = n
        const u = units(pt)
        unitDays += u * len
        // Strike cash already received from early exercise is excluded from hypothetical
        // proceeds (Equity Methods, Early Exercises, EPS Treatment). Their remaining
        // compensation cost still enters averageUnrecognized below.
        const proceeds = m.pieces.reduce((s, p) => {
          const early = earlyUnvested(m, p, pt)
          const n = potential(p, pt)
          return s + (n - early) * strikeOf(pt)
        }, 0)
        proceedDays += proceeds * len
        unvestedDays += n * len
        if (m.g.type === 'option') {
          const v = m.pieces.reduce((s, p) => s + outstandingVested(m, p, pt), 0)
          vestedDays += v * len
          vestedProceedDays += v * strikeOf(pt) * len
        }
      })
      const averageUnits = unitDays / N
      if (averageUnits === 0) continue
      const far = Math.max(m.awardEnd, ...m.pieces.flatMap((p) => p.layers.flatMap((l) => [...l.tranche, ...l.award].map((x) => x.end)))) + 1
      // Unrecognized cost at the end of day t, from the facts known by day k. Before service
      // starts, a granted award's whole value is still to be recognized: its original cost
      // and any modification made by then.
      const unrec = (t: number, k: number) => {
        if (k >= m.serviceStart) return Math.max(0, grantCost(m, far, k, actual) - grantCost(m, t, k, actual))
        // A cancelled piece's cost is already recognized; a modification's accrues from its date.
        const open = m.pieces.filter((p) => !(p.closed && p.closed.day <= k))
        const whole = open.reduce((s, p) => {
          const q = costUnits(m, p, k, false)
          return s + p.layers.reduce((x, l) => ((l.kind === 'original' || l.start <= k) && !(l.endedAt !== undefined && l.endedAt <= k) ? x + (l.fixedUnits ?? q) * l.fv : x), 0)
        }, 0)
        return Math.max(0, whole - grantCost({ ...m, pieces: open }, t, k, actual))
      }
      // Beginning: the day before the period, or for a grant made in it, the grant's full value.
      // Between the opening, each vesting or modification in the period and the close the
      // remaining cost is averaged linearly. Forfeitures do not split the average: Example 8
      // (ASC 260-10-55-69 to 55-70) averages the opening and closing balances with forfeitures
      // taken as ratable, and its $10,944,050 is replayed exactly that way.
      const marks = [start - 1, b]
      // A lapse, a cancellation or a modification's layer changes the balance on its day: that
      // day takes the new balance, the first day of the period included.
      const steps = new Set(m.expiryHistory.map((h) => h.day + 1))
      for (const p of m.pieces) {
        if (p.closed) steps.add(p.closed.day)
        for (const l of p.layers) {
          if (l.kind !== 'original') steps.add(l.start)
          if (l.endedAt !== undefined) steps.add(l.endedAt)
        }
      }
      for (const x of steps) marks.push(...[x - 1, x].filter((y) => y >= start - 1 && y <= b && x >= start))
      for (const p of m.pieces) {
        const v = vestDayAt(p, b)
        // Each vesting, and each day a modification adds or ends a cost layer, splits the average.
        // So does each day a schedule change rebases a layer's attribution.
        const days = [
          v,
          ...p.layers.flatMap((l) => [l.start, ...(l.endedAt !== undefined ? [l.endedAt] : []), ...[...l.tranche, ...l.award].map((x) => x.from)]).filter((x) => x > start),
        ]
        for (const x of days) {
          if (x - 1 > start - 1 && x - 1 < b) marks.push(x - 1)
          if (x > start - 1 && x < b) marks.push(x)
        }
      }
      const ts = [...new Set(marks)].sort((x, y) => x - y)
      const values = ts.map((t, i) => (i === 0 ? unrec(t, Math.max(t, m.grantDay)) : unrec(t, t)))
      let area = 0
      // Straight-line cost held up by the vested-cost floor is flat, then falls: where the
      // remaining cost leaves the straight line between two marks, halve the interval. An
      // interval with a forfeiture keeps the ratable line of Example 8.
      const forfeitDays = m.pieces.flatMap((p) => p.forfeits.map((x) => x.day))
      const areaBetween = (t0: number, v0: number, t1: number, v1: number): number => {
        const line = ((v0 + v1) / 2) * (t1 - t0)
        if (policy.attribution !== 'straight-line' || t1 - t0 < 2 || forfeitDays.some((x) => x > t0 && x <= t1)) return line
        const bends = [1, 2, 3].some((q) => {
          const t = Math.floor(t0 + ((t1 - t0) * q) / 4)
          return t > t0 && t < t1 && Math.abs(unrec(t, Math.max(t, m.grantDay)) - (v0 + ((v1 - v0) * (t - t0)) / (t1 - t0))) > 0.01
        })
        if (!bends) return line
        const mid = Math.floor((t0 + t1) / 2)
        const vm = unrec(mid, Math.max(mid, m.grantDay))
        return areaBetween(t0, v0, mid, vm) + areaBetween(mid, vm, t1, v1)
      }
      for (let i = 0; i + 1 < ts.length; i++) area += steps.has(ts[i + 1]!) ? values[i + 1]! : areaBetween(ts[i]!, values[i]!, ts[i + 1]!, values[i + 1]!)
      const averageUnrecognized = area / N
      const assumedProceeds = proceedDays / N + averageUnrecognized
      const repurchased = assumedProceeds / price
      const incremental = averageUnits - repurchased
      const isParticipating = participating.has(m.g.id)
      if (isParticipating) {
        if (unvestedDays > 0) participatingGrants++
        if (first !== last || m.grantDay > a) changedParticipating = true
        participatingUnits += unvestedDays / N
        if (policy.forfeitures === 'estimate')
          notExpected += m.pieces.reduce((s, p) => (isVested(p, b) ? s : s + Math.max(0, baseUnits(p, b) - costUnits(m, p, b, true))), 0)
      }
      // A participating grant's vested, unexercised options do not participate, but they dilute:
      // their treasury stock shares (exercise price only; their cost is recognized).
      const vestedIncremental = isParticipating ? Math.max(0, vestedDays / N - vestedProceedDays / N / price) : 0
      rows.push({
        grantId: m.g.id,
        vestedIncremental,
        averageUnits: Math.round(averageUnits * 100) / 100,
        assumedProceeds: round2(assumedProceeds),
        averageUnrecognizedCost: round2(averageUnrecognized),
        repurchasedShares: Math.round(repurchased * 100) / 100,
        incrementalShares: incremental > 0 ? incremental : 0,
        antidilutive: !(incremental > 0),
        participating: isParticipating,
      })
    }
    // Each participating security needs its own dilution comparison (GT §10.1.4).
    // The aggregate alternatives below model a single participating grant only.
    if (participatingGrants > 1) {
      missing.push(`eps period ${label}: multiple participating grants require separate dilution comparisons; period not computed`)
      return []
    }
    const sumInc = (xs: typeof rows) => xs.reduce((s, r) => s + r.incrementalShares, 0)
    const loss = ep.netIncome < 0
    const tsmIncremental = loss ? 0 : Math.round(sumInc(rows))
    const basicPlain = ep.netIncome / W
    let basic = basicPlain
    let twoClass: EpsPeriod['twoClass'] = null
    let dilutedTwoClass = Infinity
    if (participatingUnits > 0) {
      // ASC 260-10-45-60B, 45-68B: dividends to awards not expected to vest are compensation.
      const P = participatingUnits
      const distributedToCommon = ep.dividendsToCommon ?? dps * W
      if (changedParticipating && ep.dividendsToAwards === undefined && dps > 0)
        missing.push(`eps period ${label}: the participating awards changed during the period; give dividendsToAwards for the dividends each award was entitled to`)
      if (ep.dividendsToAwards === undefined && ep.dividendsPerShare === undefined && distributedToCommon > 0)
        missing.push(`eps period ${label}: common dividends do not establish the awards' dividends; give dividendsToAwards or dividendsPerShare`)
      const distributedToAwards = ep.dividendsToAwards ?? dps * Math.max(0, P - notExpected)
      const undistributed = ep.netIncome - distributedToCommon - distributedToAwards
      const allocate = (commonShares: number) => (undistributed > 0 ? (undistributed * commonShares) / (commonShares + P) : undistributed)
      basic = (distributedToCommon + allocate(W)) / W
      const perShare = undistributed > 0 ? undistributed / (W + P) : 0
      twoClass = {
        participatingUnits: Math.round(P * 100) / 100,
        unitsNotExpectedToVest: Math.round(notExpected * 100) / 100,
        distributedToCommon: round2(distributedToCommon),
        distributedToAwards: round2(distributedToAwards),
        undistributedEarnings: round2(undistributed),
        undistributedPerShare: round2(perShare),
        awardsEps: round2((distributedToAwards + perShare * P) / P),
      }
      const otherInc = loss
        ? 0
        : Math.round(sumInc(rows.filter((r) => !r.participating)) + rows.reduce((s, r) => s + (r.participating ? r.vestedIncremental : 0), 0))
      dilutedTwoClass = (distributedToCommon + allocate(W + otherInc)) / (W + otherInc)
    }
    const dilutedTsm = ep.netIncome / (W + tsmIncremental)
    let diluted = Math.min(dilutedTsm, dilutedTwoClass)
    let method: EpsPeriod['dilutedMethod'] = dilutedTwoClass < dilutedTsm ? 'two-class' : 'treasury-stock'
    // Antidilution (ASC 260-10-45-17 to 45-19): diluted EPS never exceeds basic.
    if (loss || diluted >= basic) {
      diluted = basic
      method = 'basic'
    }
    const twoClassInc = Math.round(sumInc(rows.filter((r) => !r.participating)) + rows.reduce((s, r) => s + (r.participating ? r.vestedIncremental : 0), 0))
    const incrementalShares = method === 'two-class' ? twoClassInc : method === 'basic' ? 0 : tsmIncremental
    return [{
      label,
      from: iso(a),
      to: iso(b),
      basic: round2(basic),
      diluted: round2(diluted),
      weightedAverageShares: W,
      incrementalShares,
      dilutedShares: W + incrementalShares,
      dilutedMethod: method,
      grants: rows.map(({ participating: _p, vestedIncremental: _v, ...r }) => ({ ...r, incrementalShares: Math.round(r.incrementalShares * 100) / 100 })),
      twoClass,
    }]
  })
  return { status: missing.length === 0 ? 'computed' : 'needs_review', missing, periods, needsReview: true }
}

// ---------------------------------------------------------------------------
// Income tax effects
// ---------------------------------------------------------------------------

interface TaxRecord {
  day: number
  /** Recognized cost of the units leaving the temporary difference. */
  cost: number
  /** The deduction they give; null when the inputs do not state it. */
  deduction: number | null
  what: string
}

/** Grant-date value per unit of a piece on day k: every live cost layer's fair value. For
 * early-exercised shares, value added only to vested options is left out. */
function unitValue(p: Piece, k: number, early = false): number {
  return p.layers.reduce(
    (s, l) => (l.start <= k && !(l.endedAt !== undefined && l.endedAt <= k) && !(early && l.fixedUnits !== undefined && !l.coversEarly) ? s + l.fv : s),
    0,
  )
}

/** The units leaving a deductible grant's temporary difference, with their deductions. */
function taxRecords(m: GrantModel, policy: StockCompPolicy): TaxRecord[] {
  const out: TaxRecord[] = []
  const iso_ = (d: number) => iso(d)
  for (const p of m.pieces) {
    // A cancelled piece (ASC 718-20-35-9) or a Method 2 forfeiture keeps its recognized cost
    // but can never give a deduction: its asset is written off when it closes.
    if (p.closed && !m.liability) {
      const c = p.closed.day
      out.push({ day: c, cost: grantCost({ ...m, pieces: [p] }, c, c, policy), deduction: 0, what: '' })
    }
    for (const x of p.exercises) {
      if (m.liability) {
        out.push({ day: x.day, cost: x.units * x.payout, deduction: x.units * x.payout, what: `exercise on ${iso_(x.day)}` })
        continue
      }
      const strike = m.g.type === 'rsu' || m.g.type === 'rsa' ? 0 : (x.price ?? latestAt(m.priceHistory, x.day).price)
      out.push({
        day: x.day,
        cost: x.units * (x.value ?? unitValue(p, x.day)),
        deduction: x.sharePrice === undefined ? null : x.units * Math.max(0, x.sharePrice - strike),
        what: `${m.g.type === 'rsu' ? 'settlement' : 'exercise'} on ${iso_(x.day)} (sharePrice)`,
      })
    }
    if (m.liability) continue
    for (const x of [...p.expiries, ...p.cancelledVested]) out.push({ day: x.day, cost: x.units * (x.value ?? unitValue(p, x.day)), deduction: 0, what: '' })
    const vd = vestDayAt(p, Infinity)
    if (!(p.closed && p.closed.day <= vd)) {
      // Units a modified condition left unvested whose cost is kept (Types I and II) can never
      // give a deduction: their asset is written off at the vest date.
      const kept = wholeOutcome(m, p, vd, isVested, 'cost') - vestedUnits(m, p, vd)
      if (kept > 0) {
        const value = p.layers.reduce((s, l) => (l.fixedUnits === undefined && l.condition !== 'vest' && l.start <= vd && !(l.endedAt !== undefined && l.endedAt <= vd) ? s + l.fv : s), 0)
        out.push({ day: vd, cost: kept * value, deduction: 0, what: '' })
      }
      const early = earlyAtVest(m, p, vd)
      if (early > 0) out.push({ day: vd, cost: early * unitValue(p, vd, true), deduction: null, what: `early-exercised shares vesting on ${iso_(vd)}` })
      // Restricted stock is deductible when it vests (26 U.S.C. §83(a), (h)).
      if (m.g.type === 'rsa') {
        const units = vestedUnits(m, p, vd)
        if (units > 0) out.push({ day: vd, cost: units * unitValue(p, vd), deduction: null, what: `restricted stock vesting on ${iso_(vd)}` })
      }
    }
  }
  return out
}

function computeTaxEffects(
  models: GrantModel[],
  bounds: { label: string; start: number; end: number }[],
  cum: (m: GrantModel, t: number) => number,
  tax: TaxInputs | undefined,
  to: number,
  framework: Framework,
  policy: StockCompPolicy,
): TaxEffects {
  if (framework === 'ifrs')
    return {
      status: 'needs_review',
      missing: ['IAS 12 measures the deferred tax asset on the estimated future deduction at each reporting date; not modeled under framework ifrs'],
      rate: tax?.rate ?? null,
      periods: [],
      deferredTaxAssetBeginning: 0,
      deferredTaxAssetEnding: 0,
      grants: [],
      needsReview: true,
    }
  const missing: string[] = []
  const rate = tax?.rate
  if (rate !== undefined && !(rate >= 0 && rate < 1)) throw new RangeError('tax.rate must be in [0, 1)')
  if (rate === undefined) missing.push('tax.rate: the enacted rate expected to apply when the deductions are taken')
  const treatments = new Map((tax?.treatments ?? []).map((t) => [t.grantId, t.treatment]))
  const deductionTimings = new Map((tax?.treatments ?? []).map((t) => [t.grantId, t.deductionTiming]))
  const ids = new Set(models.map((m) => m.g.id))
  for (const id of [...treatments.keys(), ...(tax?.deductions ?? []).map((x) => x.grantId), ...(tax?.dispositions ?? []).map((x) => x.grantId)])
    if (!ids.has(id)) throw new RangeError(`tax inputs name unknown grant ${id}`)
  for (const x of tax?.deductions ?? []) {
    day(x.date, 'tax.deductions.date')
    if (!(x.amount >= 0)) throw new RangeError(`tax deduction on ${x.date} for grant ${x.grantId} must be >= 0`)
  }
  const r = rate ?? 0
  const periods: TaxPeriod[] = bounds.map((b) => ({
    label: b.label,
    deferredTaxBenefit: 0,
    deferredTaxAssetWrittenOff: 0,
    currentTaxBenefit: 0,
    excessTaxBenefit: 0,
    disqualifyingDispositionBenefit: 0,
    incomeTaxBenefit: 0,
  }))
  const grants: TaxEffects['grants'] = []
  let dtaBegin = 0
  let dtaEnd = 0
  const from = bounds[0]!.start
  for (const m of models) {
    if (m.grantDay > to) continue
    const treatment = treatments.get(m.g.id) ?? (m.g.type === 'option' ? undefined : 'deductible')
    if (treatment === undefined) {
      missing.push(`tax.treatments for option grant ${m.g.id}: 'deductible' (NSO) or 'iso'`)
      continue
    }
    if (treatment === 'iso' && m.g.type !== 'option') throw new RangeError(`grant ${m.g.id}: only options can be ISOs`)
    const row = { grantId: m.g.id, treatment, deferredTaxAssetEnding: 0, deductions: 0, excessTaxBenefit: 0 }
    if (treatment === 'iso') {
      const sold = new Map<string, number>()
      const benefits: { period: number; deduction: number }[] = []
      let eligibilityKnown = true
      const dispositions = (tax?.dispositions ?? []).filter((y) => y.grantId === m.g.id).sort((a, b) => a.date.localeCompare(b.date))
      for (const x of dispositions) {
        const label = `disposition on ${x.date} for grant ${m.g.id}`
        const d = day(x.date, `${label}.date`)
        const ex = day(x.exerciseDate, `${label}.exerciseDate`)
        if (ex < m.grantDay || d < ex) throw new RangeError(`${label}: dates must run grant, exercise, sale`)
        if (!Number.isInteger(x.units) || x.units <= 0) throw new RangeError(`${label}: units must be a positive integer`)
        if (!(x.fairValueAtExercise >= 0 && x.salePrice >= 0 && (x.exercisePrice ?? 0) >= 0)) throw new RangeError(`${label}: prices must be >= 0`)
        // Each sale draws on the shares exercised (or early-exercised and not repurchased by the
        // sale) on its exercise date, less the shares earlier sales took from that date.
        const lots: { units: number; price: number }[] = []
        for (const p of m.pieces) {
          for (const y of p.exercises) if (y.day === ex) lots.push({ units: y.units, price: y.price ?? latestAt(m.priceHistory, y.day).price })
          for (const l of earlyLots(m, p, d)) if (l.exercised === ex) lots.push({ units: l.units, price: l.price })
        }
        const byPrice = new Map<number, number>()
        for (const l of lots) byPrice.set(l.price, (byPrice.get(l.price) ?? 0) + l.units)
        if (x.exercisePrice !== undefined && !byPrice.has(x.exercisePrice))
          throw new RangeError(`${label}: exercisePrice does not match an exercise lot on ${x.exerciseDate}`)
        const selected = [...byPrice].filter(([price]) => x.exercisePrice === undefined || price === x.exercisePrice)
        const acquired = Math.floor(selected.reduce((n, [, units]) => n + units, 0) + 1e-6)
        const remaining = selected.map(([price, units]) => ({ price, units: Math.max(0, units - (sold.get(`${ex}:${price}`) ?? 0)) }))
        const available = Math.floor(remaining.reduce((n, l) => n + l.units, 0) + 1e-6)
        if (x.units > available) throw new RangeError(`${label}: sales exceed the ${acquired} shares exercised on ${x.exerciseDate} after earlier sales`)
        if (x.exercisePrice === undefined && remaining.filter((l) => l.units > 1e-6).length > 1 && x.units < available)
          throw new RangeError(`${label}: identify the lot with exercisePrice for a partial sale across different exercise prices`)
        // 26 U.S.C. §422(a)(1): disqualifying if within 2 years of grant or 1 year of exercise.
        if (iso(d) >= addMonthsClamped(m.g.grantDate, 24) && iso(d) >= addMonthsClamped(x.exerciseDate, 12))
          throw new RangeError(`${label}: the holding periods of 26 U.S.C. §422(a)(1) are met, so the sale is not a disqualifying disposition`)
        const applyGainCap = x.lossWouldBeRecognized === true
        if (!applyGainCap) {
          eligibilityKnown = false
          missing.push(`${label}: lossWouldBeRecognized must confirm a sale or exchange meeting §422(c)(2)(B); other dispositions are not modeled`)
        }
        // Apply the gain cap to each selected price lot, then total its deduction.
        let left = x.units
        let deduction = 0
        for (const l of remaining) {
          const units = Math.min(left, l.units)
          left -= units
          const key = `${ex}:${l.price}`
          sold.set(key, (sold.get(key) ?? 0) + units)
          if (applyGainCap) deduction += units * Math.max(0, Math.min(x.fairValueAtExercise - l.price, x.salePrice - l.price))
        }
        const i = bounds.findIndex((b) => d >= b.start && d <= b.end)
        if (i >= 0 && applyGainCap) benefits.push({ period: i, deduction })
      }
      if (!eligibilityKnown) continue
      for (const benefit of benefits) {
        periods[benefit.period]!.disqualifyingDispositionBenefit += r * benefit.deduction
        row.deductions += benefit.deduction
      }
      grants.push(row)
      continue
    }
    if (treatment === 'nondeductible') {
      grants.push(row)
      continue
    }
    const timingNeeded = m.g.type === 'rsa' || m.pieces.some((p) => p.early.some((x) => x.kind === 'lot' && x.day <= to))
    if (timingNeeded && deductionTimings.get(m.g.id) !== 'vesting') {
      missing.push(`grant ${m.g.id}: deductionTiming must confirm vesting; upfront elections and deferred tax liabilities require review`)
      continue
    }
    const records = taxRecords(m, policy).filter((x) => x.day <= to)
    // A stated deduction covers the modeled taxable records on its date. An unmatched
    // positive deduction may require a different timing model and stays uncomputed.
    const stated = new Map<number, number>()
    for (const x of (tax?.deductions ?? []).filter((y) => y.grantId === m.g.id)) {
      const d = day(x.date, 'tax.deductions.date')
      if (d <= to) stated.set(d, (stated.get(d) ?? 0) + x.amount)
    }
    let unmatchedDeduction = false
    for (const [d, amount] of stated) {
      const onDay = records.filter((x) => x.day === d && x.what !== '')
      if (onDay.length === 0 && amount > 0) {
        unmatchedDeduction = true
        missing.push(`deduction for grant ${m.g.id} on ${iso(d)}: no corresponding modeled taxable event; requires review`)
      } else if (onDay.length > 0) onDay.forEach((x, i) => (x.deduction = i === 0 ? amount : 0))
    }
    if (unmatchedDeduction) continue
    const unknown = records.filter((x) => x.deduction === null)
    if (unknown.length > 0) {
      missing.push(`deduction for grant ${m.g.id}: ${unknown.map((x) => x.what).join('; ')} (give sharePrice or tax.deductions)`)
      continue
    }
    const offBy = (t: number) => records.reduce((s, x) => (x.day <= t ? s + x.cost : s), 0)
    const dta = (t: number) => r * Math.max(0, cum(m, t) - offBy(t))
    dtaBegin += dta(from - 1)
    row.deferredTaxAssetEnding = round2(dta(to))
    dtaEnd += dta(to)
    let prevCum = cum(m, from - 1)
    bounds.forEach((b, i) => {
      const c = cum(m, b.end)
      const pr = periods[i]!
      pr.deferredTaxBenefit += r * (c - prevCum)
      prevCum = c
      const inside = records.filter((x) => x.day >= b.start && x.day <= b.end)
      const writtenOff = r * inside.reduce((s, x) => s + x.cost, 0)
      const current = r * inside.reduce((s, x) => s + x.deduction!, 0)
      pr.deferredTaxAssetWrittenOff += writtenOff
      pr.currentTaxBenefit += current
      pr.excessTaxBenefit += current - writtenOff
      row.excessTaxBenefit += current - writtenOff
      row.deductions += inside.reduce((s, x) => s + x.deduction!, 0)
    })
    row.deductions = round2(row.deductions)
    row.excessTaxBenefit = round2(row.excessTaxBenefit)
    grants.push(row)
  }
  for (const p of periods) {
    p.incomeTaxBenefit = p.deferredTaxBenefit - p.deferredTaxAssetWrittenOff + p.currentTaxBenefit + p.disqualifyingDispositionBenefit
    for (const k of ['deferredTaxBenefit', 'deferredTaxAssetWrittenOff', 'currentTaxBenefit', 'excessTaxBenefit', 'disqualifyingDispositionBenefit', 'incomeTaxBenefit'] as const)
      p[k] = round2(p[k])
  }
  return {
    status: missing.length === 0 ? 'computed' : 'needs_review',
    missing,
    rate: rate ?? null,
    periods: rate === undefined ? [] : periods,
    deferredTaxAssetBeginning: round2(dtaBegin),
    deferredTaxAssetEnding: round2(dtaEnd),
    grants: rate === undefined ? [] : grants,
    needsReview: true,
  }
}

// ---------------------------------------------------------------------------
// Share splits after grant
// ---------------------------------------------------------------------------

export interface SplitRestatement {
  date: string
  ratio: number
  grantsRestated: string[]
  grantsNotAdjusted: string[]
}

/** Units × factor, which must land on a whole unit. */
function restateUnits(q: number, f: number, what: string): number {
  const x = q * f
  const r = Math.round(x)
  if (Math.abs(x - r) > 1e-6) throw new RangeError(`${what}: ${q} units × split factor ${f} leaves a fractional unit; record the rounded post-split award (and any cash in lieu) instead`)
  return r
}

/**
 * Restate grants, events and dated inputs for share splits recorded after each grant's date,
 * retroactively (SAB Topic 4C; ASC 260-10-55-12). An item dated before a split is in pre-split
 * units; an item dated on or after it is already in post-split units. Per-unit amounts divide
 * by the factor and unit counts multiply by it, so every grant's total cost is unchanged.
 */
/** A copy of `o` with the listed number fields scaled by k: `div` per-unit amounts, `units`
 * whole-unit counts, `mul` other counts. Absent fields stay absent (callers compile under
 * exactOptionalPropertyTypes). */
function rescale<T extends object>(o: T, k: number, what: string, f: { div?: (keyof T)[]; units?: (keyof T)[]; mul?: (keyof T)[] }): T {
  const out = { ...o } as Record<string, unknown>
  const each = (keys: (keyof T)[] | undefined, fn: (v: number) => number) => {
    for (const key of keys ?? []) {
      const v = out[key as string]
      if (typeof v === 'number') out[key as string] = fn(v)
    }
  }
  each(f.div, (v) => v / k)
  each(f.units, (v) => restateUnits(v, k, what))
  each(f.mul, (v) => v * k)
  return out as T
}

export function restateForSplits(input: StockCompInput): { input: StockCompInput; splits: SplitRestatement[]; factors: Map<string, number>; factorOn: (grantId: string, date: string) => number } {
  const splits = [...(input.splits ?? [])]
  const factors = new Map<string, number>()
  if (splits.length === 0) return { input, splits: [], factors, factorOn: () => 1 }
  const ids = new Set(input.grants.map((g) => g.id))
  for (const sp of splits) {
    day(sp.date, 'splits.date')
    if (!(Number.isFinite(sp.ratio) && sp.ratio > 0) || sp.ratio === 1) throw new RangeError(`split on ${sp.date}: ratio must be a positive number other than 1`)
    for (const id of sp.unadjustedGrantIds ?? []) if (!ids.has(id)) throw new RangeError(`split on ${sp.date}: unadjustedGrantIds names unknown grant ${id}`)
  }
  // The factor for an item of grant g dated `on`: every adjusting split after both the grant
  // date and the item's date.
  const factorFor = (g: StockCompGrant, on: string): number =>
    splits.reduce((f, sp) => (sp.date > g.grantDate && sp.date > on && !(sp.unadjustedGrantIds ?? []).includes(g.id) ? f * sp.ratio : f), 1)
  const byId = new Map(input.grants.map((g) => [g.id, g]))
  const touches = (g: StockCompGrant) => splits.some((sp) => sp.date > g.grantDate && !(sp.unadjustedGrantIds ?? []).includes(g.id))
  const grants = input.grants.map((g): StockCompGrant => {
    // Offsetting splits can leave the grant's factor at 1 while items dated between them
    // still need restating, so any adjusting split after the grant restates the dated inputs.
    if (!touches(g)) return g
    const f = factorFor(g, g.grantDate)
    factors.set(g.id, f)
    const label = `grant ${g.id}`
    // Restated on its own so a quantity that disagrees with the tranches still fails.
    // Valuation inputs stay in grant-date terms; valueGrant divides the modeled value.
    const out = rescale(g, f, label, { div: ['exercisePrice', 'purchasePrice', 'fairValuePerUnit'], units: ['quantity'] })
    out.tranches = g.tranches.map((t) => rescale(t, f, label, { div: ['fairValuePerUnit'], units: ['quantity'] }))
    if (g.performance) out.performance = g.performance.map((a) => rescale(a, factorFor(g, a.asOf), `${label} performance`, { units: ['quantity'] }))
    if (g.forfeitureEstimates)
      out.forfeitureEstimates = g.forfeitureEstimates.map((e) => {
        const k = factorFor(g, e.asOf)
        const r = rescale(e, k, label, { mul: ['expectedToVest'] })
        if (e.expectedToVestByTranche) r.expectedToVestByTranche = e.expectedToVestByTranche.map((x) => x * k)
        return r
      })
    if (g.remeasurements) out.remeasurements = g.remeasurements.map((r) => rescale(r, factorFor(g, r.date), label, { div: ['fairValuePerUnit'] }))
    return out
  })
  const events = input.events?.map((e): StockCompEvent => {
    const g = byId.get(e.grantId)
    if (!g) return e
    const k = factorFor(g, e.date)
    if (k === 1) return e
    const label = `event ${e.type} on ${e.date} for grant ${e.grantId}`
    if (e.type !== 'modify') return rescale(e, k, label, { units: ['quantity'], div: ['sharePrice' as keyof typeof e] })
    const out = rescale(e, k, label, { units: ['quantity'], div: ['fairValueBefore', 'fairValueAfter', 'newExercisePrice'] })
    // Measure and round in the modification-date units, then divide once. Rounding
    // the model again on restated prices can change total compensation cost.
    if (e.valuationBefore) {
      out.valuationBefore = rescale(e.valuationBefore, k, label, { div: ['sharePrice', 'exercisePrice'] })
      out.fairValueBefore ??= modificationFairValue(e.valuationBefore) / k
    }
    if (e.valuationAfter) {
      out.valuationAfter = rescale(e.valuationAfter, k, label, { div: ['sharePrice', 'exercisePrice'] })
      out.fairValueAfter ??= modificationFairValue(e.valuationAfter) / k
    }
    if (e.newTranches) out.newTranches = e.newTranches.map((t) => rescale(t, k, label, { units: ['quantity'] }))
    return out
  })
  let tax = input.tax
  if (input.tax?.dispositions) {
    // Sale-date amounts use the sale-date factor; exercise-date prices the exercise-date one.
    const dispositions = input.tax.dispositions.map((x) => {
      const g = byId.get(x.grantId)
      const label = `disposition on ${x.date} for grant ${x.grantId}`
      const sale = rescale(x, g ? factorFor(g, x.date) : 1, label, { units: ['units'], div: ['salePrice'] })
      return rescale(sale, g ? factorFor(g, x.exerciseDate) : 1, label, { div: ['fairValueAtExercise', 'exercisePrice'] })
    })
    tax = { ...input.tax, dispositions }
  }
  // The report-end share price is restated for splits after `to`.
  const endFactor = splits.reduce((f, sp) => (sp.date > input.report.to ? f * sp.ratio : f), 1)
  const report = rescale(input.report, endFactor, 'report', { div: ['sharePriceAtEnd'] })
  const restated = splits.map((sp) => ({
    date: sp.date,
    ratio: sp.ratio,
    grantsRestated: input.grants.filter((g) => g.grantDate < sp.date && !(sp.unadjustedGrantIds ?? []).includes(g.id)).map((g) => g.id),
    grantsNotAdjusted: (sp.unadjustedGrantIds ?? []).filter((id) => byId.get(id)!.grantDate < sp.date),
  }))
  return { input: { ...input, grants, report, ...(events ? { events } : {}), ...(tax ? { tax } : {}) }, splits: restated, factors, factorOn: (id, date) => factorFor(byId.get(id)!, date) }
}

/**
 * ASC 718 stock-based compensation report from grant records and dated events: grant-date
 * fair values, period expense (monthly, quarterly or annual, on a fiscal calendar), the
 * option and SAR roll-forwards, the nonvested-shares table, modifications with their
 * incremental cost, unrecognized cost with its weighted-average recognition period, and the
 * ASC 718-10-50-2 disclosure items. See the module header for the paragraph behind each rule
 * and the published examples the tests replay. needsReview, always.
 */
export function stockCompensationReport(rawInput: StockCompInput): StockCompReport {
  stockCompensationReportEntry.validate(rawInput)
  const { input, splits, factors, factorOn } = restateForSplits(rawInput)
  const framework = input.framework ?? 'us-gaap'
  const policy = input.policy
  if (framework === 'ifrs' && policy.attribution !== 'graded')
    throw new RangeError('IFRS 2 requires graded (accelerated) attribution with each tranche measured separately')
  if (framework === 'ifrs' && policy.forfeitures !== 'estimate')
    throw new RangeError('IFRS 2 has no as-they-occur election: use forfeitures "estimate"')
  if (input.grants.length === 0) throw new RangeError('at least one grant')
  if (input.grants.length > 5000) throw new RangeError('at most 5,000 grants')
  const ids = new Set<string>()
  const built = input.grants.map((g) => {
    if (ids.has(g.id)) throw new RangeError(`duplicate grant id ${g.id}`)
    ids.add(g.id)
    const modified = new Set((input.events ?? []).flatMap((e) => (e.type === 'modify' && e.grantId === g.id && e.modifiedConditionId !== undefined ? [e.modifiedConditionId] : [])))
    return buildGrant(g, framework, factors.get(g.id) ?? 1, modified)
  })
  const byId = new Map(built.map((b) => [b.model.g.id, b.model]))
  const events = [...(input.events ?? [])]
    .map((e, i) => ({ e, i, d: day(e.date, `event ${e.type}.date`) }))
    .sort((a, b) => a.d - b.d || a.i - b.i)
  for (const { model } of built) model.splitFactor = (d) => factorOn(model.g.id, iso(d))
  for (const { e, d } of events) {
    const m = byId.get(e.grantId)
    if (!m) throw new RangeError(`event ${e.type} on ${e.date} names unknown grant ${e.grantId}`)
    lapse(m, d, framework)
    // The lapse stands in every report; reviving the award is a new grant to measure.
    if (m.lapsed && e.type === 'modify' && e.newExpirationDate !== undefined)
      throw new RangeError(`event modify on ${e.date} for grant ${e.grantId}: the award expired on ${iso(m.lapsed.day - 1)}; an extension after expiration requires review (record a new grant)`)
    if (m.lapsed && recordsLapse(m, e, d)) continue
    applyEvent(m, e, framework)
  }
  for (const { model } of built) lapse(model, Infinity, framework)
  const models = built.map((b) => b.model)
  const bounds = periodBounds(input.report)
  const from = bounds[0]!.start
  const to = bounds[bounds.length - 1]!.end
  const cum = (m: GrantModel, t: number) => round2(grantCost(m, t, t, policy))

  const grantPeriods: StockCompReport['grantPeriods'] = []
  const periodTotals = bounds.map(() => 0)
  let total = 0
  for (const m of models) {
    let prev = cum(m, from - 1)
    bounds.forEach((b, i) => {
      const c = cum(m, b.end)
      const expense = round2(c - prev)
      prev = c
      periodTotals[i] = round2(periodTotals[i]! + expense)
      if (expense !== 0) grantPeriods.push({ grantId: m.g.id, label: b.label, expense })
    })
  }
  let running = 0
  const periods: ExpensePeriod[] = bounds.map((b, i) => {
    running = round2(running + periodTotals[i]!)
    total = running
    return { label: b.label, start: iso(b.start), end: iso(b.end), expense: periodTotals[i]!, cumulative: running }
  })

  // Unrecognized cost at `to` and its weighted-average recognition period (endpoint convention).
  let unrecognized = 0
  let weighted = 0
  for (const m of models) {
    const far = Math.max(m.awardEnd, ...m.pieces.flatMap((p) => p.layers.flatMap((l) => [...l.tranche, ...l.award].map((s) => s.end)))) + 1
    if (m.liability || m.grantDay > to) continue
    if (policy.attribution === 'straight-line') {
      const u = grantCost(m, far, to, policy) - grantCost(m, to, to, policy)
      if (u > 0.005) {
        const endDay = Math.max(...m.pieces.map((p) => vestDayAt(p, to)))
        unrecognized += u
        weighted += u * Math.max(0, endDay - 1 - to) / 365.25
      }
    } else {
      for (const p of m.pieces) {
        const only: GrantModel = { ...m, pieces: [p] }
        const u = grantCost(only, far, to, policy) - grantCost(only, to, to, policy)
        if (u > 0.005) {
          unrecognized += u
          weighted += (u * Math.max(0, vestDayAt(p, to) - 1 - to)) / 365.25
        }
      }
    }
  }
  unrecognized = round2(unrecognized)
  const waYears = unrecognized > 0 ? Math.round((weighted / unrecognized) * 100) / 100 : null

  const earlyRows: EarlyExerciseRow[] = []
  for (const m of models) {
    const ps = m.pieces.filter((p) => p.early.length > 0)
    if (ps.length === 0) continue
    const row: EarlyExerciseRow = {
      grantId: m.g.id,
      exercisedUnits: 0,
      cashReceived: 0,
      liabilityBeginning: 0,
      liabilityEnding: 0,
      unvestedSharesEnding: 0,
      vestedUnits: 0,
      reclassifiedToEquity: 0,
      repurchasedUnits: 0,
      liabilityReleased: 0,
    }
    const liability = (p: Piece, k: number) => (isVested(p, k) ? 0 : earlyValue(p, k))
    for (const p of ps) {
      for (const x of p.early) {
        if (x.day < from || x.day > to) continue
        if (x.kind === 'lot') {
          row.exercisedUnits += x.units
          row.cashReceived += x.units * x.price
        }
        if (x.kind === 'repurchase') {
          row.repurchasedUnits -= x.units
          row.liabilityReleased -= x.units * x.price
        }
      }
      row.liabilityBeginning += liability(p, from - 1)
      row.liabilityEnding += liability(p, to)
      row.unvestedSharesEnding += earlyUnvested(m, p, to)
      const vd = vestDayAt(p, to)
      if (vd >= from && vd <= to && !(p.closed && p.closed.day <= vd)) {
        // Shares a performance shortfall leaves unvested are repurchased at vesting.
        const held = earlyUnits(p, vd)
        const vestedNow = earlyAtVest(m, p, vd)
        if (held > 0) {
          const value = earlyValue(p, vd)
          row.vestedUnits += vestedNow
          row.reclassifiedToEquity += (value * vestedNow) / held
          row.repurchasedUnits += held - vestedNow
          row.liabilityReleased += (value * (held - vestedNow)) / held
        }
      }
    }
    for (const k of ['cashReceived', 'liabilityBeginning', 'liabilityEnding', 'reclassifiedToEquity', 'liabilityReleased'] as const) row[k] = round2(row[k])
    earlyRows.push(row)
  }

  const optionRfs = (['option', 'sar'] as const)
    .map((t) => optionRollForward(models, t, from, to, input.report.sharePriceAtEnd))
    .filter((x): x is OptionRollForward => x !== null)
  const nonvested = nonvestedRollForward(models, from, to)

  // Disclosure items (ASC 718-10-50-2).
  const inRange = (d: number) => d >= from && d <= to
  const grantedOptions = models.filter((m) => (m.g.type === 'option' || m.g.type === 'sar') && inRange(m.grantDay))
  const grantedRows = grantedOptions.flatMap((m) => m.g.tranches.map((t, i) => ({ units: t.quantity, value: m.fvByTranche[i]! })))
  let intrinsicExercised = 0
  let intrinsicKnown = true
  let fairValueVested = 0
  for (const m of models) {
    for (const p of m.pieces) {
      const vd = vestDayAt(p, to)
      if (!(p.closed && p.closed.day <= to) && inRange(vd)) fairValueVested += vestedUnits(m, p, vd) * m.fvByTranche[p.origin]!
      const early = inRange(vd) ? earlyAtVest(m, p, vd) : 0
      if (early > 0) {
        for (const l of earlyLots(m, p, vd)) {
          if (l.sharePrice === undefined) intrinsicKnown = false
          else intrinsicExercised += l.units * Math.max(0, l.sharePrice - l.price)
        }
      }
      for (const x of p.exercises) {
        if (!inRange(x.day)) continue
        if (x.sharePrice === undefined) intrinsicKnown = false
        else {
          const strike = m.g.type === 'rsu' || m.g.type === 'rsa' ? 0 : (x.price ?? latestAt(m.priceHistory, x.day).price)
          intrinsicExercised += x.units * Math.max(0, x.sharePrice - strike)
        }
      }
    }
  }
  const optionValuations = built.filter((b) => b.valuation.method === 'black-scholes' && inRange(b.model.grantDay)).map((b) => b.valuation)
  const range = (xs: number[]) =>
    xs.length === 0 ? null : Math.min(...xs) === Math.max(...xs) ? `${Math.min(...xs)}` : `${Math.min(...xs)}-${Math.max(...xs)}`
  const mods = models.flatMap((m) => m.mods).filter((x) => inRange(day(x.date, 'date')))
  const disclosures: StockCompReport['disclosures'] = [
    { paragraph: '718-10-50-2(h)(1)(i)', item: 'Total compensation cost recognized', value: total },
    { paragraph: '718-10-50-2(d)(1)', item: 'Weighted-average grant-date fair value of options and SARs granted', value: weightedAverage(grantedRows) },
    { paragraph: '718-10-50-2(d)(2)', item: 'Total intrinsic value of awards exercised or settled', value: intrinsicKnown ? round2(intrinsicExercised) : null },
    { paragraph: '718-10-50-2(d)(2)', item: 'Total grant-date fair value of awards vested', value: round2(fairValueVested) },
    { paragraph: '718-10-50-2(f)(2)(i)', item: 'Expected term (years)', value: range(optionValuations.flatMap((v) => v.expectedTermYears.filter((x): x is number => x !== null))) },
    { paragraph: '718-10-50-2(f)(2)(ii)', item: 'Expected volatility', value: range(optionValuations.map((v) => v.volatility!).filter((x) => x !== null)) },
    { paragraph: '718-10-50-2(f)(2)(iii)', item: 'Expected dividend yield', value: range(optionValuations.map((v) => v.dividendYield ?? 0)) },
    { paragraph: '718-10-50-2(f)(2)(iv)', item: 'Risk-free rate', value: range(optionValuations.map((v) => v.riskFreeRate ?? 0)) },
    { paragraph: '718-10-50-2(h)(2)', item: 'Modifications: incremental compensation cost', value: round2(mods.reduce((s, x) => s + x.incrementalCost, 0)) },
    { paragraph: '718-10-50-2(h)(2)', item: 'Modifications: units affected', value: mods.reduce((s, x) => s + x.unitsAffected, 0) },
    { paragraph: '718-10-50-2(i)', item: 'Unrecognized compensation cost for nonvested awards', value: unrecognized },
    { paragraph: '718-10-50-2(i)', item: 'Weighted-average recognition period (years)', value: waYears },
    {
      paragraph: '718-10-50-2(m)',
      item: 'Forfeiture policy',
      value: policy.forfeitures === 'as-occur' ? 'Forfeitures are recognized as they occur.' : 'Forfeitures are estimated and trued up to actual at vesting.',
    },
  ]

  const notes = [
    'Valuation inputs (share price, volatility, risk-free rate, dividend yield, expected term, forfeiture estimates, performance probabilities, modification fair values) are the preparer’s inputs and need audit support.',
    `Attribution: ${policy.attribution === 'graded' ? 'straight-line per separately vesting tranche' : 'straight-line over the whole award, at least the grant-date value vested to date'} (ASC 718-10-35-8).`,
    'Cost is attributed by whole days of service, evaluated at the end of each day; periods are differences of cumulatives rounded to cents.',
    'The weighted-average recognition period weights each tranche’s unrecognized cost by the time to its vest date (the whole award’s last vest date under straight-line).',
  ]
  if (models.some((m) => m.liability))
    notes.push('Cash-settled SARs are remeasured at each supplied remeasurement date; their liability is excluded from unrecognized equity cost.')
  if (!intrinsicKnown) notes.push('An exercise without sharePrice leaves the exercised intrinsic value unreported.')
  if (input.report.sharePriceAtEnd === undefined && optionRfs.length > 0)
    notes.push('No sharePriceAtEnd: aggregate intrinsic values are not computed.')
  if (models.some((m) => m.g.tranches.some((t) => t.conditionId) && !(m.g.performance ?? []).length))
    notes.push('A tranche with a performance condition and no assessment accrues nothing until an assessment says probable (ASC 718-10-25-20).')
  if (earlyRows.length > 0)
    notes.push(
      'Early exercises are not substantive (ASC 718-10-55-31(a)): cost continues over the original vesting, the units count as exercised when they vest, and the exercise price received is a liability until then. Unvested early-exercised shares are excluded from basic EPS (ASC 260-10-45-13); a forfeiture takes units not early-exercised first, then repurchases early-exercised shares.',
    )
  if (splits.length > 0)
    notes.push(
      'Share splits after grant are restated retroactively: units, exercise prices and per-unit fair values for every period, total cost unchanged (SAB Topic 4C; ASC 260-10-55-12). No modification accounting is applied for an antidilution adjustment that leaves fair value, vesting and classification unchanged (ASC 718-20-35-2A, 35-6); record any value-changing adjustment as a modify event.',
    )
  if (splits.some((sp) => sp.grantsNotAdjusted.length > 0))
    notes.push('A grant not adjusted for a split keeps its units and exercise price; its holders bear the dilution and no cost changes.')
  if (mods.some((x) => x.kind === 'change-vesting' && (x.modificationType === 'I' || x.modificationType === 'II')))
    notes.push(
      'Vesting changes use Method 2 of the FASB Statement 123R Resource Group (May 26, 2005): remaining cost over the new remaining service period, with grant-date cost kept for units forfeited after their original vest date. Disclose the method.',
    )
  if (mods.some((x) => x.modificationType === 'IV'))
    notes.push('A Type IV modification has no expected cost at the modification date; the modified award’s fair value accrues once an assessment says the modified condition is probable (ASC 718-20-55-118 to 55-119).')
  if (framework === 'ifrs') notes.push(`IFRS 2 mode: graded attribution and estimated forfeitures enforced. ${IFRS2_SOURCE}.`)

  return {
    framework,
    policy,
    valuations: built.map((b) => b.valuation),
    periods,
    grantPeriods,
    totalExpense: total,
    modifications: mods,
    splits,
    earlyExercise: earlyRows,
    taxEffects: computeTaxEffects(models, bounds, cum, input.tax, to, framework, policy),
    eps: computeEps(models, policy, input.eps, input.splits ?? [], framework),
    optionRollForwards: optionRfs,
    nonvestedRollForward: nonvested,
    disclosures,
    unrecognizedCost: unrecognized,
    weightedAverageRecognitionYears: waYears,
    ifrsDifferences: IFRS2_DIFFERENCES,
    needsReview: true,
    notes,
  }
}
