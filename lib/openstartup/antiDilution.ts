// Anti-dilution (round protection) mechanics — the ninth module of the open-startup
// toolkit (founder direction 2026-10-01: "go super deep on business logic").
//
// Pure, client-safe (no node builtins), deterministic. Registered in
// open-modules/README.md; tested in lib/openstartup/__tests__/antiDilution.test.ts,
// which replays the cited published worked examples number-for-number and property-tests
// the ordering invariants (full ratchet <= narrow-based <= broad-based conversion price;
// an adjustment never raises the conversion price).
//
// Sources (each formula's doc comment cites the specific one):
// - NVCA Model Certificate of Incorporation (https://nvca.org/model-legal-documents/,
//   page re-checked 2026-10-14; the COD itself is a document download, revised October
//   2025 and June 2026 — the same formula is printed by the reachable Cooley GO page
//   below): the weighted-average adjustment in the model COD's anti-dilution
//   section — CP2 = CP1 × (A + B) ÷ (A + C), where A is the Common Stock Deemed
//   Outstanding immediately prior to the issue (broad-based option: all outstanding common
//   PLUS all common issuable on conversion of outstanding preferred and exercise of
//   outstanding options), B is the aggregate consideration received divided by CP1, and C
//   is the number of new shares issued. Conversion mechanics: preferred converts into
//   common at Original Issue Price ÷ Conversion Price (initially 1:1; adjustments lower
//   the conversion price and raise the ratio).
// - Cooley GO, "What You Need to Know About Down Round Financings"
//   (https://www.cooleygo.com/down-round-financings/, verified 2026-10-01): prints the
//   same CP2 = CP1 × (A + B) ÷ (A + C) formula with the variable definitions, and the
//   full-ratchet worked example replayed in our tests (1,000 shares bought at $10; a $5
//   down round converts the $10,000 into 2,000 shares).
// - Bryan Springmeyer, "Anti-Dilution Provisions in Venture Capital Transactions"
//   (https://www.calstartuplawfirm.com/business-lawyer-blog/anti-dilution-provisions.php,
//   verified 2026-10-01): the complete worked example our tests replay number-for-number —
//   Series A $8M at $2.00 (4M preferred; 8M founder/pool shares), a 5M-share $1.00 down
//   round; broad-based $2.00 × 14.5M/17M = $1.7059 (→ "roughly 4.69 million shares"),
//   narrow-based $2.00 × 6.5/9 = $1.4444 (→ "5.54 million shares"), full ratchet at $1.00
//   (→ 8 million shares). Also the broad/narrow base definitions ("all shares of
//   outstanding common stock, all shares of outstanding preferred stock on an as-converted
//   basis, and all outstanding options on an as-exercised basis" vs "only ... the amount
//   of common stock which is convertible from the subject series of preferred").
// - Fenwick & West, "What is a 'Pay-to-Play' Financing?"
//   (https://www.fenwick.com/insights/publications/what-is-a-pay-to-play-financing) and
//   the Holloway Guide to Raising Venture Capital, "Pay-to-Play Provisions"
//   (https://www.holloway.com/g/venture-capital/sections/pay-to-play-provisions), both
//   verified 2026-10-01: pay-to-play requires existing preferred holders to buy their pro
//   rata of a later round; a non-participating holder's preferred converts to common (the
//   "strongman" form, losing preference AND anti-dilution) or to a stripped "shadow"
//   series of preferred. payToPlayConsequence explains the consequence; applyPayToPlay
//   computes the NVCA §5A conversion and its effect on preferences.
//
// Rounding conventions (explicit): adjusted conversion prices are rounded to
// PRICE_DECIMALS = 4 (the capTable convention; it reproduces the Springmeyer figures
// $1.7059 and $1.4444 exactly), and as-converted share counts floor to whole shares via
// floorShares. The replayed example derives share counts FROM the rounded price (the
// article: "convert their $8 million worth at $1.7059"), so this module does the same.
// Charters often carry prices to more decimals; the plan/charter text controls —
// needsReview on every adjustment.
//
// - NVCA Model Amended and Restated Certificate of Incorporation, the document itself
//   (downloaded 2026-12-02 from https://nvca.org/recommends/certificate-of-incorporation/;
//   the model-legal-documents index page is bot-walled to scripted fetches, the .docx link
//   is reachable). Section numbers below are its Article Fourth, Part B numbering:
//   §4.1.1 conversion ratio (Original Issue Price ÷ Conversion Price, per series);
//   §4.4.1(d) "Additional Shares of Common Stock" and its "Exempted Securities" list;
//   §4.4.2 the requisite-holder waiver ("No Adjustment of Preferred Stock Conversion
//   Price"); §4.4.3 deemed issuance on issuing Options and Convertible Securities;
//   §4.4.4 the adjustment formula, "calculated to the nearest [one-hundredth of a cent]",
//   which is this module's 4-decimal price convention, and the full-ratchet alternative
//   with its [$.001] deemed consideration for an issue without consideration; §4.4.5
//   determination of consideration; §4.4.6 multiple closing dates; §4.5 stock splits and
//   combinations; §4.6 common stock dividends; §5A special mandatory conversion
//   (pay-to-play), with its "Pro Rata Amount", "Offered Securities", "Applicable Portion"
//   and affiliate-aggregation definitions.
//
// Scope: price-based conversion-price adjustments (§4.4), the carve-outs and waiver around
// them, split and stock-dividend adjustments (§4.5, §4.6), and the §5A pay-to-play
// conversion. Educational model, not legal advice: the charter's own bracketed choices
// control, so every result carries needsReview.
// ---------------------------------------------------------------------------

import { z } from 'zod'
import { floorShares, roundPrice } from './rounding'
import { entrySpec } from './entryValidation'
import type { PreferredSeries } from './waterfall'

// ---------------------------------------------------------------------------
// Conversion-price → conversion-ratio mechanics
// ---------------------------------------------------------------------------

/**
 * Conversion ratio = Original Issue Price ÷ Conversion Price (NVCA model COD conversion
 * mechanics). At issuance CP = OIP, so the ratio is 1:1; anti-dilution adjustments lower
 * CP and raise the ratio — the holder's preferred converts into MORE common. Unrounded
 * (the ratio is an intermediate; share counts floor at the end).
 */
export function conversionRatio(originalIssuePrice: number, conversionPrice: number): number {
  if (!(originalIssuePrice > 0) || !(conversionPrice > 0)) throw new RangeError('prices must be > 0')
  return originalIssuePrice / conversionPrice
}

/**
 * As-converted common shares for a preferred holding: floor(preferredShares × OIP / CP)
 * (NVCA model COD conversion mechanics; floorShares per the module convention). The
 * Springmeyer example: 4,000,000 × $2.00 / $1.7059 = 4,689,606 — "roughly 4.69 million".
 */
export function asConvertedShares(preferredShares: number, originalIssuePrice: number, conversionPrice: number): number {
  if (!(preferredShares >= 0)) throw new RangeError('preferredShares must be >= 0')
  return floorShares(preferredShares * conversionRatio(originalIssuePrice, conversionPrice))
}

// ---------------------------------------------------------------------------
// The base ("A" in the formula)
// ---------------------------------------------------------------------------

export interface BroadBaseBreakdown {
  /** All outstanding common stock. */
  commonOutstanding: number
  /** All outstanding preferred on an as-converted basis (every series). */
  preferredAsConverted: number
  /** All outstanding options (and warrants) on an as-exercised basis. Broad-based charters
   * often also count the unissued pool — the charter's own definition controls; supply
   * whatever that text counts. */
  optionsAsExercised: number
}

/** The broad base: "all shares of outstanding common stock, all shares of outstanding
 * preferred stock on an as-converted basis, and all outstanding options on an as-exercised
 * basis" (Springmeyer; the NVCA model COD's broad-based Common Stock Deemed Outstanding).
 * The Springmeyer example: 8M common+options + 4M as-converted Series A = 12M. */
export function broadBase(b: BroadBaseBreakdown): number {
  if (!(b.commonOutstanding >= 0) || !(b.preferredAsConverted >= 0) || !(b.optionsAsExercised >= 0))
    throw new RangeError('base components must be >= 0')
  const base = b.commonOutstanding + b.preferredAsConverted + b.optionsAsExercised
  if (!(base > 0)) throw new RangeError('base must be > 0')
  return base
}

// ---------------------------------------------------------------------------
// The three adjustment formulas
// ---------------------------------------------------------------------------

export interface DilutiveIssuance {
  /** New shares issued in the dilutive round ("C"). */
  newShares: number
  /** Aggregate consideration received, in dollars. */
  considerationDollars: number
}

/** Shared issuance validation — also consumed by round.downRoundModel so an issuance is
 * checked even when no protected series routes it through applyAntiDilution. */
export function validateIssuance(i: DilutiveIssuance): void {
  if (!(i.newShares > 0)) throw new RangeError('newShares must be > 0')
  if (!(i.considerationDollars > 0)) throw new RangeError('considerationDollars must be > 0')
}

/** The module's 4-decimal price rounding, kept positive: a positive price below $0.00005
 * would round to $0 and break the conversion-ratio math (prices must stay > 0), so a
 * sub-precision result is returned unrounded (the charter's own precision controls anyway
 * — module header rounding note). */
function roundPricePositive(x: number): number {
  const rounded = roundPrice(x)
  return rounded > 0 ? rounded : x
}

/**
 * Weighted-average adjusted conversion price — the NVCA model COD formula (also printed by
 * Cooley GO's down-round explainer):
 *
 *   CP2 = CP1 × (A + B) ÷ (A + C)
 *     A = baseShares (broad or narrow — the caller picks the base; see broadBase and
 *         the narrow-based doc below)
 *     B = considerationDollars ÷ CP1 (the shares that "should have been issued" at CP1)
 *     C = newShares actually issued
 *
 * Only a DILUTIVE issuance adjusts: if the new price (consideration ÷ newShares) is at or
 * above CP1 the conversion price is unchanged (anti-dilution protects against issuances
 * below the conversion price — Cooley GO; Springmeyer's $4.00 up-round adjusts nothing).
 * Result rounded to 4 decimals (module convention; reproduces $1.7059 / $1.4444).
 *
 * Narrow-based variant: the SAME formula with A = only the subject series' as-converted
 * common ("the 'Prior shares' only includes the amount of common stock which is
 * convertible from the subject series of preferred" — Springmeyer). A smaller denominator
 * weight means the new low price moves the average more: narrow-based always yields a
 * conversion price at or below broad-based — more investor protection.
 */
export function weightedAverageConversionPrice(cp1: number, baseShares: number, issuance: DilutiveIssuance): number {
  if (!(cp1 > 0)) throw new RangeError('cp1 must be > 0')
  if (!(baseShares > 0)) throw new RangeError('baseShares must be > 0')
  validateIssuance(issuance)
  const newPrice = issuance.considerationDollars / issuance.newShares
  if (newPrice >= cp1) return cp1
  const b = issuance.considerationDollars / cp1
  return roundPricePositive((cp1 * (baseShares + b)) / (baseShares + issuance.newShares))
}

/**
 * Full-ratchet adjusted conversion price: CP2 = the new round's price per share, no matter
 * how few shares were sold — "rights to convert ... equal to the amount invested by the
 * preferred stockholder divided by the price per share in the current round" (Cooley GO,
 * down-round explainer; its example: 1,000 shares bought at $10 convert to $10,000 ÷ $5 =
 * 2,000 shares). No adjustment on an at-or-above-CP1 issuance.
 */
export function fullRatchetConversionPrice(cp1: number, issuance: DilutiveIssuance): number {
  if (!(cp1 > 0)) throw new RangeError('cp1 must be > 0')
  validateIssuance(issuance)
  const newPrice = issuance.considerationDollars / issuance.newShares
  return newPrice >= cp1 ? cp1 : roundPricePositive(newPrice)
}

// ---------------------------------------------------------------------------
// Applying an adjustment to a series
// ---------------------------------------------------------------------------

export type AdjustmentBasis = 'broad-based' | 'narrow-based' | 'full-ratchet'

export interface AdjustableSeries {
  name: string
  /** Outstanding preferred shares of the series. */
  preferredShares: number
  /** Original Issue Price per share (the preference basis per share). */
  originalIssuePrice: number
  /** Conversion price in effect BEFORE the issuance (= OIP if never adjusted). */
  conversionPriceBefore: number
}

/** Structural schema of DilutiveIssuance — the registry entry contract (shared with
 * round.downRoundModel; value rules stay in validateIssuance). */
export const DilutiveIssuanceSchema = z.object({
  newShares: z.number(),
  considerationDollars: z.number(),
})

/** Structural schema of AdjustmentBasis (open-modules/registry.json). */
export const AdjustmentBasisSchema = z.enum(['broad-based', 'narrow-based', 'full-ratchet'])

/** Structural schema of AdjustableSeries (open-modules/registry.json). */
export const AdjustableSeriesSchema = z.object({
  name: z.string(),
  preferredShares: z.number(),
  originalIssuePrice: z.number(),
  conversionPriceBefore: z.number(),
})

/** Registered entrypoint arguments (open-modules/registry.json). */
export const applyAntiDilutionEntry = entrySpec('applyAntiDilution', [
  { name: 'series', schema: AdjustableSeriesSchema },
  { name: 'issuance', schema: DilutiveIssuanceSchema },
  { name: 'basis', schema: AdjustmentBasisSchema },
  { name: 'broadBaseShares', schema: z.number(), optional: true },
])

export interface AdjustmentResult {
  seriesName: string
  basis: AdjustmentBasis
  conversionPriceBefore: number
  conversionPriceAfter: number
  conversionRatioAfter: number
  asConvertedBefore: number
  asConvertedAfter: number
  /** The extra common the series now converts into — dilution that lands on everyone else. */
  additionalCommonShares: number
  adjusted: boolean
  needsReview: true
  note: string
}

/**
 * One series through one dilutive issuance. Basis selection:
 * - 'broad-based': supply broadBaseShares (use broadBase(); the NVCA model COD's
 *   broad-based Common Stock Deemed Outstanding).
 * - 'narrow-based': the base is the series' own as-converted common (Springmeyer's
 *   narrow definition) — computed here, no base argument needed.
 * - 'full-ratchet': no base at all.
 * Carve-outs/exempt issuances and pay-to-play conditions are charter text the caller
 * resolves first — needsReview on every result.
 */
export function applyAntiDilution(
  series: AdjustableSeries,
  issuance: DilutiveIssuance,
  basis: AdjustmentBasis,
  broadBaseShares?: number,
): AdjustmentResult {
  applyAntiDilutionEntry.validate(series, issuance, basis, broadBaseShares)
  if (!(series.preferredShares > 0)) throw new RangeError(`${series.name}: preferredShares must be > 0`)
  if (!(series.originalIssuePrice > 0) || !(series.conversionPriceBefore > 0))
    throw new RangeError(`${series.name}: prices must be > 0`)
  const before = asConvertedShares(series.preferredShares, series.originalIssuePrice, series.conversionPriceBefore)
  let cp2: number
  if (basis === 'broad-based') {
    if (broadBaseShares === undefined) throw new RangeError('broad-based adjustment requires broadBaseShares (see broadBase())')
    cp2 = weightedAverageConversionPrice(series.conversionPriceBefore, broadBaseShares, issuance)
  } else if (basis === 'narrow-based') {
    cp2 = weightedAverageConversionPrice(series.conversionPriceBefore, before, issuance)
  } else {
    cp2 = fullRatchetConversionPrice(series.conversionPriceBefore, issuance)
  }
  const after = asConvertedShares(series.preferredShares, series.originalIssuePrice, cp2)
  const adjusted = cp2 < series.conversionPriceBefore
  return {
    seriesName: series.name,
    basis,
    conversionPriceBefore: series.conversionPriceBefore,
    conversionPriceAfter: cp2,
    conversionRatioAfter: conversionRatio(series.originalIssuePrice, cp2),
    asConvertedBefore: before,
    asConvertedAfter: after,
    additionalCommonShares: after - before,
    adjusted,
    needsReview: true,
    note: adjusted
      ? `${series.name}: ${basis} adjustment lowers the conversion price $${series.conversionPriceBefore} → $${cp2}; ` +
        `as-converted ${before.toLocaleString('en-US')} → ${after.toLocaleString('en-US')} shares. Exempt-issuance ` +
        `carve-outs and the charter's own price precision control — needs review.`
      : `${series.name}: no adjustment — the issuance is at or above the $${series.conversionPriceBefore} conversion ` +
        `price, or the adjustment rounds away at 4 decimals (anti-dilution protects against issuances below the ` +
        `conversion price).`,
  }
}

// ---------------------------------------------------------------------------
// Pay-to-play — a flag and explanation, never a computation
// ---------------------------------------------------------------------------

export type PayToPlayMechanism = 'convert-to-common' | 'shadow-preferred'

export interface PayToPlayConsequence {
  kind: 'explanation'
  participated: boolean
  mechanism: PayToPlayMechanism
  /** What the non-participating holder keeps/loses — contract text summarized, not computed. */
  consequence: string
  needsReview: true
  citations: string[]
}

/**
 * Pay-to-play consequence as an EXPLANATION: the provision requires existing preferred
 * holders to buy their pro rata of a later (usually down) round; a holder that does not
 * participate has its preferred converted — to common in the harshest ("strongman") form,
 * losing the liquidation preference AND this module's anti-dilution protection, or to a
 * stripped "shadow" series keeping the preference but losing protective rights (Fenwick,
 * "What is a 'Pay-to-Play' Financing?"; Holloway Guide to Raising Venture Capital,
 * "Pay-to-Play Provisions"). The actual conversion terms are the charter/term sheet's —
 * this function names the consequence and refuses to compute payouts from it.
 */
export function payToPlayConsequence(participated: boolean, mechanism: PayToPlayMechanism): PayToPlayConsequence {
  const consequence = participated
    ? 'Participated at the required pro rata: preferred (and its anti-dilution protection) is retained; some structures re-convert ("pull up") previously converted shares.'
    : mechanism === 'convert-to-common'
      ? 'Did not participate: preferred converts to common — the liquidation preference and anti-dilution protection are lost (the "strongman" form).'
      : 'Did not participate: preferred converts to a "shadow" series — the preference survives but anti-dilution and other protective rights are stripped per the charter.'
  return {
    kind: 'explanation',
    participated,
    mechanism,
    consequence,
    needsReview: true,
    citations: [
      'Fenwick & West, "What is a \'Pay-to-Play\' Financing?" (fenwick.com)',
      'Holloway Guide to Raising Venture Capital, "Pay-to-Play Provisions" (holloway.com)',
    ],
  }
}

// ---------------------------------------------------------------------------
// Exempted Securities, waivers and multi-issuance adjustments (NVCA COI §4.4)
// ---------------------------------------------------------------------------

/**
 * What an issuance is, in the terms of the NVCA model charter's "Exempted Securities" list
 * (Article Fourth, Part B §4.4.1(d), clauses (i)–(ix), in the model's order). 'financing'
 * (a sale of stock for money, the ordinary dilutive case) and 'other' sit outside the list:
 * every share of either is an Additional Share of Common Stock.
 */
export const ISSUANCE_CATEGORIES = [
  /** (i) Common, Options or Convertible Securities issued as a dividend or distribution on a series of Preferred. */
  'preferred-dividend',
  /** (ii) issued by reason of a dividend, stock split, split-up or other distribution on Common covered by §4.5–§4.8. */
  'common-split-or-dividend',
  /** (iii) [bracketed] to banks, equipment lessors, other financial institutions or real property lessors in a debt financing or lease. */
  'debt-or-lease-financing',
  /** (iv) Common or Options to employees, directors, consultants or advisors under a plan, agreement or arrangement. */
  'service-provider-plan',
  /** (v) actually issued on exercise of Options or conversion of Convertible Securities, per their terms. */
  'option-exercise-or-conversion',
  /** (vi) [bracketed] to suppliers or third-party service providers for goods or services. */
  'supplier-or-service-provider',
  /** (vii) [bracketed] as acquisition consideration (merger, asset purchase, reorganization) or to a joint venture. */
  'acquisition-or-joint-venture',
  /** (viii) [bracketed] Common issued in connection with a Qualified IPO. */
  'qualified-ipo',
  /** (ix) [bracketed] sponsored research, collaboration, technology license, development, OEM, marketing or strategic partnership. */
  'strategic-partnership',
  'financing',
  'other',
] as const
export type IssuanceCategory = (typeof ISSUANCE_CATEGORIES)[number]

/** The model charter's unbracketed Exempted Securities (§4.4.1(d)(i), (ii), (iv), (v)): the
 * default when a caller does not supply the charter's own list. */
export const NVCA_CORE_EXEMPTIONS: readonly IssuanceCategory[] = [
  'preferred-dividend',
  'common-split-or-dividend',
  'service-provider-plan',
  'option-exercise-or-conversion',
]

/** Every Exempted Securities clause of the model, the bracketed options included. */
export const NVCA_ALL_EXEMPTIONS: readonly IssuanceCategory[] = ISSUANCE_CATEGORIES.filter(
  (c) => c !== 'financing' && c !== 'other',
)

/** Clauses whose model text carries an approval condition: "[approved by the Requisite
 * Directors]" in (iii), (vi), (vii) and (ix); "[approved (i) prior to the Original Issue Date
 * or (ii) by the Requisite Directors]" in (iv). */
const APPROVAL_CONDITIONED: ReadonlySet<IssuanceCategory> = new Set<IssuanceCategory>([
  'debt-or-lease-financing',
  'service-provider-plan',
  'supplier-or-service-provider',
  'acquisition-or-joint-venture',
  'strategic-partnership',
])

/** Clauses whose model text offers an aggregate cap: "[that do not exceed an aggregate of
 * [______] shares of Common Stock (including shares underlying ... any such Options or
 * Convertible Securities)]" in (iii), (vi), (vii) and (ix). */
const CAPPABLE: ReadonlySet<IssuanceCategory> = new Set<IssuanceCategory>([
  'debt-or-lease-financing',
  'supplier-or-service-provider',
  'acquisition-or-joint-venture',
  'strategic-partnership',
])

/** The charter's Exempted Securities definition, as data. */
export interface CharterExemptions {
  /** The clauses the charter keeps (default NVCA_CORE_EXEMPTIONS). */
  categories: readonly IssuanceCategory[]
  /** Share headroom still available under a clause's bracketed aggregate cap (the charter's cap
   * less shares already issued under it). Shares beyond the headroom are Additional Shares of
   * Common Stock. Only clauses (iii), (vi), (vii) and (ix) carry a cap in the model. */
  capsRemaining?: Partial<Record<IssuanceCategory, number>>
}

/** One issuance (or deemed issuance) of common-equivalent shares. */
export interface Issuance {
  label: string
  category: IssuanceCategory
  /** Common shares issued, or deemed issued under §4.4.3 (the maximum common issuable on
   * exercise or conversion; deemedIssuance computes it for Options and Convertibles). */
  commonShares: number
  /** Consideration per §4.4.5: cash received (excluding accrued interest) plus the board's
   * good-faith fair market value of property. Zero means issued without consideration. */
  considerationDollars: number
  /** Whether the clause's approval condition is met (Requisite Directors, or a plan approved
   * before the Original Issue Date). false makes an approval-conditioned clause non-exempt;
   * omitted is read as met and flagged for review. */
  approvalConditionMet?: boolean
  /** §4.4.6: issuances sharing a group are "part of one transaction or a series of related
   * transactions" closing within the charter's window, adjusted once as if all occurred on
   * the date of the first. Omitted means the issuance stands alone. */
  closingGroup?: string
}

export interface IssuanceClassification {
  label: string
  category: IssuanceCategory
  /** The issuance's §4.4.6 closing group, when it has one. */
  closingGroup?: string
  /** Shares that are Exempted Securities (no adjustment). */
  exemptShares: number
  /** Shares that are Additional Shares of Common Stock (§4.4.1(d)). */
  additionalShares: number
  /** Consideration attributed to the Additional Shares. */
  additionalConsideration: number
  reason: string
}

export const IssuanceCategorySchema = z.enum(ISSUANCE_CATEGORIES)

/** Structural schema of Issuance (value rules stay in the functions). */
export const IssuanceSchema = z.object({
  label: z.string(),
  category: IssuanceCategorySchema,
  commonShares: z.number(),
  considerationDollars: z.number(),
  approvalConditionMet: z.boolean().optional(),
  closingGroup: z.string().optional(),
})

/** Structural schema of CharterExemptions. */
export const CharterExemptionsSchema = z.object({
  categories: z.array(IssuanceCategorySchema),
  capsRemaining: z.partialRecord(IssuanceCategorySchema, z.number()).optional(),
})

function validateIssuanceValues(i: Issuance): void {
  if (!(i.commonShares > 0)) throw new RangeError(`${i.label}: commonShares must be > 0`)
  if (!(i.considerationDollars >= 0)) throw new RangeError(`${i.label}: considerationDollars must be >= 0`)
}

function validateExemptions(e: CharterExemptions): void {
  for (const c of e.categories) {
    if (c === 'financing' || c === 'other') throw new RangeError(`'${c}' is not an Exempted Securities clause`)
  }
  for (const [c, cap] of Object.entries(e.capsRemaining ?? {})) {
    if (!CAPPABLE.has(c as IssuanceCategory)) throw new RangeError(`the model charter offers no aggregate cap for '${c}'`)
    if (!(cap !== undefined && cap >= 0)) throw new RangeError(`capsRemaining.${c} must be >= 0`)
  }
}

/** Registered-style argument spec for classifyIssuances. */
export const classifyIssuancesEntry = entrySpec('classifyIssuances', [
  { name: 'issuances', schema: z.array(IssuanceSchema) },
  { name: 'exemptions', schema: CharterExemptionsSchema, optional: true },
])

/**
 * Split each issuance into Exempted Securities and Additional Shares of Common Stock per the
 * charter's §4.4.1(d) list. An issuance is exempt when its category is on the charter's list
 * and, for an approval-conditioned clause, approvalConditionMet is not false. Under a capped
 * clause the cap's remaining headroom is consumed in input order; the excess is Additional
 * Shares and takes a pro-rata share of the issuance's consideration (an assumption: §4.4.5(a)(iii)
 * leaves a mixed issuance's allocation to the board's good-faith determination).
 */
export function classifyIssuances(
  issuances: readonly Issuance[],
  exemptions: CharterExemptions = { categories: NVCA_CORE_EXEMPTIONS },
): IssuanceClassification[] {
  classifyIssuancesEntry.validate(issuances, exemptions)
  validateExemptions(exemptions)
  const listed = new Set(exemptions.categories)
  const headroom = new Map<IssuanceCategory, number>(
    Object.entries(exemptions.capsRemaining ?? {}) as [IssuanceCategory, number][],
  )
  return issuances.map((i) => {
    validateIssuanceValues(i)
    const base = {
      label: i.label,
      category: i.category,
      ...(i.closingGroup === undefined ? {} : { closingGroup: i.closingGroup }),
    }
    const dilutive = (reason: string): IssuanceClassification => ({
      ...base,
      exemptShares: 0,
      additionalShares: i.commonShares,
      additionalConsideration: i.considerationDollars,
      reason,
    })
    if (!listed.has(i.category)) {
      return dilutive(
        i.category === 'financing' || i.category === 'other'
          ? `not an Exempted Securities clause (§4.4.1(d)): Additional Shares of Common Stock`
          : `the charter's Exempted Securities list omits '${i.category}': Additional Shares of Common Stock`,
      )
    }
    if (APPROVAL_CONDITIONED.has(i.category) && i.approvalConditionMet === false) {
      return dilutive(`'${i.category}' is exempt only when its approval condition is met (§4.4.1(d)); it was not`)
    }
    const cap = headroom.get(i.category)
    if (cap !== undefined && i.commonShares > cap) {
      const excess = i.commonShares - cap
      headroom.set(i.category, 0)
      return {
        ...base,
        exemptShares: cap,
        additionalShares: excess,
        additionalConsideration: (i.considerationDollars * excess) / i.commonShares,
        reason:
          `'${i.category}' cap headroom ${cap.toLocaleString('en-US')} shares: the excess ${excess.toLocaleString('en-US')} ` +
          `are Additional Shares of Common Stock, with a pro-rata share of the consideration`,
      }
    }
    if (cap !== undefined) headroom.set(i.category, cap - i.commonShares)
    return {
      ...base,
      exemptShares: i.commonShares,
      additionalShares: 0,
      additionalConsideration: 0,
      reason:
        `Exempted Securities under '${i.category}' (§4.4.1(d))` +
        (APPROVAL_CONDITIONED.has(i.category) && i.approvalConditionMet === undefined
          ? '; the clause\'s approval condition is assumed met'
          : ''),
    }
  })
}

/**
 * Deemed issuance on issuing Options or Convertible Securities (§4.4.3(a), consideration per
 * §4.4.5(b)): the maximum common issuable on exercise or conversion (without regard to later
 * adjustment provisions) is deemed issued, for consideration equal to the amount received for
 * the instrument plus the minimum additional amount payable on exercise or conversion. Where
 * that number cannot be calculated at issuance, including an instrument with "alternative
 * conversion terms, such as a cap on the valuation of the Corporation" (a capped SAFE or note),
 * §4.4.3(e) defers the adjustment until the number is first calculable: the result is
 * { issuance: null, deferred: true }.
 */
export function deemedIssuance(terms: {
  label: string
  category: IssuanceCategory
  /** Total received for issuing the Options or Convertible Securities. */
  considerationReceived: number
  /** Minimum aggregate additional consideration payable on exercise or conversion. */
  minimumAdditionalConsideration: number
  /** Maximum common issuable; null when not calculable at issuance (§4.4.3(e)). */
  maximumCommonIssuable: number | null
  approvalConditionMet?: boolean
  closingGroup?: string
}): { issuance: Issuance | null; deferred: boolean; note: string } {
  if (!(terms.considerationReceived >= 0) || !(terms.minimumAdditionalConsideration >= 0))
    throw new RangeError(`${terms.label}: consideration must be >= 0`)
  if (terms.maximumCommonIssuable === null) {
    return {
      issuance: null,
      deferred: true,
      note:
        `${terms.label}: the common issuable is not calculable at issuance, so any adjustment waits until it first is ` +
        `(§4.4.3(e)); model the conversion when its terms are fixed.`,
    }
  }
  if (!(terms.maximumCommonIssuable > 0)) throw new RangeError(`${terms.label}: maximumCommonIssuable must be > 0`)
  const issuance: Issuance = {
    label: terms.label,
    category: terms.category,
    commonShares: terms.maximumCommonIssuable,
    considerationDollars: terms.considerationReceived + terms.minimumAdditionalConsideration,
    ...(terms.approvalConditionMet === undefined ? {} : { approvalConditionMet: terms.approvalConditionMet }),
    ...(terms.closingGroup === undefined ? {} : { closingGroup: terms.closingGroup }),
  }
  return {
    issuance,
    deferred: false,
    note:
      `${terms.label}: ${terms.maximumCommonIssuable.toLocaleString('en-US')} common deemed issued for ` +
      `$${issuance.considerationDollars.toLocaleString('en-US')} (§4.4.3(a), §4.4.5(b)).`,
  }
}

export interface IssuanceAdjustmentOptions {
  /** A, the broad base immediately before the first issuance (required for 'broad-based';
   * see broadBase()). Later closing groups add each prior issuance's shares and this series'
   * own as-converted increase to it. */
  broadBaseShares?: number
  /** The charter's Exempted Securities definition (default NVCA_CORE_EXEMPTIONS). */
  exemptions?: CharterExemptions
  /** §4.4.2 waiver: written notice from the requisite holders that no adjustment be made.
   * true waives every issuance. A list names issuance labels (that issuance alone is dropped
   * from its group's adjustment) or closing groups (the whole group). */
  waived?: boolean | readonly string[]
  /** Full ratchet only: the aggregate consideration deemed received for an issue without
   * consideration (§4.4.4 full-ratchet alternative, "[$.001]" in the model). Default 0.001. */
  ratchetDeemedConsideration?: number
}

export const IssuanceAdjustmentOptionsSchema = z.object({
  broadBaseShares: z.number().optional(),
  exemptions: CharterExemptionsSchema.optional(),
  waived: z.union([z.boolean(), z.array(z.string())]).optional(),
  ratchetDeemedConsideration: z.number().optional(),
})

export const adjustForIssuancesEntry = entrySpec('adjustForIssuances', [
  { name: 'series', schema: AdjustableSeriesSchema },
  { name: 'issuances', schema: z.array(IssuanceSchema) },
  { name: 'basis', schema: AdjustmentBasisSchema },
  { name: 'options', schema: IssuanceAdjustmentOptionsSchema, optional: true },
])

export interface AdjustmentStep {
  /** The closing group (or the lone issuance's label). */
  group: string
  issuanceLabels: string[]
  /** A for this step (null for full ratchet). */
  baseShares: number | null
  /** C: Additional Shares in this step that are priced below the conversion price. */
  additionalShares: number
  /** The consideration for those shares. */
  considerationDollars: number
  conversionPriceBefore: number
  conversionPriceAfter: number
  /** Dilutive issuances in this step that the requisite holders waived (§4.4.2). */
  waivedIssuanceLabels: string[]
  status: 'adjusted' | 'not-dilutive' | 'waived' | 'exempt'
}

export interface IssuancesAdjustmentResult {
  seriesName: string
  basis: AdjustmentBasis
  conversionPriceBefore: number
  conversionPriceAfter: number
  conversionRatioAfter: number
  asConvertedBefore: number
  asConvertedAfter: number
  additionalCommonShares: number
  adjusted: boolean
  classifications: IssuanceClassification[]
  steps: AdjustmentStep[]
  /** A after every issuance, for chaining a later call (null unless broad-based). */
  broadBaseAfter: number | null
  needsReview: true
  notes: string[]
}

/**
 * One series through any number of issuances, with the charter's carve-outs and waiver:
 *
 * 1. classifyIssuances splits each issuance into Exempted Securities and Additional Shares of
 *    Common Stock (§4.4.1(d)). Exempted Securities never adjust the conversion price.
 * 2. Issuances sharing a closingGroup are one adjustment (§4.4.6 "Multiple Closing Dates":
 *    readjusted "to give effect to all such issuances as if they occurred on the date of the
 *    first such issuance ... without giving effect to any additional adjustments"). The
 *    weighted average takes C and B over the group's dilutive tranches together; the full
 *    ratchet drops to the lowest tranche price. Groups adjust in order of first appearance.
 * 3. Only Additional Shares issued "without consideration or for a consideration per share
 *    less than the Conversion Price ... in effect immediately prior" adjust (§4.4.4); tranches
 *    at or above it pass through. An issue without consideration has B = 0 under the weighted
 *    average and, under the full ratchet, the deemed $0.001 aggregate.
 * 4. §4.4.2: a waived issuance drops out of its group's adjustment; a waived group makes none.
 * 5. Between groups, A grows by every share issued in the earlier group, exempt or not (A is
 *    the common "outstanding immediately prior", options and convertibles included), except
 *    shares issued on exercise or conversion ('option-exercise-or-conversion'): A already
 *    counts them as-exercised or as-converted, so only their form changes. It also grows by
 *    this series' own as-converted increase. Other series' increases are the caller's to add
 *    (a single-series call cannot see them); a single-group call is unaffected.
 *
 * Splits and stock dividends on the Common are adjusted by §4.5 and §4.6, not by this
 * formula: apply splitAdjustedConversionPrice or stockDividendAdjustedConversionPrice, and
 * leave 'common-split-or-dividend' issuances out of the list.
 *
 * Prices round to 4 decimals ("the nearest [one-hundredth of a cent]", §4.4.4).
 */
export function adjustForIssuances(
  series: AdjustableSeries,
  issuances: readonly Issuance[],
  basis: AdjustmentBasis,
  options: IssuanceAdjustmentOptions = {},
): IssuancesAdjustmentResult {
  adjustForIssuancesEntry.validate(series, issuances, basis, options)
  if (!(series.preferredShares > 0)) throw new RangeError(`${series.name}: preferredShares must be > 0`)
  if (!(series.originalIssuePrice > 0) || !(series.conversionPriceBefore > 0))
    throw new RangeError(`${series.name}: prices must be > 0`)
  if (issuances.length === 0) throw new RangeError('at least one issuance required')
  if (basis === 'broad-based' && !(options.broadBaseShares !== undefined && options.broadBaseShares > 0))
    throw new RangeError('broad-based adjustment requires broadBaseShares > 0 (see broadBase())')
  const ratchetZero = options.ratchetDeemedConsideration ?? 0.001
  if (!(ratchetZero > 0)) throw new RangeError('ratchetDeemedConsideration must be > 0')
  if (issuances.some((i) => i.category === 'common-split-or-dividend'))
    throw new RangeError(
      'a split or stock dividend on the Common adjusts by §4.5/§4.6: use splitAdjustedConversionPrice or ' +
        'stockDividendAdjustedConversionPrice instead of listing it as an issuance',
    )
  const classifications = classifyIssuances(issuances, options.exemptions)

  type Tranche = { label: string; shares: number; consideration: number }
  const groups = new Map<string, { labels: string[]; baseIncrease: number; tranches: Tranche[] }>()
  const labels = new Set(issuances.map((i) => i.label))
  if (labels.size !== issuances.length) throw new RangeError('issuance labels must be unique')
  for (const i of issuances) {
    if (i.closingGroup !== undefined && labels.has(i.closingGroup) && issuances.some((j) => j.label === i.closingGroup && j.closingGroup === undefined))
      throw new RangeError(`closing group '${i.closingGroup}' collides with a standalone issuance label`)
  }
  for (const c of classifications) {
    const key = c.closingGroup ?? c.label
    const g = groups.get(key) ?? { labels: [], baseIncrease: 0, tranches: [] }
    g.labels.push(c.label)
    if (c.category !== 'option-exercise-or-conversion') g.baseIncrease += c.exemptShares + c.additionalShares
    if (c.additionalShares > 0)
      g.tranches.push({ label: c.label, shares: c.additionalShares, consideration: c.additionalConsideration })
    groups.set(key, g)
  }
  const waived = options.waived
  const waivedList: readonly string[] = Array.isArray(waived) ? waived : []
  const groupWaived = (key: string): boolean => waived === true || waivedList.includes(key)

  const cpStart = series.conversionPriceBefore
  const asConvertedStart = asConvertedShares(series.preferredShares, series.originalIssuePrice, cpStart)
  let cp = cpStart
  let a = options.broadBaseShares ?? 0
  const steps: AdjustmentStep[] = []
  for (const [key, g] of groups) {
    const ownBefore = asConvertedShares(series.preferredShares, series.originalIssuePrice, cp)
    const base = basis === 'broad-based' ? a : basis === 'narrow-based' ? ownBefore : null
    const belowPrice = g.tranches.filter((t) => t.consideration / t.shares < cp)
    const waivedTranches = groupWaived(key) ? belowPrice : belowPrice.filter((t) => waivedList.includes(t.label))
    const dilutive = belowPrice.filter((t) => !waivedTranches.includes(t))
    const shares = dilutive.reduce((s, t) => s + t.shares, 0)
    const consideration = dilutive.reduce((s, t) => s + t.consideration, 0)
    let cp2 = cp
    let status: AdjustmentStep['status']
    if (g.tranches.length === 0) status = 'exempt'
    else if (belowPrice.length === 0) status = 'not-dilutive'
    else if (dilutive.length === 0) status = 'waived'
    else {
      if (basis === 'full-ratchet') {
        const lowest = Math.min(...dilutive.map((t) => (t.consideration > 0 ? t.consideration : ratchetZero) / t.shares))
        cp2 = Math.min(cp, roundPricePositive(lowest))
      } else {
        cp2 = Math.min(cp, roundPricePositive((cp * ((base as number) + consideration / cp)) / ((base as number) + shares)))
      }
      status = cp2 < cp ? 'adjusted' : 'not-dilutive'
    }
    steps.push({
      group: key,
      issuanceLabels: g.labels,
      baseShares: base,
      additionalShares: shares,
      considerationDollars: consideration,
      conversionPriceBefore: cp,
      conversionPriceAfter: cp2,
      waivedIssuanceLabels: waivedTranches.map((t) => t.label),
      status,
    })
    const ownAfter = asConvertedShares(series.preferredShares, series.originalIssuePrice, cp2)
    a += g.baseIncrease + (ownAfter - ownBefore)
    cp = cp2
  }

  const asConvertedAfter = asConvertedShares(series.preferredShares, series.originalIssuePrice, cp)
  const notes = [
    ...classifications.map((c) => `${c.label}: ${c.reason}.`),
    ...steps
      .filter((s) => s.status !== 'waived' && s.waivedIssuanceLabels.length > 0)
      .map((s) => `${s.group}: ${s.waivedIssuanceLabels.join(', ')} waived by the requisite holders (§4.4.2).`),
    ...steps.map((s) =>
      s.status === 'adjusted'
        ? `${s.group}: ${basis} adjustment $${s.conversionPriceBefore} → $${s.conversionPriceAfter} on ` +
          `${s.additionalShares.toLocaleString('en-US')} Additional Shares for $${s.considerationDollars.toLocaleString('en-US')}.`
        : s.status === 'waived'
          ? `${s.group}: adjustment waived by the requisite holders (§4.4.2).`
          : s.status === 'exempt'
            ? `${s.group}: Exempted Securities only, no adjustment.`
            : `${s.group}: no adjustment, priced at or above the $${s.conversionPriceBefore} conversion price or rounding away at 4 decimals.`,
    ),
    'The charter text controls: its Exempted Securities list, approval conditions, caps, the multiple-closing window, and price precision. Needs review.',
  ]
  return {
    seriesName: series.name,
    basis,
    conversionPriceBefore: cpStart,
    conversionPriceAfter: cp,
    conversionRatioAfter: conversionRatio(series.originalIssuePrice, cp),
    asConvertedBefore: asConvertedStart,
    asConvertedAfter,
    additionalCommonShares: asConvertedAfter - asConvertedStart,
    adjusted: cp < cpStart,
    classifications,
    steps,
    broadBaseAfter: basis === 'broad-based' ? a : null,
    needsReview: true,
    notes,
  }
}

// ---------------------------------------------------------------------------
// A down round into an existing protected series
// ---------------------------------------------------------------------------

export interface ExistingSeriesDownRoundResult {
  /** The adjustment as it applies to the series' outstanding shares. */
  adjustment: IssuancesAdjustmentResult
  /** §4.4.3: the common deemed issued for the new preferred, at the conversion price in effect
   * immediately before the issue. */
  deemedCommonShares: number
  /** The whole series after the round: old plus new preferred, one conversion price. Pass it
   * to adjustForIssuances, with broadBaseAfter, for any later issuance. */
  seriesAfter: AdjustableSeries
  /** A after the round (null unless broad-based): the prior base plus the series' whole
   * as-converted increase, new shares included. */
  broadBaseAfter: number | null
  newPreferredShares: number
  newSharesAsConverted: number
  totalAsConvertedAfter: number
  /** New preferred × Original Issue Price: the 1x preference the new shares carry. */
  preferenceOnNewShares: number
  considerationDollars: number
  /** How far the new shares' preference exceeds what was paid for them. */
  preferenceInExcessOfConsideration: number
  needsReview: true
  notes: string[]
}

/**
 * New shares of an outstanding protected series sold below its Original Issue Price, read the
 * way the NVCA model charter's text runs:
 *
 * - Preferred is a Convertible Security (§4.4.1(b)), so issuing it is a deemed issue of the
 *   maximum common issuable on its conversion "without regard to any provision ... for a
 *   subsequent adjustment of such number" (§4.4.3(a)): new preferred × OIP ÷ the conversion
 *   price in effect immediately before. Its consideration per share is the price paid ÷ that
 *   number (§4.4.5(b)), which is below the conversion price exactly when the new preferred is
 *   priced below OIP.
 * - The series' conversion price then adjusts under §4.4.4 on the outstanding shares (A, or
 *   the narrow base, counts only what was outstanding immediately prior).
 * - The Original Issue Price and the Conversion Price are defined per series (§1, §4.1.1), so
 *   the new shares carry the series' OIP as their preference basis and convert at the adjusted
 *   price like every other share of the series. The preference on the new shares therefore
 *   exceeds what was paid for them; the result reports that excess.
 *
 * A charter or financing that prices the new money as a separate series (the usual practice)
 * is modelled with adjustForIssuances instead: that new series has its own OIP and conversion
 * price. Later issuances adjust seriesAfter (old and new shares together) from broadBaseAfter.
 */
export function downRoundIntoExistingSeries(
  series: AdjustableSeries,
  newPreferredShares: number,
  considerationDollars: number,
  basis: AdjustmentBasis,
  options: IssuanceAdjustmentOptions & { label?: string } = {},
): ExistingSeriesDownRoundResult {
  if (!(newPreferredShares > 0)) throw new RangeError('newPreferredShares must be > 0')
  if (!(considerationDollars >= 0)) throw new RangeError('considerationDollars must be >= 0')
  if (!(series.originalIssuePrice > 0) || !(series.conversionPriceBefore > 0))
    throw new RangeError(`${series.name}: prices must be > 0`)
  const deemedCommonShares = asConvertedShares(newPreferredShares, series.originalIssuePrice, series.conversionPriceBefore)
  if (!(deemedCommonShares > 0)) throw new RangeError('the new preferred converts into no whole common share')
  const label = options.label ?? `${series.name} additional shares`
  const deemed: Issuance = { label, category: 'financing', commonShares: deemedCommonShares, considerationDollars }
  const { label: _label, ...adjustmentOptions } = options
  void _label
  const adjustment = adjustForIssuances(series, [deemed], basis, adjustmentOptions)
  const cp2 = adjustment.conversionPriceAfter
  const seriesAfter: AdjustableSeries = {
    name: series.name,
    preferredShares: series.preferredShares + newPreferredShares,
    originalIssuePrice: series.originalIssuePrice,
    conversionPriceBefore: cp2,
  }
  const totalAsConvertedAfter = asConvertedShares(seriesAfter.preferredShares, series.originalIssuePrice, cp2)
  const preferenceOnNewShares = newPreferredShares * series.originalIssuePrice
  const excess = Math.max(0, preferenceOnNewShares - considerationDollars)
  return {
    adjustment,
    deemedCommonShares,
    seriesAfter,
    newPreferredShares,
    broadBaseAfter:
      basis === 'broad-based'
        ? (options.broadBaseShares as number) + (totalAsConvertedAfter - adjustment.asConvertedBefore)
        : null,
    newSharesAsConverted: asConvertedShares(newPreferredShares, series.originalIssuePrice, cp2),
    totalAsConvertedAfter,
    preferenceOnNewShares,
    considerationDollars,
    preferenceInExcessOfConsideration: excess,
    needsReview: true,
    notes: [
      `${label}: ${newPreferredShares.toLocaleString('en-US')} new ${series.name} preferred deemed to issue ` +
        `${deemedCommonShares.toLocaleString('en-US')} common at the $${series.conversionPriceBefore} conversion price (§4.4.3(a), §4.4.5(b)).`,
      `Every ${series.name} share, old and new, converts at $${cp2} and carries the $${series.originalIssuePrice} Original Issue Price.`,
      excess > 0
        ? `The new shares carry $${preferenceOnNewShares.toLocaleString('en-US')} of 1x preference for $${considerationDollars.toLocaleString('en-US')} paid. ` +
          'Down rounds are usually priced as a new series to avoid this; check the financing documents.'
        : 'The new shares are priced at or above the Original Issue Price.',
      ...adjustment.notes,
    ],
  }
}

// ---------------------------------------------------------------------------
// Stock splits and common stock dividends (NVCA COI §4.5, §4.6)
// ---------------------------------------------------------------------------

/**
 * §4.5: a subdivision of the outstanding Common proportionately decreases each series'
 * conversion price, and a combination proportionately increases it, "so that the number of
 * shares of Common Stock issuable on conversion ... shall be increased [decreased] in proportion"
 * to the change in Common outstanding: CP × before ÷ after (a 2-for-1 split halves it). The
 * charter prescribes no rounding for a proportionate adjustment, so the price is unrounded.
 */
export function splitAdjustedConversionPrice(
  conversionPrice: number,
  commonOutstandingBefore: number,
  commonOutstandingAfter: number,
): number {
  if (!(conversionPrice > 0)) throw new RangeError('conversionPrice must be > 0')
  if (!(commonOutstandingBefore > 0) || !(commonOutstandingAfter > 0))
    throw new RangeError('common outstanding before and after must be > 0')
  return (conversionPrice * commonOutstandingBefore) / commonOutstandingAfter
}

/**
 * §4.6: a dividend on the Common payable in additional Common multiplies each series'
 * conversion price by (Common issued and outstanding immediately prior) ÷ (that number plus
 * the shares issuable in payment of the dividend), unless the series simultaneously receives
 * the same dividend on an as-converted basis (§4.6(b)), in which case nothing adjusts.
 * Unrounded, as for §4.5.
 */
export function stockDividendAdjustedConversionPrice(
  conversionPrice: number,
  commonOutstandingBefore: number,
  dividendShares: number,
  options: { seriesReceivesDividend?: boolean } = {},
): number {
  if (!(conversionPrice > 0)) throw new RangeError('conversionPrice must be > 0')
  if (!(commonOutstandingBefore > 0)) throw new RangeError('commonOutstandingBefore must be > 0')
  if (!(dividendShares >= 0)) throw new RangeError('dividendShares must be >= 0')
  if (options.seriesReceivesDividend) return conversionPrice
  return (conversionPrice * commonOutstandingBefore) / (commonOutstandingBefore + dividendShares)
}

// ---------------------------------------------------------------------------
// Pay-to-play: the special mandatory conversion (NVCA COI §5A)
// ---------------------------------------------------------------------------

export interface PayToPlayHolding {
  holder: string
  seriesName: string
  preferredShares: number
  originalIssuePrice: number
  /** The series' conversion price in effect immediately prior to the Qualified Financing. */
  conversionPriceBefore: number
  /** Liquidation preference multiple (default 1). */
  preferenceMultiple?: number
  /** §5A.3 "Affiliate": holdings sharing a group are aggregated as one holder. Default: the
   * holder name. */
  affiliateGroup?: string
  /** Offered Securities this holding's holder bought in the Qualified Financing. */
  offeredSecuritiesPurchased: number
  /** Clause (b) of "Pro Rata Amount": the most Offered Securities this holder may buy after
   * board cutbacks applied pro rata. Omitted means no cutback. */
  maxPermitted?: number
}

export interface PayToPlayTerms {
  /** "Offered Securities": the equity set aside by the board for the preferred holders. */
  offeredSecurities: number
  /** §5A.1 alternatives: "[then each share]" converts, or "[then the Applicable Portion ...]". */
  conversion: 'all' | 'applicable-portion'
  /** convert-to-common is the model §5A; shadow-preferred is the alternative Fenwick and
   * Holloway describe (the preference survives, protective rights do not). */
  mechanism: PayToPlayMechanism
  /** "Qualified Financing" carve-out: the Requisite Holders elected the round is not one. */
  qualifiedFinancingWaived?: boolean
}

export const PayToPlayHoldingSchema = z.object({
  holder: z.string(),
  seriesName: z.string(),
  preferredShares: z.number(),
  originalIssuePrice: z.number(),
  conversionPriceBefore: z.number(),
  preferenceMultiple: z.number().optional(),
  affiliateGroup: z.string().optional(),
  offeredSecuritiesPurchased: z.number(),
  maxPermitted: z.number().optional(),
})

export const PayToPlayTermsSchema = z.object({
  offeredSecurities: z.number(),
  conversion: z.enum(['all', 'applicable-portion']),
  mechanism: z.enum(['convert-to-common', 'shadow-preferred']),
  qualifiedFinancingWaived: z.boolean().optional(),
})

export const applyPayToPlayEntry = entrySpec('applyPayToPlay', [
  { name: 'holdings', schema: z.array(PayToPlayHoldingSchema) },
  { name: 'terms', schema: PayToPlayTermsSchema },
])

export interface PayToPlayHoldingResult {
  holder: string
  seriesName: string
  affiliateGroup: string
  /** The aggregated holder's Pro Rata Amount and purchases (§5A.1 aggregates affiliates). */
  groupProRataAmount: number
  groupPurchased: number
  participated: boolean
  preferredConverted: number
  preferredRetained: number
  /** Common issued on conversion at the pre-financing conversion price (convert-to-common). */
  commonIssued: number
  /** Preferred moved into the shadow series (shadow-preferred). */
  shadowPreferred: number
  liquidationPreferenceBefore: number
  liquidationPreferenceAfter: number
}

export interface PayToPlaySeriesResult {
  seriesName: string
  preferredBefore: number
  /** Preferred still in the series, keeping its anti-dilution protection. */
  preferredRetained: number
  shadowPreferred: number
  commonIssued: number
  liquidationPreferenceBefore: number
  liquidationPreferenceAfter: number
}

export interface PayToPlayResult {
  holdings: PayToPlayHoldingResult[]
  series: PayToPlaySeriesResult[]
  preferenceRemoved: number
  needsReview: true
  notes: string[]
}

/**
 * The model charter's special mandatory conversion (§5A). A holder that does not buy its Pro
 * Rata Amount of a Qualified Financing has "[each share] [the Applicable Portion of the shares]"
 * of its preferred converted into Common "at the applicable Conversion Price in effect
 * immediately prior to the consummation of such Qualified Financing", concurrently with it:
 *
 * - Pro Rata Amount = the lesser of (a) Offered Securities × the holder's preferred ÷ all
 *   outstanding preferred and (b) the most the holder may buy after pro-rata cutbacks. Holdings
 *   and purchases of Affiliates aggregate (§5A.1). The holdings passed must be ALL outstanding
 *   preferred: the denominator is their sum.
 * - Applicable Portion = the holder's preferred × (Pro Rata Amount − Offered Securities bought)
 *   ÷ Pro Rata Amount, applied here to each holding of the aggregated holder and floored to
 *   whole shares (the charter is silent on fractions).
 * - Converted shares become common at the pre-financing price, so they never receive that
 *   round's anti-dilution adjustment, and their liquidation preference ends. Retained preferred
 *   keeps both; run adjustForIssuances on the retained counts.
 * - shadow-preferred (Fenwick; Holloway): the converted shares move to a shadow series that
 *   keeps the preference and loses anti-dilution and other protective rights; no common issues.
 *
 * Liquidation preference here is shares × OIP × multiple, before dividends.
 */
export function applyPayToPlay(holdings: readonly PayToPlayHolding[], terms: PayToPlayTerms): PayToPlayResult {
  applyPayToPlayEntry.validate(holdings, terms)
  if (holdings.length === 0) throw new RangeError('at least one holding required')
  if (!(terms.offeredSecurities >= 0)) throw new RangeError('offeredSecurities must be >= 0')
  for (const h of holdings) {
    if (!(h.preferredShares > 0)) throw new RangeError(`${h.holder}: preferredShares must be > 0`)
    if (!(h.originalIssuePrice > 0) || !(h.conversionPriceBefore > 0)) throw new RangeError(`${h.holder}: prices must be > 0`)
    if (!(h.offeredSecuritiesPurchased >= 0)) throw new RangeError(`${h.holder}: offeredSecuritiesPurchased must be >= 0`)
    if (h.maxPermitted !== undefined && !(h.maxPermitted >= 0)) throw new RangeError(`${h.holder}: maxPermitted must be >= 0`)
    if (h.preferenceMultiple !== undefined && !(h.preferenceMultiple >= 0))
      throw new RangeError(`${h.holder}: preferenceMultiple must be >= 0`)
  }
  const totalPreferred = holdings.reduce((s, h) => s + h.preferredShares, 0)
  const groupOf = (h: PayToPlayHolding) => h.affiliateGroup ?? h.holder
  const groups = new Map<string, { preferred: number; purchased: number; cap: number }>()
  for (const h of holdings) {
    const g = groups.get(groupOf(h)) ?? { preferred: 0, purchased: 0, cap: 0 }
    const uncapped = (terms.offeredSecurities * h.preferredShares) / totalPreferred
    g.preferred += h.preferredShares
    g.purchased += h.offeredSecuritiesPurchased
    g.cap += h.maxPermitted ?? uncapped
    groups.set(groupOf(h), g)
  }
  const proRataOf = (key: string): number => {
    const g = groups.get(key) as { preferred: number; purchased: number; cap: number }
    return Math.min((terms.offeredSecurities * g.preferred) / totalPreferred, g.cap)
  }

  const pairs = holdings.map((h): { h: PayToPlayHolding; r: PayToPlayHoldingResult } => {
    const key = groupOf(h)
    const g = groups.get(key) as { preferred: number; purchased: number; cap: number }
    const proRata = proRataOf(key)
    const shortfall = Math.max(0, proRata - g.purchased)
    const participated = terms.qualifiedFinancingWaived === true || proRata <= 0 || shortfall <= proRata * 1e-12
    let converted = 0
    if (!participated) {
      converted =
        terms.conversion === 'all' ? h.preferredShares : Math.min(h.preferredShares, floorShares((h.preferredShares * shortfall) / proRata))
    }
    const multiple = h.preferenceMultiple ?? 1
    const before = h.preferredShares * h.originalIssuePrice * multiple
    const shadow = terms.mechanism === 'shadow-preferred' ? converted : 0
    const commonIssued =
      terms.mechanism === 'convert-to-common' && converted > 0
        ? asConvertedShares(converted, h.originalIssuePrice, h.conversionPriceBefore)
        : 0
    const retained = h.preferredShares - converted
    const r: PayToPlayHoldingResult = {
      holder: h.holder,
      seriesName: h.seriesName,
      affiliateGroup: key,
      groupProRataAmount: proRata,
      groupPurchased: g.purchased,
      participated,
      preferredConverted: terms.mechanism === 'convert-to-common' ? converted : 0,
      preferredRetained: retained,
      commonIssued,
      shadowPreferred: shadow,
      liquidationPreferenceBefore: before,
      liquidationPreferenceAfter: (retained + shadow) * h.originalIssuePrice * multiple,
    }
    return { h, r }
  })
  const results = pairs.map((p) => p.r)

  const seriesMap = new Map<string, PayToPlaySeriesResult>()
  for (const { h, r } of pairs) {
    const s = seriesMap.get(h.seriesName) ?? {
      seriesName: h.seriesName,
      preferredBefore: 0,
      preferredRetained: 0,
      shadowPreferred: 0,
      commonIssued: 0,
      liquidationPreferenceBefore: 0,
      liquidationPreferenceAfter: 0,
    }
    s.preferredBefore += h.preferredShares
    s.preferredRetained += r.preferredRetained
    s.shadowPreferred += r.shadowPreferred
    s.commonIssued += r.commonIssued
    s.liquidationPreferenceBefore += r.liquidationPreferenceBefore
    s.liquidationPreferenceAfter += r.liquidationPreferenceAfter
    seriesMap.set(h.seriesName, s)
  }
  const series = [...seriesMap.values()]
  const preferenceRemoved = series.reduce((s, x) => s + x.liquidationPreferenceBefore - x.liquidationPreferenceAfter, 0)
  const notes = terms.qualifiedFinancingWaived
    ? ['The Requisite Holders elected that this round is not a Qualified Financing: no special mandatory conversion.']
    : [
        ...results
          .filter((r) => !r.participated)
          .map((r) =>
            terms.mechanism === 'convert-to-common'
              ? `${r.holder} (${r.seriesName}): bought ${r.groupPurchased.toLocaleString('en-US')} of a ` +
                `${r.groupProRataAmount.toLocaleString('en-US')} Pro Rata Amount; ${r.preferredConverted.toLocaleString('en-US')} ` +
                `preferred convert to ${r.commonIssued.toLocaleString('en-US')} common at the pre-financing conversion price.`
              : `${r.holder} (${r.seriesName}): ${r.shadowPreferred.toLocaleString('en-US')} preferred move to the shadow ` +
                'series, keeping the preference and losing anti-dilution protection.',
          ),
        'Converted shares take no anti-dilution adjustment from this round; adjust the retained preferred only.',
        'The charter controls the Pro Rata Amount basis, the notice period, affiliate attribution and the shadow-series terms. Needs review.',
      ]
  return { holdings: results, series, preferenceRemoved, needsReview: true, notes }
}

// ---------------------------------------------------------------------------
// Waterfall interface
// ---------------------------------------------------------------------------

/**
 * Hand an adjusted series to the waterfall module. waterfall.PreferredSeries.shares is
 * documented as "as-converted shares (1:1 conversion ratio assumed — stated, not hidden)";
 * after an anti-dilution adjustment the ratio is NOT 1:1, so the interface is: pass the
 * POST-adjustment as-converted share count (AdjustmentResult.asConvertedAfter) as `shares`
 * and the original dollars as `invested` — the waterfall's preference-vs-convert choice
 * then prices conversion on the protected share count. The waterfall module itself is
 * unchanged (its 1:1 assumption is satisfied by converting here).
 */
export function toWaterfallSeries(
  series: AdjustableSeries,
  adjustment: AdjustmentResult,
  options?: { preferenceMultiple?: number; participating?: boolean },
): PreferredSeries {
  if (adjustment.seriesName !== series.name) throw new RangeError('adjustment does not belong to this series')
  return {
    name: series.name,
    shares: adjustment.asConvertedAfter,
    invested: series.preferredShares * series.originalIssuePrice,
    ...(options?.preferenceMultiple === undefined ? {} : { preferenceMultiple: options.preferenceMultiple }),
    ...(options?.participating === undefined ? {} : { participating: options.participating }),
  }
}
