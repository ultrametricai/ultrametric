// Decimal-string round allocation: pro rata rights (with super pro rata, partial take-up,
// oversubscription and cutbacks) and multiple closings of one priced round. The
// decimal-string companion of round.ts's pro rata arithmetic (proRataShares, which
// round.ts tests replay from YC Appendix II); tests check parity with it over generated
// inputs. Consumers that hold share counts as strings (capTableDecimal.ts's contract) call
// this module after modelDecimalRound has priced the round.
//
// Sources:
// - Y Combinator, Pro Rata Side Letter for the post-money safe (download linked from
//   https://www.ycombinator.com/documents, read 2026-12-02): "The Investor shall have the
//   right to purchase its pro rata share of Standard Preferred Stock being sold in the Equity
//   Financing ... Pro rata share for purposes of this Pro Rata Right is the ratio of (x) the
//   number of shares of Capital Stock issued from the conversion of all of the Investor's
//   Safes with a 'Post-Money Valuation Cap' to (y) the Company Capitalization." The right
//   "shall automatically terminate upon the earlier of (i) the initial closing of the Equity
//   Financing ...", so it is exercisable only at the initial closing.
// - YC Post-Money Safe, Valuation Cap Only (same page, read 2026-12-02), "Company
//   Capitalization": calculated immediately prior to the Equity Financing, as-converted; it
//   includes outstanding Capital Stock, all Converting Securities, issued Options and
//   Promised Options, and the Unissued Option Pool, except that a pool increase in the
//   financing counts only to the extent Promised Options exceed the pre-increase pool.
//   The YC Post-Money Safe User Guide Appendix II arithmetic (4,486,719 × 10% = 448,671,
//   carved out of the other new investors while the lead keeps 3,589,375) is replayed in
//   the tests.
// - NVCA Model Investors' Rights Agreement (Fall 2026 edition,
//   https://nvca.org/wp-content/uploads/2026/11/NVCA-Model-IRA-Fall-2026.docx, read
//   2026-12-02), §4.1(b): each Major Investor may buy "up to that portion of such New
//   Securities which equals the proportion that (x) the Common Stock then held by such
//   Major Investor (including all shares of Common Stock then issuable ... upon conversion
//   and/or exercise ... of the Preferred Stock and any other Derivative Securities then
//   held ...) bears to (y) the total Common Stock of the Company then outstanding (assuming
//   full conversion and/or exercise ... of all Preferred Stock and any other Derivative
//   Securities then outstanding)". Each Fully Exercising Investor may then buy the
//   unsubscribed portion "equal to the proportion that the Common Stock ... held, by such
//   Fully Exercising Investor bears to the Common Stock ... held, by all Fully Exercising
//   Investors who wish to purchase such unsubscribed shares". §4.1(c): what remains may be
//   sold to any Person.
// - NVCA Model Stock Purchase Agreement (Fall 2026 edition,
//   https://nvca.org/wp-content/uploads/2026/11/NVCA-Model-SPA-Fall-2026.docx, read
//   2026-12-02), §1.2(b) Additional Closings: "After the Initial Closing and on or before
//   [date], the Company may sell, on the same terms and conditions as those contained in
//   this Agreement, any unsold shares [up to [___] additional shares] ... in any number of
//   Closings".
// - NVCA Model Certificate of Incorporation (download linked from
//   https://nvca.org/model-legal-documents/, read 2026-12-02), §4.4.6 Multiple Closing
//   Dates: where Additional Shares "that are a part of one transaction or a series of
//   related transactions" issue on more than one date "[within a period of no more than
//   [180] days]", "upon the final such issuance, the Conversion Price ... shall be
//   readjusted to give effect to all such issuances as if they occurred on the date of the
//   first such issuance". The adjustment itself is antiDilution.ts's; this module only
//   reports each closing's cumulative issuance for it.
// - The same NVCA Model Certificate of Incorporation, Fall 2026 edition
//   (https://nvca.org/wp-content/uploads/2026/11/NVCA-Model-COI-Fall-2026.docx, read
//   2026-12-08), §5A.1 Trigger Event: a holder that does not buy "in such Qualified
//   Financing and within the time period specified by the Corporation ... such holder's Pro
//   Rata Amount" has its preferred converted; §5A.3 "Pro Rata Amount" is the lesser of the
//   preferred-share fraction of the Offered Securities and "(b) the maximum number of Offered
//   Securities that such holder is permitted by the Corporation to purchase in such Qualified
//   Financing, after giving effect to any cutbacks or limitations established by the Board of
//   Directors and applied on a pro rata basis to all holders of Preferred Stock".
//   payToPlayParticipation measures both across closings; antiDilution.ts applies §5A.
// - Holloway Guide to Raising Venture Capital, "Pro Rata Rights"
//   (https://holloway.com/g/venture-capital/sections/pro-rata-rights, read 2026-12-02):
//   a super pro rata right "grants investors the right to buy a larger percentage of a
//   company in a subsequent financing round" and "may be expressed as a multiple of the
//   investor's original ownership stake".
//
// Conventions stated here rather than taken from a source: a cutback when elections exceed
// the shares offered is proportional to the elections; the new investors' carve-out falls
// first on investors not marked lead, proportionally to their requested shares; both use
// the largest remainder with ties to input order, as do the shares that flooring leaves in
// an oversubscription. Spreading a pool top-up across closings
// in proportion to the shares sold is a modelling option; the financing documents decide
// when the reserve increases. Whole shares floor; pool top-ups ceil. Educational model,
// not legal advice: needsReview on every result.
// ---------------------------------------------------------------------------

import { Decimal } from 'decimal.js'
import { z } from 'zod'
import { parseIso } from './calendar'
import { entrySpec } from './entryValidation'

const D = Decimal.clone({ precision: 60, rounding: Decimal.ROUND_HALF_UP })
const fail = (message: string): never => {
  throw new RangeError(message)
}
const ZERO = BigInt(0)
const ONE = BigInt(1)
const big = (value: string) => BigInt(value)
const total = (values: readonly bigint[]) => values.reduce((n, v) => n + v, ZERO)
const pct = (part: bigint, whole: bigint) =>
  whole === ZERO ? '0' : new D(part.toString()).div(whole.toString()).times(100).toFixed(8)

const quantity = z.string().regex(/^(0|[1-9]\d{0,29})$/)
const multiple = z.string().regex(/^[1-9]\d{0,2}(\.\d{1,6})?$/)
const id = z.string().min(1).max(256)

/** A decimal multiple ("1.5") as an exact ratio. */
function ratio(value: string): [bigint, bigint] {
  const [whole, fraction = ''] = value.split('.')
  return [big(whole! + fraction), BigInt(10) ** BigInt(fraction.length)]
}

/**
 * Split `amount` whole shares across `weights` in proportion, floored, with the leftover
 * shares going one each to the largest remainders (ties to input order). Σ result = amount
 * whenever Σ weights > 0.
 */
function largestRemainder(amount: bigint, weights: readonly bigint[]): bigint[] {
  const sum = total(weights)
  if (sum === ZERO || amount === ZERO) return weights.map(() => ZERO)
  const shares = weights.map((w) => (amount * w) / sum)
  const remainders = weights.map((w, i) => ({ i, r: amount * w - shares[i]! * sum }))
  remainders.sort((a, b) => (a.r === b.r ? a.i - b.i : a.r > b.r ? -1 : 1))
  let left = amount - total(shares)
  for (const { i } of remainders) {
    if (left === ZERO) break
    if (weights[i] === ZERO) continue
    shares[i]! += ONE
    left -= ONE
  }
  return shares
}

// ---------------------------------------------------------------------------
// Pro rata basis
// ---------------------------------------------------------------------------

/** Share counts that make up a pro rata basis, as-converted to common. */
export interface CapitalizationCounts {
  /** Issued and outstanding stock, preferred as converted. */
  outstanding: string
  /** Outstanding options, warrants and other Derivative Securities, as exercised. */
  derivatives: string
  /** Shares SAFEs and notes convert into at this financing. */
  converting: string
  /** Unissued plan reserve before any increase in this financing. */
  unissuedPool: string
}

export type ProRataBasis = 'fully_diluted' | 'fully_diluted_with_pool' | 'outstanding' | 'safe_company_capitalization'

const counts = z.object({ outstanding: quantity, derivatives: quantity, converting: quantity })
export const proRataBasisSharesEntry = entrySpec('proRataBasisShares', [
  { name: 'basis', schema: z.enum(['fully_diluted', 'fully_diluted_with_pool', 'outstanding', 'safe_company_capitalization']) },
  { name: 'holder', schema: counts },
  { name: 'company', schema: counts.extend({ unissuedPool: quantity }) },
])

/**
 * Numerator and denominator of a holder's pro rata share:
 * - fully_diluted: NVCA IRA §4.1(b), common held plus common issuable on conversion or
 *   exercise of the holder's Preferred and Derivative Securities, over all common
 *   outstanding assuming the same for everyone. The unissued reserve is not outstanding.
 * - fully_diluted_with_pool: the same, with the unissued reserve added to the denominator
 *   (some side letters and term sheets use it).
 * - outstanding: issued and outstanding stock only, as-converted.
 * - safe_company_capitalization: the YC Pro Rata Side Letter, the holder's conversion
 *   shares from its post-money safes over the Company Capitalization (outstanding stock,
 *   converting securities, options and the pre-increase unissued pool).
 */
export function proRataBasisShares(
  basis: ProRataBasis,
  holder: Omit<CapitalizationCounts, 'unissuedPool'>,
  company: CapitalizationCounts,
): { heldShares: string; basisShares: string } {
  proRataBasisSharesEntry.validate(basis, holder, company)
  const h = { o: big(holder.outstanding), d: big(holder.derivatives), c: big(holder.converting) }
  const c = { o: big(company.outstanding), d: big(company.derivatives), c: big(company.converting), p: big(company.unissuedPool) }
  const [held, base] =
    basis === 'outstanding' ? [h.o, c.o]
    : basis === 'safe_company_capitalization' ? [h.c, c.o + c.d + c.c + c.p]
    : [h.o + h.d + h.c, c.o + c.d + c.c + (basis === 'fully_diluted_with_pool' ? c.p : ZERO)]
  if (held > base) fail('Holder shares exceed the pro rata basis.')
  return { heldShares: held.toString(), basisShares: base.toString() }
}

// ---------------------------------------------------------------------------
// Pro rata allocation
// ---------------------------------------------------------------------------

export interface ProRataRight {
  holderId: string
  /** Where the right comes from. A safe side letter right ends at the initial closing. */
  source: 'safe_side_letter' | 'investors_rights' | 'other'
  heldShares: string
  basisShares: string
  /** Super pro rata: a multiple of the pro rata share (default "1"). */
  multiple?: string
  takeUp: 'full' | 'partial' | 'none'
  /** Shares elected under a partial take-up (at most the entitlement). */
  partialShares?: string
  /** Full take-up only: the most unsubscribed shares the holder will also buy. */
  oversubscribeShares?: string
}

export interface NewInvestorRequest {
  holderId: string
  shares: string
  /** Cut back only after every other new investor's allocation is exhausted. */
  lead?: boolean
}

export interface ProRataAllocationInput {
  /** Shares offered in the financing that the rights apply to (the round's new-money
   * shares: Standard Preferred Stock sold, not safe conversion shares). */
  offeredShares: string
  rights: ProRataRight[]
  /** New-money purchasers the pro rata purchases are carved out of. */
  newInvestors: NewInvestorRequest[]
}

export const ProRataAllocationInputSchema = z.object({
  offeredShares: quantity,
  rights: z.array(z.object({
    holderId: id,
    source: z.enum(['safe_side_letter', 'investors_rights', 'other']),
    heldShares: quantity,
    basisShares: quantity,
    multiple: multiple.optional(),
    takeUp: z.enum(['full', 'partial', 'none']),
    partialShares: quantity.optional(),
    oversubscribeShares: quantity.optional(),
  })).max(1000),
  newInvestors: z.array(z.object({ holderId: id, shares: quantity, lead: z.boolean().optional() })).max(1000),
})

/** Registered entrypoint arguments (open-modules/registry.json). */
export const allocateProRataEntry = entrySpec('allocateProRata', [
  { name: 'input', schema: ProRataAllocationInputSchema },
])

export interface ProRataAllocation {
  rights: {
    holderId: string
    source: ProRataRight['source']
    /** floor(offered × held × multiple ÷ basis). */
    entitlementShares: string
    electedShares: string
    /** Shares removed when elections exceed the shares offered. */
    cutbackShares: string
    /** Unsubscribed shares bought as a Fully Exercising Investor. */
    oversubscriptionShares: string
    allocatedShares: string
    /** Entitlement as % of the shares offered. */
    proRataPct: string
  }[]
  newInvestors: { holderId: string; requestedShares: string; allocatedShares: string; cutbackShares: string }[]
  offeredShares: string
  proRataShares: string
  newInvestorShares: string
  /** Offered shares nobody bought. */
  unsoldShares: string
  needsReview: true
  notes: string[]
}

/**
 * Allocates the shares offered in a financing between pro rata rights holders and the new
 * investors. Entitlement = floor(offered × held × multiple ÷ basis) (YC Appendix II floors
 * the same product; the multiple is the super pro rata term). Elections are full, partial
 * or none. If elections exceed the shares offered (possible only with super pro rata or
 * inconsistent bases), they are cut back in proportion. The unsubscribed entitlement then
 * goes to Fully Exercising Investors who ask for more, in proportion to their held shares,
 * each capped at its request, as NVCA IRA §4.1(b) allocates it. The pro rata purchases are
 * carved out of the new investors' requests, from non-lead investors first, as the YC
 * Appendix II example carves Investor B's pro rata out of the other new investors.
 */
export function allocateProRata(input: ProRataAllocationInput): ProRataAllocation {
  allocateProRataEntry.validate(input)
  const offered = big(input.offeredShares)
  if (new Set(input.rights.map((r) => r.holderId)).size !== input.rights.length)
    fail('Each holder may hold one pro rata right.')
  if (new Set(input.newInvestors.map((n) => n.holderId)).size !== input.newInvestors.length)
    fail('Each new investor may appear once.')
  for (const r of input.rights) {
    if (input.newInvestors.some((n) => n.holderId === r.holderId))
      fail(`${r.holderId}: list a pro rata purchase under rights, not new investors.`)
    if (big(r.basisShares) === ZERO) fail(`${r.holderId}: basisShares must be positive.`)
    if (big(r.heldShares) > big(r.basisShares)) fail(`${r.holderId}: heldShares exceed basisShares.`)
    if ((r.takeUp === 'partial') !== (r.partialShares !== undefined))
      fail(`${r.holderId}: partialShares is required for, and only for, a partial take-up.`)
    if (r.oversubscribeShares !== undefined && r.takeUp !== 'full')
      fail(`${r.holderId}: only a full take-up may oversubscribe.`)
  }
  const entitlement = input.rights.map((r) => {
    const [n, d] = ratio(r.multiple ?? '1')
    return (offered * big(r.heldShares) * n) / (big(r.basisShares) * d)
  })
  const elected = input.rights.map((r, i) => {
    if (r.takeUp === 'none') return ZERO
    if (r.takeUp === 'full') return entitlement[i]!
    const shares = big(r.partialShares!)
    if (shares > entitlement[i]!)
      fail(`${r.holderId}: partial take-up ${shares} exceeds the entitlement ${entitlement[i]}; use oversubscribeShares for more.`)
    return shares
  })
  const notes: string[] = []
  const electedTotal = total(elected)
  const allocated = electedTotal > offered ? largestRemainder(offered, elected) : [...elected]
  if (electedTotal > offered)
    notes.push(`Elections of ${electedTotal} shares exceed the ${offered} offered and are cut back in proportion to each election.`)

  // Oversubscription (NVCA IRA §4.1(b)): the unsubscribed entitlement, re-offered to Fully
  // Exercising Investors in proportion to held shares, capped at each request.
  const over = input.rights.map(() => ZERO)
  let unsubscribed = total(entitlement) - electedTotal
  if (offered - total(allocated) < unsubscribed) unsubscribed = offered - total(allocated)
  if (unsubscribed < ZERO) unsubscribed = ZERO
  let active = input.rights.flatMap((r, i) =>
    r.takeUp === 'full' && r.oversubscribeShares !== undefined && big(r.oversubscribeShares) > ZERO ? [i] : [],
  )
  while (unsubscribed > ZERO && active.length) {
    const weights = active.map((i) => big(input.rights[i]!.heldShares))
    const weightSum = total(weights)
    if (weightSum === ZERO) break
    let given = ZERO
    const capped: number[] = []
    const offeredNow = unsubscribed
    active.forEach((i, k) => {
      const room = big(input.rights[i]!.oversubscribeShares!) - over[i]!
      const share = (unsubscribed * weights[k]!) / weightSum
      const take = share >= room ? room : share
      if (share >= room) capped.push(i)
      over[i]! += take
      given += take
    })
    unsubscribed -= given
    if (!capped.length) {
      // Nobody hit a cap, so each holder has room for one more share. The shares left by
      // flooring (fewer than the holders) go one each to the largest remainders of this
      // division, ties to input order.
      const order = active
        .map((i, k) => ({ i, k, r: (offeredNow * weights[k]!) % weightSum }))
        .sort((a, b) => (a.r === b.r ? a.k - b.k : a.r > b.r ? -1 : 1))
      for (const { i } of order) {
        if (unsubscribed === ZERO) break
        over[i]! += ONE
        unsubscribed -= ONE
      }
      break
    }
    active = active.filter((i) => !capped.includes(i))
  }
  if (over.some((o) => o > ZERO))
    notes.push('Unsubscribed pro rata shares go to Fully Exercising Investors in proportion to held shares (NVCA IRA §4.1(b)), capped at each request; shares left by flooring go to the largest remainders.')

  const finalRights = allocated.map((a, i) => a + over[i]!)
  const proRataTotal = total(finalRights)
  let remaining = offered - proRataTotal
  const requested = input.newInvestors.map((n) => big(n.shares))
  const others = input.newInvestors.map((n, i) => (n.lead ? ZERO : requested[i]!))
  const leads = input.newInvestors.map((n, i) => (n.lead ? requested[i]! : ZERO))
  const giveTo = (group: bigint[]) => {
    const want = total(group)
    if (remaining >= want) {
      remaining -= want
      return group
    }
    const out = largestRemainder(remaining, group)
    remaining = ZERO
    return out
  }
  // Leads are served first, so any shortfall falls on the other new investors first.
  const leadAlloc = giveTo(leads)
  const otherAlloc = giveTo(others)
  const newAlloc = input.newInvestors.map((_, i) => leadAlloc[i]! + otherAlloc[i]!)
  if (total(newAlloc) < total(requested))
    notes.push('The pro rata purchases are carved out of the new investors’ requests: investors not marked lead are cut back first, in proportion to their requests.')
  if (input.rights.some((r) => r.source === 'safe_side_letter'))
    notes.push('A YC safe side letter right ends at the initial closing of the Equity Financing; record those purchases at the initial closing.')

  return {
    rights: input.rights.map((r, i) => ({
      holderId: r.holderId,
      source: r.source,
      entitlementShares: entitlement[i]!.toString(),
      electedShares: elected[i]!.toString(),
      cutbackShares: (elected[i]! - allocated[i]!).toString(),
      oversubscriptionShares: over[i]!.toString(),
      allocatedShares: finalRights[i]!.toString(),
      proRataPct: pct(entitlement[i]!, offered),
    })),
    newInvestors: input.newInvestors.map((n, i) => ({
      holderId: n.holderId,
      requestedShares: requested[i]!.toString(),
      allocatedShares: newAlloc[i]!.toString(),
      cutbackShares: (requested[i]! - newAlloc[i]!).toString(),
    })),
    offeredShares: offered.toString(),
    proRataShares: proRataTotal.toString(),
    newInvestorShares: total(newAlloc).toString(),
    unsoldShares: remaining.toString(),
    needsReview: true,
    notes,
  }
}

// ---------------------------------------------------------------------------
// Multiple closings
// ---------------------------------------------------------------------------

export interface ClosingPlanInput {
  /** Fully diluted holdings before the financing, by holder, excluding the unissued pool. */
  holdings: { holderId: string; shares: string }[]
  /** Unissued pool before the financing. */
  availablePoolShares: string
  /** The financing's whole pool top-up (modelDecimalRound's poolIncrease). */
  poolIncreaseShares: string
  /** initial: the whole top-up at the initial closing; spread: in proportion to shares sold. */
  poolTopUp: 'initial' | 'spread'
  /** Safe and note conversion shares; they issue at the initial closing. */
  conversions: { holderId: string; shares: string }[]
  /** The initial closing first, then each additional closing at the same price. */
  closings: { id: string; date: string; purchases: { holderId: string; shares: string }[] }[]
  /** The SPA's "on or before [date]" for additional closings. */
  additionalClosingDeadline?: string
  /** The SPA's "[up to ___ additional shares]". */
  maxAdditionalShares?: string
  /** Holders whose purchase right ends at the initial closing (YC side letter). */
  initialClosingOnly?: string[]
}

export const ClosingPlanInputSchema = z.object({
  holdings: z.array(z.object({ holderId: id, shares: quantity })).max(10000),
  availablePoolShares: quantity,
  poolIncreaseShares: quantity,
  poolTopUp: z.enum(['initial', 'spread']),
  conversions: z.array(z.object({ holderId: id, shares: quantity })).max(10000),
  closings: z.array(z.object({
    id,
    date: z.string(),
    purchases: z.array(z.object({ holderId: id, shares: quantity })).max(1000),
  })).min(1).max(50),
  additionalClosingDeadline: z.string().optional(),
  maxAdditionalShares: quantity.optional(),
  initialClosingOnly: z.array(id).max(1000).optional(),
})

export const planClosingsEntry = entrySpec('planClosings', [{ name: 'input', schema: ClosingPlanInputSchema }])

export interface ClosingProForma {
  id: string
  date: string
  kind: 'initial' | 'additional'
  purchasedShares: string
  conversionShares: string
  poolIncreaseShares: string
  /** Round shares sold so far (purchases only). */
  cumulativePurchasedShares: string
  fullyDilutedShares: string
  availablePoolShares: string
  poolPct: string
  rows: { holderId: string; shares: string; ownershipPct: string }[]
}

export interface ClosingPlan {
  closings: ClosingProForma[]
  final: ClosingProForma
  needsReview: true
  notes: string[]
}

/**
 * Pro forma ownership after each closing of one priced round (NVCA SPA §1.2(b): additional
 * closings sell unsold shares on the same terms, so every closing uses the round's single
 * price and the share counts the caller priced once). Safe and note conversions issue at the
 * initial closing. The pool top-up lands at the initial closing, or is spread with
 * cumulative ceil(top-up × shares sold so far ÷ all shares sold). Checks the SPA's deadline
 * and additional-share limit, and that rights ending at the initial closing are not used
 * later.
 */
export function planClosings(input: ClosingPlanInput): ClosingPlan {
  planClosingsEntry.validate(input)
  const rest = input.closings.slice(1)
  for (const c of input.closings) parseIso(c.date, `closing ${c.id} date`)
  if (input.additionalClosingDeadline !== undefined) parseIso(input.additionalClosingDeadline, 'additionalClosingDeadline')
  if (new Set(input.closings.map((c) => c.id)).size !== input.closings.length) fail('Closing ids must be unique.')
  input.closings.forEach((c, i) => {
    if (i > 0 && c.date < input.closings[i - 1]!.date) fail(`Closing ${c.id} is dated before the closing it follows.`)
  })
  for (const c of rest) {
    if (input.additionalClosingDeadline !== undefined && c.date > input.additionalClosingDeadline)
      fail(`Additional closing ${c.id} is after the additional closing deadline ${input.additionalClosingDeadline}.`)
    const late = c.purchases.find((p) => input.initialClosingOnly?.includes(p.holderId))
    if (late) fail(`${late.holderId}: this purchase right ends at the initial closing; record it there.`)
  }
  const sold = input.closings.map((c) => total(c.purchases.map((p) => big(p.shares))))
  const allSold = total(sold)
  const additional = allSold - sold[0]!
  if (input.maxAdditionalShares !== undefined && additional > big(input.maxAdditionalShares))
    fail(`Additional closings sell ${additional} shares, over the ${input.maxAdditionalShares} allowed.`)
  const increase = big(input.poolIncreaseShares)
  const holdings = new Map<string, bigint>()
  const add = (holderId: string, shares: bigint) => holdings.set(holderId, (holdings.get(holderId) ?? ZERO) + shares)
  for (const h of input.holdings) add(h.holderId, big(h.shares))
  let pool = big(input.availablePoolShares)
  let poolAdded = ZERO
  let cumulative = ZERO
  const closings = input.closings.map((c, i): ClosingProForma => {
    const conversions = i === 0 ? total(input.conversions.map((x) => big(x.shares))) : ZERO
    if (i === 0) for (const x of input.conversions) add(x.holderId, big(x.shares))
    for (const p of c.purchases) add(p.holderId, big(p.shares))
    cumulative += sold[i]!
    const target =
      input.poolTopUp === 'initial' || allSold === ZERO ? increase
      : (increase * cumulative + allSold - ONE) / allSold
    const topUp = target - poolAdded
    poolAdded = target
    pool += topUp
    const fd = total([...holdings.values()]) + pool
    return {
      id: c.id,
      date: c.date,
      kind: i === 0 ? 'initial' : 'additional',
      purchasedShares: sold[i]!.toString(),
      conversionShares: conversions.toString(),
      poolIncreaseShares: topUp.toString(),
      cumulativePurchasedShares: cumulative.toString(),
      fullyDilutedShares: fd.toString(),
      availablePoolShares: pool.toString(),
      poolPct: pct(pool, fd),
      rows: [...holdings].map(([holderId, shares]) => ({ holderId, shares: shares.toString(), ownershipPct: pct(shares, fd) })),
    }
  })
  const notes = [
    'Every closing sells at the round price on the same terms (NVCA SPA §1.2(b)); conversions issue at the initial closing.',
    input.poolTopUp === 'initial'
      ? 'The whole pool top-up is reserved at the initial closing, so the pool percentage is highest after it and reaches the target at the final closing.'
      : 'The pool top-up is spread across closings in proportion to shares sold (a modelling option; the financing documents decide when the reserve increases).',
  ]
  if (rest.length)
    notes.push('Anti-dilution: an NVCA charter with the Multiple Closing Dates clause readjusts once, upon the final closing, as if every closing occurred on the date of the first; check the charter window.')
  return { closings, final: closings[closings.length - 1]!, needsReview: true, notes }
}

// ---------------------------------------------------------------------------
// Pay-to-play participation across closings
// ---------------------------------------------------------------------------

export interface ParticipationInput {
  /** The round's closings in date order, initial first. */
  closings: { id: string; date: string }[]
  /** Last day of the purchase window the company set in its pay-to-play notice. Purchases at
   * closings dated on or before it count. Default: the initial closing's date. */
  windowEnds?: string
  /** allocateProRata's shares offered and rights, when the round allocated pro rata rights.
   * Each right buys its allocatedShares at `closingId` (default: the initial closing). */
  offeredShares?: string
  rights?: (ProRataAllocation['rights'][number] & {
    closingId?: string
    /** Corporation's documented permitted maximum; required for a partial or declined
     * election when total elections exceed the offering. */
    maxPermittedShares?: string
  })[]
  /** Every new-money request, with the closing it buys at: the holder buys allocatedShares. */
  newMoney?: { holderId: string; closingId: string; requestedShares: string; allocatedShares: string }[]
}

export const ParticipationInputSchema = z.object({
  closings: z.array(z.object({ id, date: z.string() })).min(1).max(50),
  windowEnds: z.string().optional(),
  offeredShares: quantity.optional(),
  rights: z.array(z.object({
    holderId: id,
    source: z.enum(['safe_side_letter', 'investors_rights', 'other']),
    entitlementShares: quantity,
    electedShares: quantity,
    cutbackShares: quantity,
    oversubscriptionShares: quantity,
    allocatedShares: quantity,
    proRataPct: z.string(),
    closingId: id.optional(),
    maxPermittedShares: quantity.optional(),
  })).max(1000).optional(),
  newMoney: z.array(z.object({
    holderId: id, closingId: id, requestedShares: quantity, allocatedShares: quantity,
  })).max(1000).optional(),
})

export const payToPlayParticipationEntry = entrySpec('payToPlayParticipation', [
  { name: 'input', schema: ParticipationInputSchema },
])

export interface Participation {
  /** The last closing inside the purchase window: the special mandatory conversion is
   * recorded there. */
  windowClosingId: string
  holders: {
    holderId: string
    /** Shares bought at closings inside the window. */
    purchasedShares: string
    byClosing: { closingId: string; shares: string }[]
    /** The most the holder was permitted to buy after cutbacks (clause (b) of the NVCA
     * "Pro Rata Amount"); absent when nothing capped the holder. */
    maxPermittedShares?: string
  }[]
  needsReview: true
  notes: string[]
}

/**
 * What each holder bought inside a pay-to-play purchase window, and the most it was permitted
 * to buy after cutbacks, for antiDilution.ts applyPayToPlay (offeredSecuritiesPurchased and
 * maxPermitted). The NVCA charter's §5A.1 counts Offered Securities a holder buys "in such
 * Qualified Financing and within the time period specified by the Corporation", so purchases
 * at every closing dated on or before `windowEnds` count and later closings do not. Each
 * purchase is a right's or a new-money request's allocated shares at its own closing.
 *
 * Clause (b) of "Pro Rata Amount" caps it at "the maximum number of Offered Securities that
 * such holder is permitted by the Corporation to purchase ... after giving effect to any
 * cutbacks or limitations". A holder is capped only when every way it could buy was capped:
 * - a pro rata right is capped when elections exceeded the shares offered and were cut back
 *   in proportion: a full take-up at the shares its election kept (allocated less any
 *   oversubscription); a partial or no take-up requires the corporation's documented
 *   maxPermittedShares, since its actual election does not establish that maximum;
 * - a new-money request inside the window is capped when the allocation cut it back: at the
 *   shares allocated, which may be zero.
 * A holder with an uncapped right or an uncut request inside the window has no cap; nor does
 * a holder with neither. Whether the charter treats a new-money carve-out as a cutback
 * "applied on a pro rata basis to all holders of Preferred Stock" is the charter's question:
 * needsReview.
 */
export function payToPlayParticipation(input: ParticipationInput): Participation {
  payToPlayParticipationEntry.validate(input)
  if (new Set(input.closings.map((c) => c.id)).size !== input.closings.length) fail('Closing ids must be unique.')
  for (const c of input.closings) parseIso(c.date, `closing ${c.id} date`)
  input.closings.forEach((c, i) => {
    if (i > 0 && c.date < input.closings[i - 1]!.date) fail(`Closing ${c.id} is dated before the closing it follows.`)
  })
  const first = input.closings[0]!
  const windowEnds = input.windowEnds ?? first.date
  parseIso(windowEnds, 'windowEnds')
  if (windowEnds < first.date) fail('The pay-to-play window ends before the initial closing.')
  if ((input.rights === undefined) !== (input.offeredShares === undefined))
    fail('Pass offeredShares together with rights.')
  const inWindow = input.closings.filter((c) => c.date <= windowEnds)
  const windowIds = new Set(inWindow.map((c) => c.id))
  const known = new Set(input.closings.map((c) => c.id))
  const rights = (input.rights ?? []).map((r) => ({ ...r, closingId: r.closingId ?? first.id }))
  if (new Set(rights.map((r) => r.holderId)).size !== rights.length) fail('Each holder may hold one pro rata right.')
  for (const x of [...rights, ...(input.newMoney ?? [])])
    if (!known.has(x.closingId)) fail(`${x.holderId}: unknown closing ${x.closingId}.`)
  for (const n of input.newMoney ?? [])
    if (big(n.allocatedShares) > big(n.requestedShares)) fail(`${n.holderId}: allocatedShares exceed requestedShares.`)

  const order: string[] = []
  const caps = new Map<string, (bigint | null)[]>()
  const bought = new Map<string, Map<string, bigint>>()
  const holder = (holderId: string) => {
    if (!caps.has(holderId)) {
      caps.set(holderId, [])
      bought.set(holderId, new Map())
      order.push(holderId)
    }
  }
  const buy = (holderId: string, closingId: string, shares: bigint) => {
    if (!windowIds.has(closingId)) return
    const m = bought.get(holderId)!
    m.set(closingId, (m.get(closingId) ?? ZERO) + shares)
  }
  const elected = total(rights.map((r) => big(r.electedShares)))
  const offered = big(input.offeredShares ?? '0')
  for (const r of rights) {
    if (!windowIds.has(r.closingId)) continue
    if (r.maxPermittedShares !== undefined && big(r.maxPermittedShares) < big(r.allocatedShares))
      fail(`${r.holderId}: maxPermittedShares is below allocatedShares.`)
    holder(r.holderId)
    buy(r.holderId, r.closingId, big(r.allocatedShares))
    const full = r.electedShares === r.entitlementShares
    if (elected > offered && !full && r.maxPermittedShares === undefined)
      fail(`${r.holderId}: a partial or declined election requires documented maxPermittedShares when elections exceed offeredShares.`)
    caps.get(r.holderId)!.push(
      r.maxPermittedShares !== undefined ? big(r.maxPermittedShares)
      : elected <= offered ? null
      : full ? big(r.allocatedShares) - big(r.oversubscriptionShares)
      : null,
    )
  }
  for (const n of input.newMoney ?? []) {
    if (!windowIds.has(n.closingId)) continue
    holder(n.holderId)
    buy(n.holderId, n.closingId, big(n.allocatedShares))
    caps.get(n.holderId)!.push(big(n.allocatedShares) < big(n.requestedShares) ? big(n.allocatedShares) : null)
  }

  const holders = order.map((holderId) => {
    const m = bought.get(holderId)!
    const values = caps.get(holderId)!
    const capped = values.length > 0 && values.every((v) => v !== null)
    return {
      holderId,
      purchasedShares: total([...m.values()]).toString(),
      byClosing: [...m].filter(([, shares]) => shares > ZERO).map(([closingId, shares]) => ({ closingId, shares: shares.toString() })),
      ...(capped ? { maxPermittedShares: total(values as bigint[]).toString() } : {}),
    }
  })
  const notes = [
    inWindow.length === input.closings.length
      ? 'Every closing is inside the pay-to-play purchase window.'
      : `Purchases at closings after ${windowEnds} fall outside the pay-to-play purchase window and do not count (NVCA charter §5A.1 "within the time period specified by the Corporation").`,
  ]
  if (holders.some((h) => h.maxPermittedShares !== undefined))
    notes.push('A holder whose every purchase was cut back is capped at what it was permitted to buy (clause (b) of "Pro Rata Amount"); the charter decides which cutbacks count.')
  return { windowClosingId: inWindow[inWindow.length - 1]!.id, holders, needsReview: true, notes }
}
