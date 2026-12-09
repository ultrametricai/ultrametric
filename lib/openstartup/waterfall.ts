// Liquidity-event waterfall — the sixth module of the open-startup toolkit (founder
// direction 2026-10-01: "go further on the business modules").
//
// Pure, client-safe (no node builtins), deterministic. Registered in
// open-modules/README.md; tested in lib/openstartup/__tests__/waterfall.test.ts, which
// replays the YC Post-Money Safe User Guide's liquidity-event worked examples
// number-for-number and property-tests the invariants (proceeds sum to the price, no
// negative payouts, non-participating holders take the greater side).
//
// Sources (each formula's doc comment cites the specific one; the guide PDF is linked from
// https://www.ycombinator.com/documents, Feb 2023 edition, verified 2026-10-01):
// - YC Post-Money Safe User Guide §A.3: in a Liquidity Event a safe receives "the greater
//   of (1) a return of its Purchase Amount or (2) the as-converted proceeds it is entitled
//   to... (i.e., the proceeds it would be entitled to had its Purchase Amount been
//   converted into common stock at the Post-Money Valuation Cap)"; the safe "is junior to
//   creditors and outstanding indebtedness (including outstanding convertible notes) and
//   has the same priority as standard non-participating Preferred Stock."
// - §C.1: the Liquidity Price = Post-Money Valuation Cap / Liquidity Capitalization, where
//   the Liquidity Capitalization includes all issued and outstanding Capital Stock and all
//   Converting Securities "other than any Safes... where the holders... are receiving
//   Cash-Out Amounts", and EXCLUDES the Unissued Option Pool ("the acquirer in a Liquidity
//   Event only buys the company's outstanding equity").
// - Appendix II Example 1 Q3/Q4 (replayed number-for-number in the tests): the $10m
//   acquisition where both safes convert (561,764 and 1,123,529 shares at a $0.8901
//   per-share consideration) and the $3m acquisition where both cash out and the remaining
//   $2m is "shared pro rata among all other stockholders".
// - Cooley GO glossary, "Preferred Stock" (https://www.cooleygo.com/glossary/preferred-stock/,
//   verified 2026-10-01): non-participating holders "have to choose between receiving
//   their liquidation preference or getting paid alongside the common stock based on their
//   ownership percentage, but do not receive both"; participating holders "first receive
//   their liquidation preference, and then also receive payment alongside the common
//   stock".
// - Brad Feld, "Term Sheet: Liquidation Preference" (2005-01-04,
//   https://feld.com/archives/2005/01/term-sheet-liquidation-preference/): the
//   preference/participation split and that holders take their preference route OR the
//   as-converted route, not both.
//
// Honest-scope notes (also surfaced on every report via `notes` + `needsReview: true`):
// - The price must be NET of debt: creditors and convertible notes are senior to safes and
//   preferred (§A.3) and are not modeled here.
// - Outstanding options participate as share counts (the guide's Appendix II tables count
//   them in the consideration); exercise-price netting is deal-specific and not computed.
// - The unissued option pool is excluded (§C.1) and only reported as excluded.
// - liquidityWaterfall: one preferred series, 1x-or-stated multiple, full (uncapped)
//   participation only. Capped participation, stacked seniority, accruing dividends,
//   options with exercise prices, notes, escrows and carve-outs are in waterfallAnalysis
//   (the second half of this file), replayed against the Equidam, Hustle Fund, CPA Journal
//   and CRV worked examples in __tests__/waterfallAnalysis.test.ts.
// - liquidityWaterfall takes post-money capped safes only. waterfallAnalysis also takes
//   pre-money capped, discount-only and unelected MFN safes, and custom safes with a stated
//   sale treatment (sources below).
// Educational model, not legal advice.
// ---------------------------------------------------------------------------

import { z } from 'zod'
import { floorShares, roundPrice } from './rounding'
import { accruedSimpleInterest, daysBetween } from './convertibleNote'
import { noteAccruedInterest } from './capTableSchedules'
import { entrySpec } from './entryValidation'

function round2(x: number): number {
  return Math.round(x * 100) / 100
}

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface EquityHolder {
  name: string
  /** Whole shares (> 0). Common stock, or outstanding options counted as shares (guide
   * convention — strike netting out of scope). */
  shares: number
  group?: 'common' | 'options'
}

export interface PreferredSeries {
  name: string
  /** As-converted shares (1:1 conversion ratio assumed — stated, not hidden). */
  shares: number
  /** Dollars invested — the preference basis. */
  invested: number
  /** Liquidation preference multiple (Feld: "1x" is the standard; multiples exist). Default 1. */
  preferenceMultiple?: number
  /** Participating preferred takes the preference AND the pro rata share of the residual
   * (Cooley GO glossary). Default false (non-participating: the greater of the two). */
  participating?: boolean
}

export interface WaterfallSafe {
  name: string
  /** Purchase Amount in dollars — the Cash-Out Amount (§A.3). */
  amount: number
  /** Post-money valuation cap. Required: uncapped safes need an FMV input this module
   * refuses to invent (Appendix I §2-3). */
  postMoneyCap: number
}

export interface WaterfallInputs {
  holders: EquityHolder[]
  preferred?: PreferredSeries
  safes?: WaterfallSafe[]
  /** Reported as excluded from the Liquidity Capitalization (§C.1); never shares in proceeds. */
  unissuedPoolShares?: number
}

/** Structural schema of WaterfallInputs — the registry entry contract (field names and
 * types; value rules stay in the function). */
export const WaterfallInputsSchema = z.object({
  holders: z.array(
    z.object({ name: z.string(), shares: z.number(), group: z.enum(['common', 'options']).optional() }),
  ),
  preferred: z
    .object({
      name: z.string(),
      shares: z.number(),
      invested: z.number(),
      preferenceMultiple: z.number().optional(),
      participating: z.boolean().optional(),
    })
    .optional(),
  safes: z.array(z.object({ name: z.string(), amount: z.number(), postMoneyCap: z.number() })).optional(),
  unissuedPoolShares: z.number().optional(),
})

/** Registered entrypoint arguments (open-modules/registry.json). */
export const liquidityWaterfallEntry = entrySpec('liquidityWaterfall', [
  { name: 'inputs', schema: WaterfallInputsSchema },
  { name: 'price', schema: z.number() },
])

export type HolderDecision = 'convert' | 'cash-out' | 'preference' | 'participate' | 'as-converted'

export interface ProceedsRow {
  name: string
  kind: 'common' | 'options' | 'preferred' | 'safe'
  /** Shares sharing in the residual distribution; null for a cashed-out safe or a
   * preference-taking preferred. */
  shares: number | null
  decision: HolderDecision
  /** Paid in the preference tier (cash-out amounts, liquidation preference). */
  preferencePayout: number
  /** Paid in the pro rata residual tier. */
  residualPayout: number
  total: number
}

export interface SafeConversionDiagnostic {
  name: string
  /** Conversion Amount shares: floor(ownership × OutstandingShares / (1 − Σ ownership)) —
   * the simultaneous §C.1 solve; fixed regardless of the cash-out decision (Appendix II
   * Q4: "The calculation of each safe holder's Conversion Amount is therefore the same"). */
  shares: number
  /** Post-Money Valuation Cap / Liquidity Capitalization, rounded to 4 decimals. */
  liquidityPrice: number
  /** The hypothetical everyone-converts per-share consideration, rounded to 4 decimals —
   * the decision figure the guide prints ($0.8901 at $10m, $0.2670 at $3m). */
  allConvertPerShare: number
  /** shares × allConvertPerShare — replays the guide's printed comparison figures
   * ($500,026 / $1,000,053 and $149,991 / $299,982). Decisions and payouts use exact
   * (unrounded) arithmetic; this diagnostic uses the guide's display rounding. */
  asConvertedValue: number
  cashOutAmount: number
  decision: 'convert' | 'cash-out'
}

export interface WaterfallReport {
  price: number
  /** Shares actually sharing the residual: outstanding equity + converting safes, minus
   * nothing for cash-outs (§C.1), excluding the unissued pool. */
  residualShares: number
  /** Residual-tier consideration per share, rounded to 4 decimals (display; payouts are
   * exact). Equals the guide's per-share figure when nothing takes a preference. */
  perShare: number
  rows: ProceedsRow[]
  safeConversions: SafeConversionDiagnostic[]
  unissuedPoolSharesExcluded: number
  needsReview: true
  notes: string[]
}

// ---------------------------------------------------------------------------
// Exact-cents allocation (largest remainder) — proceeds must sum to the price
// ---------------------------------------------------------------------------

/** Split `totalDollars` across `weights` proportionally, in whole cents, largest-remainder
 * method (stable: ties break by index). The results sum to the total exactly — the
 * display-rounded per-share arithmetic the guide prints over-distributes (561,764 ×
 * $0.8901 summed across all holders exceeds the $10m price by ~$534), so exact allocation
 * is what preserves the proceeds-sum-to-price invariant. */
export function allocateCents(totalDollars: number, weights: readonly number[]): number[] {
  const totalCents = Math.round(totalDollars * 100)
  const sumW = weights.reduce((a, b) => a + b, 0)
  if (totalCents === 0 || !(sumW > 0)) return weights.map(() => 0)
  const raw = weights.map((w) => (totalCents * w) / sumW)
  const base = raw.map((x) => Math.floor(x + 1e-9))
  let rem = totalCents - base.reduce((a, b) => a + b, 0)
  const order = raw
    .map((x, i) => ({ i, frac: x - Math.floor(x + 1e-9) }))
    .sort((a, b) => b.frac - a.frac || a.i - b.i)
  for (let k = 0; rem > 0 && order.length > 0; k = (k + 1) % order.length) {
    base[order[k]!.i]! += 1
    rem--
  }
  return base.map((c) => c / 100)
}

/** allocateCents with a per-row ceiling: rows over their cap give the excess back to rows
 * with room, repeated until every row fits (the caps must sum to at least the total). */
export function allocateCentsCapped(totalDollars: number, weights: readonly number[], caps: readonly number[]): number[] {
  const out = weights.map(() => 0)
  let remaining = Math.round(totalDollars * 100)
  const capCents = caps.map((c) => Math.round(c * 100))
  let open = weights.map((w, i) => (w > 0 && capCents[i]! > 0 ? i : -1)).filter((i) => i >= 0)
  if (open.length === 0) open = capCents.map((c, i) => (c > 0 ? i : -1)).filter((i) => i >= 0)
  // Each redistribution either spends the remainder or fills at least one row's cap.
  while (remaining > 0 && open.length > 0) {
    const w = open.map((i) => (weights[i]! > 0 ? weights[i]! : capCents[i]!))
    const parts = allocateCents(remaining / 100, w).map((x) => Math.round(x * 100))
    remaining = 0
    open.forEach((i, k) => {
      const room = capCents[i]! - out[i]!
      const take = Math.min(room, parts[k]!)
      out[i]! += take
      remaining += parts[k]! - take
    })
    open = open.filter((i) => out[i]! < capCents[i]!)
    // Rounding may leave less capacity in positive-weight rows than the escrow budget.
    // Use remaining holder capacity only after those rows have been exhausted.
    if (remaining > 0 && open.length === 0) {
      open = capCents.map((c, i) => (out[i]! < c ? i : -1)).filter((i) => i >= 0)
    }
  }
  if (remaining > 0) throw new RangeError('allocateCentsCapped: caps are smaller than the total')
  return out.map((c) => c / 100)
}

// ---------------------------------------------------------------------------
// Safe conversion shares — the §C.1 simultaneous solve
// ---------------------------------------------------------------------------

/**
 * Conversion Amount shares for each safe: ownershipᵢ = amountᵢ/capᵢ and sharesᵢ =
 * floor(ownershipᵢ × OS / (1 − Σ ownership)), because every safe's shares sit inside every
 * other safe's Liquidity Capitalization (§C.1). Replays Appendix II Example 1 Q3:
 * OS = 9,550,000, ownerships 5% and 10% → 561,764 and 1,123,529 shares
 * ($200,000 / ($4,000,000 / (9,550,000/85%)) and $800,000 / ($8,000,000 / ·)).
 */
export function safeLiquidityShares(
  safes: readonly WaterfallSafe[],
  outstandingShares: number,
): { name: string; shares: number; liquidityPrice: number }[] {
  if (!(outstandingShares > 0)) throw new RangeError('outstandingShares must be > 0')
  let totalOwnership = 0
  for (const s of safes) {
    if (!(s.amount > 0)) throw new RangeError(`safe ${s.name}: amount must be > 0`)
    if (!(s.postMoneyCap > 0)) {
      throw new RangeError(
        `safe ${s.name}: postMoneyCap required — uncapped safes need an FMV input this module refuses to invent (User Guide Appendix I)`,
      )
    }
    if (s.amount >= s.postMoneyCap) throw new RangeError(`safe ${s.name}: amount >= cap sells 100%+ of the company`)
    totalOwnership += s.amount / s.postMoneyCap
  }
  if (totalOwnership >= 1) throw new RangeError('safes sold >= 100% ownership — the waterfall is undefined (§D.2)')
  const liquidityCapitalization = outstandingShares / (1 - totalOwnership)
  return safes.map((s) => ({
    name: s.name,
    shares: floorShares((s.amount / s.postMoneyCap) * liquidityCapitalization),
    liquidityPrice: roundPrice(s.postMoneyCap / liquidityCapitalization),
  }))
}

// ---------------------------------------------------------------------------
// The conversion-indifference point
// ---------------------------------------------------------------------------

/**
 * The price at which a non-participating series is indifferent between its preference and
 * converting: preference = shares/(shares + otherShares) × price*, so
 * price* = preference × (shares + otherShares) / shares. Below it the holder takes the
 * preference, above it conversion pays more (Cooley GO glossary: the holder chooses
 * whichever side is greater; Feld: never both). Holds for the one-series, no-safe table;
 * with safes outstanding the decision interacts and liquidityWaterfall must be consulted.
 */
export function conversionIndifferencePrice(
  preferred: Pick<PreferredSeries, 'shares' | 'invested' | 'preferenceMultiple'>,
  otherShares: number,
): number {
  if (!(preferred.shares > 0) || !(otherShares >= 0)) throw new RangeError('shares must be > 0 and otherShares >= 0')
  const multiple = preferred.preferenceMultiple ?? 1
  if (!(preferred.invested >= 0) || !(multiple > 0)) throw new RangeError('invested >= 0 and multiple > 0 required')
  const preference = preferred.invested * multiple
  return round2((preference * (preferred.shares + otherShares)) / preferred.shares)
}

// ---------------------------------------------------------------------------
// The waterfall engine
// ---------------------------------------------------------------------------

interface DecisionState {
  safeConverts: boolean[]
  /** 'convert' | 'preference' for non-participating; fixed 'participate' for participating. */
  preferredRoute: 'convert' | 'preference' | 'participate' | 'none'
}

function tierTotals(
  state: DecisionState,
  price: number,
  commonShares: number,
  preferred: PreferredSeries | undefined,
  preference: number,
  safeShares: readonly number[],
  safes: readonly WaterfallSafe[],
): { claims: number; residual: number; residualShares: number } {
  let claims = 0
  if (state.preferredRoute === 'preference' || state.preferredRoute === 'participate') claims += preference
  for (let i = 0; i < safes.length; i++) if (!state.safeConverts[i]) claims += safes[i]!.amount
  const residual = Math.max(0, price - claims)
  let residualShares = commonShares
  if (preferred && state.preferredRoute !== 'preference' && state.preferredRoute !== 'none') residualShares += preferred.shares
  for (let i = 0; i < safes.length; i++) if (state.safeConverts[i]) residualShares += safeShares[i]!
  return { claims, residual, residualShares }
}

/**
 * Per-holder proceeds at a given sale price.
 *
 * Mechanics, in the guide's own order:
 * 1. Safe Conversion Amount shares via safeLiquidityShares (§C.1; fixed across scenarios).
 * 2. Decisions solved as a deterministic fixed point: each safe takes the GREATER of its
 *    Purchase Amount and its as-converted proceeds (§A.3); a non-participating series takes
 *    the greater of its preference and its as-converted proceeds (Cooley GO glossary); a
 *    participating series always takes preference + participation (its uncapped total is
 *    never less than converting). The first sweep evaluates everyone at the all-convert
 *    per-share — exactly the guide's Appendix II method — and re-sweeps until stable.
 * 3. Preference tier: cash-out amounts and the liquidation preference rank pari passu
 *    (§A.5-A.6: "on par with payments to other safe holders and preferred stockholders,
 *    and senior to payments to common stockholders"); a shortfall pro-rates by claim.
 * 4. Residual tier: pro rata over common + options + converting safes' shares (+ the
 *    series when converting or participating), allocated in exact cents so the rows sum to
 *    the price (Appendix II Q4: the remaining consideration "is shared pro rata among all
 *    other stockholders").
 */
export function liquidityWaterfall(inputs: WaterfallInputs, price: number): WaterfallReport {
  liquidityWaterfallEntry.validate(inputs, price)
  if (!(price >= 0)) throw new RangeError('price must be >= 0')
  if (inputs.holders.length === 0) throw new RangeError('at least one common/option holder is required')
  for (const h of inputs.holders) {
    if (!(h.shares > 0)) throw new RangeError(`holder ${h.name}: shares must be > 0`)
  }
  const preferred = inputs.preferred
  if (preferred) {
    if (!(preferred.shares > 0)) throw new RangeError(`preferred ${preferred.name}: shares must be > 0`)
    if (!(preferred.invested >= 0)) throw new RangeError(`preferred ${preferred.name}: invested must be >= 0`)
    const m = preferred.preferenceMultiple ?? 1
    if (!(m > 0)) throw new RangeError(`preferred ${preferred.name}: preferenceMultiple must be > 0`)
  }
  const safes = inputs.safes ?? []
  const unissuedPool = inputs.unissuedPoolShares ?? 0
  if (!(unissuedPool >= 0)) throw new RangeError('unissuedPoolShares must be >= 0')

  const commonShares = inputs.holders.reduce((s, h) => s + h.shares, 0)
  // Outstanding securities: issued equity including the series, EXCLUDING the unissued
  // pool (§C.1: the acquirer only buys outstanding equity).
  const outstandingShares = commonShares + (preferred?.shares ?? 0)
  const conversions = safes.length > 0 ? safeLiquidityShares(safes, outstandingShares) : []
  const safeShares = conversions.map((c) => c.shares)
  const preference = preferred ? preferred.invested * (preferred.preferenceMultiple ?? 1) : 0

  // --- Decision fixed point (sweep 2 of the doc comment) ---
  const state: DecisionState = {
    safeConverts: safes.map(() => true),
    preferredRoute: preferred ? (preferred.participating ? 'participate' : 'convert') : 'none',
  }
  for (let iter = 0; iter < 100; iter++) {
    const nextSafe = safes.map((safe, i) => {
      const asConvert = tierTotals({ ...state, safeConverts: state.safeConverts.map((v, j) => (j === i ? true : v)) }, price, commonShares, preferred, preference, safeShares, safes)
      const convertValue = asConvert.residualShares > 0 ? (safeShares[i]! / asConvert.residualShares) * asConvert.residual : 0
      const asCash = tierTotals({ ...state, safeConverts: state.safeConverts.map((v, j) => (j === i ? false : v)) }, price, commonShares, preferred, preference, safeShares, safes)
      const cashValue = asCash.claims > 0 ? (safe.amount / asCash.claims) * Math.min(price, asCash.claims) : 0
      return convertValue > cashValue
    })
    let nextPreferred = state.preferredRoute
    if (preferred && !preferred.participating) {
      const asConvert = tierTotals({ safeConverts: nextSafe, preferredRoute: 'convert' }, price, commonShares, preferred, preference, safeShares, safes)
      const convertValue = asConvert.residualShares > 0 ? (preferred.shares / asConvert.residualShares) * asConvert.residual : 0
      const asPref = tierTotals({ safeConverts: nextSafe, preferredRoute: 'preference' }, price, commonShares, preferred, preference, safeShares, safes)
      const prefValue = asPref.claims > 0 ? (preference / asPref.claims) * Math.min(price, asPref.claims) : 0
      nextPreferred = convertValue > prefValue ? 'convert' : 'preference'
    }
    const stable = nextPreferred === state.preferredRoute && nextSafe.every((v, i) => v === state.safeConverts[i])
    state.safeConverts = nextSafe
    state.preferredRoute = nextPreferred
    if (stable) break
  }

  // --- Preference tier (pari passu; shortfall pro-rates by claim) ---
  const claimants: { kind: 'preferred' | 'safe'; index: number; claim: number }[] = []
  if (preferred && (state.preferredRoute === 'preference' || state.preferredRoute === 'participate')) {
    claimants.push({ kind: 'preferred', index: -1, claim: preference })
  }
  safes.forEach((s, i) => {
    if (!state.safeConverts[i]) claimants.push({ kind: 'safe', index: i, claim: s.amount })
  })
  const totalClaims = claimants.reduce((s, c) => s + c.claim, 0)
  const preferencePool = Math.min(price, totalClaims)
  const preferencePayouts = allocateCents(preferencePool, claimants.map((c) => c.claim))

  // --- Residual tier (exact-cents pro rata) ---
  const residual = round2(price - preferencePool)
  const residualParticipants: { kind: 'holder' | 'preferred' | 'safe'; index: number; shares: number }[] = []
  inputs.holders.forEach((h, i) => residualParticipants.push({ kind: 'holder', index: i, shares: h.shares }))
  if (preferred && (state.preferredRoute === 'convert' || state.preferredRoute === 'participate')) {
    residualParticipants.push({ kind: 'preferred', index: -1, shares: preferred.shares })
  }
  safes.forEach((_, i) => {
    if (state.safeConverts[i]) residualParticipants.push({ kind: 'safe', index: i, shares: safeShares[i]! })
  })
  const residualShares = residualParticipants.reduce((s, p) => s + p.shares, 0)
  const residualPayouts = allocateCents(residual, residualParticipants.map((p) => p.shares))

  // --- Assemble rows ---
  const prefPayoutOf = (kind: 'preferred' | 'safe', index: number): number => {
    const k = claimants.findIndex((c) => c.kind === kind && c.index === index)
    return k >= 0 ? preferencePayouts[k]! : 0
  }
  const residPayoutOf = (kind: 'holder' | 'preferred' | 'safe', index: number): number => {
    const k = residualParticipants.findIndex((p) => p.kind === kind && p.index === index)
    return k >= 0 ? residualPayouts[k]! : 0
  }

  const rows: ProceedsRow[] = inputs.holders.map((h, i) => {
    const r = residPayoutOf('holder', i)
    return {
      name: h.name,
      kind: h.group ?? 'common',
      shares: h.shares,
      decision: 'as-converted' as const,
      preferencePayout: 0,
      residualPayout: r,
      total: r,
    }
  })
  if (preferred) {
    const p = prefPayoutOf('preferred', -1)
    const r = residPayoutOf('preferred', -1)
    rows.push({
      name: preferred.name,
      kind: 'preferred',
      shares: state.preferredRoute === 'preference' ? null : preferred.shares,
      decision: state.preferredRoute === 'participate' ? 'participate' : state.preferredRoute === 'convert' ? 'convert' : 'preference',
      preferencePayout: p,
      residualPayout: r,
      total: round2(p + r),
    })
  }
  const allConvertShares = outstandingShares + safeShares.reduce((a, b) => a + b, 0)
  const allConvertPerShare = allConvertShares > 0 ? roundPrice(price / allConvertShares) : 0
  const diagnostics: SafeConversionDiagnostic[] = conversions.map((c, i) => {
    const p = prefPayoutOf('safe', i)
    const r = residPayoutOf('safe', i)
    rows.push({
      name: safes[i]!.name,
      kind: 'safe',
      shares: state.safeConverts[i] ? c.shares : null,
      decision: state.safeConverts[i] ? 'convert' : 'cash-out',
      preferencePayout: p,
      residualPayout: r,
      total: round2(p + r),
    })
    return {
      name: c.name,
      shares: c.shares,
      liquidityPrice: c.liquidityPrice,
      allConvertPerShare,
      asConvertedValue: round2(c.shares * allConvertPerShare),
      cashOutAmount: safes[i]!.amount,
      decision: state.safeConverts[i] ? 'convert' : 'cash-out',
    }
  })

  return {
    price,
    residualShares,
    perShare: residualShares > 0 ? roundPrice(residual / residualShares) : 0,
    rows,
    safeConversions: diagnostics,
    unissuedPoolSharesExcluded: unissuedPool,
    needsReview: true,
    notes: [
      'Price must be net of debt: creditors and convertible notes rank senior to safes and preferred (User Guide §A.3) and are not modeled.',
      'Outstanding options participate as share counts; exercise-price netting is deal-specific and not computed.',
      `Unissued option pool (${unissuedPool.toLocaleString('en-US')} shares) excluded from the Liquidity Capitalization (§C.1).`,
      'Capped participation, stacked seniority, accruing dividends, escrows and carve-outs are out of scope. Educational model, not legal advice.',
    ],
  }
}

// ===========================================================================
// Waterfall analysis: stacked series, participation caps, dividends, options with
// exercise prices, notes, exit deductions, and the breakpoint schedule
// ===========================================================================
//
// Extension (cap-table analysis pass, 2026-11). liquidityWaterfall above keeps its scope and
// tests unchanged; waterfallAnalysis is the general engine. Sources for the added terms
// (each formula's doc comment names the one it uses):
// - NVCA Model Certificate of Incorporation (https://nvca.org/model-legal-documents/; a
//   document download), Article Fourth, Part B: §1 (Accruing Dividends that "accrue from
//   day to day" and are cumulative), §2.1 (the per-share preference is the greater of the
//   preference multiple of the Original Issue Price plus accrued and declared-but-unpaid
//   dividends, or the as-converted amount), §2.1 alternatives for senior/junior and pari
//   passu series (a shortfall is shared "ratably ... in proportion to the respective amounts
//   which would otherwise be payable"), §2.2 (participation pro rata "as if ... converted to
//   Common Stock", with the optional cap expressed as a multiple of the Original Issue
//   Price and the holder's greater-of comparison against conversion).
// - AICPA Accounting and Valuation Guide, "Valuation of Privately-Held-Company Equity
//   Securities Issued as Compensation" (2013), the option-pricing-method discussion of
//   breakpoints: the equity value at which each class begins (or stops) sharing, with the
//   share fractions between breakpoints. The guide is a paid AICPA publication; the method
//   is reproduced here from its published description and replayed against the reachable
//   worked examples cited in the tests.
// - YC Post-Money Safe User Guide §A.3, §C.1 (via safeLiquidityShares above) for safes.
// - YC "Safe: Valuation Cap" pre-money form (2016 edition, archived at
//   https://web.archive.org/web/20160414103913/http://www.ycombinator.com/docs/SAFE_Cap.rtf),
//   §1(b) and the Liquidity Capitalization and Liquidity Price definitions, for pre-money safes
//   (safeConversionShares).
// - YC "Postmoney Safe - Valuation Cap Only" (linked from https://www.ycombinator.com/documents,
//   verified 2026-12-08), §1(b): the greater of "(i) the Purchase Amount (the 'Cash-Out Amount')
//   or (ii) the amount payable on the number of shares of Common Stock equal to the Purchase
//   Amount divided by the Liquidity Price", where "'Liquidity Price' means the price per share
//   equal to the Post-Money Valuation Cap divided by the Liquidity Capitalization". The page lists
//   three post-money forms (Valuation Cap Only, Discount Only, MFN Only) and none with both a cap
//   and a discount, so this model requires stated sale terms for a capped safe with a discount (SafeFormName).
// - YC "Post-Money Safe - MFN Only" (linked from https://www.ycombinator.com/documents, verified
//   2026-12-02), §1(b): an MFN safe's Liquidity Event payment is "equal to the Purchase Amount
//   (the 'Cash-Out Amount')".
// - YC "Post-Money Safe - Discount Only" (same page), §1(b), §1(d) and "Liquidity Price": the
//   greater of the Purchase Amount and the Conversion Amount, where the Liquidity Price is "the
//   fair market value of the Common Stock at the time of the Liquidity Event, as determined by
//   reference to the purchase price payable in connection with such Liquidity Event,
//   multiplied by the Discount Rate", and the Conversion Amount ranks "on par with payments
//   for Common Stock". The 2016 pre-money discount form (archived at
//   https://web.archive.org/web/20160305022620/http://www.ycombinator.com/docs/SAFE_Discount.rtf)
//   defines the same Liquidity Price.
// - Cooley GO, "Primer on Convertible Debt" (https://www.cooleygo.com/convertible-debt/) for
//   notes as indebtedness with accrued interest (via accruedSimpleInterest's convention), and
//   capTableSchedules.noteAccruedInterest for a stated day count (actual/365, actual/360,
//   30/360 under FINRA Rule 11620(b)), annual compounding and accrual stopping at maturity.
//
// Scope notes (repeated on every report as `notes`, with needsReview: true):
// - Every per-security payout is a piecewise-linear function of the equity value, read off
//   the breakpoint schedule. Conversion decisions are the equilibrium of each holder taking
//   the greater of its preference route and its as-converted route given everyone else's
//   choice (conversionEquilibrium solves that directly and the tests assert both agree).
// - Options and warrants convert into common one-for-one and are paid only above their
//   exercise price. Gross and treasury-style net exercise produce the same net proceeds
//   (algebra in optionExerciseNote); the mode changes the reported columns.
// - Carve-out, escrow and note ordering conventions are stated on their inputs; the charter,
//   merger agreement and plan documents control. Educational model, not legal advice.

/** Participation terms of a preferred series (NVCA Model COD Art. Fourth B §2.2). */
export type ParticipationKind = 'non-participating' | 'participating' | 'capped'

export interface DividendTerms {
  /** Annual dividend rate, percent of the Original Issue Price. */
  annualRatePct: number
  /** Cumulative (accruing) dividends add to the preference whether or not declared (NVCA
   * Model COD §1 / §2.1); non-cumulative dividends add only `declaredUnpaid`. */
  cumulative: boolean
  /** Accrual start (ISO date), usually the series' original issue date. Required when
   * cumulative. */
  accruesFrom?: string
  /** 'simple' (default, the NVCA "accrue from day to day" form) or 'annual' compounding. */
  compounding?: 'simple' | 'annual'
  /** Day-count basis for the accrual fraction (default 365). */
  basisDays?: 360 | 365
  /** Dividends declared but unpaid, in dollars for the whole series (default 0). */
  declaredUnpaid?: number
  /** Shares issued on different dates: each tranche accrues from its own date (the shares must
   * sum to the series' shares). Replaces accruesFrom. */
  accrualTranches?: { shares: number; accruesFrom: string }[]
  /** Cumulative dividends already accrued to the exit, in dollars for the whole series, as
   * stated by the caller; replaces the date-based accrual (accruesFrom is then not needed). */
  accruedAmount?: number
  /** Default false: dividends are part of the preference and forfeited on conversion (NVCA
   * Model COD §2.1 greater-of). true: the charter pays them as a separate claim ahead of the
   * series' preference and also on conversion (the CPA Journal OPM example's Series A
   * dividend, "payable prior to the liquidation preference or conversion"). */
  survivesConversion?: boolean
}

export interface AnalysisSeries {
  name: string
  /** Preferred shares outstanding. */
  shares: number
  /** Original Issue Price per preferred share. */
  originalIssuePrice: number
  /** Liquidation preference multiple of the Original Issue Price (default 1). */
  preferenceMultiple?: number
  /** Common shares per preferred share on conversion (default 1; after an anti-dilution
   * adjustment this is OIP ÷ adjusted conversion price, antiDilution.conversionRatio). */
  conversionRatio?: number
  /** Default 'non-participating'. */
  participation?: ParticipationKind
  /** Required for 'capped': total per-share return (preference plus participation) as a
   * multiple of the Original Issue Price (NVCA Model COD §2.2 cap alternative). */
  participationCapMultiple?: number
  /** Seniority rank: 1 is the most senior; equal ranks are pari passu. Default 1. */
  seniority?: number
  dividends?: DividendTerms
  /** Optional per-holder split of the series (shares must sum to `shares`). */
  holders?: { name: string; shares: number }[]
  /** Class label for per-class output (default: the series name). */
  class?: string
}

export interface AnalysisCommonHolder {
  name: string
  shares: number
  /** Class label for per-class output (default 'Common'). */
  class?: string
}

export interface AnalysisOption {
  name: string
  /** Default 'option'. Both exercise into common one-for-one. */
  kind?: 'option' | 'warrant'
  /** Outstanding shares under the grant (vested plus unvested). */
  shares: number
  exercisePrice: number
  /** Vested shares at the exit date (default: all). */
  vestedShares?: number
  /** Class label (default 'Options' or 'Warrants'). */
  class?: string
}

/**
 * The SAFE's form. A YC standard form keeps YC's Liquidity Event terms exactly:
 * - 'yc-post-money-cap': "Postmoney Safe - Valuation Cap Only" §1(b): the greater of the Purchase
 *   Amount and the Conversion Amount at the Liquidity Price, "the Post-Money Valuation Cap divided
 *   by the Liquidity Capitalization".
 * - 'yc-post-money-discount': "Postmoney Safe - Discount Only" §1(b) and "Liquidity Price" (the
 *   deal-implied fair market value of the common times the Discount Rate).
 * - 'yc-post-money-mfn': "Postmoney Safe - MFN Only" §1(b): the Purchase Amount.
 * - 'yc-pre-money-cap' and 'yc-pre-money-discount': the 2016 pre-money "Safe: Valuation Cap" and
 *   "Safe: Discount" forms, §1(b) and their Liquidity Price definitions.
 * - 'custom': any other instrument; its sale terms come from `saleTreatment`.
 * The YC forms modeled here do not combine a cap and a discount; use 'custom' with stated terms for other forms.
 */
export type SafeFormName =
  | 'yc-post-money-cap'
  | 'yc-post-money-discount'
  | 'yc-post-money-mfn'
  | 'yc-pre-money-cap'
  | 'yc-pre-money-discount'
  | 'custom'

/** A custom SAFE's Liquidity Event terms, as the instrument states them. */
export interface SafeSaleTreatment {
  /** Cash-Out Amount as a multiple of the Purchase Amount (the YC forms pay 1x). 0 for none. */
  cashOutMultiple: number
  /** The conversion route in a sale: 'cap' converts at the cap's Liquidity Price (postMoneyCap
   * or preMoneyCap, on the YC form's capitalization); 'discount' converts at the deal-implied
   * common price times (1 − discountPct%), which pays Purchase Amount ÷ Discount Rate on par
   * with the common; 'cap-or-discount' takes whichever pays more; 'none' is the cash-out only.
   * The holder takes the greater of the cash-out and the conversion route. */
  conversion: 'none' | 'cap' | 'discount' | 'cap-or-discount'
}

export interface AnalysisSafe {
  name: string
  /** Purchase Amount in dollars: the Cash-Out Amount. */
  amount: number
  /** The form (SafeFormName). When omitted, the YC form matching the terms applies and the
   * report names the SAFE (a discount alone reports 'yc-post-money-discount'; the pre-money
   * discount form has the same Liquidity Event terms); a cap plus a discount matches no modeled YC form
   * and needs a stated form. */
  form?: SafeFormName
  /** Required for form 'custom'; a custom SAFE without it returns needs_review. */
  saleTreatment?: SafeSaleTreatment
  /** Post-money safe: the Post-Money Valuation Cap. Conversion shares come from the
   * simultaneous Liquidity Capitalization solve (User Guide §C.1, safeLiquidityShares). */
  postMoneyCap?: number
  /** Pre-money safe (YC 2016 form): the Valuation Cap. Liquidity Price = Valuation Cap ÷
   * Liquidity Capitalization, where the capitalization excludes the unissued pool, this safe,
   * every other safe and convertible notes, so each pre-money safe converts on the same fixed
   * base. The 2014 discount-only form's stated liquidity valuation ("$[____] divided by the
   * Liquidity Capitalization") is entered here too. */
  preMoneyCap?: number
  /** MFN safe with no election recorded: a Cash-Out Amount of the Purchase Amount only (Post-Money
   * Safe MFN Only §1(b)); the pre-money MFN form converts at fair market value, which is worth
   * the same Purchase Amount. Give exactly one of postMoneyCap, preMoneyCap or mfn. */
  mfn?: boolean
  /** The discount in percent (20 for a 20% discount; the YC Discount Rate is 100 − discountPct).
   * On a YC discount form the Liquidity Price is the fair market value of the common
   * "determined by reference to the purchase price payable in connection with such Liquidity
   * Event, multiplied by the Discount Rate" (Post-Money Safe Discount Only and the 2016
   * pre-money discount form), so converting pays Purchase Amount ÷ Discount Rate on par with
   * the common. On a custom SAFE it applies in a sale only when saleTreatment.conversion says so. */
  discountPct?: number
  /** Seniority rank; default: pari passu with the most junior preferred series (the post-money
   * safe ranks "on par with payments for other Safes and/or Preferred Stock", User Guide §A.5;
   * the pre-money form states no rank against preferred, so the caller states which tier). */
  seniority?: number
}

export interface AnalysisNote {
  name: string
  principal: number
  /** Annual simple interest rate, percent. */
  annualRatePct: number
  issuedOn: string
  /** Actual-day basis for simple interest (default 365). Superseded by dayCount. */
  basisDays?: 360 | 365
  /** Day-count convention (capTableSchedules.noteAccruedInterest). Give basisDays or dayCount,
   * not both. */
  dayCount?: 'actual_365' | 'actual_360' | '30_360'
  /** Default 'simple'. 'annual' adds each completed year's interest to the balance (Cooley GO
   * primer: interest "turned into principal on a regular basis"). */
  compounding?: 'simple' | 'annual'
  /** ISO maturity date; with stopAtMaturity, interest accrues to the earlier of maturity and the
   * exit date. */
  maturityDate?: string
  stopAtMaturity?: boolean
  /** Change-of-control repayment multiple of principal plus interest (default 1). */
  repaymentMultiple?: number
  /** Common shares the note may take instead of repayment at the exit, computed by the caller
   * from the note's own change-of-control conversion terms. Omit for repayment only. */
  conversionShares?: number
}

export interface ExitDeductions {
  /** Debt repaid at closing, ahead of every equity security and the notes. */
  debtPayoff?: number
  /** Transaction expenses borne by the sellers. */
  transactionExpenses?: number
  /** Management carve-out pool, paid from net proceeds ahead of the security stack:
   * min(net, fixed + pctOfNet% × net). */
  carveOut?: { fixed?: number; pctOfNet?: number; recipients: { name: string; weight: number }[] }
  /** Escrow or holdback withheld at closing: `amount` dollars or `pctOfExit`% of the exit
   * value, capped at the equity value. 'waterfall' (default) runs the waterfall at the
   * closing amount and attributes the release incrementally; 'pro-rata' withholds the same
   * fraction from every holder. */
  escrow?: { amount?: number; pctOfExit?: number; allocation?: 'waterfall' | 'pro-rata' }
}

/**
 * A phantom-unit grant: phantom stock, virtual shares (a German-style VSOP) or a stock
 * appreciation right paid at the exit. Each vested unit pays max(0, reference value − basePrice).
 * The plan document defines the reference value and who bears the payout; `payout` states it:
 * - 'alongside' (default): the unit takes the value of one common share, net of the base price,
 *   behind every preference. In the residual it is an option struck at the base price, and it
 *   dilutes the residual pro rata (holders of preferences are paid first).
 * - 'before': a transaction bonus paid from net proceeds (after debt and transaction expenses,
 *   with the carve-out) ahead of the security stack: units × max(0, net ÷ referenceShares −
 *   basePrice), where referenceShares is the share count the plan names.
 */
export interface AnalysisPhantomGrant {
  name: string
  /** Units outstanding (vested plus unvested). */
  units: number
  /** Base (strike) price per unit; 0 for full-value phantom stock. */
  basePrice: number
  /** Vested units at the exit (default: all). Unvested units follow unvestedAtExit. */
  vestedUnits?: number
  /** Default 'cash'. A stock-settled award delivers common worth the same spread, so it must
   * pay 'alongside'. */
  settlement?: 'cash' | 'stock'
  payout?: 'alongside' | 'before'
  /** Required for payout 'before': the share count that divides net proceeds. */
  referenceShares?: number
  /** Class label (default 'Phantom units'). */
  class?: string
}

/**
 * An LLC profits-interest grant (Rev. Proc. 93-27 §2.02: "a partnership interest other than a
 * capital interest"). The units share in distributions only above `thresholdPerUnit`, the
 * value per common unit at the grant (the distribution threshold). Without a catch-up each unit
 * is worth max(0, v − threshold), an option struck at the threshold. With `catchUpPct` c the
 * grant takes c% of each dollar above the threshold (the other residual shares take the rest
 * pro rata) until its value per unit equals a common unit's, then shares pro rata; 100 is a
 * full catch-up. Replays The Tax Adviser, Jan 2025 (Foreman and Kabel), hurdle, full and 30%
 * catch-up examples.
 */
export interface AnalysisProfitsInterest {
  name: string
  units: number
  thresholdPerUnit: number
  /** Vested units at the exit (default: all). Unvested units follow unvestedAtExit. */
  vestedUnits?: number
  /** Catch-up percent in (0, 100]; omitted or 0 for none. */
  catchUpPct?: number
  /** Class label (default 'Profits interests'). */
  class?: string
}

/** The preferred terms a warrant's shares carry once exercised. */
export interface PreferredWarrantTerms {
  originalIssuePrice: number
  preferenceMultiple?: number
  conversionRatio?: number
  participation?: ParticipationKind
  participationCapMultiple?: number
  seniority?: number
}

/**
 * A warrant to buy preferred stock, its own security until the exit decides it. Terms follow a
 * lender "Warrant to Purchase Stock" (preferredWarrantNote cites the sections); because those
 * terms vary, the exercise method and the sale treatment are inputs.
 */
export interface AnalysisPreferredWarrant {
  name: string
  /** The series the warrant buys (a name in `series`); give this or `terms`. */
  series?: string
  /** The preferred terms of the warrant shares when no outstanding series carries them. */
  terms?: PreferredWarrantTerms
  /** Preferred shares under the warrant. */
  shares: number
  /** Warrant Price per preferred share. */
  exercisePrice: number
  /** ISO expiration date; a warrant expired before inputs.exitDate takes nothing. */
  expiresOn?: string
  /** 'cash': the holder pays shares x Warrant Price, which joins the proceeds (warrant §1.1).
   * 'net': the holder receives shares x (FMV − Warrant Price) ÷ FMV and pays nothing (§1.2). */
  exercise: 'cash' | 'net'
  /** 'exercise-or-expire': exercised when a share's value in the deal exceeds the Warrant
   * Price, otherwise it expires at closing (§1.6.2(A)). 'assumed': the acquirer assumes the
   * warrant, so it takes no proceeds (§1.6.2(C)). */
  onSale: 'exercise-or-expire' | 'assumed'
  /** Class label (default: '<series> warrants', or 'Preferred warrants' with inline terms). */
  class?: string
}

export interface WaterfallAnalysisInputs {
  /** ISO date of the exit; required for cumulative dividends and notes. */
  exitDate?: string
  common: AnalysisCommonHolder[]
  options?: AnalysisOption[]
  series?: AnalysisSeries[]
  safes?: AnalysisSafe[]
  notes?: AnalysisNote[]
  /** Phantom units, virtual shares and SARs paid at the exit (excluded from the safes'
   * Liquidity Capitalization: they are not capital stock). */
  phantomUnits?: AnalysisPhantomGrant[]
  /** LLC profits interests with a distribution threshold. */
  profitsInterests?: AnalysisProfitsInterest[]
  /** Warrants for preferred stock. Their exercise depends on the exit value, so only
   * waterfallAnalysis, waterfallScenarios and waterfallSweep accept them. */
  preferredWarrants?: AnalysisPreferredWarrant[]
  /** Required whenever any option has unvested shares: 'accelerate' counts them, 'cancel'
   * excludes them (reported as excluded). */
  unvestedAtExit?: 'accelerate' | 'cancel'
  /** Reporting mode for exercised options (default 'net'); net proceeds are identical. */
  exerciseMode?: 'gross' | 'net'
  deductions?: ExitDeductions
  /** Reported only: the unissued pool never shares in proceeds (User Guide §C.1). */
  unissuedPoolShares?: number
}

const DividendTermsSchema = z.object({
  annualRatePct: z.number(),
  cumulative: z.boolean(),
  accruesFrom: z.string().optional(),
  compounding: z.enum(['simple', 'annual']).optional(),
  basisDays: z.union([z.literal(360), z.literal(365)]).optional(),
  declaredUnpaid: z.number().optional(),
  accruedAmount: z.number().optional(),
  accrualTranches: z.array(z.object({ shares: z.number(), accruesFrom: z.string() })).optional(),
  survivesConversion: z.boolean().optional(),
})

const safeFormNames = ['yc-post-money-cap', 'yc-post-money-discount', 'yc-post-money-mfn', 'yc-pre-money-cap', 'yc-pre-money-discount', 'custom'] as const
const SafeSaleTreatmentSchema = z.object({
  cashOutMultiple: z.number(),
  conversion: z.enum(['none', 'cap', 'discount', 'cap-or-discount']),
})
const safeBase = {
  name: z.string(),
  amount: z.number(),
  seniority: z.number().optional(),
  form: z.enum(safeFormNames).optional(),
  saleTreatment: SafeSaleTreatmentSchema.optional(),
}

/** Structural schema of WaterfallAnalysisInputs (value rules stay in the functions). */
export const WaterfallAnalysisInputsSchema = z.object({
  exitDate: z.string().optional(),
  common: z.array(z.object({ name: z.string(), shares: z.number(), class: z.string().optional() })),
  options: z
    .array(
      z.object({
        name: z.string(),
        kind: z.enum(['option', 'warrant']).optional(),
        shares: z.number(),
        exercisePrice: z.number(),
        vestedShares: z.number().optional(),
        class: z.string().optional(),
      }),
    )
    .optional(),
  series: z
    .array(
      z.object({
        name: z.string(),
        shares: z.number(),
        originalIssuePrice: z.number(),
        preferenceMultiple: z.number().optional(),
        conversionRatio: z.number().optional(),
        participation: z.enum(['non-participating', 'participating', 'capped']).optional(),
        participationCapMultiple: z.number().optional(),
        seniority: z.number().optional(),
        dividends: DividendTermsSchema.optional(),
        holders: z.array(z.object({ name: z.string(), shares: z.number() })).optional(),
        class: z.string().optional(),
      }),
    )
    .optional(),
  // One branch per safe term set (custom, post-money cap, pre-money cap, unelected MFN,
  // discount-only); the function checks the terms against the stated form.
  safes: z
    .array(
      z.union([
        z.object({
          ...safeBase,
          form: z.literal('custom'),
          postMoneyCap: z.number().optional(),
          preMoneyCap: z.number().optional(),
          discountPct: z.number().optional(),
        }),
        z.object({ ...safeBase, postMoneyCap: z.number(), discountPct: z.number().optional() }),
        z.object({ ...safeBase, preMoneyCap: z.number(), discountPct: z.number().optional() }),
        z.object({ ...safeBase, mfn: z.literal(true) }),
        z.object({ ...safeBase, discountPct: z.number() }),
      ]),
    )
    .optional(),
  notes: z
    .array(
      z.object({
        name: z.string(),
        principal: z.number(),
        annualRatePct: z.number(),
        issuedOn: z.string(),
        basisDays: z.union([z.literal(360), z.literal(365)]).optional(),
        dayCount: z.enum(['actual_365', 'actual_360', '30_360']).optional(),
        compounding: z.enum(['simple', 'annual']).optional(),
        maturityDate: z.string().optional(),
        stopAtMaturity: z.boolean().optional(),
        repaymentMultiple: z.number().optional(),
        conversionShares: z.number().optional(),
      }),
    )
    .optional(),
  phantomUnits: z
    .array(
      z.object({
        name: z.string(),
        units: z.number(),
        basePrice: z.number(),
        vestedUnits: z.number().optional(),
        settlement: z.enum(['cash', 'stock']).optional(),
        payout: z.enum(['alongside', 'before']).optional(),
        referenceShares: z.number().optional(),
        class: z.string().optional(),
      }),
    )
    .optional(),
  profitsInterests: z
    .array(
      z.object({
        name: z.string(),
        units: z.number(),
        thresholdPerUnit: z.number(),
        vestedUnits: z.number().optional(),
        catchUpPct: z.number().optional(),
        class: z.string().optional(),
      }),
    )
    .optional(),
  preferredWarrants: z
    .array(
      z.object({
        name: z.string(),
        series: z.string().optional(),
        terms: z
          .object({
            originalIssuePrice: z.number(),
            preferenceMultiple: z.number().optional(),
            conversionRatio: z.number().optional(),
            participation: z.enum(['non-participating', 'participating', 'capped']).optional(),
            participationCapMultiple: z.number().optional(),
            seniority: z.number().optional(),
          })
          .optional(),
        shares: z.number(),
        exercisePrice: z.number(),
        expiresOn: z.string().optional(),
        exercise: z.enum(['cash', 'net']),
        onSale: z.enum(['exercise-or-expire', 'assumed']),
        class: z.string().optional(),
      }),
    )
    .optional(),
  unvestedAtExit: z.enum(['accelerate', 'cancel']).optional(),
  exerciseMode: z.enum(['gross', 'net']).optional(),
  deductions: z
    .object({
      debtPayoff: z.number().optional(),
      transactionExpenses: z.number().optional(),
      carveOut: z
        .object({
          fixed: z.number().optional(),
          pctOfNet: z.number().optional(),
          recipients: z.array(z.object({ name: z.string(), weight: z.number() })),
        })
        .optional(),
      escrow: z
        .object({
          amount: z.number().optional(),
          pctOfExit: z.number().optional(),
          allocation: z.enum(['waterfall', 'pro-rata']).optional(),
        })
        .optional(),
    })
    .optional(),
  unissuedPoolShares: z.number().optional(),
})

export const waterfallAnalysisEntry = entrySpec('waterfallAnalysis', [
  { name: 'inputs', schema: WaterfallAnalysisInputsSchema },
  { name: 'exitValue', schema: z.number() },
])

export const waterfallBreakpointsEntry = entrySpec('waterfallBreakpoints', [
  { name: 'inputs', schema: WaterfallAnalysisInputsSchema },
])

export type SecurityKind = 'common' | 'option' | 'warrant' | 'preferred' | 'preferred-warrant' | 'safe' | 'note' | 'phantom' | 'profits-interest'

/** How a security takes value: common shares from the first residual dollar; options above
 * their exercise price; convertibles (non-participating preferred, safes, convertible
 * notes) take the greater of the claim and the as-converted route; participating preferred
 * takes both; capped participation takes both up to the cap, then the greater of the cap
 * and conversion; repay-only notes take the claim. Phantom units paid alongside and profits
 * interests without a catch-up take value like options ('option', exercisePrice = base price or
 * threshold); a profits interest with a catch-up is 'catch-up'. */
export type SecurityMode = 'common' | 'option' | 'convertible' | 'participating' | 'capped' | 'claim-only' | 'discount-convertible' | 'catch-up'

export interface SecuritySummary {
  id: string
  name: string
  class: string
  kind: SecurityKind
  mode: SecurityMode
  /** Shares held: common shares, option shares counted at exit, preferred shares, safe
   * conversion shares, note conversion shares (0 for repay-only notes). */
  shares: number
  /** As-converted common shares that share in the residual when participating. */
  residualShares: number
  /** Preference-tier claim in dollars (0 for common, options, warrants). */
  claim: number
  /** Seniority rank of the claim (0 = notes, ahead of every preferred tier); null when none. */
  tier: number | null
  exercisePrice: number | null
  /** Capped participation: the total-return cap in dollars for the whole series. */
  capTotal: number | null
  /** Equity value at which the security starts sharing the residual (null = never). */
  joinsAtEquityValue: number | null
  /** Capped participation: equity value at which participation stops at the cap. */
  capReachedAtEquityValue: number | null
  /** Safes converting at a discount: the Conversion Amount, Purchase Amount ÷ Discount Rate
   * (null otherwise). */
  conversionAmount: number | null
  /** Safes: the form whose Liquidity Event terms apply, and whether it was inferred from the
   * terms because none was stated. */
  safeForm?: SafeFormName
  safeFormInferred?: boolean
  holders: { name: string; shares: number }[]
  /** Profits interests with a catch-up: the catch-up percent (mode 'catch-up'). */
  catchUpPct?: number
  /** Claim detail: accrued dividends and note interest in dollars. */
  accruedDividends: number
  accruedInterest: number
}

export interface TrancheParticipant {
  security: string
  class: string
  fraction: number
}

export interface WaterfallTranche {
  index: number
  /** 'catch-up': a profits-interest catch-up; participatingShares is the equity per unit of v
   * (shares ÷ (1 − c)), or null for a full catch-up, where v holds at the threshold. */
  phase: 'preference' | 'residual' | 'catch-up'
  fromEquityValue: number
  /** null for the open-ended final tranche. */
  toEquityValue: number | null
  fromExitValue: number
  toExitValue: number | null
  /** Residual tranches: the as-converted shares sharing it (fractions are shares / total). */
  participatingShares: number | null
  /** Residual tranches: the per-common-share value at the tranche's lower bound (it can
   * exceed the previous tranche's top when no shares participate over an interval). */
  fromCommonValuePerShare: number | null
  /** Securities sharing the tranche and their fractions (sum to 1). */
  participants: TrancheParticipant[]
  /** The same fractions summed by class. */
  classFractions: { class: string; fraction: number }[]
}

export interface WaterfallBreakpoint {
  equityValue: number
  exitValue: number
  /** Per-common-share residual value at the breakpoint (null in the preference phase). */
  commonValuePerShare: number | null
  events: string[]
}

export interface BreakpointSchedule {
  securities: SecuritySummary[]
  classes: string[]
  tranches: WaterfallTranche[]
  breakpoints: WaterfallBreakpoint[]
  /** Exit-to-equity mapping inputs (debt, expenses, carve-out). */
  deductions: { debtPayoff: number; transactionExpenses: number; carveOutFixed: number; carveOutPct: number; bonusPlans?: BonusPlan[] }
  excludedUnvestedOptionShares: number
  needsReview: true
  notes: string[]
}

const EPS = 1e-9

/** A phantom grant paid 'before' the stack, after the unvested rule (units counted). */
export interface BonusPlan {
  name: string
  class: string
  units: number
  basePrice: number
  referenceShares: number
}

function nonNeg(x: number | undefined, what: string): number {
  const v = x ?? 0
  if (!(v >= 0) || !Number.isFinite(v)) throw new RangeError(`${what} must be a finite number >= 0`)
  return v
}

/**
 * Accrued dividends on a series to the exit date. Cumulative: NVCA Model COD Art. Fourth B §1
 * ("Accruing Dividends shall accrue from day to day ... and shall be cumulative"), simple by
 * default: OIP × rate × days/basis per share; 'annual' compounding: OIP × ((1 + rate)^(days/basis) − 1).
 * Non-cumulative: only dividends declared but unpaid (§2.1 adds "any other dividends declared
 * but unpaid thereon"). Returns dollars for the whole series.
 */
export function accruedSeriesDividends(series: Pick<AnalysisSeries, 'name' | 'shares' | 'originalIssuePrice' | 'dividends'>, exitDate?: string): number {
  const d = series.dividends
  if (!d) return 0
  const declared = nonNeg(d.declaredUnpaid, `series ${series.name}: dividends.declaredUnpaid`)
  if (!(d.annualRatePct >= 0)) throw new RangeError(`series ${series.name}: dividends.annualRatePct must be >= 0`)
  if (!d.cumulative) return declared
  if (d.accruedAmount !== undefined) return nonNeg(d.accruedAmount, `series ${series.name}: dividends.accruedAmount`) + declared
  const tranches = d.accrualTranches ?? (d.accruesFrom ? [{ shares: series.shares, accruesFrom: d.accruesFrom }] : [])
  if (tranches.length === 0) throw new RangeError(`series ${series.name}: cumulative dividends need accruesFrom or accrualTranches`)
  if (tranches.some((x) => !(x.shares > 0)) || Math.abs(tranches.reduce((a, x) => a + x.shares, 0) - series.shares) > EPS) {
    throw new RangeError(`series ${series.name}: accrualTranches shares must be > 0 and sum to the series' shares`)
  }
  if (!exitDate) throw new RangeError(`series ${series.name}: cumulative dividends need inputs.exitDate`)
  const r = d.annualRatePct / 100
  let total = declared
  for (const x of tranches) {
    const t = daysBetween(x.accruesFrom, exitDate) / (d.basisDays ?? 365)
    const perShare = d.compounding === 'annual' ? series.originalIssuePrice * (Math.pow(1 + r, t) - 1) : series.originalIssuePrice * r * t
    total += perShare * x.shares
  }
  return total
}

/** Build the security list (claims, tiers, thresholds) from the analysis inputs. */
function resolveSecurities(inputs: WaterfallAnalysisInputs): { securities: SecuritySummary[]; excludedUnvested: number } {
  if (inputs.common.length === 0 && (inputs.options ?? []).length === 0 && (inputs.series ?? []).length === 0) {
    throw new RangeError('at least one common holder, option, or preferred series is required')
  }
  const ids = new Set<string>()
  const securities: SecuritySummary[] = []
  const base = (id: string): string => {
    if (ids.has(id)) throw new RangeError(`duplicate security name ${id}`)
    ids.add(id)
    return id
  }
  const blank = { capTotal: null, joinsAtEquityValue: null, capReachedAtEquityValue: null, conversionAmount: null, accruedDividends: 0, accruedInterest: 0 }

  for (const h of inputs.common) {
    if (!(h.shares > 0)) throw new RangeError(`common ${h.name}: shares must be > 0`)
    securities.push({
      ...blank,
      id: base(h.name),
      name: h.name,
      class: h.class ?? 'Common',
      kind: 'common',
      mode: 'common',
      shares: h.shares,
      residualShares: h.shares,
      claim: 0,
      tier: null,
      exercisePrice: null,
      holders: [{ name: h.name, shares: h.shares }],
    })
  }

  let excludedUnvested = 0
  for (const o of inputs.options ?? []) {
    if (!(o.shares > 0)) throw new RangeError(`option ${o.name}: shares must be > 0`)
    if (!(o.exercisePrice >= 0)) throw new RangeError(`option ${o.name}: exercisePrice must be >= 0`)
    const vested = o.vestedShares ?? o.shares
    if (!(vested >= 0 && vested <= o.shares)) throw new RangeError(`option ${o.name}: vestedShares must be in [0, shares]`)
    let counted = o.shares
    if (vested < o.shares) {
      if (!inputs.unvestedAtExit) {
        throw new RangeError(`option ${o.name} has unvested shares: state unvestedAtExit ('accelerate' or 'cancel') explicitly`)
      }
      if (inputs.unvestedAtExit === 'cancel') {
        excludedUnvested += o.shares - vested
        counted = vested
      }
    }
    if (counted === 0) continue
    const kind = o.kind ?? 'option'
    securities.push({
      ...blank,
      id: base(o.name),
      name: o.name,
      class: o.class ?? (kind === 'warrant' ? 'Warrants' : 'Options'),
      kind,
      mode: 'option',
      shares: counted,
      residualShares: counted,
      claim: 0,
      tier: null,
      exercisePrice: o.exercisePrice,
      holders: [{ name: o.name, shares: counted }],
    })
  }
  resolveUnitGrants(inputs, securities, base)

  const seriesList = inputs.series ?? []
  let juniorMost = 1
  for (const s of seriesList) {
    if (!(s.shares > 0)) throw new RangeError(`series ${s.name}: shares must be > 0`)
    if (!(s.originalIssuePrice > 0)) throw new RangeError(`series ${s.name}: originalIssuePrice must be > 0`)
    const multiple = s.preferenceMultiple ?? 1
    if (!(multiple >= 0)) throw new RangeError(`series ${s.name}: preferenceMultiple must be >= 0`)
    const ratio = s.conversionRatio ?? 1
    if (!(ratio > 0)) throw new RangeError(`series ${s.name}: conversionRatio must be > 0`)
    const seniority = s.seniority ?? 1
    if (!Number.isInteger(seniority) || seniority < 1) throw new RangeError(`series ${s.name}: seniority must be an integer >= 1`)
    juniorMost = Math.max(juniorMost, seniority)
    const participation = s.participation ?? 'non-participating'
    const dividends = accruedSeriesDividends(s, inputs.exitDate)
    const separateDividend = s.dividends?.survivesConversion === true && dividends > 0
    const claim = multiple * s.originalIssuePrice * s.shares + (separateDividend ? 0 : dividends)
    let capTotal: number | null = null
    if (participation === 'capped') {
      const capM = s.participationCapMultiple
      if (capM === undefined || !(capM > 0)) throw new RangeError(`series ${s.name}: capped participation needs participationCapMultiple > 0`)
      capTotal = capM * s.originalIssuePrice * s.shares
    } else if (s.participationCapMultiple !== undefined) {
      throw new RangeError(`series ${s.name}: participationCapMultiple applies only to participation 'capped'`)
    }
    const holders = s.holders && s.holders.length > 0 ? s.holders : [{ name: s.name, shares: s.shares }]
    const held = holders.reduce((a, h) => a + h.shares, 0)
    if (holders.some((h) => !(h.shares > 0)) || Math.abs(held - s.shares) > EPS) {
      throw new RangeError(`series ${s.name}: holder shares must be > 0 and sum to the series' shares`)
    }
    securities.push({
      ...blank,
      id: base(s.name),
      name: s.name,
      class: s.class ?? s.name,
      kind: 'preferred',
      mode: participation === 'participating' ? 'participating' : participation === 'capped' ? 'capped' : 'convertible',
      shares: s.shares,
      residualShares: s.shares * ratio,
      claim,
      tier: seniority,
      exercisePrice: null,
      capTotal,
      accruedDividends: separateDividend ? 0 : dividends,
      holders,
    })
    if (separateDividend) {
      // Paid as its own claim immediately ahead of the series' preference (rank − 0.5) and kept
      // whether or not the series converts.
      securities.push({
        ...blank,
        id: base(`${s.name} dividends`),
        name: `${s.name} dividends`,
        class: `${s.name} dividends`,
        kind: 'preferred',
        mode: 'claim-only',
        shares: 0,
        residualShares: 0,
        claim: dividends,
        tier: seniority - 0.5,
        exercisePrice: null,
        accruedDividends: dividends,
        holders: holders.map((h) => ({ ...h })),
      })
    }
  }

  const safes = inputs.safes ?? []
  if (safes.length > 0) {
    const terms = resolvedSafeTerms(safes)
    const shares = safeConversionShares(inputs, securities, terms)
    safes.forEach((safe, i) => {
      const seniority = safe.seniority ?? juniorMost
      if (!Number.isInteger(seniority) || seniority < 1) throw new RangeError(`safe ${safe.name}: seniority must be an integer >= 1`)
      const t = terms[i]!
      const n = shares[i]!
      const claim = safe.amount * t.cashOutMultiple
      // A discount route that never beats the cash-out is never taken.
      const conversionAmount = t.discountRate !== null && safe.amount / t.discountRate > claim ? safe.amount / t.discountRate : null
      securities.push({
        ...blank,
        id: base(safe.name),
        name: safe.name,
        class: 'SAFEs',
        kind: 'safe',
        mode: conversionAmount !== null ? 'discount-convertible' : n > 0 ? 'convertible' : 'claim-only',
        conversionAmount,
        safeForm: t.form,
        safeFormInferred: t.inferred,
        shares: n,
        residualShares: n,
        claim,
        tier: seniority,
        exercisePrice: null,
        holders: [{ name: safe.name, shares: n }],
      })
    })
  }

  for (const n of inputs.notes ?? []) {
    if (!inputs.exitDate) throw new RangeError(`note ${n.name}: notes need inputs.exitDate for accrued interest`)
    const accrued = noteInterestAtExit(n, inputs.exitDate)
    const multiple = n.repaymentMultiple ?? 1
    if (!(multiple > 0)) throw new RangeError(`note ${n.name}: repaymentMultiple must be > 0`)
    const conversion = n.conversionShares ?? 0
    if (!(conversion >= 0)) throw new RangeError(`note ${n.name}: conversionShares must be >= 0`)
    securities.push({
      ...blank,
      id: base(n.name),
      name: n.name,
      class: 'Convertible notes',
      kind: 'note',
      mode: conversion > 0 ? 'convertible' : 'claim-only',
      shares: conversion,
      residualShares: conversion,
      claim: accrued.total * multiple,
      tier: 0,
      exercisePrice: null,
      accruedInterest: accrued.interest,
      holders: [{ name: n.name, shares: conversion }],
    })
  }
  return { securities, excludedUnvested }
}

/**
 * A note's principal and accrued interest at the exit. With only basisDays given this is
 * accruedSimpleInterest (actual days, simple); a stated dayCount, annual compounding or a
 * maturity stop goes through capTableSchedules.noteAccruedInterest, whose doc comment cites the
 * day-count and compounding sources. The note's own text controls these terms.
 */
function noteInterestAtExit(n: AnalysisNote, exitDate: string): { interest: number; total: number } {
  if (n.basisDays !== undefined && n.dayCount !== undefined) {
    throw new RangeError(`note ${n.name}: give basisDays or dayCount, not both`)
  }
  if (n.dayCount === undefined && n.compounding === undefined && n.maturityDate === undefined && n.stopAtMaturity === undefined) {
    return accruedSimpleInterest(n.principal, n.annualRatePct, n.issuedOn, exitDate, n.basisDays === undefined ? undefined : { basisDays: n.basisDays })
  }
  // The same guard as the simple path: throws when the exit is before the issue date, so a
  // note issued after the exit takes nothing from it.
  daysBetween(n.issuedOn, exitDate)
  const principal = String(n.principal)
  if (!(n.principal >= 0) || !/^\d+(\.\d+)?$/.test(principal)) throw new RangeError(`note ${n.name}: principal must be a finite number >= 0`)
  if (!(n.annualRatePct >= 0 && n.annualRatePct <= 100)) throw new RangeError(`note ${n.name}: annualRatePct must be in [0, 100]`)
  const r = noteAccruedInterest({
    principal,
    ratePct: n.annualRatePct,
    start: n.issuedOn,
    asOf: exitDate,
    dayCount: n.dayCount ?? (n.basisDays === 360 ? 'actual_360' : 'actual_365'),
    ...(n.compounding === undefined ? {} : { compounding: n.compounding }),
    ...(n.maturityDate === undefined ? {} : { maturityDate: n.maturityDate }),
    ...(n.stopAtMaturity === undefined ? {} : { stopAtMaturity: n.stopAtMaturity }),
  })
  // Cents, the same rounding as accruedSimpleInterest.
  const interest = round2(Number(r.interest))
  return { interest, total: round2(n.principal + interest) }
}

/** A safe's Liquidity Event terms after the form is applied. */
export interface SafeLiquidityTerms {
  form: SafeFormName
  /** True when no form was stated and the YC form matching the terms applies. */
  inferred: boolean
  /** Which cap's Liquidity Capitalization sets the conversion shares (null: no cap route). */
  capBasis: 'post-money' | 'pre-money' | null
  /** The Discount Rate (1 − discountPct%) of a discount route (null: none). */
  discountRate: number | null
  /** Cash-Out Amount ÷ Purchase Amount. */
  cashOutMultiple: number
}

export type SafeTreatmentResult = { status: 'resolved'; terms: SafeLiquidityTerms } | { status: 'needs_review'; reason: string }

const ycTerms: Record<Exclude<SafeFormName, 'custom'>, { has: 'postMoneyCap' | 'preMoneyCap' | 'discountPct' | 'mfn'; label: string }> = {
  'yc-post-money-cap': { has: 'postMoneyCap', label: 'Post-Money Safe Valuation Cap Only §1(b)' },
  'yc-post-money-discount': { has: 'discountPct', label: 'Post-Money Safe Discount Only §1(b)' },
  'yc-post-money-mfn': { has: 'mfn', label: 'Post-Money Safe MFN Only §1(b)' },
  'yc-pre-money-cap': { has: 'preMoneyCap', label: 'Safe: Valuation Cap (2016 pre-money) §1(b)' },
  'yc-pre-money-discount': { has: 'discountPct', label: 'Safe: Discount (2016 pre-money) §1(b)' },
}

/**
 * The Liquidity Event terms of one safe. A YC form must carry exactly its own term (cap,
 * discount or MFN) and keeps YC's treatment: a 1x Cash-Out Amount and conversion by the form's
 * Liquidity Price (SafeFormName cites each section). A custom safe uses its stated
 * saleTreatment and returns needs_review without one. With no form stated, a safe whose terms
 * match one YC form takes that form (inferred: true); a cap plus a discount matches none of the modeled forms and
 * returns needs_review. Inconsistent terms throw a RangeError.
 */
export function safeSaleTreatment(safe: AnalysisSafe): SafeTreatmentResult {
  const what = `safe ${safe.name}`
  if (!(safe.amount > 0) || !Number.isFinite(safe.amount)) throw new RangeError(`${what}: amount must be > 0`)
  if (safe.discountPct !== undefined && !(safe.discountPct > 0 && safe.discountPct < 100)) {
    throw new RangeError(`${what}: discountPct must be above 0 and below 100`)
  }
  for (const key of ['postMoneyCap', 'preMoneyCap'] as const) {
    const cap = safe[key]
    if (cap !== undefined && (!(cap > 0) || !Number.isFinite(cap))) throw new RangeError(`${what}: ${key} must be > 0`)
  }
  if (safe.postMoneyCap !== undefined && safe.preMoneyCap !== undefined) {
    throw new RangeError(`${what}: give exactly one of postMoneyCap, preMoneyCap or mfn: true, or a discountPct alone`)
  }
  if (safe.form !== 'custom' && safe.saleTreatment !== undefined) throw new RangeError(`${what}: saleTreatment applies only to form 'custom'`)
  const discountRate = safe.discountPct === undefined ? null : 1 - safe.discountPct / 100
  const capBasis = safe.postMoneyCap !== undefined ? ('post-money' as const) : safe.preMoneyCap !== undefined ? ('pre-money' as const) : null

  if (safe.form === 'custom') {
    if (safe.mfn === true) throw new RangeError(`${what}: a custom safe states its sale terms in saleTreatment, not mfn`)
    const t = safe.saleTreatment
    if (!t) {
      return { status: 'needs_review', reason: `${what} is a custom form with no stated sale treatment: state saleTreatment (cashOutMultiple and conversion) from the instrument.` }
    }
    if (!(t.cashOutMultiple >= 0) || !Number.isFinite(t.cashOutMultiple)) throw new RangeError(`${what}: saleTreatment.cashOutMultiple must be a finite number >= 0`)
    const usesCap = t.conversion === 'cap' || t.conversion === 'cap-or-discount'
    const usesDiscount = t.conversion === 'discount' || t.conversion === 'cap-or-discount'
    if (usesCap && capBasis === null) throw new RangeError(`${what}: conversion '${t.conversion}' needs postMoneyCap or preMoneyCap`)
    if (usesDiscount && discountRate === null) throw new RangeError(`${what}: conversion '${t.conversion}' needs discountPct`)
    return {
      status: 'resolved',
      terms: { form: 'custom', inferred: false, capBasis: usesCap ? capBasis : null, discountRate: usesDiscount ? discountRate : null, cashOutMultiple: t.cashOutMultiple },
    }
  }

  if (safe.mfn === true && safe.discountPct !== undefined) {
    throw new RangeError(`${what}: an MFN safe takes a discount through a recorded election; give mfn or discountPct, not both`)
  }
  const present = (['postMoneyCap', 'preMoneyCap', 'discountPct', 'mfn'] as const).filter((k) => (k === 'mfn' ? safe.mfn === true : safe[k] !== undefined))
  let form = safe.form
  const inferred = form === undefined
  if (form === undefined) {
    if (present.length === 2 && present.includes('discountPct') && capBasis !== null) {
      return { status: 'needs_review', reason: `${what} has a cap and a discount, which no modeled YC form carries: state form 'custom' with a saleTreatment from the instrument.` }
    }
    if (present.length !== 1) throw new RangeError(`${what}: give exactly one of postMoneyCap, preMoneyCap or mfn: true, or a discountPct alone`)
    const only = present[0]!
    form = only === 'postMoneyCap' ? 'yc-post-money-cap' : only === 'preMoneyCap' ? 'yc-pre-money-cap' : only === 'mfn' ? 'yc-post-money-mfn' : 'yc-post-money-discount'
  }
  const spec = ycTerms[form]
  if (present.length !== 1 || present[0] !== spec.has) {
    throw new RangeError(`${what}: form '${form}' (${spec.label}) carries ${spec.has === 'mfn' ? 'mfn: true' : spec.has} and no other cap, discount or MFN term`)
  }
  return {
    status: 'resolved',
    terms: { form, inferred, capBasis: spec.has === 'postMoneyCap' || spec.has === 'preMoneyCap' ? capBasis : null, discountRate: spec.has === 'discountPct' ? discountRate : null, cashOutMultiple: 1 },
  }
}

/** Raised by the waterfall functions when a safe's sale treatment needs review (see
 * safeTreatmentReview). It is not a RangeError: the inputs are valid but incomplete. */
export class SafeTreatmentNeedsReview extends Error {
  readonly status = 'needs_review' as const
  readonly items: { safe: string; reason: string }[]
  constructor(items: { safe: string; reason: string }[]) {
    super(items.map((i) => i.reason).join(' '))
    this.name = 'SafeTreatmentNeedsReview'
    this.items = items
  }
}

/** Every safe whose sale treatment cannot be resolved from the inputs. Call before the
 * waterfall functions to return needs_review instead of catching SafeTreatmentNeedsReview. */
export function safeTreatmentReview(inputs: Pick<WaterfallAnalysisInputs, 'safes'>): { status: 'resolved' } | { status: 'needs_review'; items: { safe: string; reason: string }[] } {
  const items = (inputs.safes ?? []).flatMap((safe) => {
    const r = safeSaleTreatment(safe)
    return r.status === 'needs_review' ? [{ safe: safe.name, reason: r.reason }] : []
  })
  return items.length > 0 ? { status: 'needs_review', items } : { status: 'resolved' }
}

function resolvedSafeTerms(safes: readonly AnalysisSafe[]): SafeLiquidityTerms[] {
  const review = safeTreatmentReview({ safes: [...safes] })
  if (review.status === 'needs_review') throw new SafeTreatmentNeedsReview(review.items)
  return safes.map((s) => (safeSaleTreatment(s) as { status: 'resolved'; terms: SafeLiquidityTerms }).terms)
}

/**
 * Conversion shares for every safe at a liquidity event, in input order.
 *
 * - Pre-money safe (YC Safe: Valuation Cap, 2016 form): shares = Purchase Amount ÷ Liquidity
 *   Price, Liquidity Price = Valuation Cap ÷ Liquidity Capitalization, and the Liquidity
 *   Capitalization is the as-converted capital stock "assuming exercise or conversion of all
 *   outstanding vested and unvested options, warrants and other convertible securities, but
 *   excluding: (i) shares of Common Stock reserved and available for future grant ...; (ii)
 *   this instrument; (iii) other Safes; and (iv) convertible promissory notes". The base is
 *   therefore common + every outstanding option and warrant + preferred as converted, the same
 *   for every pre-money safe. Shares floor to whole shares (floorShares), the convention used
 *   for the post-money solve.
 * - Post-money safe: the User Guide §C.1 simultaneous solve (safeLiquidityShares) over the
 *   same base plus note conversion shares and the pre-money safes' conversion shares, which
 *   are Converting Securities in the post-money Liquidity Capitalization.
 * - Unelected MFN safe: 0 shares; it takes its Purchase Amount as a cash-out claim.
 * - Discount-only safe: 0 fixed shares. Its share count is Purchase Amount ÷ (Discount Rate ×
 *   the common's per-share value in the deal), which depends on the exit value, so the
 *   breakpoint schedule pays its Conversion Amount directly. It is left out of the post-money
 *   solve, which needs fixed share counts.
 * - Custom safe: the cap route of its stated saleTreatment, if any, on the same rules as the
 *   YC form of that cap (post-money or pre-money); otherwise 0 shares.
 */
function safeConversionShares(inputs: WaterfallAnalysisInputs, securities: readonly SecuritySummary[], terms: readonly SafeLiquidityTerms[]): number[] {
  const safes = inputs.safes ?? []
  const forms = terms.map((t) => t.capBasis)
  const warrants = warrantCapitalization.get(inputs)
  // Every outstanding option and warrant counts, vested or not, in or out of the money (both
  // forms say "all outstanding vested and unvested options, warrants").
  const base =
    inputs.common.reduce((a, h) => a + h.shares, 0) +
    (inputs.options ?? []).reduce((a, o) => a + o.shares, 0) +
    securities.filter((s) => s.kind === 'preferred' && !warrants?.names.has(s.id)).reduce((a, s) => a + s.residualShares, 0) +
    (warrants?.shares ?? 0)
  const out = safes.map((safe, i) => (forms[i] === 'pre-money' ? floorShares((safe.amount * base) / (safe.preMoneyCap as number)) : 0))
  const postIdx = forms.flatMap((f, i) => (f === 'post-money' ? [i] : []))
  if (postIdx.length > 0) {
    // Notes with change-of-control conversion shares count as Converting Securities (the
    // guide's Appendix II Q4 convention of one fixed solve, as for the safes themselves).
    const noteConversionShares = (inputs.notes ?? []).reduce((a, n) => a + (n.conversionShares ?? 0), 0)
    const preMoneyShares = out.reduce((a, b) => a + b, 0)
    const conv = safeLiquidityShares(
      postIdx.map((i) => ({ name: safes[i]!.name, amount: safes[i]!.amount, postMoneyCap: safes[i]!.postMoneyCap as number })),
      base + noteConversionShares + preMoneyShares,
    )
    postIdx.forEach((i, k) => (out[i] = conv[k]!.shares))
  }
  return out
}

function resolveDeductions(d: ExitDeductions | undefined): BreakpointSchedule['deductions'] {
  const debtPayoff = nonNeg(d?.debtPayoff, 'deductions.debtPayoff')
  const transactionExpenses = nonNeg(d?.transactionExpenses, 'deductions.transactionExpenses')
  const carveOutFixed = nonNeg(d?.carveOut?.fixed, 'deductions.carveOut.fixed')
  const carveOutPct = nonNeg(d?.carveOut?.pctOfNet, 'deductions.carveOut.pctOfNet')
  if (carveOutPct >= 100) throw new RangeError('deductions.carveOut.pctOfNet must be < 100')
  if (d?.carveOut) {
    const w = d.carveOut.recipients
    if (w.length === 0 || w.some((r) => !(r.weight > 0))) throw new RangeError('deductions.carveOut.recipients need weights > 0')
  }
  return { debtPayoff, transactionExpenses, carveOutFixed, carveOutPct }
}

/** Units counted at the exit after the unvested rule (unvestedAtExit applies to every grant). */
function countedUnits(what: string, units: number, vestedUnits: number | undefined, unvestedAtExit: WaterfallAnalysisInputs['unvestedAtExit']): number {
  if (!(units > 0) || !Number.isFinite(units)) throw new RangeError(`${what}: units must be > 0`)
  const vested = vestedUnits ?? units
  if (!(vested >= 0 && vested <= units)) throw new RangeError(`${what}: vestedUnits must be in [0, units]`)
  if (vested === units) return units
  if (!unvestedAtExit) throw new RangeError(`${what} has unvested units: state unvestedAtExit ('accelerate' or 'cancel') explicitly`)
  return unvestedAtExit === 'cancel' ? vested : units
}

/** Unvested phantom and profits-interest units cancelled at the exit (unvestedAtExit 'cancel'). */
export function cancelledUnvestedUnits(inputs: WaterfallAnalysisInputs): number {
  if (inputs.unvestedAtExit !== 'cancel') return 0
  const grants = [...(inputs.phantomUnits ?? []), ...(inputs.profitsInterests ?? [])]
  return grants.reduce((a, g) => a + (g.units - (g.vestedUnits ?? g.units)), 0)
}

/**
 * Phantom units paid 'alongside' and profits interests as residual securities. Both join the
 * residual at v = base price or threshold, the per-common-share value above which a unit pays
 * (an option struck there, without exercise cash). A full catch-up profits interest first takes
 * its catch-up tranche at v = threshold (waterfallBreakpoints).
 */
function resolveUnitGrants(inputs: WaterfallAnalysisInputs, securities: SecuritySummary[], base: (id: string) => string): void {
  const blank = { claim: 0, tier: null, capTotal: null, joinsAtEquityValue: null, capReachedAtEquityValue: null, conversionAmount: null, accruedDividends: 0, accruedInterest: 0 }
  for (const g of inputs.phantomUnits ?? []) {
    const what = `phantom grant ${g.name}`
    if (!(g.basePrice >= 0) || !Number.isFinite(g.basePrice)) throw new RangeError(`${what}: basePrice must be a finite number >= 0`)
    const payout = g.payout ?? 'alongside'
    if (payout === 'before') {
      if ((g.settlement ?? 'cash') === 'stock') throw new RangeError(`${what}: a stock-settled grant delivers common shares; use payout 'alongside'`)
      if (!(g.referenceShares !== undefined && g.referenceShares > 0)) throw new RangeError(`${what}: payout 'before' needs referenceShares > 0`)
      countedUnits(what, g.units, g.vestedUnits, inputs.unvestedAtExit)
      continue
    }
    if (g.referenceShares !== undefined) throw new RangeError(`${what}: referenceShares applies only to payout 'before'`)
    const n = countedUnits(what, g.units, g.vestedUnits, inputs.unvestedAtExit)
    if (n === 0) continue
    securities.push({
      ...blank,
      id: base(g.name),
      name: g.name,
      class: g.class ?? 'Phantom units',
      kind: 'phantom',
      mode: 'option',
      shares: n,
      residualShares: n,
      exercisePrice: g.basePrice,
      holders: [{ name: g.name, shares: n }],
    })
  }
  const pis = inputs.profitsInterests ?? []
  if (pis.length > 0 && (inputs.safes ?? []).length > 0) {
    throw new RangeError('profits interests with safes outstanding are not supported: model the safes as converted units')
  }
  for (const g of pis) {
    const what = `profits interest ${g.name}`
    if (!(g.thresholdPerUnit >= 0) || !Number.isFinite(g.thresholdPerUnit)) throw new RangeError(`${what}: thresholdPerUnit must be a finite number >= 0`)
    const catchUp = g.catchUpPct ?? 0
    if (!(catchUp >= 0 && catchUp <= 100)) throw new RangeError(`${what}: catchUpPct must be in [0, 100]`)
    const n = countedUnits(what, g.units, g.vestedUnits, inputs.unvestedAtExit)
    if (n === 0) continue
    securities.push({
      ...blank,
      id: base(g.name),
      name: g.name,
      class: g.class ?? 'Profits interests',
      kind: 'profits-interest',
      mode: catchUp > 0 && g.thresholdPerUnit > 0 ? 'catch-up' : 'option',
      ...(catchUp > 0 && g.thresholdPerUnit > 0 ? { catchUpPct: catchUp } : {}),
      shares: n,
      residualShares: n,
      exercisePrice: g.thresholdPerUnit,
      holders: [{ name: g.name, shares: n }],
    })
  }
}

/** Phantom grants paid 'before' the stack, validated against the exit mapping's slope. */
function bonusPlansOf(inputs: WaterfallAnalysisInputs): { bonusPlans?: BonusPlan[] } {
  const plans: BonusPlan[] = []
  for (const g of inputs.phantomUnits ?? []) {
    if ((g.payout ?? 'alongside') !== 'before') continue
    const units = countedUnits(`phantom grant ${g.name}`, g.units, g.vestedUnits, inputs.unvestedAtExit)
    if (units > 0) plans.push({ name: g.name, class: g.class ?? 'Phantom units', units, basePrice: g.basePrice, referenceShares: g.referenceShares as number })
  }
  if (plans.length === 0) return {}
  const slope = (inputs.deductions?.carveOut?.pctOfNet ?? 0) / 100 + plans.reduce((a, p) => a + p.units / p.referenceShares, 0)
  if (!(slope < 1)) throw new RangeError("phantom payout 'before': carve-out percent plus Σ units ÷ referenceShares must be below 1")
  return { bonusPlans: plans }
}

/** Each 'before' plan's bonus at net proceeds `net`, after the carve-out; a shortfall pro-rates. */
function bonusAmounts(net: number, carveOut: number, plans: readonly BonusPlan[]): number[] {
  const owed = plans.map((p) => p.units * Math.max(0, net / p.referenceShares - p.basePrice))
  const total = owed.reduce((a, b) => a + b, 0)
  const room = Math.max(0, net - carveOut)
  return total <= room || total === 0 ? owed : owed.map((x) => (x * room) / total)
}

/** Net proceeds, carve-out and equity value at a headline exit value. */
function exitToEquity(exitValue: number, d: BreakpointSchedule['deductions']): { net: number; carveOut: number; equity: number; bonuses: number[] } {
  const net = Math.max(0, exitValue - d.debtPayoff - d.transactionExpenses)
  const carveOut = Math.min(net, d.carveOutFixed + (d.carveOutPct / 100) * net)
  const bonuses = d.bonusPlans ? bonusAmounts(net, carveOut, d.bonusPlans) : []
  return { net, carveOut, bonuses, equity: Math.max(0, net - carveOut - bonuses.reduce((a, b) => a + b, 0)) }
}

/** The smallest headline exit value delivering `equity` to the security stack. */
function equityToExit(equity: number, d: BreakpointSchedule['deductions']): number {
  const p = d.carveOutPct / 100
  if (!d.bonusPlans) return (equity + d.carveOutFixed) / (1 - p) + d.debtPayoff + d.transactionExpenses
  // equity(net) = net(1 − p) − fixed − Σ units × max(0, net ÷ ref − base): continuous and
  // increasing (bonusPlansOf bounds the slope), linear between the kinks net = base × ref.
  const plans = d.bonusPlans
  const kinks = [...new Set(plans.map((b) => b.basePrice * b.referenceShares))].sort((a, b) => a - b)
  let net = 0
  for (const from of [0, ...kinks]) {
    const active = plans.filter((b) => b.basePrice * b.referenceShares <= from)
    const slope = 1 - p - active.reduce((a, b) => a + b.units / b.referenceShares, 0)
    const intercept = -d.carveOutFixed + active.reduce((a, b) => a + b.units * b.basePrice, 0)
    net = (equity - intercept) / slope
    const to = kinks.find((k) => k > from)
    if (to === undefined || net <= to) break
  }
  return Math.max(0, net) + d.debtPayoff + d.transactionExpenses
}

/**
 * The breakpoint schedule: the equity values at which each security starts or stops sharing
 * proceeds, and the share fractions in every tranche between them (the AICPA guide's OPM
 * breakpoint analysis; the same schedule prices the waterfall at any exit value).
 *
 * 1. Preference phase: seniority tiers in rank order (notes at rank 0, then preferred and safe
 *    tiers); within a tier claims are paid ratably by amount (NVCA Model COD §2.1 pari passu
 *    alternative).
 * 1b. Discount-only safes (Conversion Amount = Purchase Amount ÷ Discount Rate, on par with the
 *    common at the deal-implied fair market value) take the dollars after every claim until
 *    each has its Conversion Amount; see the phase's comment for the ordering.
 * 2. Residual phase, indexed by v, the value per as-converted common share: common shares
 *    share from v = 0; participating preferred shares as converted (NVCA §2.2); an option
 *    joins at v = its exercise price; a convertible joins at v = claim ÷ as-converted shares,
 *    the point where converting stops paying less than the claim (NVCA §2.1's greater-of; YC
 *    User Guide §A.3); a capped series stops at v = (cap − claim) ÷ shares and rejoins at
 *    v = cap ÷ shares, where conversion first beats the cap (NVCA §2.2 cap alternative).
 * Each residual tranche's size is (Δv) × the shares sharing it, so every payout is continuous
 * and non-decreasing in the equity value.
 */
export function waterfallBreakpoints(inputs: WaterfallAnalysisInputs): BreakpointSchedule {
  waterfallBreakpointsEntry.validate(inputs)
  rejectPreferredWarrants(inputs, 'waterfallBreakpoints')
  return scheduleOf(inputs)
}

function scheduleOf(inputs: WaterfallAnalysisInputs): BreakpointSchedule {
  const { securities, excludedUnvested } = resolveSecurities(inputs)
  const deductions = { ...resolveDeductions(inputs.deductions), ...bonusPlansOf(inputs) }
  const classOf = new Map(securities.map((s) => [s.id, s.class]))
  const classes = [...new Set(securities.map((s) => s.class))]
  const tranches: WaterfallTranche[] = []
  const breakpoints: WaterfallBreakpoint[] = []
  const toExit = (e: number) => equityToExit(e, deductions)

  const pushTranche = (phase: WaterfallTranche['phase'], from: number, to: number | null, weights: Map<string, number>, participatingShares: number | null, fromV: number | null = null) => {
    const total = [...weights.values()].reduce((a, b) => a + b, 0)
    const participants = [...weights.entries()]
      .filter(([, w]) => w > 0)
      .map(([id, w]) => ({ security: id, class: classOf.get(id) as string, fraction: w / total }))
    const byClass = new Map<string, number>()
    for (const p of participants) byClass.set(p.class, (byClass.get(p.class) ?? 0) + p.fraction)
    tranches.push({
      index: tranches.length,
      phase,
      fromEquityValue: from,
      toEquityValue: to,
      fromExitValue: toExit(from),
      toExitValue: to === null ? null : toExit(to),
      participatingShares,
      fromCommonValuePerShare: fromV,
      participants,
      classFractions: classes.filter((c) => byClass.has(c)).map((c) => ({ class: c, fraction: byClass.get(c) as number })),
    })
  }
  const addBreakpoint = (equityValue: number, v: number | null, event: string) => {
    const last = breakpoints[breakpoints.length - 1]
    if (last && Math.abs(last.equityValue - equityValue) <= EPS * Math.max(1, equityValue)) {
      last.events.push(event)
      if (v !== null) last.commonValuePerShare = v
      return
    }
    breakpoints.push({ equityValue, exitValue: toExit(equityValue), commonValuePerShare: v, events: [event] })
  }

  // --- 1. Preference phase ---
  let cum = 0
  const tiers = [...new Set(securities.filter((s) => s.claim > 0 && s.tier !== null).map((s) => s.tier as number))].sort((a, b) => a - b)
  for (const tier of tiers) {
    const members = securities.filter((s) => s.tier === tier && s.claim > 0)
    const total = members.reduce((a, s) => a + s.claim, 0)
    pushTranche('preference', cum, cum + total, new Map(members.map((s) => [s.id, s.claim])), null, null)
    cum += total
    addBreakpoint(cum, null, `rank ${tier} claims paid in full (${members.map((s) => s.name).join(', ')})`)
  }

  // --- 1b. Discount-only safes ---
  // A converting discount-only safe holds Purchase Amount ÷ (Discount Rate × v) shares at the
  // common value v, worth its Conversion Amount c = Purchase Amount ÷ Discount Rate whatever v
  // is, so the common shares nothing until every converting safe has c. Below that the
  // converting safes split the dollars in proportion to c (their share counts stay in that
  // ratio as v falls to zero). Indexed by the level ρ = dollars ÷ c, a safe gives up its
  // Purchase Amount for conversion once ρ exceeds its Discount Rate (ρ × c = Purchase Amount
  // there, so the switch is continuous), and the phase ends at ρ = 1.
  const discount = securities
    .filter((s) => s.mode === 'discount-convertible')
    .map((s) => ({ s, rate: s.claim / (s.conversionAmount as number) }))
    .sort((a, b) => a.rate - b.rate)
  if (discount.length > 0) {
    const group = new Map<string, number>()
    let rho = discount[0]!.rate
    let k = 0
    const join = () => {
      while (k < discount.length && discount[k]!.rate <= rho + EPS) {
        const d = discount[k++]!
        group.set(d.s.id, d.s.conversionAmount as number)
        d.s.joinsAtEquityValue = cum
        addBreakpoint(cum, 0, `${d.s.name} converts (deal-implied fair market value × its Discount Rate)`)
      }
    }
    join()
    while (rho < 1 - EPS) {
      const next = k < discount.length ? Math.min(discount[k]!.rate, 1) : 1
      const weight = [...group.values()].reduce((a, b) => a + b, 0)
      if (next > rho) {
        const size = (next - rho) * weight
        pushTranche('residual', cum, cum + size, new Map(group), null, 0)
        cum += size
      }
      rho = next
      join()
    }
    addBreakpoint(cum, 0, 'discount-only safes receive their full Conversion Amounts')
  }

  // --- 2. Residual phase ---
  interface Pending { v: number; id: string; action: 'join' | 'leave' | 'catch-up'; label: string }
  const pending: Pending[] = []
  const active = new Map<string, number>()
  const byId = new Map(securities.map((s) => [s.id, s]))
  for (const s of securities) {
    if (s.mode === 'common' || s.mode === 'participating') active.set(s.id, s.residualShares)
    else if (s.mode === 'option') pending.push({ v: s.exercisePrice as number, id: s.id, action: 'join', label: joinLabel(s) })
    else if (s.mode === 'catch-up') pending.push({ v: s.exercisePrice as number, id: s.id, action: 'catch-up', label: `${s.name} reaches its threshold ($${s.exercisePrice}) and catches up` })
    else if (s.mode === 'convertible') pending.push({ v: s.claim / s.residualShares, id: s.id, action: 'join', label: `${s.name} converts` })
    // A custom safe with a cap and a discount route holds its Conversion Amount from phase 1b
    // until its cap shares are worth more, at v = Conversion Amount ÷ shares.
    else if (s.mode === 'discount-convertible' && s.residualShares > 0) {
      pending.push({ v: (s.conversionAmount as number) / s.residualShares, id: s.id, action: 'join', label: `${s.name} converts at its cap (cap shares worth more than the discount route)` })
    }
    else if (s.mode === 'capped') {
      const cap = s.capTotal as number
      if (cap > s.claim) {
        active.set(s.id, s.residualShares)
        pending.push({ v: (cap - s.claim) / s.residualShares, id: s.id, action: 'leave', label: `${s.name} reaches its participation cap` })
      }
      pending.push({ v: Math.max(cap, s.claim) / s.residualShares, id: s.id, action: 'join', label: `${s.name} converts (as-converted value exceeds the cap)` })
    }
  }
  pending.sort((a, b) => a.v - b.v || (a.action === 'leave' ? -1 : 1))
  let v = 0
  let k = 0
  const catching: SecuritySummary[] = []
  const apply = (p: Pending) => {
    const s = byId.get(p.id) as SecuritySummary
    if (p.action === 'catch-up') {
      s.joinsAtEquityValue = cum
      catching.push(s)
    } else if (p.action === 'join') {
      active.set(p.id, s.residualShares)
      if (s.joinsAtEquityValue === null || s.mode === 'capped') s.joinsAtEquityValue = cum
    } else {
      active.delete(p.id)
      s.capReachedAtEquityValue = cum
    }
    addBreakpoint(cum, v, p.label)
  }
  const drain = () => {
    while (k < pending.length && pending[k]!.v <= v + EPS * Math.max(1, v)) apply(pending[k++]!)
  }
  // Catch-up (plan terms): from v = threshold the grant takes c of each dollar and the other
  // residual shares take 1 − c pro rata, until the grant's value per unit equals v; then it
  // shares as a common unit. c = 1 (full) holds v at the threshold during the catch-up.
  interface CatchUp { grants: SecuritySummary[]; units: number; c: number; perUnit: number }
  let cu = null as CatchUp | null
  const startCatchUp = () => {
    if (catching.length === 0) return
    if (cu) throw new RangeError('overlapping profits-interest catch-ups are not supported')
    const c = (catching[0]!.catchUpPct as number) / 100
    if (catching.some((g) => g.catchUpPct !== catching[0]!.catchUpPct)) {
      throw new RangeError('profits interests reaching the same threshold must have the same catchUpPct')
    }
    cu = { grants: [...catching], units: catching.reduce((a, g) => a + g.residualShares, 0), c, perUnit: 0 }
    catching.length = 0
  }
  const sharesNow = () => [...active.values()].reduce((a, b) => a + b, 0)
  for (const s of securities) if (active.has(s.id)) s.joinsAtEquityValue = cum
  drain()
  startCatchUp()
  while (true) {
    const shares = sharesNow()
    if (cu) {
      const g = cu
      const c = shares > 0 ? g.c : 1
      const rate = c / g.units - (1 - c) / (shares > 0 ? shares : 1)
      // rate <= 0: the grant's value per unit never reaches a common unit's, so the catch-up
      // split applies to every later dollar (an open-ended catch-up).
      const toEnd = rate > 0 ? (v - g.perUnit) / rate : Infinity
      const toNext = c >= 1 || k >= pending.length ? Infinity : ((pending[k]!.v - v) * shares) / (1 - c)
      const x = Math.min(toEnd, toNext)
      const weights = new Map<string, number>(g.grants.map((s) => [s.id, (c * s.residualShares) / g.units]))
      if (c < 1) for (const [id, n] of active) weights.set(id, ((1 - c) * n) / shares)
      if (x === Infinity) {
        pushTranche('catch-up', cum, null, weights, shares / (1 - c), v)
        break
      }
      if (x > 0) pushTranche('catch-up', cum, cum + x, weights, c < 1 ? shares / (1 - c) : null, v)
      cum += x
      g.perUnit += (c * x) / g.units
      if (toEnd <= toNext) {
        v += c < 1 ? ((1 - c) * x) / shares : 0
        for (const s of g.grants) active.set(s.id, s.residualShares)
        cu = null
        addBreakpoint(cum, v, `${g.grants.map((s) => s.name).join(', ')} caught up`)
        drain()
        startCatchUp()
      } else {
        v = pending[k]!.v
        drain()
        startCatchUp()
      }
      continue
    }
    if (k >= pending.length) {
      if (!(shares > 0)) throw new RangeError('no security shares the residual: add a common holder or a convertible')
      pushTranche('residual', cum, null, new Map(active), shares, v)
      break
    }
    const next = pending[k]!.v
    if (shares > 0 && next > v) {
      const size = (next - v) * shares
      pushTranche('residual', cum, cum + size, new Map(active), shares, v)
      cum += size
    }
    v = next
    drain()
    startCatchUp()
  }

  return {
    securities,
    classes,
    tranches,
    breakpoints,
    deductions,
    excludedUnvestedOptionShares: excludedUnvested,
    needsReview: true,
    notes: [
      'Breakpoints are equity values (after debt payoff, transaction expenses and carve-out); exitValue maps each back to the headline price.',
      'Conversion thresholds assume each holder takes the greater of its claim and its as-converted value (NVCA Model COD Art. Fourth B §2.1); the charter text controls.',
      ...safeFormNotes(inputs.safes ?? []),
    ],
  }
}

function safeFormNotes(safes: readonly AnalysisSafe[]): string[] {
  const out: string[] = []
  const terms = resolvedSafeTerms(safes)
  // A discount alone matches both YC discount forms; their Liquidity Event terms are the same.
  const label = (t: SafeLiquidityTerms) => (t.form === 'yc-post-money-discount' ? 'yc-post-money-discount or yc-pre-money-discount, the same Liquidity Event terms' : t.form)
  const inferred = safes.flatMap((s, i) => (terms[i]!.inferred ? [`${s.name} (${label(terms[i]!)})`] : []))
  if (inferred.length > 0) {
    out.push(
      `No form stated for ${inferred.join(', ')}: the YC standard form matching the recorded terms applies. State form 'custom' with a saleTreatment for a non-standard instrument.`,
    )
  }
  if (terms.some((t) => t.form === 'custom')) {
    out.push(
      "Custom safes use the sale treatment stated on each instrument: a Cash-Out Amount of cashOutMultiple x the Purchase Amount, or the stated conversion route if it pays more ('discount' pays Purchase Amount / Discount Rate on par with the common, as on the YC discount form). The instrument's text controls.",
    )
  }
  if (terms.some((t) => t.capBasis === 'pre-money')) {
    out.push(
      'Pre-money safes convert at Valuation Cap ÷ Liquidity Capitalization, a capitalization that excludes the unissued pool, every safe and convertible notes (YC Safe: Valuation Cap, 2016 form). The form ranks cash-out safes only among themselves; their tier against preferred is the stated seniority input. In a shortfall the form converts the unpaid Purchase Amount to common, which receives nothing once the claims exhaust the proceeds.',
    )
  }
  if (terms.some((t) => t.discountRate !== null)) {
    out.push(
      'Safes on a discount route convert at the deal-implied fair market value of the common times the Discount Rate, so converting pays Purchase Amount ÷ Discount Rate and the common shares nothing until every converting safe has it. Discount-only safes are left out of the post-money safes\' Liquidity Capitalization, whose solve needs fixed share counts.',
    )
  }
  if (terms.some((t) => t.form === 'yc-post-money-mfn')) {
    out.push('Unelected MFN safes take their Purchase Amount as a cash-out claim (Post-Money Safe MFN Only §1(b)); record an MFN election to model the elected terms.')
  }
  return out
}

/** Exact (unrounded) dollars per security at an equity value, read off the schedule. */
export function allocateAtEquityValue(schedule: BreakpointSchedule, equityValue: number): Map<string, number> {
  if (!(equityValue >= 0)) throw new RangeError('equityValue must be >= 0')
  const out = new Map<string, number>(schedule.securities.map((s) => [s.id, 0]))
  for (const t of schedule.tranches) {
    if (equityValue <= t.fromEquityValue) break
    const top = t.toEquityValue === null ? equityValue : Math.min(equityValue, t.toEquityValue)
    const slice = top - t.fromEquityValue
    for (const p of t.participants) out.set(p.security, (out.get(p.security) ?? 0) + slice * p.fraction)
  }
  return out
}

/** Value per as-converted common share at an equity value (0 inside the preference phase). */
export function commonValuePerShareAt(schedule: BreakpointSchedule, equityValue: number): number {
  let v = 0
  for (const t of schedule.tranches) {
    if (equityValue <= t.fromEquityValue) break
    if (t.phase === 'preference') continue
    if (!t.participatingShares) {
      v = t.fromCommonValuePerShare ?? v
      continue
    }
    const top = t.toEquityValue === null ? equityValue : Math.min(equityValue, t.toEquityValue)
    v = (t.fromCommonValuePerShare ?? 0) + (top - t.fromEquityValue) / t.participatingShares
  }
  return v
}

export type AnalysisDecision =
  | 'hold'
  | 'exercise'
  | 'out-of-the-money'
  | 'preference'
  | 'convert'
  | 'cash-out'
  | 'repay'
  | 'participate'
  | 'capped'
  | 'payout'
  | 'below-threshold'
  | 'expired'
  | 'assumed'

function joinLabel(s: SecuritySummary): string {
  if (s.kind === 'phantom') return `${s.name} pays out (base price $${s.exercisePrice})`
  if (s.kind === 'profits-interest') return `${s.name} reaches its threshold ($${s.exercisePrice})`
  return `${s.name} exercises (exercise price $${s.exercisePrice})`
}

function decisionAt(s: SecuritySummary, equity: number): AnalysisDecision {
  const joined = s.joinsAtEquityValue !== null && equity > s.joinsAtEquityValue + EPS
  if (s.kind === 'phantom') return joined ? 'payout' : 'out-of-the-money'
  if (s.kind === 'profits-interest') return joined ? 'participate' : 'below-threshold'
  switch (s.mode) {
    case 'common':
      return 'hold'
    case 'catch-up':
    case 'option':
      return joined ? 'exercise' : 'out-of-the-money'
    case 'participating':
      return 'participate'
    case 'claim-only':
      return s.kind === 'safe' ? 'cash-out' : 'repay'
    case 'discount-convertible':
      return joined ? 'convert' : 'cash-out'
    case 'convertible':
      if (joined) return 'convert'
      return s.kind === 'safe' ? 'cash-out' : s.kind === 'note' ? 'repay' : 'preference'
    case 'capped':
      if (s.capReachedAtEquityValue === null || equity <= s.capReachedAtEquityValue + EPS) {
        return s.capReachedAtEquityValue === null && joined ? 'convert' : s.capReachedAtEquityValue === null ? 'preference' : 'participate'
      }
      return joined ? 'convert' : 'capped'
  }
}

export interface AnalysisRow {
  holder: string
  security: string
  class: string
  kind: SecurityKind | 'carve-out'
  shares: number
  decision: AnalysisDecision | 'carve-out'
  /** Net proceeds in dollars (cents; rows sum to the equity value plus the carve-out). */
  total: number
  /** Escrow split of `total` (atClosing + escrow = total). A cash-exercised preferred
   * warrant's atClosing is net of its exercise cost and is negative when the cost exceeds its
   * closing payment. */
  atClosing: number
  escrow: number
  /** Options/warrants only: gross mode adds the exercise cost back (gross − cost = total);
   * net mode reports the shares withheld at the per-share value. */
  grossProceeds?: number
  exerciseCost?: number
  sharesWithheld?: number
}

export interface AnalysisClassRow {
  class: string
  shares: number
  total: number
  /** total ÷ shares, 4-decimal display rounding (totals are exact cents). */
  perShare: number
}

export interface WaterfallAnalysisReport {
  exitValue: number
  reconciliation: {
    debtPayoff: number
    transactionExpenses: number
    netProceeds: number
    carveOut: number
    /** Phantom grants paid 'before' the stack (present only when there are any). */
    phantomPayout?: number
    /** Distributable to the security stack: the rows (excluding the carve-out) sum to it. */
    equityValue: number
    escrowHeld: number
    /** Cash paid in by preferred warrants exercised for cash (present only with preferred
     * warrants). Their rows are net of it; the stack distributes equityValue plus this cash. */
    warrantExerciseCash?: number
  }
  commonValuePerShare: number
  rows: AnalysisRow[]
  classes: AnalysisClassRow[]
  schedule: BreakpointSchedule
  needsReview: true
  notes: string[]
}

function unitGrantNotes(inputs: WaterfallAnalysisInputs, bonusCents: number): string[] {
  const out: string[] = []
  const cancelled = cancelledUnvestedUnits(inputs)
  if (cancelled > 0) out.push(`${cancelled.toLocaleString('en-US')} unvested phantom or profits-interest units cancelled at exit (unvestedAtExit: 'cancel').`)
  const phantom = inputs.phantomUnits ?? []
  if (phantom.some((g) => (g.payout ?? 'alongside') === 'alongside')) {
    out.push("Phantom units paid 'alongside' take the per-common-share value less the base price, behind every preference; the plan document defines the payout base and who bears it.")
  }
  if (bonusCents > 0 || phantom.some((g) => g.payout === 'before')) {
    out.push("Phantom units paid 'before' are a transaction bonus from net proceeds (after the carve-out) ahead of the security stack: units x max(0, net / referenceShares - base price).")
  }
  if ((inputs.profitsInterests ?? []).length > 0) {
    out.push('Profits interests share only above their distribution threshold per unit (Rev. Proc. 93-27 sec. 2.02); a full catch-up and the threshold are plan terms from the LLC agreement.')
  }
  return out
}

/**
 * Net proceeds in cents split into the equity value, the carve-out and before-stack phantom
 * payouts. Without phantom payouts the equity rounds alone and the carve-out takes the rest;
 * with them the three amounts share round2(net) by largest remainder, so none is negative.
 */
function closingCents(net: number, carveOut: number, equity: number, bonuses: readonly number[]): { equityCents: number; carveCents: number; bonusCents: number } {
  const bonus = bonuses.reduce((a, b) => a + b, 0)
  if (!(bonus > 0)) {
    const equityCents = round2(equity)
    return { equityCents, carveCents: round2(round2(net) - equityCents), bonusCents: 0 }
  }
  const [equityCents, carveCents, bonusCents] = allocateCents(round2(net), [equity, carveOut, bonus]) as [number, number, number]
  return { equityCents, carveCents, bonusCents }
}

/** Split each security's exact dollars over its holders (by shares). */
function holderAmounts(schedule: BreakpointSchedule, exact: Map<string, number>): { sec: SecuritySummary; holder: { name: string; shares: number }; amount: number }[] {
  const out: { sec: SecuritySummary; holder: { name: string; shares: number }; amount: number }[] = []
  for (const s of schedule.securities) {
    const amount = exact.get(s.id) ?? 0
    const held = s.holders.reduce((a, h) => a + h.shares, 0)
    for (const h of s.holders) out.push({ sec: s, holder: h, amount: held > 0 ? (amount * h.shares) / held : amount / s.holders.length })
  }
  return out
}

/**
 * Optional exercise reporting. Gross exercise: the holder pays n × K, the cash joins the
 * proceeds, and every common-equivalent share is worth v' = (E + nK) ÷ (S + n), so the net is
 * n(v' − K). Treasury-style net exercise: the holder receives n(1 − K/v) shares and no cash
 * moves, so v = E ÷ (S + n − nK/v), which rearranges to the same v = (E + nK) ÷ (S + n). The
 * two modes therefore pay identical net proceeds; this module reports gross proceeds and the
 * exercise cost (gross) or the shares withheld (net) alongside the common net figure.
 */
export function optionExerciseNote(): string {
  return 'Gross and treasury-style net exercise pay the same net proceeds: both solve v = (E + nK) / (S + n). The mode changes only the reported columns.'
}

/**
 * Per-holder and per-class proceeds at a headline exit value. Order: debt payoff and
 * transaction expenses, then the management carve-out (min(net, fixed + pct × net), paid
 * ahead of the security stack by the plan convention stated on the input), then the stack
 * via the breakpoint schedule (notes at rank 0, preferred and safe tiers by seniority,
 * then the residual). Rows are whole cents allocated by largest remainder so they sum to
 * the equity value exactly. Escrow: 'waterfall' runs the schedule at equity − escrow for the
 * closing payment and attributes the release incrementally; 'pro-rata' withholds the same
 * fraction from every holder.
 */
export function waterfallAnalysis(inputs: WaterfallAnalysisInputs, exitValue: number): WaterfallAnalysisReport {
  waterfallAnalysisEntry.validate(inputs, exitValue)
  if (!(exitValue >= 0) || !Number.isFinite(exitValue)) throw new RangeError('exitValue must be a finite number >= 0')
  if ((inputs.preferredWarrants ?? []).length > 0) return analyzeWithWarrants(inputs, exitValue)
  return analyzeAt(inputs, scheduleOf(inputs), exitValue)
}

/** waterfallAnalysis over a schedule already built from the same inputs. `paidIn` is cash
 * paid into the deal by exercising holders, distributed with the equity value. */
function analyzeAt(inputs: WaterfallAnalysisInputs, schedule: BreakpointSchedule, exitValue: number, paidIn = 0): WaterfallAnalysisReport {
  const { net, carveOut, equity: dealEquity, bonuses } = exitToEquity(exitValue, schedule.deductions)
  const equity = dealEquity + paidIn
  const { equityCents, carveCents, bonusCents } = closingCents(net + paidIn, carveOut, equity, bonuses)

  const exact = allocateAtEquityValue(schedule, equity)
  const parts = holderAmounts(schedule, exact)
  const totals = allocateCents(equityCents, parts.map((p) => p.amount))

  // Escrow
  const esc = inputs.deductions?.escrow
  if (esc && esc.amount !== undefined && esc.pctOfExit !== undefined) {
    throw new RangeError('deductions.escrow: give amount or pctOfExit, not both')
  }
  const escrowAmount = Math.min(
    equity,
    nonNeg(esc?.amount, 'deductions.escrow.amount') + (nonNeg(esc?.pctOfExit, 'deductions.escrow.pctOfExit') / 100) * exitValue,
  )
  const escrowCents = Math.min(round2(escrowAmount), equityCents)
  let closing: number[]
  if (escrowCents === 0) closing = totals
  else {
    // Each holder's escrow share: its total less its closing payment (exact), allocated in
    // whole cents capped at the holder's total so closing + escrow = total for every row and
    // the escrow cents sum to escrowHeld.
    let weights: number[]
    if ((esc?.allocation ?? 'waterfall') === 'pro-rata') weights = totals
    else {
      const atClose = holderAmounts(schedule, allocateAtEquityValue(schedule, Math.max(0, equity - escrowAmount)))
      weights = parts.map((p, i) => Math.max(0, p.amount - atClose[i]!.amount))
    }
    const escrowCentsByRow = allocateCentsCapped(escrowCents, weights, totals)
    closing = totals.map((t, i) => round2(t - escrowCentsByRow[i]!))
  }

  const v = commonValuePerShareAt(schedule, equity)
  const mode = inputs.exerciseMode ?? 'net'
  const rows: AnalysisRow[] = parts.map((p, i) => {
    const decision = decisionAt(p.sec, equity)
    const row: AnalysisRow = {
      holder: p.holder.name,
      security: p.sec.name,
      class: p.sec.class,
      kind: p.sec.kind,
      shares: p.holder.shares,
      decision,
      total: totals[i]!,
      atClosing: closing[i]!,
      escrow: round2(totals[i]! - closing[i]!),
    }
    if (p.sec.kind === 'option' || p.sec.kind === 'warrant') {
      const k = p.sec.exercisePrice as number
      const exercised = decision === 'exercise'
      if (mode === 'gross') {
        row.exerciseCost = exercised ? round2(p.holder.shares * k) : 0
        row.grossProceeds = round2(totals[i]! + row.exerciseCost)
      } else {
        row.sharesWithheld = exercised && v > 0 ? (p.holder.shares * k) / v : 0
      }
    }
    return row
  })
  const recipients = inputs.deductions?.carveOut?.recipients ?? []
  if (carveCents > 0 && recipients.length > 0) {
    const carveParts = allocateCents(carveCents, recipients.map((r) => r.weight))
    recipients.forEach((r, i) =>
      rows.push({ holder: r.name, security: 'Management carve-out', class: 'Carve-out', kind: 'carve-out', shares: 0, decision: 'carve-out', total: carveParts[i]!, atClosing: carveParts[i]!, escrow: 0 }),
    )
  }

  const plans = schedule.deductions.bonusPlans ?? []
  if (plans.length > 0) {
    const cents = allocateCents(bonusCents, bonuses)
    plans.forEach((b, i) =>
      rows.push({ holder: b.name, security: b.name, class: b.class, kind: 'phantom', shares: b.units, decision: cents[i]! > 0 ? 'payout' : 'out-of-the-money', total: cents[i]!, atClosing: cents[i]!, escrow: 0 }),
    )
  }

  const bonusClasses = [...new Set(plans.map((b) => b.class))].filter((c) => !schedule.classes.includes(c))
  const classRows: AnalysisClassRow[] = [...schedule.classes, ...bonusClasses].map((c) => {
    const secs = schedule.securities.filter((s) => s.class === c)
    const shares = secs.reduce((a, s) => a + s.shares, 0) + plans.filter((b) => b.class === c).reduce((a, b) => a + b.units, 0)
    const total = round2(rows.filter((r) => r.class === c && r.kind !== 'carve-out').reduce((a, r) => a + r.total, 0))
    return { class: c, shares, total, perShare: shares > 0 ? roundPrice(total / shares) : 0 }
  })

  const notes = [...schedule.notes, optionExerciseNote()]
  if (schedule.excludedUnvestedOptionShares > 0) {
    notes.push(`${schedule.excludedUnvestedOptionShares.toLocaleString('en-US')} unvested option shares cancelled at exit (unvestedAtExit: 'cancel').`)
  }
  if ((inputs.safes ?? []).length > 0) {
    notes.push('Safe Conversion Amounts are fixed from the all-safes-included Liquidity Capitalization (User Guide Appendix II Q4 convention).')
  }
  notes.push(...unitGrantNotes(inputs, bonusCents))
  if (inputs.deductions?.carveOut) notes.push('The carve-out is paid from net proceeds ahead of the notes and preferred; the plan document controls its base and priority.')
  if (escrowCents > 0) notes.push(`Escrow of $${escrowCents.toLocaleString('en-US')} withheld (${esc?.allocation ?? 'waterfall'} allocation); release assumed in full.`)
  notes.push(`Unissued option pool (${(inputs.unissuedPoolShares ?? 0).toLocaleString('en-US')} shares) excluded. Educational model, not legal advice.`)

  return {
    exitValue,
    reconciliation: {
      debtPayoff: schedule.deductions.debtPayoff,
      transactionExpenses: schedule.deductions.transactionExpenses,
      netProceeds: round2(net),
      carveOut: carveCents,
      ...(plans.length > 0 ? { phantomPayout: bonusCents } : {}),
      equityValue: equityCents,
      escrowHeld: escrowCents,
    },
    commonValuePerShare: roundPrice(v),
    rows,
    classes: classRows,
    schedule,
    needsReview: true,
    notes: carveOut > 0 && recipients.length === 0 ? [...notes, 'Carve-out has no recipients listed.'] : notes,
  }
}

export interface SweepPoint {
  exitValue: number
  equityValue: number
  commonValuePerShare: number
  /** Per-class totals in cents, summing to the equity value plus any phantom payouts made
   * 'before' the stack (their classes follow the security classes). */
  byClass: { class: string; total: number }[]
}

/**
 * Per-class proceeds across a range of exit values (for charts): either an explicit list of
 * exit values or { from, to, steps } giving steps + 1 evenly spaced points. The breakpoint
 * schedule is built once and read at every point.
 */
export function waterfallSweep(
  inputs: WaterfallAnalysisInputs,
  range: readonly number[] | { from: number; to: number; steps: number },
): { points: SweepPoint[]; schedule: BreakpointSchedule; needsReview: true } {
  let exits: number[]
  if (Array.isArray(range)) exits = [...range]
  else {
    const r = range as { from: number; to: number; steps: number }
    if (!(r.from >= 0) || !(r.to >= r.from) || !Number.isInteger(r.steps) || r.steps < 1 || r.steps > 10_000) {
      throw new RangeError('range needs 0 <= from <= to and an integer steps in [1, 10000]')
    }
    exits = Array.from({ length: r.steps + 1 }, (_, i) => r.from + ((r.to - r.from) * i) / r.steps)
  }
  if (exits.some((x) => !(x >= 0) || !Number.isFinite(x))) throw new RangeError('exit values must be finite and >= 0')
  if ((inputs.preferredWarrants ?? []).length > 0) return sweepWithWarrants(inputs, exits)
  const schedule = waterfallBreakpoints(inputs)
  const points = exits.map((exitValue) => {
    const { net, carveOut, equity, bonuses } = exitToEquity(exitValue, schedule.deductions)
    const { equityCents, bonusCents } = closingCents(net, carveOut, equity, bonuses)
    const exact = allocateAtEquityValue(schedule, equity)
    const classTotals = schedule.classes.map((c) => schedule.securities.filter((s) => s.class === c).reduce((a, s) => a + (exact.get(s.id) ?? 0), 0))
    const cents = allocateCents(equityCents, classTotals)
    const byClass = schedule.classes.map((c, i) => ({ class: c, total: cents[i]! }))
    const plans = schedule.deductions.bonusPlans ?? []
    const planCents = allocateCents(bonusCents, bonuses)
    for (const c of [...new Set(plans.map((b) => b.class))]) {
      const total = round2(plans.reduce((a, b, i) => a + (b.class === c ? planCents[i]! : 0), 0))
      const row = byClass.find((r) => r.class === c)
      if (row) row.total = round2(row.total + total)
      else byClass.push({ class: c, total })
    }
    return {
      exitValue,
      equityValue: equityCents,
      commonValuePerShare: roundPrice(commonValuePerShareAt(schedule, equity)),
      byClass,
    }
  })
  return { points, schedule, needsReview: true }
}

// ---------------------------------------------------------------------------
// Warrants for preferred stock
// ---------------------------------------------------------------------------
//
// Source: a lender "Warrant to Purchase Stock" filed on EDGAR, Alimera Sciences, Inc. warrant
// issued to MidCap Funding III, LLC, Form 8-K Exhibit 4.1 (2011-05-17,
// https://www.sec.gov/Archives/edgar/data/1267602/000095012311051293/c17446exv4w1.htm). The form
// is written for shares of "the Class", whichever class the warrant buys:
// - §1.1: exercise by paying the aggregate Warrant Price.
// - §1.2 Conversion Right: in lieu of paying, the holder receives the shares "determined by
//   dividing (a) the aggregate fair market value of the Shares ... minus the aggregate Warrant
//   Price of such Shares by (b) the fair market value of one Share".
// - §1.3: without a public market, the Board determines the fair market value of a Share. In a
//   sale this module uses the value a share of the class receives in the deal.
// - §1.6.2(A): in a cash Acquisition the holder exercises effective immediately before closing
//   or "this Warrant will expire upon the consummation of such Acquisition"; §1.6.2(C): in other
//   Acquisitions "the successor entity shall assume the obligations of this Warrant".
// Other warrants differ (automatic net exercise, a cash-out of the spread, other triggers), so
// the exercise method and the sale treatment are inputs on each warrant.

/** Every unexpired preferred warrant counts in a safe's Liquidity Capitalization at its full
 * share count as converted ("assuming exercise or conversion of all outstanding ... warrants"),
 * whether it is exercised for cash, net or not at all, so the safe shares do not depend on the
 * exercise decisions. `names` are the exercised warrants' series, left out of the preferred sum.
 * Keyed by the resolved structure. */
const warrantCapitalization = new WeakMap<WaterfallAnalysisInputs, { names: Set<string>; shares: number }>()

const warrantScheduleNote = 'With preferred warrants the breakpoint schedule shown is the one at the highest exit value, where the most warrants are exercised.'

function rejectPreferredWarrants(inputs: WaterfallAnalysisInputs, fn: string): void {
  if ((inputs.preferredWarrants ?? []).length > 0) {
    throw new RangeError(`${fn}: preferred warrants are exercised or not depending on the exit value; use waterfallAnalysis, waterfallScenarios or waterfallSweep`)
  }
}

interface WarrantPlan {
  warrant: AnalysisPreferredWarrant
  terms: Omit<AnalysisSeries, 'name' | 'shares'>
  live: boolean
  decision: 'exercise' | 'out-of-the-money' | 'expired' | 'assumed'
  /** Preferred shares received: the warrant shares (cash) or the §1.2 share count (net). */
  received: number
}

function warrantPlans(inputs: WaterfallAnalysisInputs): WarrantPlan[] {
  const seriesByName = new Map((inputs.series ?? []).map((s) => [s.name, s]))
  const { preferredWarrants: _omit, ...base } = inputs
  void _omit
  const names = new Set(resolveSecurities(base).securities.map((s) => s.id))
  for (const w of inputs.preferredWarrants ?? []) {
    if (names.has(w.name)) throw new RangeError(`duplicate security name ${w.name}`)
    names.add(w.name)
  }
  return (inputs.preferredWarrants ?? []).map((w) => {
    const what = `preferred warrant ${w.name}`
    if (!(w.shares > 0) || !Number.isFinite(w.shares)) throw new RangeError(`${what}: shares must be > 0`)
    if (!(w.exercisePrice >= 0) || !Number.isFinite(w.exercisePrice)) throw new RangeError(`${what}: exercisePrice must be a finite number >= 0`)
    if ((w.series === undefined) === (w.terms === undefined)) throw new RangeError(`${what}: give series or terms, not both`)
    let terms: WarrantPlan['terms']
    if (w.series !== undefined) {
      const s = seriesByName.get(w.series)
      if (!s) throw new RangeError(`${what}: series ${w.series} is not in inputs.series`)
      terms = {
        originalIssuePrice: s.originalIssuePrice,
        ...(s.preferenceMultiple === undefined ? {} : { preferenceMultiple: s.preferenceMultiple }),
        ...(s.conversionRatio === undefined ? {} : { conversionRatio: s.conversionRatio }),
        ...(s.participation === undefined ? {} : { participation: s.participation }),
        ...(s.participationCapMultiple === undefined ? {} : { participationCapMultiple: s.participationCapMultiple }),
        ...(s.seniority === undefined ? {} : { seniority: s.seniority }),
      }
    } else terms = { ...(w.terms as PreferredWarrantTerms) }
    terms.class = w.class ?? (w.series !== undefined ? `${w.series} warrants` : 'Preferred warrants')
    let decision: WarrantPlan['decision'] = 'exercise'
    if (w.expiresOn !== undefined) {
      if (!inputs.exitDate) throw new RangeError(`${what}: expiresOn needs inputs.exitDate`)
      daysBetween(w.expiresOn, w.expiresOn)
      if (w.expiresOn < inputs.exitDate) decision = 'expired'
    }
    if (decision === 'exercise' && w.onSale === 'assumed') decision = 'assumed'
    return { warrant: w, terms, live: decision === 'exercise', decision, received: 0 }
  })
}

/** The structure with the exercised warrants as their own series (no dividends: the shares are
 * issued at the exit), and the cash they pay in. */
function warrantStructure(inputs: WaterfallAnalysisInputs, plans: readonly WarrantPlan[], received: readonly number[]): { structure: WaterfallAnalysisInputs; paidIn: number } {
  const { preferredWarrants: _omit, ...rest } = inputs
  void _omit
  const exercised = plans.flatMap((p, i) => (received[i]! > 0 ? [{ p, shares: received[i]! }] : []))
  const structure: WaterfallAnalysisInputs = {
    ...rest,
    series: [...(rest.series ?? []), ...exercised.map(({ p, shares }) => ({ name: p.warrant.name, shares, ...p.terms }))],
  }
  warrantCapitalization.set(structure, {
    names: new Set(exercised.map(({ p }) => p.warrant.name)),
    shares: plans.reduce((a, p) => a + (p.decision !== 'expired' ? p.warrant.shares * (p.terms.conversionRatio ?? 1) : 0), 0),
  })
  const paidIn = exercised.reduce((a, { p }) => round2(a + (p.warrant.exercise === 'cash' ? round2(p.warrant.shares * p.warrant.exercisePrice) : 0)), 0)
  return { structure, paidIn }
}

/** Exact dollars per preferred share of warrant `name` at the exit. */
function warrantShareValue(structure: WaterfallAnalysisInputs, paidIn: number, exitValue: number, name: string, shares: number): number {
  const schedule = scheduleOf(structure)
  const equity = exitToEquity(exitValue, schedule.deductions).equity + paidIn
  return (allocateAtEquityValue(schedule, equity).get(name) ?? 0) / shares
}

/**
 * Which warrants are exercised at the exit, and the shares each receives. A live warrant is
 * exercised when a share it buys is worth more than the Warrant Price with the warrant
 * exercised for cash (the holder's §1.6.2(A) choice); decisions are re-swept until stable. A
 * net-exercised warrant then receives x = shares x (1 − Warrant Price ÷ FMV) at the FMV its own
 * x shares produce (§1.2), solved by fixed-point iteration. Where every payout is linear in the
 * equity value, cash and net exercise give the holder the same net proceeds (the algebra in
 * optionExerciseNote).
 */
function resolvePreferredWarrants(inputs: WaterfallAnalysisInputs, exitValue: number): { plans: WarrantPlan[]; structure: WaterfallAnalysisInputs; paidIn: number } {
  const plans = warrantPlans(inputs)
  if (plans.length > 50) throw new RangeError('at most 50 preferred warrants')
  let on = plans.map((p) => p.live)
  for (let iter = 0; iter < 100; iter++) {
    const next = plans.map((p, i) => {
      if (!p.live) return false
      const trial = plans.map((q, j) => (j === i || on[j] ? q.warrant.shares : 0))
      const { structure, paidIn } = warrantStructure(inputs, plans.map((q) => ({ ...q, warrant: { ...q.warrant, exercise: 'cash' as const } })), trial)
      return warrantShareValue(structure, paidIn, exitValue, p.warrant.name, p.warrant.shares) > p.warrant.exercisePrice + EPS
    })
    const stable = next.every((v, i) => v === on[i])
    on = next
    if (stable) break
  }
  const received = plans.map((p, i) => (on[i] ? p.warrant.shares : 0))
  const net = plans.flatMap((p, i) => (on[i] && p.warrant.exercise === 'net' ? [i] : []))
  if (net.length > 0) {
    // Start from the FMV with every exercised warrant paying cash: where payouts are linear in
    // the equity value, net and cash exercise give the same FMV, so this start is the root.
    const cash = warrantStructure(inputs, plans.map((q) => ({ ...q, warrant: { ...q.warrant, exercise: 'cash' as const } })), received)
    for (const i of net) {
      const w = plans[i]!.warrant
      const fmv = warrantShareValue(cash.structure, cash.paidIn, exitValue, w.name, w.shares)
      received[i] = w.shares * Math.max(0, 1 - w.exercisePrice / fmv)
    }
  }
  // Each net warrant's x then solves x = shares x (1 − K ÷ FMV(x)) with the others held fixed:
  // h(x) = x − shares x max(0, 1 − K ÷ FMV(x)) is positive at x = shares and negative near 0
  // when the warrant is in the money there, so bisection finds the root. Sweeps repeat until no
  // share count moves; an unconverged solve throws rather than report it.
  let converged = net.length === 0
  for (let sweep = 0; sweep < 100 && !converged; sweep++) {
    let moved = 0
    for (const i of net) {
      const w = plans[i]!.warrant
      const h = (x: number) => {
        const trial = received.map((r, j) => (j === i ? x : r))
        const { structure, paidIn } = warrantStructure(inputs, plans, trial)
        const fmv = warrantShareValue(structure, paidIn, exitValue, w.name, x)
        return x - w.shares * Math.max(0, 1 - w.exercisePrice / fmv)
      }
      let lo = w.shares * 1e-9
      let hi = w.shares
      let x = 0
      if (h(lo) < 0) {
        for (let k = 0; k < 60; k++) {
          const mid = (lo + hi) / 2
          if (h(mid) < 0) lo = mid
          else hi = mid
        }
        x = (lo + hi) / 2
      }
      moved = Math.max(moved, Math.abs(x - received[i]!) / w.shares)
      received[i] = x
    }
    converged = moved < 1e-9
  }
  if (!converged) throw new RangeError('preferred warrants: the net exercise share counts did not converge')
  plans.forEach((p, i) => {
    p.received = received[i]!
    if (p.live && !(received[i]! > 0)) p.decision = 'out-of-the-money'
  })
  return { plans, ...warrantStructure(inputs, plans, received) }
}

/** The warrant terms this module applies, with the source sections. */
export function preferredWarrantNote(): string {
  return 'Preferred warrants follow a lender Warrant to Purchase Stock (Alimera Sciences / MidCap Funding III, Form 8-K Ex. 4.1, 2011): exercised for cash (§1.1) or net (§1.2: shares x (FMV - Warrant Price) / FMV) when a share is worth more than the Warrant Price in the deal, otherwise expired at closing (§1.6.2(A)), or assumed by the acquirer (§1.6.2(C)) and paid nothing. FMV is the per-share value of the class in the deal. Exercised shares carry the series terms and no accrued dividends. The warrant text controls.'
}

function analyzeWithWarrants(inputs: WaterfallAnalysisInputs, exitValue: number): WaterfallAnalysisReport {
  const { plans, structure, paidIn } = resolvePreferredWarrants(inputs, exitValue)
  const report = analyzeAt(structure, scheduleOf(structure), exitValue, paidIn)
  const byName = new Map(plans.map((p) => [p.warrant.name, p]))
  let paidInCents = 0
  const rows = report.rows.map((row) => {
    const p = byName.get(row.security)
    if (!p || row.kind !== 'preferred') return row
    const w = p.warrant
    const out: AnalysisRow = { ...row, kind: 'preferred-warrant', decision: 'exercise', shares: p.received }
    if (w.exercise === 'cash') {
      const cost = round2(w.shares * w.exercisePrice)
      paidInCents = round2(paidInCents + cost)
      out.exerciseCost = cost
      out.grossProceeds = row.total
      out.total = round2(row.total - cost)
      out.atClosing = round2(row.atClosing - cost)
    } else out.sharesWithheld = w.shares - p.received
    return out
  })
  for (const p of plans) {
    if (p.received > 0) continue
    rows.push({ holder: p.warrant.name, security: p.warrant.name, class: p.terms.class as string, kind: 'preferred-warrant', shares: 0, decision: p.decision, total: 0, atClosing: 0, escrow: 0 })
  }
  const classes = [...report.classes]
  for (const c of new Set(plans.map((p) => p.terms.class as string))) {
    const rs = rows.filter((r) => r.class === c && r.kind !== 'carve-out')
    const shares = rs.reduce((a, r) => a + r.shares, 0)
    const total = round2(rs.reduce((a, r) => a + r.total, 0))
    const row = { class: c, shares, total, perShare: shares > 0 ? roundPrice(total / shares) : 0 }
    const k = classes.findIndex((x) => x.class === c)
    if (k >= 0) classes[k] = row
    else classes.push(row)
  }
  return {
    ...report,
    reconciliation: {
      ...report.reconciliation,
      equityValue: round2(report.reconciliation.equityValue - paidInCents),
      warrantExerciseCash: paidInCents,
    },
    rows,
    classes,
    notes: [...report.notes, preferredWarrantNote()],
  }
}

/** waterfallSweep with preferred warrants: each point is waterfallAnalysis at that exit value. */
function sweepWithWarrants(inputs: WaterfallAnalysisInputs, exits: readonly number[]): { points: SweepPoint[]; schedule: BreakpointSchedule; needsReview: true } {
  const reports = exits.map((x) => analyzeWithWarrants(inputs, x))
  const classes = [...new Set(reports.flatMap((r) => r.classes.map((c) => c.class)))]
  const top = reports.length > 0 ? reports[exits.indexOf(Math.max(...exits))]! : analyzeWithWarrants(inputs, 0)
  return {
    points: reports.map((r) => ({
      exitValue: r.exitValue,
      equityValue: r.reconciliation.equityValue,
      commonValuePerShare: r.commonValuePerShare,
      byClass: classes.map((c) => ({ class: c, total: r.classes.find((x) => x.class === c)?.total ?? 0 })),
    })),
    schedule: { ...top.schedule, notes: [...top.schedule.notes, warrantScheduleNote] },
    needsReview: true,
  }
}

// ---------------------------------------------------------------------------
// Several exit values in one call
// ---------------------------------------------------------------------------

export const waterfallScenariosEntry = entrySpec('waterfallScenarios', [
  { name: 'inputs', schema: WaterfallAnalysisInputsSchema },
  { name: 'exitValues', schema: z.array(z.number()) },
])

export interface WaterfallScenario {
  exitValue: number
  reconciliation: WaterfallAnalysisReport['reconciliation']
  commonValuePerShare: number
  rows: AnalysisRow[]
  classes: AnalysisClassRow[]
}

/**
 * Per-holder and per-class proceeds at each of several exit values (at most 1,000), with the
 * breakpoint schedule built once and returned alongside. Each scenario equals
 * waterfallAnalysis at that exit value.
 */
export function waterfallScenarios(
  inputs: WaterfallAnalysisInputs,
  exitValues: readonly number[],
): { schedule: BreakpointSchedule; scenarios: WaterfallScenario[]; needsReview: true; notes: string[] } {
  waterfallScenariosEntry.validate(inputs, [...exitValues])
  if (exitValues.length === 0 || exitValues.length > 1000) throw new RangeError('exitValues needs 1 to 1000 values')
  if (exitValues.some((x) => !(x >= 0) || !Number.isFinite(x))) throw new RangeError('exit values must be finite and >= 0')
  if ((inputs.preferredWarrants ?? []).length > 0) {
    const reports = exitValues.map((x) => analyzeWithWarrants(inputs, x))
    const top = reports[exitValues.indexOf(Math.max(...exitValues))]!
    return {
      schedule: top.schedule,
      scenarios: reports.map((r) => ({ exitValue: r.exitValue, reconciliation: r.reconciliation, commonValuePerShare: r.commonValuePerShare, rows: r.rows, classes: r.classes })),
      needsReview: true,
      notes: [...top.notes, warrantScheduleNote],
    }
  }
  const schedule = waterfallBreakpoints(inputs)
  let notes: string[] = []
  const scenarios = exitValues.map((exitValue) => {
    const r = analyzeAt(inputs, schedule, exitValue)
    notes = r.notes
    return { exitValue, reconciliation: r.reconciliation, commonValuePerShare: r.commonValuePerShare, rows: r.rows, classes: r.classes }
  })
  return { schedule, scenarios, needsReview: true, notes }
}

// ---------------------------------------------------------------------------
// Earnouts and other contingent consideration
// ---------------------------------------------------------------------------
//
// Source: NVCA Model Certificate of Incorporation (https://nvca.org/model-legal-documents/),
// Art. Fourth B §2.3.4 "Allocation of Escrow and Contingent Consideration": the Initial
// Consideration is allocated "as if the Initial Consideration were the only consideration
// payable", and any Additional Consideration that becomes payable is allocated under the
// preference sections "after taking into account the previous payment of the Initial
// Consideration as part of the same transaction"; escrow and indemnification holdbacks are
// "deemed to be Additional Consideration". A filed copy of the clause: Via Transportation,
// Inc., Form S-1 Exhibit 3.1, §3(h)
// (https://www.sec.gov/Archives/edgar/data/1603015/000162828025040484/exhibit31-sx1.htm).
// The 'pro-rata' alternative (each payment split in the proportions of the all-paid
// allocation) and the replayed example: John Demeter, WilmerHale Launch, "Liquidation
// Preference and Why it Matters" (2015-08-24,
// https://launch.wilmerhale.com/research/blog/liquidation-preference-matters).

export interface ContingentPayment {
  name: string
  /** Headline amount paid if the contingency is met (an earnout milestone, an escrow release). */
  amount: number
  /** Probability the payment is made, in [0, 1] (default 1). Used only for expected values. */
  probability?: number
  /** Years from closing to the payment (default 0). Used only to discount expected values. */
  yearsFromClose?: number
}

export interface EarnoutTerms {
  /** Headline consideration paid at closing (the Initial Consideration). */
  upfront: number
  /** Contingent payments in the order they would be paid (at most 12). */
  contingent: ContingentPayment[]
  /** 'sequential' (default, NVCA §2.3.4): each payment runs through the stack after the earlier
   * ones. 'pro-rata': every payment is split in the proportions of the all-paid allocation. */
  allocation?: 'sequential' | 'pro-rata'
  /** Annual discount rate, percent, for present values of the expected payouts (default 0). */
  discountRatePct?: number
}

const ContingentPaymentSchema = z.object({
  name: z.string(),
  amount: z.number(),
  probability: z.number().optional(),
  yearsFromClose: z.number().optional(),
})
export const EarnoutTermsSchema = z.object({
  upfront: z.number(),
  contingent: z.array(ContingentPaymentSchema),
  allocation: z.enum(['sequential', 'pro-rata']).optional(),
  discountRatePct: z.number().optional(),
})

export const earnoutWaterfallEntry = entrySpec('earnoutWaterfall', [
  { name: 'inputs', schema: WaterfallAnalysisInputsSchema },
  { name: 'terms', schema: EarnoutTermsSchema },
])

export interface EarnoutHolderRow {
  holder: string
  security: string
  class: string
  /** Cents paid at closing and from each contingent payment, all paid (index-aligned with
   * `payments`). */
  atClosing: number
  fromPayments: number[]
  /** atClosing + Σ fromPayments: waterfallAnalysis at upfront + every payment, except that a
   * closing cent is never taken back (see earnoutWaterfall). */
  allPaid: number
  /** Probability-weighted payout (independent contingencies), undiscounted and discounted. */
  expected: number
  expectedPresentValue: number
}

export interface EarnoutReport {
  allocation: 'sequential' | 'pro-rata'
  payments: { name: string; amount: number; probability: number; yearsFromClose: number; equityValue: number }[]
  rows: EarnoutHolderRow[]
  classes: { class: string; atClosing: number; allPaid: number; expected: number; expectedPresentValue: number }[]
  schedule: BreakpointSchedule
  needsReview: true
  notes: string[]
}

interface PayoutRow {
  holder: string
  security: string
  class: string
}

/** Every payout row at a headline exit value, in waterfallAnalysis order (security holders,
 * then carve-out recipients), with exact dollars and waterfallAnalysis's cents. The row list
 * is the same at every exit value, so rows are matched by index. */
function payoutRowsAt(inputs: WaterfallAnalysisInputs, schedule: BreakpointSchedule, exitValue: number): { rows: PayoutRow[]; exact: number[]; cents: number[] } {
  const { net, carveOut, equity, bonuses } = exitToEquity(exitValue, schedule.deductions)
  const parts = holderAmounts(schedule, allocateAtEquityValue(schedule, equity))
  const { equityCents, carveCents, bonusCents } = closingCents(net, carveOut, equity, bonuses)
  const rows: PayoutRow[] = parts.map((p) => ({ holder: p.holder.name, security: p.sec.name, class: p.sec.class }))
  const exact = parts.map((p) => p.amount)
  const cents = allocateCents(equityCents, exact)
  const recipients = inputs.deductions?.carveOut?.recipients ?? []
  if (recipients.length > 0) {
    const weightTotal = recipients.reduce((a, r) => a + r.weight, 0)
    const carveParts = allocateCents(carveCents, recipients.map((r) => r.weight))
    recipients.forEach((r, i) => {
      rows.push({ holder: r.name, security: 'Management carve-out', class: 'Carve-out' })
      exact.push((carveOut * r.weight) / weightTotal)
      cents.push(carveParts[i]!)
    })
  }
  const plans = schedule.deductions.bonusPlans ?? []
  if (plans.length > 0) {
    const planCents = allocateCents(bonusCents, bonuses)
    plans.forEach((b, i) => {
      rows.push({ holder: b.name, security: b.name, class: b.class })
      exact.push(bonuses[i]!)
      cents.push(planCents[i]!)
    })
  }
  return { rows, exact, cents }
}

/**
 * Proceeds when part of the consideration is contingent. Sequential (NVCA §2.3.4): the
 * closing payment runs through the waterfall alone; each later payment is allocated as the
 * waterfall at the cumulative consideration minus the waterfall at the consideration before
 * it, so every preference is measured against the whole transaction. Pro-rata: each payment
 * is split in the all-paid proportions. Cents: the closing payment is waterfallAnalysis's cents
 * at the closing amount in every outcome. Each later payment's whole cents go to the rows in
 * proportion to their exact increments, capped at what each row still has to receive at the
 * cumulative amount (sequential) or under the all-paid split (pro-rata). A cent paid at
 * closing is never taken back, so when closing rounding gave a row a cent more than its
 * cumulative share, that row receives nothing from the payment and its total can stay one cent
 * above waterfallAnalysis at the cumulative amount (another row one cent below); totals always
 * sum to the cumulative equity value.
 * Expected values treat the contingencies as independent and enumerate every outcome; a
 * payment that is not made is skipped and later ones still run in order. Present values
 * discount each outcome's payments at (1 + rate)^−years. The escrow deduction is rejected
 * here: enter escrow releases as contingent payments (the clause deems escrow Additional
 * Consideration).
 */
export function earnoutWaterfall(inputs: WaterfallAnalysisInputs, terms: EarnoutTerms): EarnoutReport {
  earnoutWaterfallEntry.validate(inputs, terms)
  if (inputs.deductions?.escrow) throw new RangeError('earnoutWaterfall: enter escrow releases as contingent payments, not deductions.escrow')
  rejectPreferredWarrants(inputs, 'earnoutWaterfall')
  if (!(terms.upfront >= 0) || !Number.isFinite(terms.upfront)) throw new RangeError('upfront must be a finite number >= 0')
  if (terms.contingent.length > 12) throw new RangeError('at most 12 contingent payments')
  const rate = nonNeg(terms.discountRatePct, 'discountRatePct') / 100
  const payments = terms.contingent.map((c) => {
    if (!(c.amount > 0) || !Number.isFinite(c.amount)) throw new RangeError(`contingent ${c.name}: amount must be > 0`)
    const probability = c.probability ?? 1
    if (!(probability >= 0 && probability <= 1)) throw new RangeError(`contingent ${c.name}: probability must be in [0, 1]`)
    const yearsFromClose = nonNeg(c.yearsFromClose, `contingent ${c.name}: yearsFromClose`)
    return { name: c.name, amount: c.amount, probability, yearsFromClose }
  })
  const allocation = terms.allocation ?? 'sequential'
  const schedule = waterfallBreakpoints(inputs)
  const cache = new Map<number, ReturnType<typeof payoutRowsAt>>()
  const at = (headline: number) => {
    let r = cache.get(headline)
    if (!r) {
      r = payoutRowsAt(inputs, schedule, headline)
      cache.set(headline, r)
    }
    return r
  }
  const total = terms.upfront + payments.reduce((a, p) => a + p.amount, 0)
  const full = at(total)
  const rowsMeta = full.rows
  const sum = (xs: readonly number[]) => xs.reduce((a, b) => a + b, 0)

  /** Cents per row and stage ([closing, ...payments], unpaid payments as zeros). */
  const outcome = (paid: readonly boolean[]): number[][] => {
    const levels = [terms.upfront]
    payments.forEach((p, i) => levels.push(paid[i] ? levels[levels.length - 1]! + p.amount : levels[levels.length - 1]!))
    const out = rowsMeta.map(() => new Array<number>(payments.length + 1).fill(0))
    const received = rowsMeta.map(() => 0)
    let prevExact = rowsMeta.map(() => 0)
    let prevCents = 0
    levels.forEach((level, stage) => {
      if (stage > 0 && !paid[stage - 1]) return
      const now = at(level)
      const stageCents = round2(sum(now.cents) - prevCents)
      const weights = allocation === 'sequential' ? now.exact.map((x, i) => Math.max(0, x - prevExact[i]!)) : full.cents
      // Caps depend only on what has been paid so far, so closing cents are the same in every
      // outcome. Sequential: waterfallAnalysis's cents at the cumulative amount paid. Pro-rata:
      // the all-paid cents (equity and carve-out rounded separately).
      const target = allocation === 'sequential' ? now.cents : full.cents
      const caps = target.map((t, i) => Math.max(0, round2(t - received[i]!)))
      const split = stageCents > 0 ? allocateCentsCapped(stageCents, weights, caps) : rowsMeta.map(() => 0)
      split.forEach((c, i) => {
        out[i]![stage] = c
        received[i] = round2(received[i]! + c)
      })
      prevExact = now.exact
      prevCents = round2(sum(now.cents))
    })
    return out
  }

  const allPaid = outcome(payments.map(() => true))
  const n = payments.length
  const expected = rowsMeta.map(() => 0)
  const expectedPv = rowsMeta.map(() => 0)
  for (let mask = 0; mask < 1 << n; mask++) {
    const paid = payments.map((_, i) => (mask & (1 << i)) !== 0)
    const prob = payments.reduce((a, p, i) => a * (paid[i] ? p.probability : 1 - p.probability), 1)
    if (prob === 0) continue
    outcome(paid).forEach((v, i) => {
      expected[i] = expected[i]! + prob * sum(v)
      expectedPv[i] = expectedPv[i]! + prob * v.reduce((a, c, k) => a + c / Math.pow(1 + rate, k === 0 ? 0 : payments[k - 1]!.yearsFromClose), 0)
    })
  }

  const rows: EarnoutHolderRow[] = rowsMeta.map((m, i) => ({
    ...m,
    atClosing: allPaid[i]![0]!,
    fromPayments: allPaid[i]!.slice(1),
    allPaid: round2(sum(allPaid[i]!)),
    expected: round2(expected[i]!),
    expectedPresentValue: round2(expectedPv[i]!),
  }))
  const classNames = [...new Set(rows.map((r) => r.class))]
  let cumulative = terms.upfront
  return {
    allocation,
    payments: payments.map((p) => {
      cumulative += p.amount
      return { ...p, equityValue: round2(exitToEquity(cumulative, schedule.deductions).equity) }
    }),
    rows,
    classes: classNames.map((c) => {
      const rs = rows.filter((r) => r.class === c)
      const total = (f: (r: EarnoutHolderRow) => number) => round2(rs.reduce((a, r) => a + f(r), 0))
      return { class: c, atClosing: total((r) => r.atClosing), allPaid: total((r) => r.allPaid), expected: total((r) => r.expected), expectedPresentValue: total((r) => r.expectedPresentValue) }
    }),
    schedule,
    needsReview: true,
    notes: [
      ...analyzeAt(inputs, schedule, total).notes,
      allocation === 'sequential'
        ? 'Contingent payments are allocated after the earlier consideration as part of the same transaction (NVCA Model COI Art. Fourth B §2.3.4); the charter and merger agreement control.'
        : 'Each payment is split in the all-paid proportions (the pro-rata alternative); the charter and merger agreement control.',
      'Expected values treat each contingency as independent with the stated probability.',
    ],
  }
}

// ---------------------------------------------------------------------------
// Direct equilibrium solver (independent of the breakpoint schedule)
// ---------------------------------------------------------------------------

export interface EquilibriumResult {
  equityValue: number
  /** Each convertible's route: 'convert' or 'claim' (capped: 'convert' or 'participate'). */
  routes: Record<string, 'convert' | 'claim'>
  /** Exact dollars per security under the equilibrium routes. */
  payouts: Record<string, number>
  iterations: number
}

/**
 * Solve the conversion decisions directly: for given routes, pay claims tier by tier (ratable
 * shortfall within a tier), then water-fill the residual by the per-share level v at which
 * common, converted and participating shares (participation clipped at the cap) and in-the-
 * money options (n × max(0, v − K)) exactly absorb it. Each convertible then takes its best
 * response (convert only when strictly better, NVCA §2.1 / User Guide §A.3) and the sweep
 * repeats until no route changes. Used by the tests to cross-check waterfallBreakpoints.
 */
export function conversionEquilibrium(inputs: WaterfallAnalysisInputs, equityValue: number): EquilibriumResult {
  waterfallAnalysisEntry.validate(inputs, equityValue)
  if (!(equityValue >= 0)) throw new RangeError('equityValue must be >= 0')
  rejectPreferredWarrants(inputs, 'conversionEquilibrium')
  const { securities } = resolveSecurities(inputs)
  if (securities.some((s) => s.mode === 'catch-up')) throw new RangeError('conversionEquilibrium does not model profits-interest catch-ups; use waterfallBreakpoints')
  const choosers = securities.filter((s) => s.mode === 'convertible' || s.mode === 'capped' || s.mode === 'discount-convertible')
  const routes: Record<string, 'convert' | 'claim'> = Object.fromEntries(choosers.map((s) => [s.id, 'claim' as const]))

  const evaluate = (r: Record<string, 'convert' | 'claim'>): Record<string, number> => {
    const pay: Record<string, number> = Object.fromEntries(securities.map((s) => [s.id, 0]))
    let remaining = equityValue
    const claimants = securities.filter((s) => s.claim > 0 && s.tier !== null && r[s.id] !== 'convert')
    const tiers = [...new Set(claimants.map((s) => s.tier as number))].sort((a, b) => a - b)
    for (const tier of tiers) {
      const m = claimants.filter((s) => s.tier === tier)
      const total = m.reduce((a, s) => a + s.claim, 0)
      const paid = Math.min(remaining, total)
      for (const s of m) pay[s.id] = (paid * s.claim) / total
      remaining -= paid
    }
    // Converting discount-only safes take up to their Conversion Amounts, pro rata to them,
    // before the common shares anything (their share counts grow as v falls).
    const discount = securities.filter((s) => s.mode === 'discount-convertible' && r[s.id] === 'convert')
    const conversionTotal = discount.reduce((a, s) => a + (s.conversionAmount as number), 0)
    if (conversionTotal > 0 && remaining > 0) {
      const paid = Math.min(remaining, conversionTotal)
      for (const s of discount) pay[s.id] = (pay[s.id] ?? 0) + (paid * (s.conversionAmount as number)) / conversionTotal
      remaining -= paid
    }
    // residual water-filling: f(v) = Σ payout(v)
    const shareOf = (s: SecuritySummary, lvl: number): number => {
      if (s.mode === 'common' || s.mode === 'participating') return s.residualShares * lvl
      if (s.mode === 'option') return s.residualShares * Math.max(0, lvl - (s.exercisePrice as number))
      if (s.mode === 'convertible') return r[s.id] === 'convert' ? s.residualShares * lvl : 0
      // Cap shares above the Conversion Amount already paid on the discount route.
      if (s.mode === 'discount-convertible') {
        return r[s.id] === 'convert' && s.residualShares > 0 ? s.residualShares * Math.max(0, lvl - (s.conversionAmount as number) / s.residualShares) : 0
      }
      if (s.mode === 'capped') {
        if (r[s.id] === 'convert') return s.residualShares * lvl
        return Math.min(s.residualShares * lvl, Math.max(0, (s.capTotal as number) - s.claim))
      }
      return 0
    }
    const f = (lvl: number) => securities.reduce((a, s) => a + shareOf(s, lvl), 0)
    if (remaining > 0) {
      let hi = 1
      while (f(hi) < remaining && hi < 1e15) hi *= 2
      if (f(hi) < remaining) return pay // nobody can absorb the residual (all capped)
      let lo = 0
      for (let i = 0; i < 200; i++) {
        const mid = (lo + hi) / 2
        if (f(mid) < remaining) lo = mid
        else hi = mid
      }
      for (const s of securities) pay[s.id] = (pay[s.id] ?? 0) + shareOf(s, hi)
    }
    return pay
  }

  let iterations = 0
  for (; iterations < 200; iterations++) {
    let changed = false
    for (const s of choosers) {
      const asClaim = evaluate({ ...routes, [s.id]: 'claim' })[s.id]
      const asConvert = evaluate({ ...routes, [s.id]: 'convert' })[s.id]
      // Strictly better by more than a micro-dollar (floating-point noise), per the greater-of rule.
      const best = asConvert! > asClaim! + 1e-6 ? 'convert' : 'claim'
      if (best !== routes[s.id]) {
        routes[s.id] = best
        changed = true
      }
    }
    if (!changed) break
  }
  return { equityValue, routes, payouts: evaluate(routes), iterations }
}
