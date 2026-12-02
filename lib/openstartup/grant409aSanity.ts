// 409A grant sanity checks — the seventh module of the open-startup toolkit (founder
// direction 2026-10-01: "go further on the business modules").
//
// THIS IS A SANITY MODEL, NOT A VALUATION. It takes a real 409A fair market value as
// INPUT and never invents one — the same posture as equityComp ("takes the FMV as input,
// never invents one"). A credible valuation model needs appraisal methods, comparables,
// and judgment this repo cannot honestly package in a pure function, so this module is
// deliberately the smaller honest version: grant-timing and strike-floor checks against
// dated rule cards, plus comparisons that are clearly labeled illustrations. Every finding
// carries `needsReview: true` and the rule card it leans on.
//
// Pure, client-safe, deterministic; UTC ISO-date arithmetic only. Registered in
// open-modules/README.md; the vitest gate (lib/openstartup/__tests__/grant409aSanity.test.ts)
// asserts every ruleId in RULE_IDS_409A resolves to a committed card in open-law/US-FED/.
//
// Rule cards (all citing IRS final regulations under section 409A — source
// `irs-final-reg-409a-2007`, Treas. Reg. § 1.409A-1(b)(5)):
// - us-fed.409a-stock-right-exception: the stock-right exception requires, among other
//   conditions, "an exercise price at least equal to fair market value on the grant date".
// - us-fed.reasonable-method: FMV of non-public stock comes from reasonable application of
//   a reasonable valuation method; caveat: "A financing price for preferred stock does not
//   automatically equal common-stock fair market value."
// - us-fed.staleness: a previously calculated value can be unreasonable if it fails to
//   reflect later material information or "was calculated more than 12 months before the
//   use date"; caveat: twelve months is not guaranteed validity.
// - us-fed.independent-appraisal-presumption: a qualifying independent appraisal dated no
//   more than 12 months before the transaction is one rebuttable presumption of
//   reasonableness — with additional conditions this module does not verify.
// Extension (equity-mechanics pass 2026-10-01) — the three § 409A presumption METHODS as
// structured, cited data plus eligibility checks, the refresh-trigger checklist, and the
// penalty mechanics as a labeled arithmetic illustration:
// - us-fed.illiquid-startup-presumption (Treas. Reg. § 1.409A-1(b)(5)(iv)(B)(2)(iii), via
//   source irs-final-reg-409a-2007): the illiquid-startup route's actual regulatory
//   conditions — written good-faith report, qualified person (significant knowledge,
//   experience, education, or training), under 10 years of material trade or business, no
//   publicly traded class, no put/call/other purchase obligation (ROFR and lapse
//   restrictions excepted), and no reasonably anticipated change in control within 90 days
//   or public offering within 180 days.
// - us-fed.binding-formula-presumption (Treas. Reg. § 1.409A-1(b)(5)(iv)(B)(2)(ii)): the
//   formula/nonlapse-restriction route with its same-manner-for-all-transfers condition.
// - us-fed.409a-penalty-additions (IRC § 409A(a)(1)(B), source usc-26-409a): 20% additional
//   tax plus interest at the underpayment rate + 1 point — computed here ONLY from explicit
//   hypothetical inputs, labeled an illustration.
// Still NOT a valuation: anything resembling OPM/backsolve or any other appraisal method is
// deliberately OUT of this module — a valuation needs appraisal judgment a pure function
// cannot honestly package. producesValuation stays false everywhere.
// Convention source: YC Post-Money Safe User Guide §B.6 (Feb 2023, verified 2026-10-01):
// "when a company signs a term sheet for a priced round, most 409A valuation firms take
// the position that the then-current 409A price can no longer be used for option grants."
//
// Date conventions (explicit): "12 months" is computed as a UTC calendar-month addition
// (JavaScript month arithmetic; a Feb 29 anniversary rolls to Mar 1). The regulation's day
// counting is a legal question — the boundary cases are exactly why every finding is
// needs-review. Educational model, not legal or tax advice.
// ---------------------------------------------------------------------------

import { z } from 'zod'
import { roundPrice } from './rounding'
import { entrySpec } from './entryValidation'

/** The rule cards this module is allowed to cite. The vitest gate asserts every id
 * resolves to a committed card with the matching jurisdiction. */
export const RULE_IDS_409A = {
  strikeFloor: { ruleId: 'us-fed.409a-stock-right-exception', jurisdiction: 'US-FED' },
  reasonableMethod: { ruleId: 'us-fed.reasonable-method', jurisdiction: 'US-FED' },
  staleness: { ruleId: 'us-fed.staleness', jurisdiction: 'US-FED' },
  appraisalPresumption: { ruleId: 'us-fed.independent-appraisal-presumption', jurisdiction: 'US-FED' },
  illiquidStartup: { ruleId: 'us-fed.illiquid-startup-presumption', jurisdiction: 'US-FED' },
  bindingFormula: { ruleId: 'us-fed.binding-formula-presumption', jurisdiction: 'US-FED' },
  penaltyAdditions: { ruleId: 'us-fed.409a-penalty-additions', jurisdiction: 'US-FED' },
} as const

export type SanityLevel = 'pass' | 'flag' | 'fail'

export interface SanityFinding {
  check: string
  /** pass: the rule's stated condition is met. flag: a judgment call a human must make.
   * fail: the stated condition is tripped as computed. NONE of the three is legal advice
   * or a valuation — hence needsReview on every level. */
  level: SanityLevel
  ruleId: string
  jurisdiction: 'US-FED'
  needsReview: true
  note: string
}

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/

function parseIso(date: string, what: string): Date {
  if (!ISO_DATE_RE.test(date)) throw new RangeError(`${what}: expected YYYY-MM-DD, got ${JSON.stringify(date)}`)
  const d = new Date(`${date}T00:00:00Z`)
  if (Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== date) {
    throw new RangeError(`${what}: invalid calendar date ${date}`)
  }
  return d
}

/** UTC calendar-month addition (documented convention: Feb 29 + 12 months → Mar 1). */
export function addUtcMonths(iso: string, months: number): string {
  const d = parseIso(iso, 'date')
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + months, d.getUTCDate())).toISOString().slice(0, 10)
}

// ---------------------------------------------------------------------------
// Checks
// ---------------------------------------------------------------------------

/**
 * Strike-price floor: the stock-right exception requires an exercise price at least equal
 * to the grant-date FMV — rule `us-fed.409a-stock-right-exception`. Both prices are
 * inputs; the FMV must come from a real 409A valuation. Even a pass is needs-review: the
 * exception has additional conditions (service-recipient stock, no deferral feature) this
 * module does not verify — the card's own caveat.
 */
export function strikeFloorCheck(strikePerShare: number, fmvPerShare: number): SanityFinding {
  if (!(strikePerShare >= 0)) throw new RangeError('strikePerShare must be >= 0')
  if (!(fmvPerShare > 0)) throw new RangeError('fmvPerShare must be > 0 (a real 409A FMV, supplied — never computed here)')
  const ok = strikePerShare >= fmvPerShare
  return {
    check: 'strike-floor',
    level: ok ? 'pass' : 'fail',
    ...RULE_IDS_409A.strikeFloor,
    needsReview: true,
    note: ok
      ? `Strike $${strikePerShare} >= grant-date FMV $${fmvPerShare}. The exception has additional conditions (service-recipient stock, no deferral feature) not verified here.`
      : `Strike $${strikePerShare} is BELOW the grant-date FMV $${fmvPerShare} — the stock-right exception's exercise-price condition is not met as computed. Counsel must review before any grant.`,
  }
}

export interface FmvAgeOptions {
  /** A priced-round term sheet signed after the FMV date: most 409A firms treat it as a
   * material event ending the old price's use for grants — YC User Guide §B.6. */
  termSheetSignedSinceFmv?: boolean | undefined
  /** Any other material change since the FMV date (new financing, major contract, ...).
   * 'unknown' is the honest default: whether information is material is a judgment. */
  materialChangeSinceFmv?: boolean | 'unknown' | undefined
}

/**
 * FMV staleness at the grant date — rule `us-fed.staleness`: a value "calculated more
 * than 12 months before the use date" can be unreasonable, and so can one that fails to
 * reflect later material information. Twelve months is a ceiling, never a guarantee (the
 * card's caveat), so even an in-window pass is needs-review.
 */
export function fmvAgeCheck(fmvAsOf: string, grantOn: string, options?: FmvAgeOptions): SanityFinding & { staleAfter: string } {
  const fmv = parseIso(fmvAsOf, 'fmvAsOf')
  const grant = parseIso(grantOn, 'grantOn')
  if (grant.getTime() < fmv.getTime()) throw new RangeError('grantOn must be on or after fmvAsOf')
  const staleAfter = addUtcMonths(fmvAsOf, 12)
  const stale = grantOn > staleAfter
  const materialChange = options?.materialChangeSinceFmv ?? 'unknown'
  const termSheet = options?.termSheetSignedSinceFmv ?? false

  let level: SanityLevel
  let note: string
  if (stale) {
    level = 'fail'
    note = `FMV of ${fmvAsOf} is more than 12 months old at the ${grantOn} grant (stale after ${staleAfter}) — the staleness condition is tripped as computed. A fresh determination is needed.`
  } else if (termSheet) {
    level = 'flag'
    note = `FMV is inside the 12-month window, but a priced-round term sheet was signed after ${fmvAsOf}: most 409A valuation firms treat that as a material event ending the old price's use for grants (YC Post-Money Safe User Guide §B.6). Get a fresh determination before granting.`
  } else if (materialChange === true) {
    level = 'flag'
    note = `FMV is inside the 12-month window, but a material change since ${fmvAsOf} was reported: a value that fails to reflect later material information can be unreasonable. Whether the change is reflected is a judgment for counsel and the valuation firm.`
  } else if (materialChange === 'unknown') {
    level = 'flag'
    note = `FMV is inside the 12-month window (stale after ${staleAfter}), but whether material information has arisen since ${fmvAsOf} is unknown — twelve months is not guaranteed validity (rule caveat). Confirm before granting.`
  } else {
    level = 'pass'
    note = `FMV of ${fmvAsOf} is inside the 12-month window at the ${grantOn} grant (stale after ${staleAfter}) and no material change was reported. Twelve months is a ceiling, not a guarantee — the valuation firm confirms continued reliance.`
  }
  return { check: 'fmv-age', level, ...RULE_IDS_409A.staleness, needsReview: true, note, staleAfter }
}

/**
 * Independent-appraisal presumption window — rule `us-fed.independent-appraisal-presumption`:
 * a qualifying appraisal dated no more than 12 months before the grant is ONE rebuttable
 * presumption of reasonableness. This check only tests the window; qualification (the
 * appraiser, the report, the illiquid-startup route's extra conditions) is not verified
 * here — the card's caveat.
 */
export function appraisalPresumptionCheck(appraisalOn: string, grantOn: string): SanityFinding & { windowEnds: string } {
  const appraisal = parseIso(appraisalOn, 'appraisalOn')
  const grant = parseIso(grantOn, 'grantOn')
  if (grant.getTime() < appraisal.getTime()) throw new RangeError('grantOn must be on or after appraisalOn')
  const windowEnds = addUtcMonths(appraisalOn, 12)
  const inWindow = grantOn <= windowEnds
  return {
    check: 'appraisal-presumption-window',
    level: inWindow ? 'pass' : 'fail',
    ...RULE_IDS_409A.appraisalPresumption,
    needsReview: true,
    windowEnds,
    note: inWindow
      ? `Appraisal of ${appraisalOn} is within 12 months of the ${grantOn} grant — the presumption MAY be available. It is rebuttable and has qualification conditions (appraiser, written report, illiquid-startup route limits) not verified here.`
      : `Appraisal of ${appraisalOn} is more than 12 months before the ${grantOn} grant (window ended ${windowEnds}) — the presumption is not available on timing as computed.`,
  }
}

export interface RatioIllustration {
  check: 'preferred-common-ratio'
  kind: 'illustration'
  /** preferred round price / common FMV, rounded to 4 decimals. */
  ratio: number
  level: SanityLevel
  ruleId: string
  jurisdiction: 'US-FED'
  /** This number is NEVER a valuation of anything. */
  producesValuation: false
  needsReview: true
  note: string
}

/**
 * ILLUSTRATION ONLY: how the preferred round price compares to the common 409A FMV.
 * Rule `us-fed.reasonable-method`'s caveat is the whole point: "A financing price for
 * preferred stock does not automatically equal common-stock fair market value" — common
 * pricing below preferred is normal (preferences, participation, control). The ratio is a
 * conversation number for the valuation firm, not a backsolve and not a valuation.
 * Flagged when common FMV is at or above the preferred price — unusual enough to confirm.
 */
export function preferredCommonRatioIllustration(preferredRoundPps: number, fmvPerShare: number): RatioIllustration {
  if (!(preferredRoundPps > 0) || !(fmvPerShare > 0)) throw new RangeError('preferredRoundPps and fmvPerShare must be > 0')
  const ratio = roundPrice(preferredRoundPps / fmvPerShare)
  const unusual = ratio <= 1
  return {
    check: 'preferred-common-ratio',
    kind: 'illustration',
    ratio,
    level: unusual ? 'flag' : 'pass',
    ...RULE_IDS_409A.reasonableMethod,
    producesValuation: false,
    needsReview: true,
    note: unusual
      ? `Common FMV $${fmvPerShare} is at or above the preferred round price $${preferredRoundPps} (ratio ${ratio}) — unusual; confirm the valuation reflects current material information. Illustration only, never a valuation.`
      : `Preferred round price $${preferredRoundPps} is ${ratio}× the common FMV $${fmvPerShare}. A preferred/common gap is normal (preferences, participation, control) — rule caveat: the financing price does not automatically equal common FMV. Illustration only, never a valuation.`,
  }
}

// ---------------------------------------------------------------------------
// The aggregate report
// ---------------------------------------------------------------------------

export interface GrantSanityInputs {
  strikePerShare: number
  /** The company's real 409A FMV per share — SUPPLIED, never computed here. */
  fmvPerShare: number
  /** The FMV's valuation ("as of") date, ISO YYYY-MM-DD. */
  fmvAsOf: string
  /** The intended grant date, ISO YYYY-MM-DD. */
  grantOn: string
  /** Date of the qualifying independent appraisal, if one exists (often = fmvAsOf). */
  independentAppraisalOn?: string
  termSheetSignedSinceFmv?: boolean
  materialChangeSinceFmv?: boolean | 'unknown'
  /** Latest preferred round price per share, for the labeled illustration only. */
  preferredRoundPps?: number
}

/** Structural schema of GrantSanityInputs — the registry entry contract (field names and
 * types; the check logic stays in the findings). */
export const GrantSanityInputsSchema = z.object({
  strikePerShare: z.number(),
  fmvPerShare: z.number(),
  fmvAsOf: z.string(),
  grantOn: z.string(),
  independentAppraisalOn: z.string().optional(),
  termSheetSignedSinceFmv: z.boolean().optional(),
  materialChangeSinceFmv: z.union([z.boolean(), z.literal('unknown')]).optional(),
  preferredRoundPps: z.number().optional(),
})

/** Registered entrypoint arguments (open-modules/registry.json). */
export const grantSanityReportEntry = entrySpec('grantSanityReport', [
  { name: 'inputs', schema: GrantSanityInputsSchema },
])

export interface GrantSanityReport {
  findings: (SanityFinding | RatioIllustration)[]
  /** The most severe level across findings (fail > flag > pass). */
  worstLevel: SanityLevel
  /** Constant, by construction: this module never values a company. */
  producesValuation: false
  needsReview: true
  disclaimer: string
}

const LEVEL_RANK: Record<SanityLevel, number> = { pass: 0, flag: 1, fail: 2 }

/**
 * Run every applicable check for one intended grant. Output is decision support for a
 * conversation with counsel and the valuation firm — it never authorizes a grant, never
 * computes an FMV, and keeps `needsReview: true` on every finding (the open-modules
 * README contract).
 */
export function grantSanityReport(inputs: GrantSanityInputs): GrantSanityReport {
  grantSanityReportEntry.validate(inputs)
  const findings: (SanityFinding | RatioIllustration)[] = [
    strikeFloorCheck(inputs.strikePerShare, inputs.fmvPerShare),
    fmvAgeCheck(inputs.fmvAsOf, inputs.grantOn, {
      termSheetSignedSinceFmv: inputs.termSheetSignedSinceFmv,
      materialChangeSinceFmv: inputs.materialChangeSinceFmv,
    }),
  ]
  if (inputs.independentAppraisalOn !== undefined) {
    findings.push(appraisalPresumptionCheck(inputs.independentAppraisalOn, inputs.grantOn))
  }
  if (inputs.preferredRoundPps !== undefined) {
    findings.push(preferredCommonRatioIllustration(inputs.preferredRoundPps, inputs.fmvPerShare))
  }
  const worstLevel = findings.reduce<SanityLevel>(
    (worst, f) => (LEVEL_RANK[f.level] > LEVEL_RANK[worst] ? f.level : worst),
    'pass',
  )
  return {
    findings,
    worstLevel,
    producesValuation: false,
    needsReview: true,
    disclaimer:
      'Sanity checks against dated law rules — not a valuation, not legal or tax advice, and never an authorization to grant. The 409A FMV is an input this module cannot produce.',
  }
}

// ---------------------------------------------------------------------------
// The three § 409A presumption methods — structured, cited data
// ---------------------------------------------------------------------------

function round2(x: number): number {
  return Math.round(x * 100) / 100
}

export type PresumptionMethodId = 'independent-appraisal' | 'binding-formula' | 'illiquid-startup'

export interface PresumptionMethod {
  method: PresumptionMethodId
  ruleId: string
  jurisdiction: 'US-FED'
  summary: string
  /** The method's conditions as the rule card states them — data, not verification. */
  conditions: readonly string[]
  needsReview: true
}

/** The three rebuttable valuation presumptions of Treas. Reg. § 1.409A-1(b)(5)(iv)(B)(2),
 * each citing its dated rule card. All three are presumptions of REASONABLENESS — the
 * Commissioner may rebut on a showing that the method or its application was grossly
 * unreasonable ((iv)(B)(1), on the cards' caveats). None of them is a valuation method this
 * module performs. */
export const PRESUMPTION_METHODS: readonly PresumptionMethod[] = [
  {
    method: 'independent-appraisal',
    ...RULE_IDS_409A.appraisalPresumption,
    summary:
      'An independent appraisal meeting the section 401(a)(28)(C) requirements, dated no more than 12 months before the transaction.',
    conditions: [
      'Appraisal satisfies the independent-appraisal requirements (section 401(a)(28)(C) and regulations).',
      'Appraisal date is no more than 12 months before the relevant transaction (the grant).',
    ],
    needsReview: true,
  },
  {
    method: 'binding-formula',
    ...RULE_IDS_409A.bindingFormula,
    summary:
      'A formula that would be fair market value under § 1.83-5 if used as part of a nonlapse restriction, applied consistently.',
    conditions: [
      'The formula, used as part of a nonlapse restriction, would be fair market value under Treas. Reg. § 1.83-5.',
      'The stock is valued in the same manner for any transfer to the issuer or to a more-than-10% voting-power holder (arm’s-length sale of substantially all stock excepted).',
    ],
    needsReview: true,
  },
  {
    method: 'illiquid-startup',
    ...RULE_IDS_409A.illiquidStartup,
    summary:
      'A good-faith written-report valuation of illiquid start-up stock by a qualified person, with the route’s eligibility conditions met.',
    conditions: [
      'Valuation made reasonably and in good faith, evidenced by a written report that takes into account the regulation’s valuation factors.',
      'Performed by a person reasonably determined to be qualified based on significant knowledge, experience, education, or training.',
      'No material trade or business conducted (including by predecessors) for 10 years or more.',
      'No class of equity securities traded on an established securities market.',
      'Stock not subject to a put, call, or other right or obligation to purchase (a right of first refusal or a lapse restriction is excepted).',
      'No reasonably anticipated change in control event within 90 days or public offering within 180 days.',
    ],
    needsReview: true,
  },
] as const

// ---------------------------------------------------------------------------
// Method eligibility over explicit inputs
// ---------------------------------------------------------------------------

export interface MethodEligibilityInputs {
  /** The intended grant date, ISO YYYY-MM-DD. */
  grantOn: string
  /** Date of the independent appraisal, if that route is on the table. */
  independentAppraisalOn?: string
  /** Formula-route input, if that route is on the table. */
  bindingFormula?: {
    /** Is the stock valued the same way for every covered transfer? 'unknown' flags. */
    valuedSameMannerForAllTransfers: boolean | 'unknown'
  }
  /** Illiquid-startup-route inputs, if that route is on the table. Every field is an
   * explicit assertion by the caller — nothing is inferred. */
  illiquidStartup?: {
    /** Date the corporation (with predecessors) first conducted a material trade or
     * business — the 10-year clock's start. */
    businessConductedSince: string
    hasPubliclyTradedEquity: boolean
    /** A put, call, or other purchase right/obligation on the stock, OTHER than a right of
     * first refusal or a lapse restriction. */
    stockSubjectToPutCallOrObligation: boolean | 'unknown'
    valuationEvidencedByWrittenReport: boolean
    /** "Significant knowledge, experience, education, or training" — a judgment. */
    valuerQualified: boolean | 'unknown'
    anticipatesChangeInControlWithin90Days: boolean | 'unknown'
    anticipatesPublicOfferingWithin180Days: boolean | 'unknown'
  }
}

export interface MethodEligibility {
  method: PresumptionMethodId
  /** fail > flag > pass across the method's findings. */
  level: SanityLevel
  findings: SanityFinding[]
  needsReview: true
}

function finding(
  check: string,
  level: SanityLevel,
  ref: { ruleId: string; jurisdiction: 'US-FED' },
  note: string,
): SanityFinding {
  return { check, level, ...ref, needsReview: true, note }
}

function worstOf(findings: readonly { level: SanityLevel }[]): SanityLevel {
  return findings.reduce<SanityLevel>((w, f) => (LEVEL_RANK[f.level] > LEVEL_RANK[w] ? f.level : w), 'pass')
}

function triState(
  check: string,
  value: boolean | 'unknown',
  failWhen: boolean,
  ref: { ruleId: string; jurisdiction: 'US-FED' },
  notes: { fail: string; unknown: string; pass: string },
): SanityFinding {
  if (value === 'unknown') return finding(check, 'flag', ref, notes.unknown)
  return value === failWhen ? finding(check, 'fail', ref, notes.fail) : finding(check, 'pass', ref, notes.pass)
}

/**
 * Eligibility of each presumption method the caller supplied inputs for, checked ONLY as
 * far as explicit inputs reach: date windows are computed (the module's documented UTC
 * month convention), boolean conditions are relayed, and every judgment ('unknown', every
 * "qualified"/"material" call) flags. The output ranks conditions, never establishes a
 * presumption — the cards are all rebuttable, and qualification is counsel's question.
 * Methods without inputs are omitted (not silently passed).
 */
export function checkMethodEligibility(inputs: MethodEligibilityInputs): {
  methods: MethodEligibility[]
  needsReview: true
  producesValuation: false
} {
  parseIso(inputs.grantOn, 'grantOn')
  const methods: MethodEligibility[] = []

  if (inputs.independentAppraisalOn !== undefined) {
    const window = appraisalPresumptionCheck(inputs.independentAppraisalOn, inputs.grantOn)
    const findings = [window as SanityFinding]
    methods.push({ method: 'independent-appraisal', level: worstOf(findings), findings, needsReview: true })
  }

  if (inputs.bindingFormula !== undefined) {
    const ref = RULE_IDS_409A.bindingFormula
    const findings = [
      triState('formula-consistency', inputs.bindingFormula.valuedSameMannerForAllTransfers, false, ref, {
        fail: 'The stock is NOT valued the same way for every covered transfer — the consistency condition is not met as reported.',
        unknown: 'Whether the stock is valued the same way for every covered transfer is unknown — confirm with counsel.',
        pass: 'Consistent valuation across covered transfers reported. Whether the formula meets the § 1.83-5 nonlapse-restriction standard is a legal question not verified here.',
      }),
      finding('formula-83-5-standard', 'flag', ref,
        'Whether the formula would be fair market value under Treas. Reg. § 1.83-5 as part of a nonlapse restriction is a legal determination for counsel — always flagged.'),
    ]
    methods.push({ method: 'binding-formula', level: worstOf(findings), findings, needsReview: true })
  }

  const il = inputs.illiquidStartup
  if (il !== undefined) {
    const ref = RULE_IDS_409A.illiquidStartup
    const since = parseIso(il.businessConductedSince, 'businessConductedSince')
    const grant = parseIso(inputs.grantOn, 'grantOn')
    if (grant.getTime() < since.getTime()) throw new RangeError('grantOn must be on or after businessConductedSince')
    // "10 years or more" computed with the module's documented month-addition convention.
    const tenYearsEnd = addUtcMonths(il.businessConductedSince, 120)
    const tooOld = inputs.grantOn >= tenYearsEnd
    const findings: SanityFinding[] = [
      finding('illiquid-ten-year', tooOld ? 'fail' : 'pass', ref,
        tooOld
          ? `A material trade or business since ${il.businessConductedSince} reaches 10 years on ${tenYearsEnd} — the start-up condition is not met at the ${inputs.grantOn} grant as computed.`
          : `Material trade or business since ${il.businessConductedSince} is under 10 years at the ${inputs.grantOn} grant (reaches 10 on ${tenYearsEnd}). Predecessor history counts — confirm the clock's true start.`),
      il.hasPubliclyTradedEquity
        ? finding('illiquid-no-public-market', 'fail', ref, 'A class of equity trades on an established securities market — the route is unavailable as reported.')
        : finding('illiquid-no-public-market', 'pass', ref, 'No publicly traded class reported.'),
      triState('illiquid-no-put-call', il.stockSubjectToPutCallOrObligation, true, ref, {
        fail: 'The stock is subject to a put, call, or other purchase right/obligation beyond a ROFR or lapse restriction — the condition is not met as reported.',
        unknown: 'Whether the stock carries a put, call, or other purchase obligation (beyond ROFR/lapse restrictions) is unknown — confirm against the stock terms.',
        pass: 'No put/call/other purchase obligation reported (ROFR and lapse restrictions excepted by the regulation).',
      }),
      il.valuationEvidencedByWrittenReport
        ? finding('illiquid-written-report', 'pass', ref, 'A written report is asserted; whether it takes into account the regulation’s valuation factors is substance counsel and the valuer must stand behind.')
        : finding('illiquid-written-report', 'fail', ref, 'No written report — the route requires the valuation be evidenced by one.'),
      triState('illiquid-qualified-person', il.valuerQualified, false, ref, {
        fail: 'The valuer is reported NOT qualified — the route requires significant knowledge, experience, education, or training.',
        unknown: 'Whether the valuer has significant knowledge, experience, education, or training is a judgment the corporation must reasonably make — unknown here.',
        pass: 'Qualification asserted — note it remains the corporation’s reasonable determination to defend.',
      }),
      triState('illiquid-no-anticipated-cic', il.anticipatesChangeInControlWithin90Days, true, ref, {
        fail: 'A change in control event is reasonably anticipated within 90 days — the route is unavailable as reported.',
        unknown: 'Whether a change in control is reasonably anticipated within 90 days is unknown — a term sheet in hand usually answers this.',
        pass: 'No change in control reasonably anticipated within 90 days, as reported.',
      }),
      triState('illiquid-no-anticipated-ipo', il.anticipatesPublicOfferingWithin180Days, true, ref, {
        fail: 'A public offering is reasonably anticipated within 180 days — the route is unavailable as reported.',
        unknown: 'Whether a public offering is reasonably anticipated within 180 days is unknown — confirm.',
        pass: 'No public offering reasonably anticipated within 180 days, as reported.',
      }),
    ]
    methods.push({ method: 'illiquid-startup', level: worstOf(findings), findings, needsReview: true })
  }

  return { methods, needsReview: true, producesValuation: false }
}

// ---------------------------------------------------------------------------
// Refresh-trigger checklist
// ---------------------------------------------------------------------------

export interface RefreshTriggerEvents {
  /** A priced-round term sheet signed since the FMV date (YC User Guide §B.6 convention). */
  termSheetSigned?: boolean
  /** A financing actually closed since the FMV date — later material information the value
   * must reflect (rule us-fed.staleness). */
  financingClosed?: boolean | 'unknown'
  /** Any other material business change (major contract, milestone, acquisition offer...).
   * Materiality is a judgment — 'unknown' is the honest default. */
  materialBusinessChange?: boolean | 'unknown'
}

/**
 * When does a 409A valuation need refreshing before the next grant? The checklist runs the
 * two cited triggers: (1) the hard 12-month ceiling and the later-material-information
 * principle (rule `us-fed.staleness` — a value "calculated more than 12 months before the
 * use date" or failing to reflect later material information can be unreasonable), and
 * (2) the signed-term-sheet convention (YC Post-Money Safe User Guide §B.6: most 409A
 * firms treat a signed priced-round term sheet as ending the old price's use). Event
 * triggers FLAG (materiality and whether the report already reflects them are judgments);
 * only the computed 12-month trip FAILS. A checklist, never an authorization to grant.
 */
export function refreshTriggerChecklist(fmvAsOf: string, grantOn: string, events?: RefreshTriggerEvents): {
  findings: SanityFinding[]
  refreshRecommended: boolean
  worstLevel: SanityLevel
  needsReview: true
} {
  const age = fmvAgeCheck(fmvAsOf, grantOn, {
    termSheetSignedSinceFmv: events?.termSheetSigned,
    materialChangeSinceFmv: events?.materialBusinessChange ?? 'unknown',
  })
  const findings: SanityFinding[] = [age]
  const ref = RULE_IDS_409A.staleness
  const closed = events?.financingClosed ?? 'unknown'
  findings.push(
    triState('refresh-financing-closed', closed, true, ref, {
      fail: 'A financing closed since the FMV date — later material information the valuation must reflect; a refresh is the standard course.',
      unknown: 'Whether a financing closed since the FMV date is unknown — confirm before granting.',
      pass: 'No financing closed since the FMV date, as reported.',
    }),
  )
  const worstLevel = worstOf(findings)
  return {
    findings,
    refreshRecommended: worstLevel !== 'pass',
    worstLevel,
    needsReview: true,
  }
}

// ---------------------------------------------------------------------------
// Penalty mechanics — a labeled arithmetic illustration, never a tax computation
// ---------------------------------------------------------------------------

export interface PenaltyIllustrationInputs {
  /** HYPOTHETICAL compensation required to be included under § 409A(a)(1)(A), in dollars —
   * an explicit input; this module never determines that § 409A applies or how much is
   * includible. */
  includibleCompensation: number
  /** Optional HYPOTHETICAL prior-year underpayments for the premium-interest line: each a
   * stated underpayment, the stated federal underpayment rate for the period, and the
   * years outstanding. Simple interest — an illustration of the statute's "underpayment
   * rate plus 1 percentage point", not the Code's actual interest computation. */
  hypotheticalUnderpayments?: readonly { underpayment: number; underpaymentRatePct: number; yearsOutstanding: number }[]
}

export interface PenaltyIllustration {
  kind: 'illustration'
  /** 20% × includibleCompensation — IRC § 409A(a)(1)(B)(i)(II). */
  additionalTax20Pct: number
  /** Σ underpayment × (rate + 1)/100 × years — simple-interest illustration of
   * § 409A(a)(1)(B)(i)(I)/(ii)'s premium interest. Absent when no hypotheticals given. */
  premiumInterestIllustration?: number | undefined
  ruleId: string
  jurisdiction: 'US-FED'
  producesValuation: false
  needsReview: true
  note: string
}

/**
 * The § 409A penalty ADDITIONS, illustrated from explicit hypothetical inputs — rule
 * `us-fed.409a-penalty-additions` (IRC § 409A(a)(1)(B)): on top of ordinary income
 * inclusion, (II) "an amount equal to 20 percent of the compensation which is required to
 * be included in gross income", and (I) interest "at the underpayment rate plus 1
 * percentage point on the underpayments that would have occurred" had the amounts been
 * includible when first deferred / vested. The 20% line is exact arithmetic on the
 * hypothetical; the interest line is a SIMPLE-INTEREST ILLUSTRATION — the real number is a
 * year-by-year tax computation under the Code's interest rules (the card's caveat), and
 * state additions (e.g. California's) are separate. Never a tax computation or advice.
 */
export function penaltyIllustration409a(inputs: PenaltyIllustrationInputs): PenaltyIllustration {
  if (!(inputs.includibleCompensation > 0)) {
    throw new RangeError('includibleCompensation must be > 0 (an explicit hypothetical — this module never determines inclusion)')
  }
  let interest: number | undefined
  if (inputs.hypotheticalUnderpayments !== undefined) {
    interest = 0
    for (const u of inputs.hypotheticalUnderpayments) {
      if (!(u.underpayment >= 0) || !(u.underpaymentRatePct >= 0) || !(u.yearsOutstanding >= 0)) {
        throw new RangeError('hypothetical underpayment rows must be >= 0')
      }
      interest += (u.underpayment * (u.underpaymentRatePct + 1) * u.yearsOutstanding) / 100
    }
    interest = round2(interest)
  }
  return {
    kind: 'illustration',
    additionalTax20Pct: round2(0.2 * inputs.includibleCompensation),
    premiumInterestIllustration: interest,
    ...RULE_IDS_409A.penaltyAdditions,
    producesValuation: false,
    needsReview: true,
    note:
      'Illustration from explicit hypothetical inputs of IRC § 409A(a)(1)(B): 20% additional tax on the hypothetical ' +
      'includible amount, plus simple interest at (stated underpayment rate + 1 point) on the stated hypothetical ' +
      'underpayments. The real premium interest is a year-by-year tax computation; ordinary income tax on inclusion and ' +
      'state additions are separate. Not a tax computation, not advice — the tax module and a tax professional own the real question.',
  }
}


// ---------------------------------------------------------------------------
// FMV history: recorded 409A valuations checked against recorded grants
// ---------------------------------------------------------------------------

/** A recorded 409A valuation of the common stock. The FMV is the report's figure. */
export interface FmvRecord {
  /** The valuation's effective ("as of") date, ISO YYYY-MM-DD. */
  effectiveDate: string
  fmvPerShare: number
  classLabel?: string
  /** The date the written report was delivered, when it differs from the effective date. */
  reportDate?: string
  /** The method the report states (e.g. 'independent-appraisal'); echoed, never checked. */
  method?: string
}

export interface FmvGrantRecord {
  id: string
  /** ISO YYYY-MM-DD. */
  grantDate: string
  exercisePrice: number
}

/** priced_round: a closed priced financing. term_sheet: a signed priced-round term sheet
 * (YC User Guide §B.6 convention). material_change: any other change the caller records as
 * material. */
export type FmvMaterialEventKind = 'priced_round' | 'term_sheet' | 'material_change'

export interface FmvMaterialEvent {
  date: string
  kind: FmvMaterialEventKind
  label?: string
}

export interface FmvHistoryInputs {
  valuations: readonly FmvRecord[]
  grants: readonly FmvGrantRecord[]
  events?: readonly FmvMaterialEvent[]
  /** The status date for the current-valuation check, ISO YYYY-MM-DD. */
  asOf: string
}

export const FmvHistoryInputsSchema = z.object({
  valuations: z.array(
    z.object({
      effectiveDate: z.string(),
      fmvPerShare: z.number(),
      classLabel: z.string().optional(),
      reportDate: z.string().optional(),
      method: z.string().optional(),
    }),
  ),
  grants: z.array(z.object({ id: z.string(), grantDate: z.string(), exercisePrice: z.number() })),
  events: z
    .array(
      z.object({
        date: z.string(),
        kind: z.enum(['priced_round', 'term_sheet', 'material_change']),
        label: z.string().optional(),
      }),
    )
    .optional(),
  asOf: z.string(),
})

/** Registered entrypoint arguments (open-modules/registry.json). */
export const fmvHistoryReportEntry = entrySpec('fmvHistoryReport', [
  { name: 'inputs', schema: FmvHistoryInputsSchema },
])

export interface FmvGrantCheck {
  grantId: string
  grantDate: string
  exercisePrice: number
  /** The latest valuation effective on or before the grant date; null when none exists. */
  valuation: FmvRecord | null
  /** Whole days from the valuation's effective date to the grant date. */
  valuationAgeDays: number | null
  staleAfter: string | null
  /** Recorded events after the valuation's effective date and on or before the grant date. */
  eventsSinceValuation: FmvMaterialEvent[]
  findings: SanityFinding[]
  worstLevel: SanityLevel
}

export interface FmvCurrentStatus {
  asOf: string
  latest: FmvRecord | null
  ageDays: number | null
  staleAfter: string | null
  stale: boolean
  eventsSinceValuation: FmvMaterialEvent[]
  /** True when the latest valuation is missing, stale, or followed by a recorded event. */
  refreshRecommended: boolean
  findings: SanityFinding[]
  worstLevel: SanityLevel
}

export interface FmvHistoryWarning {
  code: 'no_valuation' | 'strike_below_fmv' | 'valuation_stale' | 'event_after_valuation' | 'event_on_valuation_date'
  /** Absent for the current-status warnings. */
  grantId?: string
  level: SanityLevel
  ruleId: string
  jurisdiction: 'US-FED'
  needsReview: true
  note: string
}

export interface FmvHistoryReport {
  grants: FmvGrantCheck[]
  current: FmvCurrentStatus
  /** Every flag or fail across grants and the current status, in grant order then current. */
  warnings: FmvHistoryWarning[]
  worstLevel: SanityLevel
  producesValuation: false
  needsReview: true
  disclaimer: string
}

const DAY_MS = 86_400_000

function daysBetween(from: string, to: string): number {
  return Math.round((parseIso(to, 'date').getTime() - parseIso(from, 'date').getTime()) / DAY_MS)
}

function eventFlags(events: readonly FmvMaterialEvent[]): RefreshTriggerEvents {
  return {
    termSheetSigned: events.some((e) => e.kind === 'term_sheet'),
    financingClosed: events.some((e) => e.kind === 'priced_round'),
    materialBusinessChange: events.some((e) => e.kind === 'material_change'),
  }
}

function sameDayFindings(valuation: FmvRecord, events: readonly FmvMaterialEvent[]): SanityFinding[] {
  return events
    .filter((e) => e.date === valuation.effectiveDate)
    .map((e) =>
      finding('event-on-valuation-date', 'flag', RULE_IDS_409A.staleness,
        `A recorded ${e.kind.replace('_', ' ')}${e.label ? ` (${e.label})` : ''} falls on the valuation's ${valuation.effectiveDate} effective date. Confirm the report reflects it.`),
    )
}

/** fmvAgeCheck reports only the age failure on a stale valuation; this keeps the recorded
 * term sheets and material changes visible in that case. */
function staleEventFindings(age: SanityFinding, since: readonly FmvMaterialEvent[]): SanityFinding[] {
  if (age.level !== 'fail') return []
  return since
    .filter((e) => e.kind !== 'priced_round')
    .map((e) =>
      finding('event-after-valuation', 'flag', RULE_IDS_409A.staleness,
        `A recorded ${e.kind.replace('_', ' ')}${e.label ? ` (${e.label})` : ''} on ${e.date} follows the valuation, which is also stale.`),
    )
}

function warningCode(f: SanityFinding): FmvHistoryWarning['code'] {
  if (f.check === 'no-valuation') return 'no_valuation'
  if (f.check === 'strike-floor') return 'strike_below_fmv'
  if (f.check === 'event-on-valuation-date') return 'event_on_valuation_date'
  if (f.check === 'fmv-age' && f.level === 'fail') return 'valuation_stale'
  return 'event_after_valuation'
}

function latestOnOrBefore(sorted: readonly FmvRecord[], date: string): FmvRecord | null {
  let latest: FmvRecord | null = null
  for (const v of sorted) if (v.effectiveDate <= date) latest = v
  return latest
}

/**
 * Checks recorded grants against recorded 409A valuations and material events, and reports
 * whether the latest valuation still supports grants at `asOf`. Each grant uses the latest
 * valuation effective on or before its grant date. Findings:
 * - no valuation on or before the grant date (rule `us-fed.reasonable-method`): fail;
 * - exercise price below that valuation's FMV (rule `us-fed.409a-stock-right-exception`): fail;
 * - valuation more than 12 months before the grant (rule `us-fed.staleness`,
 *   Treas. Reg. § 1.409A-1(b)(5)(iv)(B)(1)): fail; exactly 12 months is inside the window;
 * - a priced round closed after the valuation and on or before the grant: fail; a signed
 *   term sheet or another recorded material change in that window: flag (rule
 *   `us-fed.staleness`: a value that fails to reflect later material information);
 * - an event dated on the valuation's effective date: flag, because the report may or may
 *   not reflect it.
 * Only the recorded events are considered: an empty event list asserts that none occurred.
 * The FMV is always an input; nothing here values the company.
 */
export function fmvHistoryReport(inputs: FmvHistoryInputs): FmvHistoryReport {
  fmvHistoryReportEntry.validate(inputs)
  parseIso(inputs.asOf, 'asOf')
  const events = [...(inputs.events ?? [])]
  for (const e of events) parseIso(e.date, `event ${e.label ?? e.kind}: date`)
  events.sort((a, b) => a.date.localeCompare(b.date))
  const valuations = [...inputs.valuations]
  for (const v of valuations) {
    parseIso(v.effectiveDate, 'valuation effectiveDate')
    if (v.reportDate !== undefined) parseIso(v.reportDate, 'valuation reportDate')
    if (!(v.fmvPerShare > 0)) throw new RangeError(`valuation ${v.effectiveDate}: fmvPerShare must be > 0`)
  }
  valuations.sort((a, b) => a.effectiveDate.localeCompare(b.effectiveDate))
  for (let i = 1; i < valuations.length; i++) {
    if (valuations[i]!.effectiveDate === valuations[i - 1]!.effectiveDate) {
      throw new RangeError(`two valuations share the effective date ${valuations[i]!.effectiveDate}; record one per date`)
    }
  }
  const ids = new Set<string>()
  for (const g of inputs.grants) {
    if (ids.has(g.id)) throw new RangeError(`duplicate grant id ${g.id}`)
    ids.add(g.id)
    parseIso(g.grantDate, `grant ${g.id}: grantDate`)
    if (!(g.exercisePrice >= 0)) throw new RangeError(`grant ${g.id}: exercisePrice must be >= 0`)
  }

  const grants: FmvGrantCheck[] = inputs.grants.map((g) => {
    const valuation = latestOnOrBefore(valuations, g.grantDate)
    if (valuation === null) {
      const findings = [
        finding('no-valuation', 'fail', RULE_IDS_409A.reasonableMethod,
          `No 409A valuation is recorded on or before the ${g.grantDate} grant. The exercise price cannot be checked against a fair market value.`),
      ]
      return { grantId: g.id, grantDate: g.grantDate, exercisePrice: g.exercisePrice, valuation: null, valuationAgeDays: null, staleAfter: null, eventsSinceValuation: [], findings, worstLevel: 'fail' }
    }
    const since = events.filter((e) => e.date > valuation.effectiveDate && e.date <= g.grantDate)
    const refresh = refreshTriggerChecklist(valuation.effectiveDate, g.grantDate, eventFlags(since))
    const findings = [
      strikeFloorCheck(g.exercisePrice, valuation.fmvPerShare),
      ...refresh.findings,
      ...staleEventFindings(refresh.findings[0]!, since),
      ...sameDayFindings(valuation, events),
    ]
    return {
      grantId: g.id,
      grantDate: g.grantDate,
      exercisePrice: g.exercisePrice,
      valuation,
      valuationAgeDays: daysBetween(valuation.effectiveDate, g.grantDate),
      staleAfter: addUtcMonths(valuation.effectiveDate, 12),
      eventsSinceValuation: since,
      findings,
      worstLevel: worstOf(findings),
    }
  })

  const latest = latestOnOrBefore(valuations, inputs.asOf)
  let current: FmvCurrentStatus
  if (latest === null) {
    const findings = [
      finding('no-valuation', 'fail', RULE_IDS_409A.reasonableMethod,
        `No 409A valuation is recorded on or before ${inputs.asOf}. Obtain one before granting options.`),
    ]
    current = { asOf: inputs.asOf, latest: null, ageDays: null, staleAfter: null, stale: false, eventsSinceValuation: [], refreshRecommended: true, findings, worstLevel: 'fail' }
  } else {
    const since = events.filter((e) => e.date > latest.effectiveDate && e.date <= inputs.asOf)
    const refresh = refreshTriggerChecklist(latest.effectiveDate, inputs.asOf, eventFlags(since))
    const findings = [...refresh.findings, ...staleEventFindings(refresh.findings[0]!, since), ...sameDayFindings(latest, events)]
    const staleAfter = addUtcMonths(latest.effectiveDate, 12)
    const worstLevel = worstOf(findings)
    current = {
      asOf: inputs.asOf,
      latest,
      ageDays: daysBetween(latest.effectiveDate, inputs.asOf),
      staleAfter,
      stale: inputs.asOf > staleAfter,
      eventsSinceValuation: since,
      refreshRecommended: worstLevel !== 'pass',
      findings,
      worstLevel,
    }
  }

  const warnings: FmvHistoryWarning[] = []
  const collect = (findings: readonly SanityFinding[], grantId?: string) => {
    for (const f of findings) {
      if (f.level === 'pass') continue
      warnings.push({ code: warningCode(f), ...(grantId === undefined ? {} : { grantId }), level: f.level, ruleId: f.ruleId, jurisdiction: f.jurisdiction, needsReview: true, note: f.note })
    }
  }
  for (const g of grants) collect(g.findings, g.grantId)
  collect(current.findings)

  return {
    grants,
    current,
    warnings,
    worstLevel: worstOf([...grants, current].map((c) => ({ level: c.worstLevel }))),
    producesValuation: false,
    needsReview: true,
    disclaimer:
      'Checks recorded grants against recorded 409A valuations and recorded material events. Not a valuation, not legal or tax advice, and never an authorization to grant; events not recorded are not considered.',
  }
}
