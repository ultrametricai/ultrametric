// Venture fund economics: the whole-fund and deal-by-deal distribution waterfalls (return of
// capital, preferred return, GP catch-up, carried interest split), carry escrow and the clawback
// test, management fee installments with offsets, and pro rata capital calls with excused
// partners.
//
// This is the fund's own waterfall, between its limited partners and its general partner.
// waterfall.ts is the portfolio company's, between its shareholders.
//
// Sources (each formula's doc comment names the one it uses):
// - ILPA Model Limited Partnership Agreement (Whole of Fund), Term Sheet, July 2020
//   (https://ilpa.org/wp-content/uploads/2020/07/ILPA-Model-LPA-Term-Sheet-WOF-Version.pdf,
//   read 2026-12-30): Preferred Return, Distributions/Waterfall, Management Fee, Management
//   Fee Offset, General Partner Clawback, and the excused-investor drawdown terms.
// - ILPA Model Limited Partnership Agreement (Deal-by-Deal Waterfall), July 2020
//   (https://ilpa.org/wp-content/uploads/2020/07/ILPA-Model-Limited-Parnership-Agreement-Deal-By-Deal.pdf,
//   read 2026-12-31 and 2027-01-01): § 1.1 Disposition, Preferred Return, Realized Investment and
//   Unrealized Loss, § 14.3 the tiers, § 14.7.1 the clawback, § 14.7.2 the interim clawback,
//   § 14.7.3 the escrow, and § 18.3.2 winding-up priority.
// - LeverVenture, "European Waterfall vs American Waterfall: Worked Example"
//   (https://www.leverventure.com/insights/growth-equity/european-and-american-waterfalls, read
//   2026-12-31): a $100 million fund with four deals, one written off, and a $5 million clawback.
// - Covercy, "What's the difference between an American and a European waterfall?"
//   (https://www.covercy.com/learn/american-vs-european-waterfall/, read 2026-12-31): two deals
//   with no catch-up.
// - Umbrex, "Deal-by-Deal Distribution Waterfall"
//   (https://umbrex.com/resources/frameworks/private-equity-frameworks/deal-by-deal-distribution-waterfall/,
//   read 2026-12-31): $1 million of carry on the first deal, 30% of it in escrow, all owed back.
// - ILPA, "Capital Calls & Distribution Notices" best practices, version 1.1
//   (https://ilpa.org/wp-content/uploads/2019/05/ILPA-Best-Practices-Capital-Calls-Distribution-Notices_Version-1.1.pdf,
//   read 2026-12-30): the sample letter's fee offset, $3,000,000 gross less 50% of
//   $1,000,000 of monitoring fees = $2,500,000.
// - EisnerAmper, "Calculating Waterfall Distributions When the General Partner Has
//   Committed Capital"
//   (https://www.eisneramper.com/insights/real-estate/waterfall-distributions-general-partners-committed-capital-0724/,
//   read 2026-12-30): the $3,000 distribution with a 10% GP commitment.
// - FundCount, "Distribution Waterfalls Explained: The Four Tiers"
//   (https://www.fundcount.com/private-equity-waterfall/) and "The GP Catch-Up Clause Explained"
//   (https://www.fundcount.com/gp-catch-up/), both read 2026-12-30: $100 million for five
//   years at 8% compounded annually, at five outcomes and under four catch-up terms.
// - AngelList, "Venture Capital Fee Economics" (https://www.angellist.com/learn/management-fees)
//   and "How Do Capital Calls Work?" (https://www.angellist.com/learn/capital-calls), both read
//   2026-12-30: a $5 million fund's fee and its two distributions with no preferred return;
//   the first two drawdowns on a $100,000 commitment.
// - Ryan O'Connell, "Private-Fund Distribution Waterfalls: Preferred Returns, Catch-Up and
//   Carried Interest"
//   (https://ryanoconnellfinance.com/private-equity-distribution-waterfall/, read
//   2026-12-30): two exits at 8% simple, and the same deals paid deal by deal, where the GP
//   owes back $200,000.
//
// Conventions stated here rather than taken from a source:
// - Time is measured in years from the first contribution: whole anniversaries plus the
//   remaining days over the days in that year, so five years at 8% compounds to exactly
//   1.08^5. Annual compounding between anniversaries is (1 + rate)^years.
// - On one date, contributions count before distributions.
// - Payments are whole cents. Amounts shared between partners use the largest remainder.
// - Every limited partner contributes and receives in proportion to its commitment, so one
//   waterfall serves them all. Side letters, defaults and excused investments break that and
//   need a waterfall per partner.
// The limited partnership agreement controls. Educational model, not legal, tax or
// investment advice: needsReview on every result.
// ---------------------------------------------------------------------------

import { z } from 'zod'
import { addMonthsClamped, parseIso } from './calendar'
import { entrySpec } from './entryValidation'
import { allocateCents, allocateCentsCapped } from './waterfall'

const DAY_MS = 86_400_000

const fail = (message: string): never => {
  throw new RangeError(message)
}

/** Dollars to whole cents, refusing negatives and amounts too large to hold exactly. */
function toCents(dollars: number, what: string): number {
  if (!(dollars >= 0)) fail(`${what} must be >= 0`)
  const cents = Math.round(dollars * 100)
  if (!Number.isSafeInteger(cents)) fail(`${what} is too large`)
  return cents
}

const dollars = (cents: number) => cents / 100
const sum = (values: readonly number[]) => values.reduce((n, v) => n + v, 0)

function percent(value: number, what: string, max = 100): number {
  if (!(value >= 0 && value <= max)) fail(`${what} must be between 0 and ${max}`)
  return value / 100
}

function carryTerms(terms: { carryPct: number; catchUpPct: number }) {
  const carry = percent(terms.carryPct, 'carryPct')
  const catchUp = percent(terms.catchUpPct, 'catchUpPct')
  if (carry >= 1) fail('carryPct must be below 100')
  if (catchUp > 0 && catchUp <= carry) fail('catchUpPct must be 0 or above carryPct: at or below it the catch-up never ends')
  return { carry, catchUp }
}

function uniqueIds(ids: readonly string[]): void {
  if (new Set(ids).size !== ids.length) fail('each partner may appear once')
}

/** Splits whole cents by weight and returns whole cents that sum to the total. */
const splitCents = (cents: number, weights: readonly number[]) =>
  allocateCents(cents / 100, weights).map((x) => Math.round(x * 100))

// ---------------------------------------------------------------------------
// Distribution waterfall
// ---------------------------------------------------------------------------

export interface FundPartner {
  id: string
  /** Capital commitment in dollars: the partner's share of every contribution and distribution. */
  commitment: number
  /** The general partner's own commitment (and its affiliates'). It receives its pro rata
   * share of each distribution and bears no carried interest. Default false. */
  affiliated?: boolean
}

export interface FundCashFlow {
  /** ISO date. */
  date: string
  /** Dollars for the whole fund, including any affiliated share. */
  amount: number
}

export interface FundTerms {
  /** Annual preferred return, percent. 0 for a fund without one. */
  preferredReturnPct: number
  /** 'annual' (default): unpaid preferred return compounds. 'simple': it accrues on
   * unreturned capital only. */
  compounding?: 'annual' | 'simple'
  /** The GP's share of each dollar in the catch-up tier: 100 is a full catch-up, 0 is none (a
   * hard hurdle). A partial catch-up must exceed carryPct, or it would never end. */
  catchUpPct: number
  /** Carried interest, percent of profit. */
  carryPct: number
}

export interface FundWaterfallInput {
  terms: FundTerms
  partners: FundPartner[]
  /** Every contribution, including those that paid fees and expenses. */
  contributions: FundCashFlow[]
  distributions: FundCashFlow[]
  /** ISO date for the closing balances (default: the last cash flow). */
  asOf?: string
}

const cashFlow = z.object({ date: z.string(), amount: z.number() })
export const FundWaterfallInputSchema = z.object({
  terms: z.object({
    preferredReturnPct: z.number(),
    compounding: z.enum(['annual', 'simple']).optional(),
    catchUpPct: z.number(),
    carryPct: z.number(),
  }),
  partners: z.array(z.object({ id: z.string().min(1), commitment: z.number(), affiliated: z.boolean().optional() })),
  contributions: z.array(cashFlow),
  distributions: z.array(cashFlow),
  asOf: z.string().optional(),
})

/** Registered entrypoint arguments (open-modules/registry.json). */
export const fundWaterfallEntry = entrySpec('fundWaterfall', [{ name: 'input', schema: FundWaterfallInputSchema }])

export interface FundDistributionRow {
  date: string
  amount: number
  /** Paid to affiliated partners on their own commitments, outside the tiers. */
  affiliated: number
  returnOfCapital: number
  preferredReturn: number
  catchUp: { limitedPartners: number; carry: number }
  split: { limitedPartners: number; carry: number }
  /** All tiers' payments to the limited partners. */
  limitedPartners: number
  /** Carried interest paid to the general partner. */
  carry: number
  /** The limited partners' unreturned capital after this distribution. */
  unreturnedCapital: number
  /** Their accrued and unpaid preferred return after this distribution. */
  unpaidPreferredReturn: number
}

export interface FundWaterfallReport {
  distributions: FundDistributionRow[]
  partners: { id: string; affiliated: boolean; contributed: number; distributed: number }[]
  /** The limited partners' totals, which the carry terms apply to. Affiliated partners are excluded. */
  totals: {
    contributed: number
    limitedPartners: number
    carry: number
    /** Preferred return accrued to asOf, paid or not (gpClawback takes it). */
    preferredReturnAccrued: number
    /** Distributions (including carry) less contributions; negative for a loss. */
    profit: number
    /** Carry as a percentage of profit, or null when there is no profit. */
    carryPctOfProfit: number | null
  }
  asOf: string
  unreturnedCapital: number
  unpaidPreferredReturn: number
  needsReview: true
  notes: string[]
}

/** Years from `start` to `date`: whole anniversaries, then days over the days in that year. */
function yearsSince(start: string, date: string): number {
  const t = parseIso(date, 'date').getTime()
  let years = parseIso(date, 'date').getUTCFullYear() - parseIso(start, 'date').getUTCFullYear()
  if (parseIso(addMonthsClamped(start, years * 12), 'date').getTime() > t) years -= 1
  const from = parseIso(addMonthsClamped(start, years * 12), 'date').getTime()
  const to = parseIso(addMonthsClamped(start, (years + 1) * 12), 'date').getTime()
  return years + Math.round((t - from) / DAY_MS) / Math.round((to - from) / DAY_MS)
}

/**
 * Runs a whole-fund (European) waterfall over dated contributions and distributions.
 *
 * Each distribution is first apportioned to the partners; an affiliated partner's share goes
 * straight to it (ILPA term sheet, Distributions/Waterfall: "Amounts apportioned to
 * Affiliated Partners will be distributed to that Affiliated Partner"; EisnerAmper Section
 * 1.1). The rest passes the four ILPA tiers:
 * 1. To the limited partners until cumulative distributions equal their contributions.
 * 2. To them until they have the Preferred Return, "compounded annually and calculated daily"
 *    from receipt of each contribution until it is distributed.
 * 3. catchUpPct to the GP and the rest to the limited partners until the GP holds carryPct of
 *    the distributions under tiers 2 and 3. With L and G the profit distributions so far to
 *    each side, k the carry and c the catch-up, the tier is X = (k(L + G) − G) ÷ (c − k). On a
 *    first distribution that is FundCount's "Carry rate × Preferred return ÷ (Catch-up rate −
 *    Carry rate)".
 * 4. carryPct to the GP and the rest to the limited partners.
 * L and G are cumulative over the fund, so a capital call after carry has been paid reopens
 * tiers 1 and 2 before the GP shares again.
 */
export function fundWaterfall(input: FundWaterfallInput): FundWaterfallReport {
  fundWaterfallEntry.validate(input)
  const { terms, partners } = input
  const rate = percent(terms.preferredReturnPct, 'preferredReturnPct')
  const { carry, catchUp } = carryTerms(terms)
  uniqueIds(partners.map((p) => p.id))
  const weights = partners.map((p) => toCents(p.commitment, `${p.id}: commitment`))
  const isLp = partners.map((p) => !p.affiliated)
  const lpWeights = weights.map((w, i) => (isLp[i] ? w : 0))
  if (!(sum(lpWeights) > 0)) fail('at least one limited partner needs a commitment')
  if (input.contributions.length === 0) fail('at least one contribution is required')

  const flows = [
    ...input.contributions.map((f) => ({ ...f, kind: 'contribution' as const })),
    ...input.distributions.map((f) => ({ ...f, kind: 'distribution' as const })),
  ].map((f) => ({ ...f, cents: toCents(f.amount, `${f.kind} on ${f.date}`), time: parseIso(f.date, f.kind).getTime() }))
  // Sorting is stable, so contributions stay ahead of distributions on the same date.
  flows.sort((a, b) => a.time - b.time)
  const start = flows[0]!
  if (start.kind !== 'contribution') fail('the first cash flow must be a contribution')
  const last = flows[flows.length - 1]!
  const asOf = input.asOf ?? last.date
  if (parseIso(asOf, 'asOf').getTime() < last.time) fail('asOf is before the last cash flow')

  const contributed = partners.map(() => 0)
  const distributed = partners.map(() => 0)
  const add = (target: number[], parts: readonly number[]) => parts.forEach((x, i) => (target[i]! += x))
  let unreturned = 0
  let preferred = 0 // accrued and unpaid, in fractional cents
  let preferredPaid = 0
  let lpProfit = 0
  let gpCarry = 0
  let cumulativeCatchUp = 0
  let cumulativeSplit = 0
  let clock = 0
  const accrueTo = (date: string) => {
    const now = yearsSince(start.date, date)
    preferred +=
      terms.compounding === 'simple'
        ? unreturned * rate * (now - clock)
        : (unreturned + preferred) * (Math.pow(1 + rate, now - clock) - 1)
    clock = now
  }

  const rows: FundDistributionRow[] = []
  for (const flow of flows) {
    accrueTo(flow.date)
    const parts = splitCents(flow.cents, weights)
    const forLps = sum(parts.filter((_, i) => isLp[i]))
    if (flow.kind === 'contribution') {
      add(contributed, parts)
      unreturned += forLps
      continue
    }
    let left = forLps
    const pay = (cents: number) => {
      const paid = Math.min(left, Math.max(0, Math.round(cents)))
      left -= paid
      return paid
    }
    const returnOfCapital = pay(unreturned)
    unreturned -= returnOfCapital
    const preferredReturn = pay(preferred)
    // Drop the fraction of a cent that rounding leaves once the tier is paid in full.
    preferred = preferredReturn >= Math.round(preferred) ? 0 : preferred - preferredReturn
    preferredPaid += preferredReturn
    lpProfit += preferredReturn

    const catchUpTotal = catchUp > 0 ? pay((carry * (lpProfit + gpCarry) - gpCarry) / (catchUp - carry)) : 0
    // Round each tier cumulatively to avoid carrying the same rounding error on every payout.
    const catchUpCarry = Math.round((cumulativeCatchUp + catchUpTotal) * catchUp) - Math.round(cumulativeCatchUp * catchUp)
    cumulativeCatchUp += catchUpTotal
    const splitTotal = left
    const splitCarry = Math.round((cumulativeSplit + splitTotal) * carry) - Math.round(cumulativeSplit * carry)
    cumulativeSplit += splitTotal
    const carried = catchUpCarry + splitCarry
    const lpShare = forLps - carried
    lpProfit += catchUpTotal - catchUpCarry + splitTotal - splitCarry
    gpCarry += carried
    add(distributed, parts.map((x, i) => (isLp[i] ? 0 : x)))
    add(distributed, splitCents(lpShare, lpWeights))
    rows.push({
      date: flow.date,
      amount: dollars(flow.cents),
      affiliated: dollars(flow.cents - forLps),
      returnOfCapital: dollars(returnOfCapital),
      preferredReturn: dollars(preferredReturn),
      catchUp: { limitedPartners: dollars(catchUpTotal - catchUpCarry), carry: dollars(catchUpCarry) },
      split: { limitedPartners: dollars(splitTotal - splitCarry), carry: dollars(splitCarry) },
      limitedPartners: dollars(lpShare),
      carry: dollars(carried),
      unreturnedCapital: dollars(unreturned),
      unpaidPreferredReturn: dollars(Math.round(preferred)),
    })
  }
  accrueTo(asOf)

  const lpContributed = sum(contributed.filter((_, i) => isLp[i]))
  const lpDistributed = sum(distributed.filter((_, i) => isLp[i]))
  const profit = lpDistributed + gpCarry - lpContributed
  return {
    distributions: rows,
    partners: partners.map((p, i) => ({
      id: p.id,
      affiliated: !isLp[i],
      contributed: dollars(contributed[i]!),
      distributed: dollars(distributed[i]!),
    })),
    totals: {
      contributed: dollars(lpContributed),
      limitedPartners: dollars(lpDistributed),
      carry: dollars(gpCarry),
      preferredReturnAccrued: dollars(preferredPaid + Math.round(preferred)),
      profit: dollars(profit),
      carryPctOfProfit: profit > 0 ? (gpCarry / profit) * 100 : null,
    },
    asOf,
    unreturnedCapital: dollars(unreturned),
    unpaidPreferredReturn: dollars(Math.round(preferred)),
    needsReview: true,
    notes: [
      'The partnership agreement controls the tiers, the preferred return convention and what counts as a contribution.',
      'Whole-fund waterfall: carry is paid only after all contributions to date and the preferred return on them. Recallable distributions and tax distributions are not modeled.',
      'Partners share in proportion to their commitments. Side letters, defaults and excused investments need a waterfall per partner.',
    ],
  }
}

// ---------------------------------------------------------------------------
// Clawback
// ---------------------------------------------------------------------------

export interface ClawbackInput {
  /** The limited partners' total contributions, in dollars. */
  contributed: number
  /** Distributions the limited partners received, in dollars. */
  distributed: number
  /** Preferred return accrued on their contributions, paid or not (fundWaterfall's
   * totals.preferredReturnAccrued). */
  preferredReturnAccrued: number
  /** Carried interest the general partner received, in dollars. */
  carryReceived: number
  /** Taxes paid or payable on the carry, which cap the repayment. Default 0. */
  carryTaxes?: number
  carryPct: number
  /** As in FundTerms: 0 is a hard hurdle, otherwise above carryPct. */
  catchUpPct: number
}

export const gpClawbackEntry = entrySpec('gpClawback', [
  {
    name: 'input',
    schema: z.object({
      contributed: z.number(),
      distributed: z.number(),
      preferredReturnAccrued: z.number(),
      carryReceived: z.number(),
      carryTaxes: z.number().optional(),
      carryPct: z.number(),
      catchUpPct: z.number(),
    }),
  },
])

export interface ClawbackReport {
  /** The carry the terms allow on the fund's cumulative result. */
  carryEntitlement: number
  excessCarry: number
  /** What the limited partners lack of their contributions plus preferred return. */
  limitedPartnerShortfall: number
  /** Carry received less taxes on it: the most the GP repays. */
  afterTaxCarry: number
  clawback: number
  needsReview: true
  notes: string[]
}

/**
 * The amount the GP owes back, per the ILPA term sheet (General Partner Clawback): the lesser
 * of (3) the greater of the excess carry and the limited partners' shortfall and (4) the carry
 * received less the taxes on it.
 *
 * Excess carry is what the GP received above what it "should have received". That entitlement
 * runs the cumulative result through the tiers once. With profit P (all distributions, carry
 * included, less contributions), preferred return A, carry k and catch-up c, it is 0 up to
 * P = A, then the lesser of k × P and c × (P − A), or k × (P − A) with no catch-up.
 * The shortfall is contributions plus preferred return less distributions received.
 */
function carryEntitlementCents(profit: number, preferred: number, carry: number, catchUp: number): number {
  const overHurdle = Math.max(0, profit - preferred)
  return Math.round(catchUp > 0 ? Math.min(carry * Math.max(0, profit), catchUp * overHurdle) : carry * overHurdle)
}

export function gpClawback(input: ClawbackInput): ClawbackReport {
  gpClawbackEntry.validate(input)
  const contributed = toCents(input.contributed, 'contributed')
  const distributed = toCents(input.distributed, 'distributed')
  const preferred = toCents(input.preferredReturnAccrued, 'preferredReturnAccrued')
  const received = toCents(input.carryReceived, 'carryReceived')
  const taxes = toCents(input.carryTaxes ?? 0, 'carryTaxes')
  if (taxes > received) fail('carryTaxes exceed carryReceived')
  const { carry, catchUp } = carryTerms(input)
  const profit = distributed + received - contributed
  const entitlement = carryEntitlementCents(profit, preferred, carry, catchUp)
  const excess = Math.max(0, received - entitlement)
  const shortfall = Math.max(0, contributed + preferred - distributed)
  const afterTax = received - taxes
  return {
    carryEntitlement: dollars(entitlement),
    excessCarry: dollars(excess),
    limitedPartnerShortfall: dollars(shortfall),
    afterTaxCarry: dollars(afterTax),
    clawback: dollars(Math.min(Math.max(excess, shortfall), afterTax)),
    needsReview: true,
    notes: [
      'The partnership agreement controls when the clawback is tested, who guarantees it and how taxes are counted. An escrow, if there is one, pays first.',
    ],
  }
}

// ---------------------------------------------------------------------------
// Deal-by-deal waterfall
// ---------------------------------------------------------------------------

export interface FundInvestment {
  id: string
  /** Contributions that funded this investment's cost, for the whole fund. */
  contributions: FundCashFlow[]
  /** Unrealized loss by date: `amount` is the cost above the investment's value from that date
   * on, replacing any earlier figure, so 0 reverses a write-down. Ignored once the investment
   * has paid a distribution, because its whole cost then counts. */
  writeDowns?: FundCashFlow[]
}

export interface DealDistribution extends FundCashFlow {
  /** The investment sold or otherwise disposed of to generate these proceeds. */
  investmentId: string
}

export interface DealByDealInput {
  terms: FundTerms
  partners: FundPartner[]
  investments: FundInvestment[]
  /** Contributions that funded fund expenses, including the management fee. */
  expenses?: FundCashFlow[]
  distributions: DealDistribution[]
  /** Percentage of carry held in escrow (default 0; ILPA brackets 30). */
  escrowPct?: number
  /** Taxes paid or payable on the carry, net of any tax benefit from repayment. Default 0. */
  carryTaxes?: number
  /** ISO date for the escrow and clawback figures (default: the last cash flow). */
  asOf?: string
}

export const DealByDealInputSchema = z.object({
  terms: FundWaterfallInputSchema.shape.terms,
  partners: FundWaterfallInputSchema.shape.partners,
  investments: z.array(
    z.object({ id: z.string().min(1), contributions: z.array(cashFlow), writeDowns: z.array(cashFlow).optional() }),
  ),
  expenses: z.array(cashFlow).optional(),
  distributions: z.array(cashFlow.extend({ investmentId: z.string().min(1) })),
  escrowPct: z.number().optional(),
  carryTaxes: z.number().optional(),
  asOf: z.string().optional(),
})

export const dealByDealWaterfallEntry = entrySpec('dealByDealWaterfall', [{ name: 'input', schema: DealByDealInputSchema }])

export interface DealDistributionRow {
  date: string
  investmentId: string
  amount: number
  affiliated: number
  /** Contributions tier 1 covers at this date: realized cost, unrealized losses and expenses. */
  capitalBase: number
  returnOfCapital: number
  preferredReturn: number
  /** The limited partners' side includes any amount paid to them alone because the GP was ahead. */
  catchUp: { limitedPartners: number; carry: number }
  split: { limitedPartners: number; carry: number }
  limitedPartners: number
  carry: number
  /** The part of this distribution's carry held in escrow. */
  escrowed: number
  /** Escrow paid to the GP on this date because the release test had been met. */
  escrowReleased: number
}

export interface DealByDealReport {
  distributions: DealDistributionRow[]
  /** The limited partners' and GP's totals. Affiliated partners are excluded. */
  totals: { contributed: number; limitedPartners: number; carry: number; profit: number }
  escrow: { balance: number; released: boolean }
  /** Clawback exposure from actual cash flows through asOf. Includes no value for unsold assets. */
  clawback: ClawbackReport & {
    /** Preferred return accrued on all contributions, given what the limited partners received. */
    preferredReturnAccrued: number
    fromEscrow: number
    fromGeneralPartner: number
  }
  asOf: string
  needsReview: true
  notes: string[]
}

/**
 * Runs a deal-by-deal (American) waterfall, per § 14.3 of the ILPA deal-by-deal model agreement.
 * Each investment's proceeds are apportioned to the partners, and the limited partners' part
 * passes four tiers, all cumulative across the fund's investments:
 * 1. To them until they have the contributions that funded this investment, "each Realized
 *    Investment", "aggregate Unrealized Losses" and fund expenses. An investment counts as
 *    realized from its first disposition, which can be the sale of part of the investment.
 * 2. To them until they have the preferred return on those contributions, from the date of each.
 *    An investment that enters the base late brings its return since it was funded.
 * 3. To the GP until it holds carryPct of all distributions above the tier 1 contributions.
 *    With that excess E, carry already allocated G, carry k and catch-up c, the tier is
 *    (kE − G) ÷ (c − k). When G is above kE, which a reversed write-down can cause, the tier pays
 *    "100% to such Partner" until it is not. With no catch-up, E leaves out the preferred return.
 * 4. carryPct to the GP and the rest to the limited partners.
 *
 * § 14.7.3 holds escrowPct of the carry until the limited partners have received their
 * commitments plus the preferred return on all contributions. Escrow releases on the payout
 * that meets that threshold. The § 14.7.1 cash-flow estimate tests the whole fund and applies
 * the escrow balance first. For an interim clawback with remaining asset values kept separate from actual
 * cash flows, call `interimClawback`.
 *
 * An agreement where every deal stands alone, with no make-up of other deals' losses, is
 * fundWaterfall run on each deal.
 */
export function dealByDealWaterfall(input: DealByDealInput): DealByDealReport {
  return replayDealByDealWaterfall(input).report
}

function replayDealByDealWaterfall(input: DealByDealInput) {
  dealByDealWaterfallEntry.validate(input)
  const { terms, partners, investments } = input
  const rate = percent(terms.preferredReturnPct, 'preferredReturnPct')
  const { carry, catchUp } = carryTerms(terms)
  const escrowRate = percent(input.escrowPct ?? 0, 'escrowPct')
  uniqueIds(partners.map((p) => p.id))
  if (new Set(investments.map((i) => i.id)).size !== investments.length) fail('each investment may appear once')
  const weights = partners.map((p) => toCents(p.commitment, `${p.id}: commitment`))
  const lpPart = (cents: number) => sum(splitCents(cents, weights).filter((_, i) => !partners[i]!.affiliated))
  const lpCommitment = sum(weights.filter((_, i) => !partners[i]!.affiliated))
  if (!(lpCommitment > 0)) fail('at least one limited partner needs a commitment')

  const read = (flows: readonly FundCashFlow[], what: string) =>
    flows
      .map((f) => ({ date: f.date, time: parseIso(f.date, what).getTime(), cents: lpPart(toCents(f.amount, `${what} on ${f.date}`)) }))
      .sort((a, b) => a.time - b.time)
  type Flow = ReturnType<typeof read>[number]
  const deals = investments.map((inv) => ({
    id: inv.id,
    cost: read(inv.contributions, `${inv.id}: contribution`),
    losses: read(inv.writeDowns ?? [], `${inv.id}: writeDowns`),
    realizedAt: Infinity,
  }))
  const expenses = read(input.expenses ?? [], 'expenses')
  const contributions = [...expenses, ...deals.flatMap((d) => d.cost)].sort((a, b) => a.time - b.time)
  const start = contributions[0] ?? fail('at least one contribution is required')
  const distributions = input.distributions
    .map((d) => ({ ...d, cents: toCents(d.amount, `distribution on ${d.date}`), time: parseIso(d.date, 'distribution').getTime() }))
    .sort((a, b) => a.time - b.time)
  const last = [...contributions, ...deals.flatMap((d) => d.losses), ...distributions].reduce((a, b) => (b.time > a.time ? b : a))
  const asOf = input.asOf ?? last.date
  if (parseIso(asOf, 'asOf').getTime() < last.time) fail('asOf is before the last cash flow')
  const upTo = (flows: readonly Flow[], time: number) => flows.filter((f) => f.time <= time)

  for (const d of deals) {
    for (const loss of d.losses) {
      if (loss.cents > sum(upTo(d.cost, loss.time).map((f) => f.cents))) fail(`${d.id}: a write-down exceeds the cost to date`)
    }
  }

  const paid: { date: string; time: number; capital: number; preferred: number }[] = []
  const rows: DealDistributionRow[] = []

  /** Tier 1's contributions at a date, in fractional cents: an unrealized loss takes the same
   * share of each contribution to its investment. */
  const capitalBase = (time: number) => [
    ...upTo(expenses, time),
    ...deals.flatMap((d) => {
      const cost = upTo(d.cost, time)
      if (d.realizedAt <= time) return cost
      const loss = upTo(d.losses, time).at(-1)?.cents ?? 0
      return loss > 0 ? cost.map((f) => ({ ...f, cents: (f.cents * loss) / sum(cost.map((c) => c.cents)) })) : []
    }),
  ]

  /** Unpaid preferred return on `base` at a date, less every tier 1 and tier 2 payment so far.
   * Replayed from the start, because an investment brings its earlier contributions with it. */
  const unpaidPreferred = (base: readonly Flow[], date: string) => {
    let capital = 0
    let preferred = 0
    let clock = 0
    const accrueTo = (to: string) => {
      const now = yearsSince(start.date, to)
      const owed = Math.max(0, capital)
      preferred +=
        terms.compounding === 'simple'
          ? owed * rate * (now - clock)
          : (owed + Math.max(0, preferred)) * (Math.pow(1 + rate, now - clock) - 1)
      clock = now
    }
    const events = [
      ...base.map((f) => ({ date: f.date, time: f.time, capital: f.cents, preferred: 0 })),
      ...paid.map((p) => ({ date: p.date, time: p.time, capital: -p.capital, preferred: -p.preferred })),
    ].sort((a, b) => a.time - b.time)
    for (const e of events) {
      accrueTo(e.date)
      capital += e.capital
      preferred += e.preferred
    }
    accrueTo(date)
    return Math.max(0, preferred)
  }

  /** The limited partners' preferred return on all contributions, given what they received. */
  const fundPreferredReturn = (date: string) => {
    const time = parseIso(date, 'date').getTime()
    return fundWaterfall({
      terms: { ...terms, catchUpPct: 0, carryPct: 0 },
      partners: [{ id: 'limited partners', commitment: 1 }],
      contributions: upTo(contributions, time).map((f) => ({ date: f.date, amount: dollars(f.cents) })),
      distributions: rows.map((r) => ({ date: r.date, amount: r.limitedPartners })),
      asOf: date,
    }).totals.preferredReturnAccrued
  }

  let capitalPaid = 0
  let preferredPaid = 0
  let distributed = 0 // to the limited partners and the GP together
  let catchUpPaid = 0
  let splitPaid = 0
  let carried = 0
  let escrow = 0
  let released = false
  const allocate = (forLps: number, baseTotal: number, preferredDue: number) => {
    let left = forLps
    const pay = (amount: number) => {
      const x = Math.min(left, Math.max(0, Math.round(amount)))
      left -= x
      return x
    }
    const returnOfCapital = pay(baseTotal - capitalPaid)
    const preferredReturn = pay(preferredDue)

    // Carry owed so far, unrounded, so that splitting a distribution into rows changes nothing.
    const owed = catchUpPaid * catchUp + splitPaid * carry
    const excess = distributed + returnOfCapital + preferredReturn - baseTotal - (catchUp > 0 ? 0 : preferredPaid + preferredReturn)
    const behind = carry * excess - owed
    // A shortfall under a cent is the rounding of an earlier catch-up.
    const restored = behind < -1 ? pay(-behind / carry) : 0
    const catchUpTotal = catchUp > 0 ? pay(behind / (catchUp - carry)) : 0
    const splitTotal = left
    const catchUpCarry = Math.round((catchUpPaid + catchUpTotal) * catchUp) - Math.round(catchUpPaid * catchUp)
    const splitCarry = Math.round((splitPaid + splitTotal) * carry) - Math.round(splitPaid * carry)
    return { returnOfCapital, preferredReturn, restored, catchUpTotal, catchUpCarry, splitTotal, splitCarry }
  }

  for (const flow of distributions) {
    const deal = deals.find((d) => d.id === flow.investmentId) ?? fail(`unknown investment ${flow.investmentId}`)
    if (upTo(deal.cost, flow.time).length === 0) fail(`${deal.id}: a distribution comes before its first contribution`)
    deal.realizedAt = Math.min(deal.realizedAt, flow.time)

    const forLps = lpPart(flow.cents)
    const base = capitalBase(flow.time)
    const baseTotal = sum(base.map((f) => f.cents))
    const { returnOfCapital, preferredReturn, restored, catchUpTotal, catchUpCarry, splitTotal, splitCarry } =
      allocate(forLps, baseTotal, unpaidPreferred(base, flow.date))
    capitalPaid += returnOfCapital
    preferredPaid += preferredReturn
    paid.push({ date: flow.date, time: flow.time, capital: returnOfCapital, preferred: preferredReturn })
    catchUpPaid += catchUpTotal
    splitPaid += splitTotal
    distributed += forLps

    const rowCarry = catchUpCarry + splitCarry
    const escrowed = released ? 0 : Math.round((carried + rowCarry) * escrowRate) - Math.round(carried * escrowRate)
    carried += rowCarry
    escrow += escrowed
    const row: DealDistributionRow = {
      date: flow.date,
      investmentId: deal.id,
      amount: dollars(flow.cents),
      affiliated: dollars(flow.cents - forLps),
      capitalBase: dollars(Math.round(baseTotal)),
      returnOfCapital: dollars(returnOfCapital),
      preferredReturn: dollars(preferredReturn),
      catchUp: { limitedPartners: dollars(restored + catchUpTotal - catchUpCarry), carry: dollars(catchUpCarry) },
      split: { limitedPartners: dollars(splitTotal - splitCarry), carry: dollars(splitCarry) },
      limitedPartners: dollars(forLps - rowCarry),
      carry: dollars(rowCarry),
      escrowed: dollars(escrowed),
      escrowReleased: 0,
    }
    rows.push(row)
    const lpReceipts = distributed - carried
    if (escrowRate > 0 && !released && lpReceipts >= lpCommitment &&
        lpReceipts - lpCommitment >= toCents(fundPreferredReturn(flow.date), 'preferred return')) {
      released = true
      row.escrowReleased = dollars(escrow)
      escrow = 0
    }
  }

  const contributed = sum(contributions.map((f) => f.cents))
  const preferredReturnAccrued = fundPreferredReturn(asOf)
  const claw = gpClawback({
    contributed: dollars(contributed),
    distributed: dollars(distributed - carried),
    preferredReturnAccrued,
    carryReceived: dollars(carried),
    carryTaxes: input.carryTaxes,
    carryPct: terms.carryPct,
    catchUpPct: terms.catchUpPct,
  })
  const clawbackCents = toCents(claw.clawback, 'clawback')
  const fromEscrow = Math.min(escrow, clawbackCents)
  const report: DealByDealReport = {
    distributions: rows,
    totals: {
      contributed: dollars(contributed),
      limitedPartners: dollars(distributed - carried),
      carry: dollars(carried),
      profit: dollars(distributed - contributed),
    },
    escrow: { balance: dollars(escrow), released },
    clawback: {
      ...claw,
      preferredReturnAccrued,
      fromEscrow: dollars(fromEscrow),
      fromGeneralPartner: dollars(clawbackCents - fromEscrow),
    },
    asOf,
    needsReview: true,
    notes: [
      'The partnership agreement controls which losses and expenses are made up before carry, the escrow terms and when the clawback is tested. Write-downs follow the GP\'s valuations.',
      'Enter proceeds from actual investment dispositions. Ordinary dividends, tax distributions and recycled proceeds need separate treatment.',
      'Clawback exposure uses actual cash flows. Use interimClawback to test against remaining asset valuations without altering actual carry or escrow.',
      'Partners share in every investment in proportion to their commitments. Excused investments and side letters need a waterfall per partner.',
    ],
  }
  const liquidate = (forLps: number) => {
    // At hypothetical liquidation all investment costs enter tier 1. Only actual payments
    // from the capital and preferred-return tiers reduce what remains owed in those tiers.
    const preferredDue = unpaidPreferred(contributions, asOf)
    const { catchUpCarry, splitCarry } = allocate(forLps, contributed, preferredDue)
    return { carry: catchUpCarry + splitCarry, preferredAccrued: preferredPaid + Math.round(preferredDue) }
  }
  return { report, liquidate }
}
// ---------------------------------------------------------------------------
// Interim clawback
// ---------------------------------------------------------------------------

export interface InterimClawbackInput extends DealByDealInput {
  /** Fair value of the fund's remaining assets on asOf, for the whole fund, in dollars. */
  remainingAssetValue: number
  /** Fund debts, liquidation expenses and reserves paid before partners under § 18.3.2.1. Default 0. */
  liquidationLiabilities?: number
}

export const InterimClawbackInputSchema = DealByDealInputSchema.extend({
  remainingAssetValue: z.number(),
  liquidationLiabilities: z.number().optional(),
})

export const interimClawbackEntry = entrySpec('interimClawback', [{ name: 'input', schema: InterimClawbackInputSchema }])

export interface InterimClawbackReport {
  /** Actual cash-flow totals from distributions through asOf, excluding remaining asset values. */
  actual: {
    contributed: number
    limitedPartners: number
    carry: number
    escrow: { balance: number; released: boolean }
  }
  /** Hypothetical final distribution of remaining assets on asOf under § 18.3.2. */
  hypotheticalLiquidation: {
    remainingAssetValue: number
    liquidationLiabilities: number
    netValue: number
    affiliated: number
    limitedPartners: number
    carry: number
  }
  /** Combined actual cash flows and hypothetical liquidation (LP side, excluding affiliated share). */
  totals: {
    contributed: number
    limitedPartners: number
    carry: number
    profit: number
    preferredReturnAccrued: number
  }
  /** Interim clawback under § 14.7.2, capped at actual after-tax carry and funded from actual escrow first. */
  clawback: ClawbackReport & {
    fromEscrow: number
    fromGeneralPartner: number
  }
  asOf: string
  needsReview: true
  notes: string[]
}

/**
 * Evaluates an interim clawback on `asOf` per § 14.7.2 of the ILPA deal-by-deal model agreement.
 *
 * Actual cash flows run through `dealByDealWaterfall` first so remaining asset valuations never
 * alter actual carry received, escrow deposits or escrow release. Remaining assets are then
 * reduced by debts, liquidation expenses and reserves (§ 18.3.2.1), apportioned across partners
 * by commitment, and hypothetically distributed on `asOf` through the deal-by-deal tiers under
 * § 18.3.2.2. The remaining capital and preferred return use the actual payments in each tier.
 * The § 14.7.1 clawback test runs on the combined
 * actual and hypothetical totals, while the after-tax cap and escrow funding use actual carry
 * received and the actual escrow balance held on `asOf` (§ 14.7.2).
 */
export function interimClawback(input: InterimClawbackInput): InterimClawbackReport {
  interimClawbackEntry.validate(input)
  const remainingAssetCents = toCents(input.remainingAssetValue, 'remainingAssetValue')
  const liabilitiesCents = toCents(input.liquidationLiabilities ?? 0, 'liquidationLiabilities')

  const { report: actual, liquidate } = replayDealByDealWaterfall(input)

  const { carry, catchUp } = carryTerms(input.terms)
  const weights = input.partners.map((p) => toCents(p.commitment, `${p.id}: commitment`))
  const netValueCents = Math.max(0, remainingAssetCents - liabilitiesCents)
  const netParts = splitCents(netValueCents, weights)
  const hypotheticalForLps = sum(netParts.filter((_, i) => !input.partners[i]!.affiliated))
  const hypotheticalAffiliated = netValueCents - hypotheticalForLps

  const contributed = toCents(actual.totals.contributed, 'contributed')
  const actualLp = toCents(actual.totals.limitedPartners, 'limitedPartners')
  const actualCarry = toCents(actual.totals.carry, 'carry')
  const taxes = toCents(input.carryTaxes ?? 0, 'carryTaxes')
  const actualEscrow = toCents(actual.escrow.balance, 'escrow')

  const totalProceeds = actualLp + actualCarry + hypotheticalForLps
  const profit = totalProceeds - contributed
  const { carry: allocatedCarry, preferredAccrued: preferred } = liquidate(hypotheticalForLps)
  const entitlement = carryEntitlementCents(profit, preferred, carry, catchUp)
  // Rounding the payout tiers must not create excess carry in a hypothetical distribution.
  const hypotheticalCarry = Math.min(allocatedCarry, Math.max(0, entitlement - actualCarry))
  const hypotheticalLp = hypotheticalForLps - hypotheticalCarry

  const totalLp = actualLp + hypotheticalLp
  const totalCarry = actualCarry + hypotheticalCarry
  const excess = Math.max(0, totalCarry - entitlement)
  const shortfall = Math.max(0, contributed + preferred - totalLp)
  const afterTax = actualCarry - taxes
  const clawbackCents = Math.min(Math.max(excess, shortfall), afterTax)
  const fromEscrow = Math.min(actualEscrow, clawbackCents)

  return {
    actual: {
      contributed: actual.totals.contributed,
      limitedPartners: actual.totals.limitedPartners,
      carry: actual.totals.carry,
      escrow: actual.escrow,
    },
    hypotheticalLiquidation: {
      remainingAssetValue: dollars(remainingAssetCents),
      liquidationLiabilities: dollars(liabilitiesCents),
      netValue: dollars(netValueCents),
      affiliated: dollars(hypotheticalAffiliated),
      limitedPartners: dollars(hypotheticalLp),
      carry: dollars(hypotheticalCarry),
    },
    totals: {
      contributed: dollars(contributed),
      limitedPartners: dollars(totalLp),
      carry: dollars(totalCarry),
      profit: dollars(profit),
      preferredReturnAccrued: dollars(preferred),
    },
    clawback: {
      carryEntitlement: dollars(entitlement),
      excessCarry: dollars(excess),
      limitedPartnerShortfall: dollars(shortfall),
      afterTaxCarry: dollars(afterTax),
      clawback: dollars(clawbackCents),
      fromEscrow: dollars(fromEscrow),
      fromGeneralPartner: dollars(clawbackCents - fromEscrow),
      needsReview: true,
      notes: [
        'Interim clawback under ILPA § 14.7.2: hypothetical liquidation uses the GP-determined asset value on asOf, while the repayment cap and escrow funding use actual carry and escrow held on asOf.',
      ],
    },
    asOf: actual.asOf,
    needsReview: true,
    notes: [
      'The partnership agreement controls interim clawback dates, how remaining assets are valued, whether prior interim repayments reduce future carry and how taxes are counted.',
      'Remaining asset values are kept separate from actual cash flows: hypothetical proceeds do not increase actual carry received or release actual carry escrow.',
      'Prior interim clawback advances, tax distributions and limited partner givebacks (§ 16.3) are not modeled.',
    ],
  }
}

// ---------------------------------------------------------------------------
// Management fee
// ---------------------------------------------------------------------------

export interface FeeInstallment {
  period: 'commitment' | 'post_commitment'
  /** Acquisition cost of investments still held (not realized, written off or permanently
   * written down). Required after the commitment period when the base is net invested capital. */
  netInvestedCapital?: number
  /** Monitoring, director and transaction fees the manager received since the last installment. */
  feeIncome?: number
}

export interface ManagementFeeInput {
  /** Commitments that pay the fee, in dollars. */
  commitments: number
  /** Annual rate during the commitment period, on commitments. */
  commitmentPeriodRatePct: number
  /** Annual rate afterwards. */
  postCommitmentRatePct: number
  /** The base afterwards. */
  postCommitmentBase: 'commitments' | 'net_invested_capital'
  /** Default 4 (ILPA: "payable in quarterly instalments in advance"). */
  installmentsPerYear?: 1 | 2 | 4
  /** Share of fee income credited against the fee (default 100). */
  offsetPct?: number
  installments: FeeInstallment[]
}

export const managementFeeScheduleEntry = entrySpec('managementFeeSchedule', [
  {
    name: 'input',
    schema: z.object({
      commitments: z.number(),
      commitmentPeriodRatePct: z.number(),
      postCommitmentRatePct: z.number(),
      postCommitmentBase: z.enum(['commitments', 'net_invested_capital']),
      installmentsPerYear: z.union([z.literal(1), z.literal(2), z.literal(4)]).optional(),
      offsetPct: z.number().optional(),
      installments: z.array(
        z.object({
          period: z.enum(['commitment', 'post_commitment']),
          netInvestedCapital: z.number().optional(),
          feeIncome: z.number().optional(),
        }),
      ),
    }),
  },
])

export interface ManagementFeeReport {
  installments: {
    base: number
    grossFee: number
    /** Credit used against this installment. */
    offset: number
    netFee: number
    /** Credit left for later installments. */
    offsetCarriedForward: number
  }[]
  totalGross: number
  totalOffset: number
  totalNet: number
  /** Credit never used. On termination the ILPA terms pay it to the limited partners. */
  unusedOffset: number
  needsReview: true
  notes: string[]
}

/**
 * Management fee installments: base × annual rate ÷ installments per year. The ILPA term
 * sheet charges a rate on commitments until the commitment period ends, then a rate on
 * contributed acquisition cost less investments realized, written off or permanently written
 * down. Its offset reduces each installment "(but not below zero)" by the fee income received
 * since the last one, and "any excess of Fee Income will roll forward". A partial offset (the
 * ILPA sample letter credits 50%) is offsetPct.
 */
export function managementFeeSchedule(input: ManagementFeeInput): ManagementFeeReport {
  managementFeeScheduleEntry.validate(input)
  const commitments = toCents(input.commitments, 'commitments')
  const during = percent(input.commitmentPeriodRatePct, 'commitmentPeriodRatePct')
  const after = percent(input.postCommitmentRatePct, 'postCommitmentRatePct')
  const offsetRate = percent(input.offsetPct ?? 100, 'offsetPct')
  const perYear = input.installmentsPerYear ?? 4
  let credit = 0
  let ended = false
  const rows = input.installments.map((item, i) => {
    const what = `installments[${i}]`
    const post = item.period === 'post_commitment'
    if (ended && !post) fail(`${what}: the commitment period has already ended`)
    ended = post
    const onInvested = post && input.postCommitmentBase === 'net_invested_capital'
    if (onInvested && item.netInvestedCapital === undefined) fail(`${what}: netInvestedCapital is required`)
    const base = onInvested ? toCents(item.netInvestedCapital!, `${what}: netInvestedCapital`) : commitments
    const gross = Math.round((base * (post ? after : during)) / perYear)
    credit += Math.round(toCents(item.feeIncome ?? 0, `${what}: feeIncome`) * offsetRate)
    const offset = Math.min(credit, gross)
    credit -= offset
    return { base, gross, offset, credit }
  })
  const gross = sum(rows.map((r) => r.gross))
  const offset = sum(rows.map((r) => r.offset))
  return {
    installments: rows.map((r) => ({
      base: dollars(r.base),
      grossFee: dollars(r.gross),
      offset: dollars(r.offset),
      netFee: dollars(r.gross - r.offset),
      offsetCarriedForward: dollars(r.credit),
    })),
    totalGross: dollars(gross),
    totalOffset: dollars(offset),
    totalNet: dollars(gross - offset),
    unusedOffset: dollars(credit),
    needsReview: true,
    notes: [
      'The partnership agreement and side letters control the rates, the base, waivers and which fee income is credited. Partial first and last periods are not prorated.',
    ],
  }
}

// ---------------------------------------------------------------------------
// Capital calls
// ---------------------------------------------------------------------------

export interface CapitalCallPartner {
  id: string
  commitment: number
  /** Contributed toward the commitment before this call (default 0). */
  contributed?: number
  /** The GP's own commitment or an affiliated commitment outside the LP re-call pool. Default false. */
  affiliated?: boolean
  /** An LP excused from this call under the agreement or a side letter. Default false. */
  excused?: boolean
}

export interface CapitalCallInput {
  /** Dollars the fund is calling. */
  amount: number
  partners: CapitalCallPartner[]
  /** The most an excused partner's share can add to another partner's call, as a percentage of
   * what that partner was first asked for (default 50, the ILPA term sheet's bracketed figure). */
  additionalLimitPct?: number
}

export const allocateCapitalCallEntry = entrySpec('allocateCapitalCall', [
  {
    name: 'input',
    schema: z.object({
      amount: z.number(),
      partners: z.array(
        z.object({
          id: z.string().min(1),
          commitment: z.number(),
          contributed: z.number().optional(),
          affiliated: z.boolean().optional(),
          excused: z.boolean().optional(),
        }),
      ),
      additionalLimitPct: z.number().optional(),
    }),
  },
])

export interface CapitalCallReport {
  partners: {
    id: string
    /** Pro rata share of the call by commitment; 0 when excused. */
    originalCall: number
    /** Share of the excused amount. */
    additionalCall: number
    call: number
    remainingCommitment: number
  }[]
  totalCalled: number
  /** The part of the call nobody can be asked for. */
  shortfall: number
  remainingCommitments: number
  needsReview: true
  notes: string[]
}

/**
 * Allocates a capital call in proportion to commitments (AngelList, capital calls: a call for
 * 20% of committed capital asks each LP for 20% of its commitment), never above a partner's
 * remaining commitment. An excused partner's share is re-called from the others "in
 * proportion to their Remaining Commitments", up to "the lesser of that Limited Partner's
 * Remaining Commitment and [50]% of the total Capital Contributions that such Limited Partner
 * was originally required to make" (ILPA term sheet, Excused Limited Partners, pp. 11–12).
 * A row for the GP's own commitment shares in the original call. The revised drawdown goes
 * to the other LPs. Remaining commitments are measured after the original
 * call, so no partner is asked for more than it has left.
 */
export function allocateCapitalCall(input: CapitalCallInput): CapitalCallReport {
  allocateCapitalCallEntry.validate(input)
  const amount = toCents(input.amount, 'amount')
  const limit = percent(input.additionalLimitPct ?? 50, 'additionalLimitPct')
  const { partners } = input
  uniqueIds(partners.map((p) => p.id))
  const commitment = partners.map((p) => toCents(p.commitment, `${p.id}: commitment`))
  if (!(sum(commitment) > 0)) fail('at least one partner needs a commitment')
  const before = partners.map((p, i) => {
    if (p.affiliated && p.excused) fail(`${p.id}: the excused re-call applies only to LPs`)
    const contributed = toCents(p.contributed ?? 0, `${p.id}: contributed`)
    if (contributed > commitment[i]!) fail(`${p.id}: contributed exceeds the commitment`)
    return commitment[i]! - contributed
  })
  const share = splitCents(amount, commitment)
  const original = share.map((x, i) => (partners[i]!.excused ? 0 : Math.min(x, before[i]!)))
  const room = original.map((x, i) => before[i]! - x)
  const caps = original.map((x, i) => {
    const { affiliated, excused } = partners[i]!
    return affiliated || excused ? 0 : Math.min(room[i]!, Math.floor(x * limit))
  })
  const excused = sum(share.filter((_, i) => partners[i]!.excused))
  const additional = allocateCentsCapped(
    Math.min(excused, sum(caps)) / 100,
    room.map((x, i) => (caps[i]! > 0 ? x : 0)),
    caps.map(dollars),
  ).map((x) => Math.round(x * 100))
  const call = original.map((x, i) => x + additional[i]!)
  const called = sum(call)
  return {
    partners: partners.map((p, i) => ({
      id: p.id,
      originalCall: dollars(original[i]!),
      additionalCall: dollars(additional[i]!),
      call: dollars(call[i]!),
      remainingCommitment: dollars(before[i]! - call[i]!),
    })),
    totalCalled: dollars(called),
    shortfall: dollars(amount - called),
    remainingCommitments: dollars(sum(before) - called),
    needsReview: true,
    notes: [
      'The partnership agreement and side letters control who is excused, the notice period and what counts against a commitment. The authorized GP approves the amounts before notices go out.',
    ],
  }
}
