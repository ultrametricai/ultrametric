// Multi-currency amounts and UK and EU equity plan checks for decimal cap tables.
//
// Currency: amounts convert only with a rate the caller states, with its date and source.
// The module fetches no rates. A rate of `base` to `quote` means 1 unit of `base` equals
// `rate` units of `quote`. Conversion multiplies by the stated rate and rounds the product
// half-up to 18 decimal places, the scale of the decimal cap-table interface. A rate in the
// other direction is not inverted: division by a rate does not terminate in general, so the
// caller states the rate in the needed direction.
//
// UK plan limits (each threshold cites a dated rule in open-law/UK):
// - EMI individual limit, ITEPA 2003 Sch 5 para 5 (rule uk.emi-individual-limit): an employee
//   may not hold unexercised qualifying options over shares worth more than £250,000, valued
//   at the market value at each option's grant, with unrestricted value for restricted shares
//   (para 5(6)-(8)); CSOP options from the same employer or group count (para 5(4)); a grant
//   that exceeds the limit is not qualifying for the excess (para 5(3)).
// - EMI company limit, Sch 5 para 7 (rule uk.emi-company-option-limit): the total value of
//   shares under unexercised qualifying options must not exceed £6 million for grants on or
//   after 6 April 2026 (FA 2026 s 13(3), (9)), or £3 million for a specified Northern Ireland
//   company and for earlier grants.
// - CSOP individual limit, Sch 4 para 6 (rule uk.csop-individual-limit): £60,000 for grants
//   on or after 6 April 2023 (F(No. 2)A 2023 s 16(2)(a), (6)), £30,000 before.
// - EMI notification deadline, Sch 5 para 44(1) (rule uk.emi-notification-deadline): 6 July
//   after the end of the tax year of grant for grants on or after 6 April 2024 (FA 2024
//   s 13(4)); 92 days after the grant for earlier grants.
// The para 6 three-year rule, the qualifying-company tests, the employee working-time and
// material-interest tests and disqualifying events are facts this module does not test; the
// result names them as review items. Grants before 16 June 2012 return needs_review.
//
// France BSPCE (rules fr.bspce-*): conditions as the French tax administration's published
// commentary (BOFiP) states them, in BOI-RSA-ES-20-40-10 and BOI-RSA-ES-20-40-20 (versions in
// force from 28 May 2026). The statute it comments on, CGI art. 163 bis G, was not read, and
// the rules await legal review. bspceNaturalPersonHolding computes the individual holding
// ratio from the holdings (§ 140-170). Missing facts return needs_review.
//
// Germany VSOP and other plan types: no rule is cited, so every result is needs_review.
// Educational model, not legal or tax advice. Results never authorize a grant or filing.
import { Decimal } from "decimal.js";
import { z } from "zod";
import { addMonthsClamped, parseIso } from "./calendar";
import { entrySpec } from "./entryValidation";

const D = Decimal.clone({ precision: 80, rounding: Decimal.ROUND_HALF_UP });
const dec = (value: Decimal.Value = 0) => new D(value);
const fail = (message: string): never => {
  throw new RangeError(message);
};

/** The rule cards this module cites. The test asserts each resolves to a committed card. */
export const INTERNATIONAL_RULE_IDS = {
  emiIndividualLimit: { ruleId: "uk.emi-individual-limit", jurisdiction: "UK" },
  emiCompanyLimit: { ruleId: "uk.emi-company-option-limit", jurisdiction: "UK" },
  emiNotification: { ruleId: "uk.emi-notification-deadline", jurisdiction: "UK" },
  emiWorkingTime: { ruleId: "uk.emi-working-time", jurisdiction: "UK" },
  emiMaterialInterest: { ruleId: "uk.emi-material-interest", jurisdiction: "UK" },
  emiCompanyQualifying: { ruleId: "uk.emi-company-qualifying-limits", jurisdiction: "UK" },
  emiValuationAgreement: { ruleId: "uk.emi-valuation-agreement", jurisdiction: "UK" },
  csopIndividualLimit: { ruleId: "uk.csop-individual-limit", jurisdiction: "UK" },
  bspceCompany: { ruleId: "fr.bspce-issuing-company", jurisdiction: "FR" },
  bspceBeneficiaries: { ruleId: "fr.bspce-beneficiaries", jurisdiction: "FR" },
  bspceExercisePrice: { ruleId: "fr.bspce-exercise-price", jurisdiction: "FR" },
} as const;

const currency = z.string().regex(/^[A-Z]{3}$/);
const decimal = z.string().regex(/^(0|[1-9]\d{0,19})(\.\d{1,18})?$/);
const shares = z.string().regex(/^(0|[1-9]\d{0,29})$/);
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

// ---------------------------------------------------------------------------
// Currency
// ---------------------------------------------------------------------------

export type FxRate = { base: string; quote: string; rate: string; date: string; source: string };
export type Conversion =
  | { status: "converted"; amount: string; currency: string; rate: FxRate | null }
  | { status: "needs_review"; reason: string };

const fxRateSchema = z.object({
  base: currency,
  quote: currency,
  rate: decimal,
  date: isoDate,
  source: z.string().min(1).max(1000),
});

/** Checks a stated rate: distinct ISO 4217-style codes, a positive rate, a calendar date. */
export function validateFxRate(rate: FxRate): FxRate {
  const parsed = fxRateSchema.safeParse(rate);
  if (!parsed.success) fail(`fxRate: ${parsed.error.issues[0]?.message ?? "invalid"}`);
  if (rate.base === rate.quote) fail("fxRate: base and quote must differ");
  if (!dec(rate.rate).gt(0)) fail("fxRate: rate must be positive");
  if (!rate.source.trim()) fail("fxRate: source is required");
  parseIso(rate.date, "fxRate.date");
  return rate;
}

/**
 * Converts `amount` from one currency to another with a stated rate. The same currency
 * returns the amount unchanged. A missing rate, a rate for another pair or direction, or a
 * rate dated after `asOf` returns needs_review.
 */
export function convertAmount(input: {
  amount: string;
  from: string;
  to: string;
  rate?: FxRate;
  asOf?: string;
}): Conversion {
  if (!decimal.safeParse(input.amount).success) fail("amount: expected a decimal string");
  if (!currency.safeParse(input.from).success || !currency.safeParse(input.to).success)
    fail("currency: expected three upper-case letters");
  if (input.asOf) parseIso(input.asOf, "asOf");
  if (input.from === input.to)
    return { status: "converted", amount: input.amount, currency: input.to, rate: null };
  if (!input.rate)
    return {
      status: "needs_review",
      reason: `State a ${input.from} to ${input.to} rate with its date and source.`,
    };
  const rate = validateFxRate(input.rate);
  if (rate.base !== input.from || rate.quote !== input.to)
    return {
      status: "needs_review",
      reason: `The stated rate is ${rate.base} to ${rate.quote}; state a ${input.from} to ${input.to} rate.`,
    };
  if (input.asOf && rate.date > input.asOf)
    return {
      status: "needs_review",
      reason: `The ${rate.base} to ${rate.quote} rate is dated ${rate.date}, after ${input.asOf}.`,
    };
  const converted = dec(input.amount).times(rate.rate).toDecimalPlaces(18).toFixed();
  return { status: "converted", amount: converted, currency: input.to, rate };
}

// ---------------------------------------------------------------------------
// Plan types
// ---------------------------------------------------------------------------

export type PlanType = "emi" | "csop" | "unapproved" | "bspce" | "vsop" | "other";

/** Default jurisdiction, tax-favoured status and cited rules for each plan type. */
export const PLAN_TYPES: Record<
  PlanType,
  { jurisdiction: string | null; taxFavoured: boolean | null; ruleIds: string[] }
> = {
  emi: {
    jurisdiction: "UK",
    taxFavoured: true,
    ruleIds: [
      "uk.emi-individual-limit",
      "uk.emi-company-option-limit",
      "uk.emi-notification-deadline",
      "uk.emi-working-time",
      "uk.emi-material-interest",
      "uk.emi-company-qualifying-limits",
    ],
  },
  csop: { jurisdiction: "UK", taxFavoured: true, ruleIds: ["uk.csop-individual-limit"] },
  unapproved: { jurisdiction: "UK", taxFavoured: false, ruleIds: [] },
  bspce: {
    jurisdiction: "FR",
    taxFavoured: true,
    ruleIds: ["fr.bspce-issuing-company", "fr.bspce-beneficiaries", "fr.bspce-exercise-price"],
  },
  vsop: { jurisdiction: "DE", taxFavoured: false, ruleIds: [] },
  other: { jurisdiction: null, taxFavoured: null, ruleIds: [] },
};

// ---------------------------------------------------------------------------
// UK EMI and CSOP limits
// ---------------------------------------------------------------------------

const EMI_PARA5_FROM = "2012-06-16";
const EMI_SIX_MILLION_FROM = "2026-04-06";
const CSOP_SIXTY_FROM = "2023-04-06";
const EMI_JULY_DEADLINE_FROM = "2024-04-06";
const ANNOUNCED_CHANGES_FROM = "2027-04-06";

/** £250,000 under ITEPA 2003 Sch 5 para 5(1) for grants from 16 June 2012. */
export function emiIndividualLimitGbp(grantDate: string): string | null {
  parseIso(grantDate, "grantDate");
  return grantDate >= EMI_PARA5_FROM ? "250000" : null;
}

/** Sch 5 para 7(1): £6 million from 6 April 2026; £3 million for a specified Northern
 * Ireland company and for grants from 16 June 2012 to 5 April 2026. */
export function emiCompanyLimitGbp(grantDate: string, northernIreland = false): string | null {
  parseIso(grantDate, "grantDate");
  if (grantDate < EMI_PARA5_FROM) return null;
  return grantDate >= EMI_SIX_MILLION_FROM && !northernIreland ? "6000000" : "3000000";
}

/** Sch 4 para 6(1): £60,000 from 6 April 2023, £30,000 before. HMRC's Employment Related
 * Securities Bulletin 69 announces a £120,000 limit from 6 April 2027 that is not yet law, so
 * grants from that date return null. */
export function csopIndividualLimitGbp(grantDate: string): string | null {
  parseIso(grantDate, "grantDate");
  if (grantDate >= ANNOUNCED_CHANGES_FROM) return null;
  return grantDate >= CSOP_SIXTY_FROM ? "60000" : "30000";
}

/** Sch 5 para 44(1): 6 July after the end of the tax year of grant (the UK tax year ends on
 * 5 April) for grants from 6 April 2024; 92 days after the grant before then. */
export function emiNotificationDeadline(grantDate: string): {
  deadline: string;
  basis: "6_july_after_tax_year" | "92_days";
  ruleId: string;
} {
  const grant = parseIso(grantDate, "grantDate");
  const ruleId = INTERNATIONAL_RULE_IDS.emiNotification.ruleId;
  if (grantDate < EMI_JULY_DEADLINE_FROM) {
    const deadline = new Date(grant.getTime() + 92 * 86_400_000).toISOString().slice(0, 10);
    return { deadline, basis: "92_days", ruleId };
  }
  const year = Number(grantDate.slice(0, 4));
  const taxYearEnd = grantDate <= `${year}-04-05` ? year : year + 1;
  return { deadline: `${taxYearEnd}-07-06`, basis: "6_july_after_tax_year", ruleId };
}

export type UkPlanGrant = {
  id: string;
  holderId: string;
  plan: "emi" | "csop";
  grantDate: string;
  shares: string;
  /** Market value per share at grant in GBP, unrestricted value for restricted shares.
   * Omitted when unknown. */
  marketValueGbp?: string;
  /** Shares that stopped being unexercised (exercise, cancellation, lapse) and the date. */
  reductions?: { date: string; shares: string }[];
};
export type UkLimitFinding = {
  code: "EMI_INDIVIDUAL_LIMIT" | "EMI_COMPANY_LIMIT" | "CSOP_INDIVIDUAL_LIMIT" | "VALUE_MISSING";
  ruleId: string;
  limitGbp: string | null;
  valueGbp: string | null;
  excessGbp: string | null;
  message: string;
};
export type UkGrantResult = {
  id: string;
  plan: "emi" | "csop";
  status: "within_limits" | "over_limit" | "needs_review";
  /** Whole shares within the limits; null when a value is missing. */
  qualifyingShares: string | null;
  findings: UkLimitFinding[];
  notificationDeadline: string | null;
  reviewItems: string[];
};

export const ukPlanGrantsSchema = z.array(
  z.object({
    id: z.string().min(1).max(256),
    holderId: z.string().min(1).max(256),
    plan: z.enum(["emi", "csop"]),
    grantDate: isoDate,
    shares,
    marketValueGbp: decimal.optional(),
    reductions: z.array(z.object({ date: isoDate, shares })).max(1000).optional(),
  }),
).max(10_000);
export const checkUkPlanLimitsEntry = entrySpec("checkUkPlanLimits", [
  { name: "grants", schema: ukPlanGrantsSchema },
  {
    name: "company",
    schema: z.object({ specifiedNorthernIrelandCompany: z.boolean().optional() }),
    optional: true,
  },
]);

const EMI_REVIEW = [
  "The three-year rule after £250,000 of grants (Sch 5 para 6) is not tested.",
  "Options granted at the same time are applied in input order; Sch 5 para 7(4) governs simultaneous grants over the company limit.",
  "Company qualifying conditions, employee working time and material interest are facts to confirm (rules uk.emi-company-qualifying-limits, uk.emi-working-time, uk.emi-material-interest).",
];

/**
 * Applies the EMI individual and company limits and the CSOP individual limit to grants in
 * grant-date order (input order breaks ties). An option counts while it has unexercised
 * shares at the later grant date. Only the qualifying part of an earlier EMI option counts
 * towards later limits. A grant whose value or an earlier counted value is unknown returns
 * needs_review.
 */
export function checkUkPlanLimits(
  grants: UkPlanGrant[],
  company: { specifiedNorthernIrelandCompany?: boolean } = {},
): { grants: UkGrantResult[]; needsReview: true; ruleIds: string[] } {
  checkUkPlanLimitsEntry.validate(grants, company);
  const ids = new Set<string>();
  for (const g of grants) {
    if (ids.has(g.id)) fail(`grants: duplicate id ${g.id}`);
    ids.add(g.id);
    parseIso(g.grantDate, `grants.${g.id}.grantDate`);
    if (!dec(g.shares).gt(0)) fail(`grants.${g.id}.shares must be positive`);
    let reduced = dec(0);
    for (const r of g.reductions ?? []) {
      parseIso(r.date, `grants.${g.id}.reductions.date`);
      if (r.date < g.grantDate) fail(`grants.${g.id}: a reduction precedes the grant`);
      reduced = reduced.plus(r.shares);
    }
    if (reduced.gt(g.shares)) fail(`grants.${g.id}: reductions exceed the granted shares`);
  }
  const ordered = grants
    .map((g, index) => ({ g, index }))
    .sort((a, b) => a.g.grantDate.localeCompare(b.g.grantDate) || a.index - b.index)
    .map(({ g }) => g);
  const qualifying = new Map<string, Decimal | null>();
  const outstandingAt = (g: UkPlanGrant, date: string, base: Decimal) => {
    const reduced = (g.reductions ?? [])
      .filter((r) => r.date <= date)
      .reduce((n, r) => n.plus(r.shares), dec(0));
    return D.max(0, base.minus(reduced));
  };
  const results = new Map<string, UkGrantResult>();
  const prior: UkPlanGrant[] = [];
  for (const g of ordered) {
    const findings: UkLimitFinding[] = [];
    const value = g.marketValueGbp === undefined ? null : dec(g.marketValueGbp);
    const counted = (filter: (p: UkPlanGrant) => boolean) => {
      let total = dec(0);
      for (const p of prior.filter(filter)) {
        const outstanding = outstandingAt(p, g.grantDate, dec(p.shares));
        if (outstanding.eq(0)) continue;
        const base = p.plan === "emi" ? qualifying.get(p.id) : dec(p.shares);
        if (base === null || base === undefined || p.marketValueGbp === undefined) return null;
        // Reductions do not say which shares they remove, so qualifying shares stay counted
        // until the outstanding total falls below them.
        total = total.plus(D.min(base, outstanding).times(p.marketValueGbp));
      }
      return total;
    };
    const missing = (ruleId: string, what: string): UkLimitFinding => ({
      code: "VALUE_MISSING",
      ruleId,
      limitGbp: null,
      valueGbp: null,
      excessGbp: null,
      message: `Record the market value at grant of ${what} to test this limit.`,
    });
    let allowed: Decimal | null = dec(g.shares);
    if (g.plan === "csop") {
      const limit = csopIndividualLimitGbp(g.grantDate);
      const ruleId = INTERNATIONAL_RULE_IDS.csopIndividualLimit.ruleId;
      const held = counted((p) => p.plan === "csop" && p.holderId === g.holderId);
      if (limit === null) {
        allowed = null;
        findings.push({
          ...missing(ruleId, "this option"),
          message: "HMRC has announced CSOP limit changes from 6 April 2027 that this module does not state.",
        });
      } else if (value === null || held === null) {
        findings.push(missing(ruleId, value === null ? "this option" : "earlier CSOP options"));
        allowed = null;
      } else {
        const total = held.plus(value.times(g.shares));
        if (total.gt(limit)) {
          const room = D.max(0, dec(limit).minus(held));
          const fits = value.gt(0) ? D.min(g.shares, room.div(value).floor()) : dec(g.shares);
          // Sch 4 para 6 prohibits the grant; unlike EMI, no part of it is preserved.
          allowed = dec(0);
          findings.push({
            code: "CSOP_INDIVIDUAL_LIMIT",
            ruleId,
            limitGbp: limit,
            valueGbp: total.toFixed(),
            excessGbp: total.minus(limit).toFixed(),
            message: `Unexercised CSOP options for this holder would be worth £${total.toFixed()} at grant values, over the £${limit} limit. The scheme must not permit this grant; a grant of at most ${fits.toFixed(0)} shares would fit.`,
          });
        }
      }
    } else {
      const individual = emiIndividualLimitGbp(g.grantDate);
      const companyLimit = emiCompanyLimitGbp(
        g.grantDate,
        company.specifiedNorthernIrelandCompany ?? false,
      );
      if (individual === null || companyLimit === null) {
        allowed = null;
        findings.push({
          ...missing(INTERNATIONAL_RULE_IDS.emiIndividualLimit.ruleId, "this option"),
          message: "Grants before 16 June 2012 used earlier limits that this module does not state.",
        });
      } else {
        const holderValue = counted(
          (p) => p.holderId === g.holderId && (p.plan === "csop" || p.plan === "emi"),
        );
        const companyValue = counted((p) => p.plan === "emi");
        if (value === null || holderValue === null || companyValue === null) {
          allowed = null;
          if (value === null || holderValue === null)
            findings.push(
              missing(
                INTERNATIONAL_RULE_IDS.emiIndividualLimit.ruleId,
                value === null ? "this option" : "this holder's earlier EMI and CSOP options",
              ),
            );
          if (value !== null && companyValue === null)
            findings.push(
              missing(INTERNATIONAL_RULE_IDS.emiCompanyLimit.ruleId, "earlier EMI options"),
            );
        } else {
          const grantValue = value.times(g.shares);
          const fit = (held: Decimal, limit: string) =>
            value.gt(0)
              ? D.min(g.shares, D.max(0, dec(limit).minus(held)).div(value).floor())
              : dec(g.shares);
          for (const [held, limit, code, ruleId, scope] of [
            [
              holderValue,
              individual,
              "EMI_INDIVIDUAL_LIMIT",
              INTERNATIONAL_RULE_IDS.emiIndividualLimit.ruleId,
              "this employee's unexercised EMI and CSOP options",
            ],
            [
              companyValue,
              companyLimit,
              "EMI_COMPANY_LIMIT",
              INTERNATIONAL_RULE_IDS.emiCompanyLimit.ruleId,
              "the company's unexercised EMI options",
            ],
          ] as const) {
            const total = held.plus(grantValue);
            if (!total.gt(limit)) continue;
            allowed = D.min(allowed ?? dec(g.shares), fit(held, limit));
            findings.push({
              code,
              ruleId,
              limitGbp: limit,
              valueGbp: total.toFixed(),
              excessGbp: total.minus(limit).toFixed(),
              message: `With this grant, ${scope} are worth £${total.toFixed()} at grant values, over the £${limit} limit. The option is not qualifying for the excess.`,
            });
          }
        }
      }
      qualifying.set(g.id, allowed);
    }
    if (g.plan === "csop") qualifying.set(g.id, allowed);
    const status =
      allowed === null ? "needs_review" : findings.length ? "over_limit" : "within_limits";
    results.set(g.id, {
      id: g.id,
      plan: g.plan,
      status,
      qualifyingShares: allowed === null ? null : allowed.toFixed(0),
      findings,
      notificationDeadline:
        g.plan === "emi" ? emiNotificationDeadline(g.grantDate).deadline : null,
      reviewItems:
        g.plan === "emi"
          ? g.grantDate >= ANNOUNCED_CHANGES_FROM
            ? [...EMI_REVIEW, "HMRC has announced that CSOP options stop counting towards the EMI individual limit from 6 April 2027; this module still counts them."]
            : EMI_REVIEW
          : [],
    });
    prior.push(g);
  }
  const ruleIds = [
    ...new Set(
      [...results.values()].flatMap((r) =>
        r.plan === "emi" ? PLAN_TYPES.emi.ruleIds : PLAN_TYPES.csop.ruleIds,
      ),
    ),
  ];
  return { grants: grants.map((g) => results.get(g.id) as UkGrantResult), needsReview: true, ruleIds };
}

// ---------------------------------------------------------------------------
// France BSPCE
// ---------------------------------------------------------------------------

export type BspceFacts = {
  grantDate: string;
  /** Legal form of a French issuer. Foreign issuers use "foreign". */
  companyForm?: "sa" | "sas" | "sca" | "se" | "sarl" | "other" | "foreign";
  registeredOn?: string;
  /** Admitted to trading on a financial instruments market. */
  listed?: boolean;
  /** Market capitalisation in EUR under CGI Annex II art. 91 ter A, for listed issuers. */
  marketCapEur?: string;
  /** Share of capital held directly and continuously by individuals, after the BOFiP
   * adjustments for venture holders and qualifying legal persons. */
  naturalPersonHoldingPct?: number;
  /** The holdings at grant, from which the share is computed when naturalPersonHoldingPct is
   * omitted (see bspceNaturalPersonHolding). */
  holdings?: BspceHoldingFacts;
  /** Stated with `holdings`: the computed holding has been held directly and continuously.
   * The holdings are a snapshot at grant and do not show continuity. */
  holdingContinuous?: boolean;
  subjectToCorporateTax?: boolean;
  /** Created by concentration, restructuring, extension or takeover of existing activities. */
  createdByRestructuring?: boolean;
  beneficiary?: "employee" | "executive_taxed_as_employee" | "board_member" | "other";
  /** Price per share fixed at grant for shares subscribed on exercise. */
  exercisePrice?: string;
  /** Capital increases issuing shares with rights equivalent to those from exercise in the six
   * months before grant; an empty list states that there were none. */
  equivalentIssues?: { date: string; price: string }[];
};
export type BspceFinding = {
  code: string;
  ruleId: string;
  outcome: "fails" | "needs_review";
  message: string;
};

/** A holder's kind for the BSPCE holding ratio (BOI-RSA-ES-20-40-10 § 140-160).
 * "qualifying_legal_person": a legal person itself held directly at least 75% by individuals.
 * "excluded_investor": an SCR, SDR, SFI, FCPR, FCPI, specialised professional fund, private
 * equity professional fund, SLP or FIP, or an equivalent foreign structure, with no
 * dependence link to the issuer (CGI art. 39, 12); its holding leaves the denominator.
 * "other": any other holder. */
export type BspceHolderKind = "individual" | "qualifying_legal_person" | "excluded_investor" | "other";
export type BspceHoldingFacts = {
  /** Issued shares at grant by holder and class. */
  holdings: { holderId: string; classId: string; shares: string }[];
  /** Nominal value per share by class; omitted when unknown. */
  classes: { id: string; nominalValue?: string }[];
  /** Holder kinds; a holder without a kind is unknown. */
  holders: { id: string; kind?: BspceHolderKind }[];
};
const bspceHoldingSchema = z.object({
  holdings: z.array(z.object({ holderId: z.string().min(1).max(256), classId: z.string().min(1).max(256), shares })).max(100_000),
  classes: z.array(z.object({ id: z.string().min(1).max(256), nominalValue: decimal.optional() })).max(1000),
  holders: z
    .array(
      z.object({
        id: z.string().min(1).max(256),
        kind: z.enum(["individual", "qualifying_legal_person", "excluded_investor", "other"]).optional(),
      }),
    )
    .max(10_000),
});

/**
 * The share of capital held by individuals for the BSPCE holding condition, as a percentage
 * to six places: holdings of individuals and of qualifying legal persons over the capital less
 * the holdings of excluded investors. The cited commentary does not say whether capital is
 * weighed by share count or by nominal value, so both are computed. `low` and `high` span the
 * two and any unknown holder kinds (`low` counts those as other holders, `high` as
 * individuals). They are null when several classes are held without a nominal value above zero
 * for each, or no capital is left to measure.
 */
export function bspceNaturalPersonHolding(facts: BspceHoldingFacts): {
  low: string | null;
  high: string | null;
  byShares: { low: string; high: string } | null;
  byNominalValue: { low: string; high: string } | null;
  unclassified: string[];
} {
  const parsed = bspceHoldingSchema.safeParse(facts);
  if (!parsed.success) fail(`holdings: ${parsed.error.issues[0]?.message ?? "invalid"}`);
  const nominal = new Map<string, string | undefined>();
  for (const c of facts.classes) {
    if (nominal.has(c.id)) fail(`holdings: duplicate class ${c.id}`);
    nominal.set(c.id, c.nominalValue);
  }
  const kinds = new Map<string, BspceHolderKind | undefined>();
  for (const h of facts.holders) {
    if (kinds.has(h.id)) fail(`holdings: duplicate holder ${h.id}`);
    kinds.set(h.id, h.kind);
  }
  const held = facts.holdings.filter((h) => dec(h.shares).gt(0));
  for (const h of held) {
    if (!nominal.has(h.classId)) fail(`holdings: unknown class ${h.classId}`);
    if (!kinds.has(h.holderId)) fail(`holdings: unknown holder ${h.holderId}`);
  }
  const unclassified = [...new Set(held.filter((h) => kinds.get(h.holderId) === undefined).map((h) => h.holderId))];
  const classIds = [...new Set(held.map((h) => h.classId))];
  const measure = (weight: (classId: string) => Decimal) => {
    let individuals = dec(0);
    let unknown = dec(0);
    let denominator = dec(0);
    for (const h of held) {
      const value = dec(h.shares).times(weight(h.classId));
      const kind = kinds.get(h.holderId);
      if (kind === "excluded_investor") continue;
      denominator = denominator.plus(value);
      if (kind === "individual" || kind === "qualifying_legal_person") individuals = individuals.plus(value);
      else if (kind === undefined) unknown = unknown.plus(value);
    }
    if (!denominator.gt(0)) return null;
    const pct = (n: Decimal) => n.div(denominator).times(100).toDecimalPlaces(6, Decimal.ROUND_DOWN).toFixed();
    // An unknown holder raises the share whether it is an individual or an excluded investor;
    // counting it as an individual gives the larger share of the two.
    return { low: pct(individuals), high: pct(individuals.plus(unknown)) };
  };
  const byShares = measure(() => dec(1));
  const nominalOf = (classId: string) => dec(nominal.get(classId) ?? 0);
  // One class has the same proportions on either measure.
  const byNominalValue =
    classIds.length <= 1
      ? byShares
      : classIds.every((id) => nominalOf(id).gt(0))
        ? measure(nominalOf)
        : null;
  if (!byShares || !byNominalValue) return { low: null, high: null, byShares, byNominalValue, unclassified };
  return {
    low: D.min(byShares.low, byNominalValue.low).toFixed(),
    high: D.max(byShares.high, byNominalValue.high).toFixed(),
    byShares,
    byNominalValue,
    unclassified,
  };
}

/** Tests the BSPCE company, beneficiary and price conditions that the cited BOFiP text
 * states. Each unknown fact is a needs_review finding. */
export function checkBspceGrant(facts: BspceFacts): {
  status: "conditions_met" | "conditions_not_met" | "needs_review";
  findings: BspceFinding[];
  ruleIds: string[];
  needsReview: true;
} {
  parseIso(facts.grantDate, "grantDate");
  const findings: BspceFinding[] = [];
  const company = INTERNATIONAL_RULE_IDS.bspceCompany.ruleId;
  const review = (code: string, ruleId: string, message: string) =>
    findings.push({ code, ruleId, outcome: "needs_review", message });
  const failed = (code: string, ruleId: string, message: string) =>
    findings.push({ code, ruleId, outcome: "fails", message });

  if (facts.companyForm === undefined) review("COMPANY_FORM_UNKNOWN", company, "Record the issuer's legal form.");
  else if (facts.companyForm === "foreign")
    review("FOREIGN_ISSUER", company, "A foreign issuer qualifies only with characteristics similar to an eligible French company, seated in the EU or a treaty state with an assistance clause.");
  else if (!["sa", "sas", "sca", "se"].includes(facts.companyForm))
    failed("COMPANY_FORM", company, "Only an SA, SAS, SCA or SE can issue BSPCE.");

  if (facts.registeredOn === undefined) review("REGISTRATION_DATE_UNKNOWN", company, "Record the issuer's registration date.");
  else {
    parseIso(facts.registeredOn, "registeredOn");
    if (facts.registeredOn > facts.grantDate) fail("registeredOn cannot follow grantDate");
    if (addMonthsClamped(facts.registeredOn, 180) <= facts.grantDate)
      failed("REGISTERED_15_YEARS", company, "The issuer must have been registered for less than fifteen years at grant.");
  }

  if (facts.listed === undefined) review("LISTING_UNKNOWN", company, "Record whether the issuer's shares are admitted to trading.");
  else if (facts.listed) {
    if (facts.marketCapEur !== undefined && !decimal.safeParse(facts.marketCapEur).success)
      fail("marketCapEur: expected a nonnegative decimal string");
    if (facts.marketCapEur === undefined) review("MARKET_CAP_UNKNOWN", company, "Record the market capitalisation under CGI Annex II art. 91 ter A.");
    else if (dec(facts.marketCapEur).gte(150_000_000))
      review("MARKET_CAP", company, "Market capitalisation is at least €150 million. Grants remain possible for three years after the threshold was crossed; confirm the crossing date.");
  }

  const holdingFloor = facts.grantDate >= "2026-01-01" ? 15 : 25;
  const computed = facts.naturalPersonHoldingPct === undefined && facts.holdings ? bspceNaturalPersonHolding(facts.holdings) : null;
  if (computed) {
    if (computed.low === null || computed.high === null)
      review("HOLDING_UNKNOWN", company, `Several classes are held without a nominal value above zero for each, so share count and nominal value cannot be compared. Record each class's nominal value, or the share of capital held directly and continuously by individuals (at least ${holdingFloor}%).`);
    else if (dec(computed.high).lt(holdingFloor))
      failed("NATURAL_PERSON_HOLDING", company, `Individuals and qualifying legal persons hold at most ${computed.high}% of the capital, excluding venture investors; at least ${holdingFloor}% is required.`);
    else if (dec(computed.low).lt(holdingFloor) && computed.unclassified.length === 0)
      review("HOLDING_MEASURE", company, `Individuals hold ${computed.byShares?.low}% of the capital by share count and ${computed.byNominalValue?.low}% by nominal value, on either side of the ${holdingFloor}% floor. The tax administration's commentary does not say which applies; confirm it with French counsel.`);
    else if (dec(computed.low).lt(holdingFloor))
      review("HOLDING_UNCLASSIFIED", company, `Individuals hold between ${computed.low}% and ${computed.high}% of the capital, by share count or nominal value, depending on holders ${computed.unclassified.join(", ")}. Record whether each is an individual, a legal person held at least 75% by individuals, an excluded venture investor or another holder.`);
    // A stated break in continuity fails whatever the ratio; an unknown one matters only when
    // the ratio could meet the floor.
    if (facts.holdingContinuous === false)
      failed("HOLDING_NOT_CONTINUOUS", company, "The individual holding must be held directly and continuously.");
    else if (facts.holdingContinuous === undefined && computed.high !== null && !dec(computed.high).lt(holdingFloor))
      review("HOLDING_CONTINUITY_UNKNOWN", company, "The holding is measured at grant. Record whether it has been held directly and continuously.");
  } else if (facts.naturalPersonHoldingPct === undefined)
    review("HOLDING_UNKNOWN", company, `Record the share of capital held directly and continuously by individuals (at least ${holdingFloor}%).`);
  else if (!Number.isFinite(facts.naturalPersonHoldingPct) || facts.naturalPersonHoldingPct < 0 || facts.naturalPersonHoldingPct > 100)
    fail("naturalPersonHoldingPct must be a number from 0 to 100");
  else if (facts.naturalPersonHoldingPct < holdingFloor)
    failed("NATURAL_PERSON_HOLDING", company, `Individuals must hold at least ${holdingFloor}% of the capital directly and continuously.`);

  if (facts.subjectToCorporateTax === undefined) review("CORPORATE_TAX_UNKNOWN", company, "Record whether the issuer is liable to corporate income tax.");
  else if (!facts.subjectToCorporateTax)
    failed("CORPORATE_TAX", company, "The issuer must be liable to corporate income tax or an equivalent foreign tax.");

  if (facts.createdByRestructuring === undefined) review("ORIGIN_UNKNOWN", company, "Record whether the issuer was created by a concentration, restructuring, extension or takeover.");
  else if (facts.createdByRestructuring)
    review("RESTRUCTURING", company, "An issuer created by restructuring qualifies only under the spin-off or participating-company exceptions.");

  const beneficiaries = INTERNATIONAL_RULE_IDS.bspceBeneficiaries.ruleId;
  if (facts.beneficiary === undefined) review("BENEFICIARY_UNKNOWN", beneficiaries, "Record the beneficiary's role.");
  else if (facts.beneficiary === "other")
    failed("BENEFICIARY", beneficiaries, "BSPCE go to employees, executives taxed as employees and board or equivalent body members of the issuer or a qualifying subsidiary.");

  const price = INTERNATIONAL_RULE_IDS.bspceExercisePrice.ruleId;
  if (facts.exercisePrice === undefined) review("PRICE_UNKNOWN", price, "Record the exercise price fixed at grant.");
  else {
    if (!decimal.safeParse(facts.exercisePrice).success) fail("exercisePrice: expected a decimal string");
    if (facts.equivalentIssues === undefined)
      review("ISSUES_UNKNOWN", price, "Record the share issues with equivalent rights in the six months before grant, or an empty list.");
    for (const issue of facts.equivalentIssues ?? []) {
      parseIso(issue.date, "equivalentIssues.date");
      if (!decimal.safeParse(issue.price).success) fail("equivalentIssues.price: expected a decimal string");
      const within = issue.date <= facts.grantDate && addMonthsClamped(issue.date, 6) > facts.grantDate;
      if (within && dec(facts.exercisePrice).lt(issue.price))
        review("PRICE_BELOW_RECENT_ISSUE", price, `The exercise price is below the ${issue.price} issue price of ${issue.date}. A discount must reflect a justified loss of economic value since that issue.`);
    }
  }
  const status = findings.some((f) => f.outcome === "fails")
    ? "conditions_not_met"
    : findings.length
      ? "needs_review"
      : "conditions_met";
  return { status, findings, ruleIds: PLAN_TYPES.bspce.ruleIds, needsReview: true };
}
