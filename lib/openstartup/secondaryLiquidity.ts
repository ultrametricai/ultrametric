// Secondary transfers and company-led tender offers in decimal strings, the companion of
// capTableDecimal.ts. Whole shares floor using exact integer ratios; cash is exact at
// 18 decimal places. The company's bylaws, its right of first refusal and co-sale
// agreement, the offer documents and the stock plan control every term below; they arrive
// as inputs and document references. Every result carries needsReview. No transfer,
// repurchase, exercise, filing or payment is authorized: the ledger events are proposals.
//
// Sources (each function's doc comment cites the ones its arithmetic uses; all verified
// reachable 2026-12-02):
// - NVCA Model Right of First Refusal and Co-Sale Agreement (April 2026,
//   https://nvca.org/wp-content/uploads/2026/04/NVCA-Model-ROFRA.docx): § 2.1(b) the
//   company's Right of First Refusal "to purchase all or any portion of Transfer Stock ...
//   at the same price"; § 2.1(c) each Investor's Secondary Refusal Right "to purchase up to
//   its pro rata portion (based upon the total number of shares of Capital Stock then held
//   by all Investors)" of Transfer Stock the company does not buy; § 2.1(d) remaining shares
//   to Exercising Investors "pro rata based on the number of shares of Transfer Stock such
//   Exercising Investors have elected to purchase pursuant to the Secondary Refusal Right";
//   the bracketed § 2.1(e) forfeiture when the rights are undersubscribed; § 2.2(b) each
//   Participating Investor may include the shares not bought under those rights multiplied
//   by its Capital Stock over all Participating Investors' Capital Stock "plus the number of
//   shares of Transfer Stock held by the selling Key Holder", and the selling Key Holder's
//   shares are "correspondingly reduced".
// - Cooley GO, "Founder Basics: Founder's Stock, Vesting and Founder Departures" (last
//   reviewed April 1, 2022, https://www.cooleygo.com/founder-basics-founders-stock/): the
//   right of first refusal "is often contained in the Company's Bylaws"; the co-sale worked
//   example (two 40% founders, a 20% investor, a buyer for 10,000 shares: 4,000 / 2,000 /
//   4,000, or 6,667 / 3,333 when only the investor has the right) is replayed in tests.
// - 17 CFR § 240.13e-4 (https://www.law.cornell.edu/cfr/text/17/240.13e-4): (a)(1) the
//   rule's "issuer" is one with a class registered under § 12 or reporting under § 15(d)
//   (or a registered closed-end fund); (f)(3) an oversubscribed offer takes up securities
//   "as nearly as may be pro rata, disregarding fractions, according to the number of
//   securities tendered by each security holder"; (f)(8) all-holders and best-price.
// - 17 CFR § 240.14e-1 (https://www.law.cornell.edu/cfr/text/17/240.14e-1): (a) open at
//   least twenty business days; (b) ten business days after a change in the percentage
//   sought or the consideration. 17 CFR § 240.14d-1(g)(3)
//   (https://www.law.cornell.edu/cfr/text/17/240.14d-1): a business day is any day "other
//   than Saturday, Sunday or a federal holiday".
// - 8 Del. C. § 160(a)(1) (https://delcode.delaware.gov/title8/c001/sc05/index.html): no
//   purchase of its own shares "when the capital of the corporation is impaired or when
//   such purchase or redemption would cause any impairment"; § 154 defines surplus as net
//   assets over capital.
// - 26 U.S.C. § 61(a)(1) (https://www.law.cornell.edu/uscode/text/26/61): gross income
//   includes "Compensation for services". The Tax Adviser, "Premium or paycheck? Tax
//   treatment of secondary sales above FMV" (Stefaniak and Faris, October 31, 2025,
//   https://www.thetaxadviser.com/issues/2025/oct/premium-or-paycheck-tax-treatment-of-secondary-sales-above-fmv/):
//   no regulation addresses a premium over FMV in a secondary sale directly; a company
//   purchase is a factor toward compensation treatment. The module flags the premium; it
//   does not characterize it.
// - Option exercise in the tender: the existing rules us-fed.nso-spread-ordinary-income and
//   us-fed.iso-holding-periods-disqualifying (open-law/US-FED).
// The legal thresholds above are dated rule cards: SECONDARY_LIQUIDITY_RULE_IDS.
import { Decimal } from "decimal.js";
import { z } from "zod";
import { entrySpec } from "./entryValidation";
import { parseIso } from "./calendar";

const D = Decimal.clone({ precision: 80, rounding: Decimal.ROUND_HALF_UP });
const fail = (message: string): never => { throw new RangeError(message); };
const ZERO = BigInt(0);
const ONE = BigInt(1);
const SCALE = BigInt(10) ** BigInt(18);
const units = (value: string): bigint => {
  const [whole, fraction = ""] = value.split(".");
  return BigInt(whole!) * SCALE + BigInt(fraction.padEnd(18, "0"));
};
/** Exact decimal string of a value in 1e-18 units, trailing zeros trimmed. */
const money = (value: bigint): string => {
  const negative = value < ZERO;
  const abs = negative ? -value : value;
  const fraction = (abs % SCALE).toString().padStart(18, "0").replace(/0+$/, "");
  return `${negative ? "-" : ""}${abs / SCALE}${fraction ? `.${fraction}` : ""}`;
};
const total = (values: bigint[]) => values.reduce((n, v) => n + v, ZERO);
const min = (a: bigint, b: bigint) => (a < b ? a : b);
const percentage = (value: number): [bigint, bigint] => {
  const [whole, fraction = ""] = new D(value).toFixed().split(".");
  return [BigInt(whole! + fraction), BigInt(100) * BigInt(10) ** BigInt(fraction.length)];
};

const quantity = z.string().regex(/^(0|[1-9]\d{0,29})$/);
const amount = z.string().regex(/^(0|[1-9]\d{0,19})(\.\d{1,18})?$/);
const id = z.string().min(1).max(256);
const ref = z.string().min(1).max(500);
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

export type CheckStatus = "pass" | "blocked" | "needs_review";
export type Check = { check: string; status: CheckStatus; detail: string; sources: string[] };
export type TaxNote = {
  code:
    | "premium_over_fmv_company_buyer"
    | "premium_over_fmv_third_party_buyer"
    | "fmv_not_provided"
    | "nso_exercise_spread"
    | "iso_disqualifying_disposition"
    | "option_type_unknown";
  holderId: string;
  /** Dollar figure the note is about (premium or spread), exact decimal string. */
  amount?: string;
  detail: string;
  sources: string[];
};
/** Proposed ledger events, in order. `ref` is local to this result. */
export type ProposedEvent =
  | {
      ref: string; action: "exercise"; holderId: string; securityId: string; classId: string;
      shares: string; exercisePrice: string; exerciseCost: string;
      payment: "deducted_from_proceeds";
    }
  | {
      ref: string; action: "repurchase"; holderId: string; classId: string; securityId?: string;
      /** The exercise event whose shares are repurchased, when they come from an option. */
      sourceEventRef?: string; shares: string; pricePerShare: string;
      reason: "rofr" | "tender_offer"; documentRef?: string;
    }
  | {
      ref: string; action: "transfer"; fromHolderId: string; toHolderId: string; classId: string;
      securityId?: string; sourceEventRef?: string; shares: string; pricePerShare: string;
      reason: "investor_rofr" | "co_sale" | "secondary_sale" | "tender_offer"; documentRef?: string;
    };
export type ProFormaRow = {
  holderId: string; classId: string; kind: "share" | "option";
  before: string; after: string; change: string;
};

/** The dated open-law rule cards the checks and tax notes rest on. */
export const SECONDARY_LIQUIDITY_RULE_IDS = {
  tenderOfferPeriod: { ruleId: "us-fed.tender-offer-minimum-period", jurisdiction: "US-FED" },
  issuerTenderOffer: { ruleId: "us-fed.issuer-tender-offer-proration", jurisdiction: "US-FED" },
  repurchaseCapital: { ruleId: "us-de.stock-repurchase-capital-impairment", jurisdiction: "US-DE" },
  nsoSpread: { ruleId: "us-fed.nso-spread-ordinary-income", jurisdiction: "US-FED" },
  isoHoldingPeriods: { ruleId: "us-fed.iso-holding-periods-disqualifying", jurisdiction: "US-FED" },
} as const;
const rule = (k: keyof typeof SECONDARY_LIQUIDITY_RULE_IDS) => `open-law ${SECONDARY_LIQUIDITY_RULE_IDS[k].ruleId}`;
const SRC = {
  nvca: "NVCA Model Right of First Refusal and Co-Sale Agreement (April 2026)",
  cooley: "Cooley GO, Founder Basics: Founder's Stock, Vesting and Founder Departures",
  r13e4: `17 CFR § 240.13e-4 (${rule("issuerTenderOffer")})`,
  r14e1: `17 CFR § 240.14e-1; § 240.14d-1(g)(3) (${rule("tenderOfferPeriod")})`,
  dgcl160: `8 Del. C. § 160(a)(1); § 154 (${rule("repurchaseCapital")})`,
  irc61: "26 U.S.C. § 61(a)(1)",
  taxAdviser: "The Tax Adviser, Premium or paycheck? (Oct. 31, 2025)",
  nso: rule("nsoSpread"),
  iso: rule("isoHoldingPeriods"),
};
const overall = (checks: Check[]): CheckStatus =>
  checks.some(c => c.status === "blocked") ? "blocked"
  : checks.some(c => c.status === "needs_review") ? "needs_review" : "pass";

function premiumNote(holderId: string, shares: bigint, price: bigint, fmv: string | undefined,
  companyBuyer: boolean): TaxNote | undefined {
  if (shares === ZERO) return undefined;
  if (fmv === undefined) return {
    code: "fmv_not_provided", holderId,
    detail: "No fair market value was provided, so the premium over FMV cannot be measured. Supply the current 409A common value.",
    sources: [SRC.irc61, SRC.taxAdviser],
  };
  const premium = (price - units(fmv)) * shares;
  if (premium <= ZERO) return undefined;
  return companyBuyer ? {
    code: "premium_over_fmv_company_buyer", holderId, amount: money(premium),
    detail: "The company pays a service provider more than FMV. The excess may be compensation income subject to withholding rather than sale proceeds; no regulation addresses the premium directly.",
    sources: [SRC.irc61, SRC.taxAdviser],
  } : {
    code: "premium_over_fmv_third_party_buyer", holderId, amount: money(premium),
    detail: "A third party pays a service provider more than FMV. Company involvement and the buyer's relationship bear on whether the excess is compensation.",
    sources: [SRC.irc61, SRC.taxAdviser],
  };
}

function surplusCheck(companyCash: bigint, surplus: string | undefined): Check {
  if (companyCash === ZERO)
    return { check: "dgcl_160_surplus", status: "pass", detail: "The company buys no shares.", sources: [SRC.dgcl160] };
  if (surplus === undefined) return {
    check: "dgcl_160_surplus", status: "needs_review",
    detail: `The company pays ${money(companyCash)}. Provide surplus (net assets over capital) to test it against § 160(a)(1).`,
    sources: [SRC.dgcl160],
  };
  const ok = companyCash <= units(surplus);
  return {
    check: "dgcl_160_surplus", status: ok ? "pass" : "blocked",
    detail: ok
      ? `Company payment ${money(companyCash)} is within the stated surplus ${surplus}.`
      : `Company payment ${money(companyCash)} exceeds the stated surplus ${surplus}; the purchase would impair capital.`,
    sources: [SRC.dgcl160],
  };
}

// ---------------------------------------------------------------------------------------
// Secondary transfer with ROFR and co-sale
// ---------------------------------------------------------------------------------------

export type SecondaryTransferInput = {
  sellerId: string;
  buyerId: string;
  classId: string;
  /** Ledger security sold, passed through to the proposed events. */
  securityId?: string;
  /** Transfer Stock offered to the buyer. */
  shares: string;
  pricePerShare: string;
  /** The seller's holding of the class being sold. */
  sellerShares: string;
  /** Vested portion of sellerShares; omit when unknown (the check then needs review). */
  sellerVestedShares?: string;
  sellerServiceProvider?: boolean;
  /** Current 409A common value per share, for the premium note. */
  fairMarketValue?: string;
  /** Surplus (net assets over capital) for the § 160 test when the company buys. */
  companySurplus?: string;
  restrictions: {
    /** Bylaw section that restricts transfers (often where a ROFR sits). */
    bylawsRef?: string;
    consents?: { ref: string; obtained: boolean }[];
  };
  rofr?: {
    documentRef: string;
    company: { decision: "exercised" | "waived" } | { decision: "partial"; shares: string };
    /** Every Investor holding the Secondary Refusal Right, with its Capital Stock. */
    investors?: { holderId: string; capitalStock: string; electedShares: string; additionalShares?: string }[];
    /** NVCA bracketed § 2.1(e): an undersubscribed exercise forfeits the rights. */
    forfeitIfUndersubscribed?: boolean;
  };
  coSale?: {
    documentRef: string;
    /** Denominator term; defaults to sellerShares. */
    sellerTransferStock?: string;
    /** NVCA bracketed § 2.2(b): count Secondary Refusal purchases in the fraction. */
    includeSecondaryRefusalShares?: boolean;
    participants: { holderId: string; capitalStock: string; electedShares: string }[];
  };
  /** Optional current rows of the class, for a pro forma. */
  capTable?: { holderId: string; classId: string; shares: string }[];
};
const secondaryTransferSchema = z.object({
  sellerId: id, buyerId: id, classId: id, securityId: id.optional(),
  shares: quantity, pricePerShare: amount, sellerShares: quantity,
  sellerVestedShares: quantity.optional(), sellerServiceProvider: z.boolean().optional(),
  fairMarketValue: amount.optional(), companySurplus: amount.optional(),
  restrictions: z.object({
    bylawsRef: ref.optional(),
    consents: z.array(z.object({ ref, obtained: z.boolean() })).max(50).optional(),
  }),
  rofr: z.object({
    documentRef: ref,
    company: z.union([
      z.object({ decision: z.enum(["exercised", "waived"]) }),
      z.object({ decision: z.literal("partial"), shares: quantity }),
    ]),
    investors: z.array(z.object({
      holderId: id, capitalStock: quantity, electedShares: quantity, additionalShares: quantity.optional(),
    })).max(1000).optional(),
    forfeitIfUndersubscribed: z.boolean().optional(),
  }).optional(),
  coSale: z.object({
    documentRef: ref, sellerTransferStock: quantity.optional(),
    includeSecondaryRefusalShares: z.boolean().optional(),
    participants: z.array(z.object({ holderId: id, capitalStock: quantity, electedShares: quantity })).max(1000),
  }).optional(),
  capTable: z.array(z.object({ holderId: id, classId: id, shares: quantity })).max(10000).optional(),
});
export const modelSecondaryTransferEntry = entrySpec("modelSecondaryTransfer", [
  { name: "input", schema: secondaryTransferSchema },
]);

export type SecondaryLeg = {
  kind: "company_rofr" | "investor_rofr" | "investor_undersubscription" | "co_sale" | "seller_sale";
  sellerId: string; buyerId: string; shares: string; requestedShares: string; proceeds: string;
};
export type SecondaryTransferResult = {
  mode: "secondary_transfer";
  pricePerShare: string;
  offeredShares: string;
  legs: SecondaryLeg[];
  companyRofrShares: string;
  investorRofrShares: string;
  coSaleShares: string;
  sellerSharesSold: string;
  buyerShares: string;
  sellerProceeds: string;
  rofrForfeited: boolean;
  checks: Check[];
  transferStatus: CheckStatus;
  taxNotes: TaxNote[];
  events: ProposedEvent[];
  holdingChanges: { holderId: string; classId: string; change: string }[];
  proForma?: { rows: ProFormaRow[]; outstandingBefore: string; outstandingAfter: string };
  rounding: string;
  needsReview: true;
};

/**
 * One holder's sale of Transfer Stock through the NVCA ROFR and co-sale sequence:
 * the company's Right of First Refusal (§ 2.1(b)), each Investor's Secondary Refusal Right
 * capped at floor(remaining × its Capital Stock ÷ all Investors' Capital Stock) (§ 2.1(c)),
 * the undersubscription allocation pro rata to Secondary Refusal elections (§ 2.1(d)), the
 * optional forfeiture (§ 2.1(e)), then co-sale on the shares left for the buyer:
 * floor(left × participant Capital Stock ÷ (all participants' Capital Stock + seller's
 * Transfer Stock)), reducing the seller's shares (§ 2.2(b)). The buyer takes the same number
 * of shares either way. Elections above a cap are clamped. Restrictions are checked against
 * the stated document references; the documents themselves are not read.
 */
export function modelSecondaryTransfer(input: SecondaryTransferInput): SecondaryTransferResult {
  modelSecondaryTransferEntry.validate(input);
  const offered = BigInt(input.shares);
  const price = units(input.pricePerShare);
  if (offered <= ZERO) fail("shares must be positive.");
  if (price <= ZERO) fail("pricePerShare must be positive.");
  if (input.sellerId === input.buyerId) fail("The seller and buyer must differ.");
  const legs: SecondaryLeg[] = [];
  const leg = (kind: SecondaryLeg["kind"], buyerId: string, shares: bigint, requested: bigint) => {
    if (shares > ZERO || requested > ZERO)
      legs.push({ kind, sellerId: input.sellerId, buyerId, shares: shares.toString(),
        requestedShares: requested.toString(), proceeds: money(shares * price) });
  };

  // § 2.1(b): the company's ROFR.
  const rofr = input.rofr;
  let company = ZERO;
  if (rofr) {
    const decision = rofr.company;
    company = decision.decision === "partial" ? BigInt(decision.shares)
      : decision.decision === "exercised" ? offered : ZERO;
    if (company > offered) fail("The company cannot purchase more than the offered shares.");
  }
  // § 2.1(c)-(d): the Investors' Secondary Refusal Right and undersubscription.
  const investors = rofr?.investors ?? [];
  if (new Set(investors.map(i => i.holderId)).size !== investors.length)
    fail("ROFR investor holderIds must be unique.");
  if (investors.some(i => i.holderId === input.sellerId))
    fail("The seller cannot hold a Secondary Refusal Right on its own shares; list the other Investors.");
  const afterCompany = offered - company;
  const investorBase = total(investors.map(i => BigInt(i.capitalStock)));
  if (investors.length && investorBase === ZERO) fail("ROFR investors hold no Capital Stock.");
  const caps = investors.map(i => investorBase === ZERO ? ZERO : afterCompany * BigInt(i.capitalStock) / investorBase);
  const accepted = investors.map((i, k) => min(BigInt(i.electedShares), caps[k]!));
  let left = afterCompany - total(accepted);
  const extraRequests = investors.map((i, k) =>
    caps[k]! > ZERO && BigInt(i.electedShares) >= caps[k]! ? BigInt(i.additionalShares ?? "0") : ZERO);
  // Shares a capped request leaves behind go round again to the other requesters; whole
  // shares the floors leave go one each in listed order.
  const extra = investors.map(() => ZERO);
  for (;;) {
    const open = extraRequests.flatMap((request, k) => request > extra[k]! ? [k] : []);
    if (left === ZERO || open.length === 0) break;
    const base = total(open.map(k => accepted[k]!));
    let given = ZERO;
    for (const k of open) {
      const take = min(extraRequests[k]! - extra[k]!, left * accepted[k]! / base);
      extra[k] = extra[k]! + take;
      given += take;
    }
    if (given === ZERO) {
      for (const k of open) {
        if (given === left) break;
        extra[k] = extra[k]! + ONE;
        given += ONE;
      }
    }
    left -= given;
  }
  let forfeited = false;
  if (rofr?.forfeitIfUndersubscribed && left > ZERO && company + total(accepted) + total(extra) > ZERO) {
    forfeited = true;
    company = ZERO;
    accepted.fill(ZERO);
    extra.fill(ZERO);
    left = offered;
  }
  leg("company_rofr", "company", company, company);
  investors.forEach((i, k) => {
    leg("investor_rofr", i.holderId, accepted[k]!, BigInt(i.electedShares));
    leg("investor_undersubscription", i.holderId, extra[k]!, extraRequests[k]!);
  });

  // § 2.2(b): co-sale on the shares left for the buyer.
  const toBuyer = left;
  const participants = input.coSale?.participants ?? [];
  if (new Set(participants.map(p => p.holderId)).size !== participants.length)
    fail("Co-sale participant holderIds must be unique.");
  if (participants.some(p => p.holderId === input.sellerId || p.holderId === input.buyerId))
    fail("A co-sale participant cannot be the seller or the buyer.");
  const srr = (holderId: string) => {
    const k = investors.findIndex(i => i.holderId === holderId);
    return k < 0 ? ZERO : accepted[k]! + extra[k]!;
  };
  // Only Participating Investors (a positive election) enter the § 2.2(b) fraction.
  const numerators = participants.map(p => BigInt(p.electedShares) === ZERO ? ZERO
    : BigInt(p.capitalStock) + (input.coSale?.includeSecondaryRefusalShares ? srr(p.holderId) : ZERO));
  const denominator = total(numerators) + BigInt(input.coSale?.sellerTransferStock ?? input.sellerShares);
  const coSale = participants.map((p, k) =>
    denominator === ZERO ? ZERO : min(BigInt(p.electedShares), toBuyer * numerators[k]! / denominator));
  participants.forEach((p, k) => {
    const requested = BigInt(p.electedShares);
    if (coSale[k]! > ZERO || requested > ZERO)
      legs.push({ kind: "co_sale", sellerId: p.holderId, buyerId: input.buyerId,
        shares: coSale[k]!.toString(), requestedShares: requested.toString(),
        proceeds: money(coSale[k]! * price) });
  });
  const sellerToBuyer = toBuyer - total(coSale);
  leg("seller_sale", input.buyerId, sellerToBuyer, sellerToBuyer);
  const sellerSold = offered - total(coSale);

  // Restrictions.
  const checks: Check[] = [];
  const holding = BigInt(input.sellerShares);
  checks.push({
    check: "seller_holding", status: sellerSold <= holding ? "pass" : "blocked",
    detail: `The seller sells ${sellerSold} of ${holding} shares held.`, sources: [],
  });
  if (input.sellerVestedShares === undefined)
    checks.push({ check: "vested", status: "needs_review", detail: "Vested shares were not provided; unvested stock is usually not transferable.", sources: [] });
  else if (BigInt(input.sellerVestedShares) > holding) fail("sellerVestedShares exceeds sellerShares.");
  else checks.push({
    check: "vested", status: sellerSold <= BigInt(input.sellerVestedShares) ? "pass" : "blocked",
    detail: `The seller sells ${sellerSold} shares against ${input.sellerVestedShares} vested.`, sources: [],
  });
  checks.push(input.restrictions.bylawsRef
    ? { check: "bylaws", status: "pass", detail: `Transfer restrictions reviewed under ${input.restrictions.bylawsRef}.`, sources: [SRC.cooley] }
    : { check: "bylaws", status: "needs_review", detail: "No bylaw reference was given. A right of first refusal is often in the bylaws.", sources: [SRC.cooley] });
  checks.push(rofr
    ? { check: "rofr", status: "pass", detail: `Company ROFR ${forfeited ? "forfeited (undersubscribed)" : rofr.company.decision} under ${rofr.documentRef}.`, sources: [SRC.nvca] }
    : { check: "rofr", status: "needs_review", detail: "No ROFR decision was recorded. Record the company's exercise or waiver where a ROFR applies.", sources: [SRC.nvca] });
  if (participants.length === 0)
    checks.push({ check: "co_sale", status: "needs_review", detail: "No co-sale participants were stated. Confirm which holders have co-sale rights and their elections.", sources: [SRC.nvca] });
  for (const consent of input.restrictions.consents ?? [])
    checks.push({ check: `consent:${consent.ref}`, status: consent.obtained ? "pass" : "blocked",
      detail: consent.obtained ? `Consent obtained under ${consent.ref}.` : `Consent required under ${consent.ref} is outstanding.`, sources: [] });
  checks.push(surplusCheck(company * price, input.companySurplus));

  const taxNotes: TaxNote[] = [];
  if (input.sellerServiceProvider) {
    for (const [shares, companyBuyer] of [[company, true], [sellerSold - company, false]] as const) {
      const note = premiumNote(input.sellerId, shares, price, input.fairMarketValue, companyBuyer);
      if (note && !(note.code === "fmv_not_provided" && taxNotes.some(t => t.code === "fmv_not_provided"))) taxNotes.push(note);
    }
  }

  // Proposed ledger events and holding changes.
  const events: ProposedEvent[] = [];
  let n = 0;
  const base = { classId: input.classId, pricePerShare: input.pricePerShare,
    ...(input.securityId ? { securityId: input.securityId } : {}) };
  if (company > ZERO)
    events.push({ ref: `e${++n}`, action: "repurchase", holderId: input.sellerId, shares: company.toString(),
      reason: "rofr", documentRef: rofr!.documentRef, ...base });
  investors.forEach((i, k) => {
    const shares = accepted[k]! + extra[k]!;
    if (shares > ZERO) events.push({ ref: `e${++n}`, action: "transfer", fromHolderId: input.sellerId,
      toHolderId: i.holderId, shares: shares.toString(), reason: "investor_rofr", documentRef: rofr!.documentRef, ...base });
  });
  if (sellerToBuyer > ZERO)
    events.push({ ref: `e${++n}`, action: "transfer", fromHolderId: input.sellerId, toHolderId: input.buyerId,
      shares: sellerToBuyer.toString(), reason: "secondary_sale",
      ...(rofr ? { documentRef: rofr.documentRef } : {}), ...base });
  participants.forEach((p, k) => {
    if (coSale[k]! > ZERO) events.push({ ref: `e${++n}`, action: "transfer", fromHolderId: p.holderId,
      toHolderId: input.buyerId, shares: coSale[k]!.toString(), reason: "co_sale",
      documentRef: input.coSale!.documentRef, classId: input.classId, pricePerShare: input.pricePerShare });
  });
  const changes = new Map<string, bigint>();
  const bump = (holderId: string, delta: bigint) => changes.set(holderId, (changes.get(holderId) ?? ZERO) + delta);
  bump(input.sellerId, -sellerSold);
  investors.forEach((i, k) => bump(i.holderId, accepted[k]! + extra[k]!));
  participants.forEach((p, k) => bump(p.holderId, -coSale[k]!));
  bump(input.buyerId, toBuyer);
  const holdingChanges = [...changes].filter(([, v]) => v !== ZERO)
    .map(([holderId, v]) => ({ holderId, classId: input.classId, change: v.toString() }));

  let proForma: SecondaryTransferResult["proForma"];
  if (input.capTable) {
    const rows = new Map<string, bigint>();
    for (const r of input.capTable.filter(r => r.classId === input.classId))
      rows.set(r.holderId, (rows.get(r.holderId) ?? ZERO) + BigInt(r.shares));
    const before = new Map(rows);
    for (const [holderId, v] of changes) rows.set(holderId, (rows.get(holderId) ?? ZERO) + v);
    for (const [holderId, v] of rows) if (v < ZERO) fail(`Pro forma leaves ${holderId} with negative shares; check capTable.`);
    proForma = {
      rows: [...rows].map(([holderId, after]) => {
        const b = before.get(holderId) ?? ZERO;
        return { holderId, classId: input.classId, kind: "share" as const,
          before: b.toString(), after: after.toString(), change: (after - b).toString() };
      }),
      outstandingBefore: total([...before.values()]).toString(),
      outstandingAfter: total([...rows.values()]).toString(),
    };
  }
  return {
    mode: "secondary_transfer",
    pricePerShare: input.pricePerShare,
    offeredShares: offered.toString(),
    legs,
    companyRofrShares: company.toString(),
    investorRofrShares: total(accepted.map((a, k) => a + extra[k]!)).toString(),
    coSaleShares: total(coSale).toString(),
    sellerSharesSold: sellerSold.toString(),
    buyerShares: toBuyer.toString(),
    sellerProceeds: money(sellerSold * price),
    rofrForfeited: forfeited,
    checks,
    transferStatus: overall(checks),
    taxNotes,
    events,
    holdingChanges,
    ...(proForma ? { proForma } : {}),
    rounding: "Pro rata caps floor to whole shares using exact integer ratios; cash is exact to 18 decimal places.",
    needsReview: true,
  };
}

// ---------------------------------------------------------------------------------------
// Company-led tender offer
// ---------------------------------------------------------------------------------------

export type TenderPosition = {
  securityId: string;
  /** Class of the shares, or of the underlying shares for an option. */
  classId: string;
  kind: "share" | "option";
  shares: string;
  /** Shares: vested portion (unvested stock is ineligible). Options: required. */
  vestedShares?: string;
  /** Options only. */
  exercisePrice?: string;
  optionType?: "ISO" | "NSO";
};
export type TenderOfferInput = {
  pricePerShare: string;
  maxShares?: string;
  maxAmount?: string;
  eligibleClassIds: string[];
  /** Omit to make every holder of an eligible class eligible. */
  eligibleHolderIds?: string[];
  /** Vested options tender through a cashless exercise. Default true. */
  optionsEligible?: boolean;
  perHolderCap?: { shares?: string; pctOfEligible?: number };
  buyers: { buyerId: string; kind: "company" | "third_party"; maxShares?: string; maxAmount?: string }[];
  /** priority: fill buyers in listed order; pro_rata: by buyer capacity. */
  buyerAllocation: "priority" | "pro_rata";
  fairMarketValue?: string;
  companySurplus?: string;
  /** True when the issuer has a § 12 class or reports under § 15(d). */
  issuerReporting?: boolean;
  offerPeriod?: {
    commencement: string; expiration: string;
    /** Federal holidays inside the window; omit when not checked. */
    holidays?: string[];
    lastTermsChange?: string;
    /** Default 20 (Rule 14e-1(a)). */
    minimumBusinessDays?: number;
  };
  holders: {
    holderId: string;
    serviceProvider?: boolean;
    positions: TenderPosition[];
    /** Shares tendered per security, in the order the holder wants them accepted. */
    tenders: { securityId: string; shares: string }[];
  }[];
};
const tenderOfferSchema = z.object({
  pricePerShare: amount, maxShares: quantity.optional(), maxAmount: amount.optional(),
  eligibleClassIds: z.array(id).min(1).max(100),
  eligibleHolderIds: z.array(id).max(10000).optional(),
  optionsEligible: z.boolean().optional(),
  perHolderCap: z.object({ shares: quantity.optional(), pctOfEligible: z.number().min(0).max(100).optional() }).optional(),
  buyers: z.array(z.object({
    buyerId: id, kind: z.enum(["company", "third_party"]), maxShares: quantity.optional(), maxAmount: amount.optional(),
  })).min(1).max(100),
  buyerAllocation: z.enum(["priority", "pro_rata"]),
  fairMarketValue: amount.optional(), companySurplus: amount.optional(),
  issuerReporting: z.boolean().optional(),
  offerPeriod: z.object({
    commencement: isoDate, expiration: isoDate, holidays: z.array(isoDate).max(100).optional(),
    lastTermsChange: isoDate.optional(), minimumBusinessDays: z.number().int().min(1).max(260).optional(),
  }).optional(),
  holders: z.array(z.object({
    holderId: id, serviceProvider: z.boolean().optional(),
    positions: z.array(z.object({
      securityId: id, classId: id, kind: z.enum(["share", "option"]), shares: quantity,
      vestedShares: quantity.optional(), exercisePrice: amount.optional(), optionType: z.enum(["ISO", "NSO"]).optional(),
    })).max(1000),
    tenders: z.array(z.object({ securityId: id, shares: quantity })).max(1000),
  })).min(1).max(10000),
});
export const modelTenderOfferEntry = entrySpec("modelTenderOffer", [{ name: "input", schema: tenderOfferSchema }]);

export type TenderSellerReport = {
  holderId: string;
  tenderedShares: string;
  eligibleShares: string;
  acceptedShares: string;
  returnedShares: string;
  grossProceeds: string;
  exerciseCost: string;
  netProceeds: string;
  positions: {
    securityId: string; kind: "share" | "option"; tenderedShares: string; eligibleShares: string;
    requestedShares: string; acceptedShares: string; exerciseCost: string; ineligibleReason?: string;
  }[];
};
export type TenderOfferResult = {
  mode: "tender_offer";
  pricePerShare: string;
  capacityShares: string;
  tenderedShares: string;
  requestedShares: string;
  acceptedShares: string;
  oversubscribed: boolean;
  prorationFactor: string;
  unallocatedShares: string;
  buyers: { buyerId: string; kind: "company" | "third_party"; capacityShares: string | null; shares: string; cash: string }[];
  sellers: TenderSellerReport[];
  legs: { sellerId: string; buyerId: string; securityId: string; kind: "share" | "option"; shares: string; proceeds: string }[];
  totals: { grossProceeds: string; exerciseCost: string; netProceeds: string; companyCash: string; thirdPartyCash: string };
  checks: Check[];
  taxNotes: TaxNote[];
  events: ProposedEvent[];
  proForma: {
    rows: ProFormaRow[];
    outstandingBefore: string; outstandingAfter: string;
    fullyDilutedBefore: string; fullyDilutedAfter: string;
    repurchasedShares: string;
  };
  rounding: string;
  needsReview: true;
};

function businessDays(from: string, to: string, holidays: Set<string>): number {
  const start = parseIso(from, "offerPeriod.commencement");
  const end = parseIso(to, "offerPeriod.expiration");
  if (end < start) fail("The offer expires before it commences.");
  if ((end.getTime() - start.getTime()) / 86_400_000 > 3660) fail("The offer period exceeds ten years.");
  let count = 0;
  for (const d = new Date(start); d <= end; d.setUTCDate(d.getUTCDate() + 1)) {
    const day = d.getUTCDay();
    if (day !== 0 && day !== 6 && !holidays.has(d.toISOString().slice(0, 10))) count++;
  }
  return count;
}

/**
 * A company-led tender offer at a fixed price. Eligibility: an eligible class and holder;
 * vested stock; vested, in-the-money options that tender through a cashless exercise (the
 * exercise price is deducted from proceeds). Each holder's request is capped at its
 * eligible shares and the per-holder cap. When requests exceed capacity (the smallest of
 * maxShares, floor(maxAmount ÷ price) and the buyers' combined caps), each holder takes
 * floor(capacity × request ÷ all requests), "pro rata, disregarding fractions, according to
 * the number of securities tendered by each security holder" (Rule 13e-4(f)(3)), filled
 * across the holder's tenders in its stated order. Buyers take shares in listed order
 * (priority) or by capacity with largest remainders in listed order (pro_rata); sellers are
 * matched to buyers in input order. Company purchases are repurchases tested against
 * § 160; third-party purchases are transfers.
 */
export function modelTenderOffer(input: TenderOfferInput): TenderOfferResult {
  modelTenderOfferEntry.validate(input);
  const price = units(input.pricePerShare);
  if (price <= ZERO) fail("pricePerShare must be positive.");
  if (new Set(input.holders.map(h => h.holderId)).size !== input.holders.length) fail("holderIds must be unique.");
  if (new Set(input.buyers.map(b => b.buyerId)).size !== input.buyers.length) fail("buyerIds must be unique.");
  const holderIds = new Set(input.holders.map(h => h.holderId));
  const classes = new Set(input.eligibleClassIds);
  const eligibleHolders = input.eligibleHolderIds ? new Set(input.eligibleHolderIds) : undefined;
  const optionsEligible = input.optionsEligible ?? true;

  // Eligibility and requests.
  type Row = TenderSellerReport["positions"][number] & { position: TenderPosition; request: bigint; accepted: bigint };
  for (const h of input.holders) for (const p of h.positions)
    if (p.vestedShares !== undefined && BigInt(p.vestedShares) > BigInt(p.shares))
      fail(`${p.securityId}: vestedShares exceeds shares.`);
  const sellers = input.holders.map(h => {
    const byId = new Map(h.positions.map(p => [p.securityId, p]));
    if (byId.size !== h.positions.length) fail(`Holder ${h.holderId} repeats a securityId.`);
    const seen = new Set<string>();
    const rows: Row[] = h.tenders.map(t => {
      if (seen.has(t.securityId)) fail(`Holder ${h.holderId} tenders ${t.securityId} twice.`);
      seen.add(t.securityId);
      const p = byId.get(t.securityId) ?? fail(`Holder ${h.holderId} tenders unknown security ${t.securityId}.`);
      const held = BigInt(p.shares);
      const vested = p.vestedShares === undefined ? undefined : BigInt(p.vestedShares);
      let eligible = vested ?? held;
      let reason: string | undefined;
      if (!classes.has(p.classId)) { eligible = ZERO; reason = "class_not_eligible"; }
      else if (eligibleHolders && !eligibleHolders.has(h.holderId)) { eligible = ZERO; reason = "holder_not_eligible"; }
      else if (p.kind === "option") {
        if (!optionsEligible) { eligible = ZERO; reason = "options_not_eligible"; }
        else if (vested === undefined || p.exercisePrice === undefined)
          fail(`${p.securityId}: an option needs vestedShares and exercisePrice.`);
        else if (units(p.exercisePrice) >= price) { eligible = ZERO; reason = "exercise_price_at_or_above_offer"; }
      }
      const tendered = BigInt(t.shares);
      const request = min(tendered, eligible);
      if (!reason && tendered > eligible) reason = "tender_exceeds_eligible";
      return {
        securityId: p.securityId, kind: p.kind, tenderedShares: tendered.toString(), eligibleShares: eligible.toString(),
        requestedShares: "0", acceptedShares: "0", exerciseCost: "0", ...(reason ? { ineligibleReason: reason } : {}),
        position: p, request, accepted: ZERO,
      };
    });
    // Per-holder cap, filled in tender order.
    const eligibleTotal = total(h.positions.map(p => {
      if (!classes.has(p.classId) || (eligibleHolders && !eligibleHolders.has(h.holderId))) return ZERO;
      if (p.kind === "option") return !optionsEligible || p.exercisePrice === undefined || units(p.exercisePrice) >= price
        ? ZERO : BigInt(p.vestedShares ?? "0");
      return BigInt(p.vestedShares ?? p.shares);
    }));
    let cap: bigint | undefined;
    if (input.perHolderCap?.shares !== undefined) cap = BigInt(input.perHolderCap.shares);
    if (input.perHolderCap?.pctOfEligible !== undefined) {
      const [num, den] = percentage(input.perHolderCap.pctOfEligible);
      const pctCap = eligibleTotal * num / den;
      cap = cap === undefined ? pctCap : min(cap, pctCap);
    }
    if (cap !== undefined) {
      let room = cap;
      for (const r of rows) {
        const capped = min(r.request, room);
        if (capped < r.request && !r.ineligibleReason) r.ineligibleReason = "per_holder_cap";
        r.request = capped;
        room -= capped;
      }
    }
    for (const r of rows) r.requestedShares = r.request.toString();
    return { holder: h, rows, eligibleTotal, request: total(rows.map(r => r.request)) };
  });

  // Capacity.
  const buyerCaps = input.buyers.map(b => {
    const limits = [
      ...(b.maxShares !== undefined ? [BigInt(b.maxShares)] : []),
      ...(b.maxAmount !== undefined ? [units(b.maxAmount) / price] : []),
    ];
    return limits.length ? limits.reduce(min) : undefined;
  });
  if (input.buyers.some(b => holderIds.has(b.buyerId) && b.kind === "company"))
    fail("A company buyer id must not also be a holder.");
  if (sellers.some(s => s.request > ZERO && input.buyers.some(b => b.buyerId === s.holder.holderId)))
    fail("A holder cannot both tender and buy in the same offer.");
  if (input.buyers.filter(b => b.kind === "company").length > 1) fail("List the company as one buyer.");
  const limits = [
    ...(input.maxShares !== undefined ? [BigInt(input.maxShares)] : []),
    ...(input.maxAmount !== undefined ? [units(input.maxAmount) / price] : []),
    ...(buyerCaps.every(c => c !== undefined) ? [total(buyerCaps as bigint[])] : []),
  ];
  if (!limits.length) fail("State maxShares, maxAmount or a cap for every buyer.");
  const capacity = limits.reduce(min);
  const requested = total(sellers.map(s => s.request));
  const oversubscribed = requested > capacity;
  for (const s of sellers) {
    let take = oversubscribed ? capacity * s.request / requested : s.request;
    for (const r of s.rows) {
      r.accepted = min(r.request, take);
      take -= r.accepted;
      r.acceptedShares = r.accepted.toString();
    }
  }
  const acceptedTotal = total(sellers.flatMap(s => s.rows.map(r => r.accepted)));

  // Buyer allocation.
  let buyerShares: bigint[];
  if (input.buyerAllocation === "priority") {
    let left = acceptedTotal;
    buyerShares = buyerCaps.map(c => { const t = c === undefined ? left : min(c, left); left -= t; return t; });
  } else {
    if (buyerCaps.some(c => c === undefined)) fail("pro_rata buyer allocation needs a cap for every buyer.");
    const caps = buyerCaps as bigint[];
    const capTotal = total(caps);
    buyerShares = caps.map(c => capTotal === ZERO ? ZERO : acceptedTotal * c / capTotal);
    const order = caps.map((c, k) => ({ k, rem: capTotal === ZERO ? ZERO : (acceptedTotal * c) % capTotal }))
      .sort((a, b) => (b.rem > a.rem ? 1 : b.rem < a.rem ? -1 : a.k - b.k));
    let short = acceptedTotal - total(buyerShares);
    for (const { k } of order) {
      if (short === ZERO) break;
      if (buyerShares[k]! < caps[k]!) { buyerShares[k] = buyerShares[k]! + ONE; short -= ONE; }
    }
  }

  // Match sellers to buyers; proposed events.
  const legs: TenderOfferResult["legs"] = [];
  const legClass: string[] = [];
  const events: ProposedEvent[] = [];
  let n = 0;
  const remaining = [...buyerShares];
  let b = 0;
  const companyBought = new Map<string, bigint>();
  const thirdPartyBought = new Map<string, bigint>();
  for (const s of sellers) for (const r of s.rows) {
    if (r.accepted === ZERO) continue;
    let sourceEventRef: string | undefined;
    if (r.kind === "option") {
      const cost = units(r.position.exercisePrice!) * r.accepted;
      r.exerciseCost = money(cost);
      sourceEventRef = `e${++n}`;
      events.push({ ref: sourceEventRef, action: "exercise", holderId: s.holder.holderId, securityId: r.securityId,
        classId: r.position.classId, shares: r.acceptedShares, exercisePrice: r.position.exercisePrice!,
        exerciseCost: money(cost), payment: "deducted_from_proceeds" });
    }
    let left = r.accepted;
    while (left > ZERO) {
      while (remaining[b] === ZERO) b++;
      const buyer = input.buyers[b]!;
      const take = min(left, remaining[b]!);
      remaining[b] = remaining[b]! - take;
      left -= take;
      legs.push({ sellerId: s.holder.holderId, buyerId: buyer.buyerId, securityId: r.securityId, kind: r.kind,
        shares: take.toString(), proceeds: money(take * price) });
      legClass.push(r.position.classId);
      const book = buyer.kind === "company" ? companyBought : thirdPartyBought;
      book.set(s.holder.holderId, (book.get(s.holder.holderId) ?? ZERO) + take);
      const src = sourceEventRef ? { sourceEventRef } : { securityId: r.securityId };
      events.push(buyer.kind === "company"
        ? { ref: `e${++n}`, action: "repurchase", holderId: s.holder.holderId, classId: r.position.classId,
            ...src, shares: take.toString(), pricePerShare: input.pricePerShare, reason: "tender_offer" }
        : { ref: `e${++n}`, action: "transfer", fromHolderId: s.holder.holderId, toHolderId: buyer.buyerId,
            classId: r.position.classId, ...src, shares: take.toString(), pricePerShare: input.pricePerShare,
            reason: "tender_offer" });
    }
  }

  // Seller report.
  const sellerReports: TenderSellerReport[] = sellers.map(s => {
    const tendered = total(s.rows.map(r => BigInt(r.tenderedShares)));
    const accepted = total(s.rows.map(r => r.accepted));
    const cost = total(s.rows.map(r => r.kind === "option" && r.accepted > ZERO ? units(r.position.exercisePrice!) * r.accepted : ZERO));
    return {
      holderId: s.holder.holderId,
      tenderedShares: tendered.toString(),
      eligibleShares: s.eligibleTotal.toString(),
      acceptedShares: accepted.toString(),
      returnedShares: (tendered - accepted).toString(),
      grossProceeds: money(accepted * price),
      exerciseCost: money(cost),
      netProceeds: money(accepted * price - cost),
      positions: s.rows.map(({ position: _p, request: _q, accepted: _a, ...row }) => row),
    };
  });

  // Tax notes.
  const taxNotes: TaxNote[] = [];
  for (const s of sellers) {
    const h = s.holder;
    if (h.serviceProvider) {
      let fmvNoted = false;
      for (const [book, companyBuyer] of [[companyBought, true], [thirdPartyBought, false]] as const) {
        const note = premiumNote(h.holderId, book.get(h.holderId) ?? ZERO, price, input.fairMarketValue, companyBuyer);
        if (note && !(note.code === "fmv_not_provided" && fmvNoted)) taxNotes.push(note);
        if (note?.code === "fmv_not_provided") fmvNoted = true;
      }
    }
    for (const r of s.rows.filter(r => r.kind === "option" && r.accepted > ZERO)) {
      // The exercise spread is measured at FMV when supplied; the offer price only stands in.
      const at = input.fairMarketValue === undefined ? price : units(input.fairMarketValue);
      const strike = units(r.position.exercisePrice!);
      const spread = money(at > strike ? (at - strike) * r.accepted : ZERO);
      const basis = input.fairMarketValue === undefined
        ? "measured at the offer price because no FMV was supplied" : "measured at the supplied FMV";
      const type = r.position.optionType;
      taxNotes.push(type === "NSO" ? {
        code: "nso_exercise_spread", holderId: h.holderId, amount: spread,
        detail: `${r.securityId}: the NSO spread at exercise (${basis}) is ordinary income.`,
        sources: [SRC.nso],
      } : type === "ISO" ? {
        code: "iso_disqualifying_disposition", holderId: h.holderId, amount: spread,
        detail: `${r.securityId}: exercising an ISO and selling the shares in the same tender fails the holding periods; the disposition is disqualifying (spread ${basis}).`,
        sources: [SRC.iso],
      } : {
        code: "option_type_unknown", holderId: h.holderId, amount: spread,
        detail: `${r.securityId}: the option type was not given; the spread's treatment depends on ISO or NSO status (spread ${basis}).`,
        sources: [SRC.nso, SRC.iso],
      });
    }
  }

  // Compliance checks.
  const checks: Check[] = [];
  checks.push(input.issuerReporting === undefined
    ? { check: "rule_13e4_scope", status: "needs_review", detail: "State whether the issuer has a § 12 class or reports under § 15(d).", sources: [SRC.r13e4] }
    : input.issuerReporting
      ? { check: "rule_13e4_scope", status: "needs_review", detail: "Rule 13e-4 applies: Schedule TO filing, all-holders and best-price rules.", sources: [SRC.r13e4] }
      : { check: "rule_13e4_scope", status: "pass", detail: "The issuer is outside Rule 13e-4(a)(1); Regulation 14E still governs a tender offer.", sources: [SRC.r13e4] });
  if (input.issuerReporting && (input.eligibleHolderIds || input.perHolderCap))
    checks.push({ check: "rule_13e4_all_holders", status: "blocked",
      detail: "Holder lists or per-holder caps conflict with the all-holders rule for an issuer subject to Rule 13e-4(f)(8).", sources: [SRC.r13e4] });
  const period = input.offerPeriod;
  if (!period)
    checks.push({ check: "rule_14e1_period", status: "needs_review", detail: "No offer period was given. A tender offer stays open at least twenty business days.", sources: [SRC.r14e1] });
  else {
    const holidays = new Set(period.holidays ?? []);
    const minimum = period.minimumBusinessDays ?? 20;
    const inclusive = businessDays(period.commencement, period.expiration, holidays);
    const startDay = parseIso(period.commencement, "offerPeriod.commencement").getUTCDay();
    const startCounts = startDay !== 0 && startDay !== 6 && !holidays.has(period.commencement);
    const exclusive = inclusive - (startCounts ? 1 : 0);
    // A minimum below twenty relies on an exemption the inputs cannot establish.
    const status: CheckStatus = exclusive >= minimum ? (period.holidays && minimum >= 20 ? "pass" : "needs_review")
      : inclusive >= minimum ? "needs_review" : "blocked";
    checks.push({ check: "rule_14e1_period", status,
      detail: `${inclusive} business days counting the commencement date, ${exclusive} without it; minimum ${minimum}.${period.holidays ? "" : " Federal holidays were not supplied."}${minimum < 20 ? " A period under twenty business days needs exemptive relief." : ""}`,
      sources: [SRC.r14e1] });
    if (period.lastTermsChange) {
      if (period.lastTermsChange < period.commencement || period.lastTermsChange > period.expiration)
        fail("offerPeriod.lastTermsChange must fall inside the offer period.");
      const after = businessDays(period.lastTermsChange, period.expiration, holidays);
      const changeDay = parseIso(period.lastTermsChange, "offerPeriod.lastTermsChange").getUTCDay();
      const changeCounts = changeDay !== 0 && changeDay !== 6 && !holidays.has(period.lastTermsChange);
      const strict = after - (changeCounts ? 1 : 0);
      checks.push({ check: "rule_14e1_change_period",
        status: strict >= 10 ? (period.holidays ? "pass" : "needs_review") : after >= 10 ? "needs_review" : "blocked",
        detail: `${after} business days from the last change in price or amount counting that date, ${strict} without it; minimum 10.`,
        sources: [SRC.r14e1] });
    }
  }
  if (oversubscribed)
    checks.push({ check: "proration", status: "pass",
      detail: `Requests of ${requested} exceed capacity of ${capacity}; accepted pro rata disregarding fractions, leaving ${capacity - acceptedTotal} unallocated.`,
      sources: [SRC.r13e4] });
  const companyIndex = input.buyers.findIndex(b => b.kind === "company");
  const companyCash = companyIndex < 0 ? ZERO : buyerShares[companyIndex]! * price;
  checks.push(surplusCheck(companyCash, input.companySurplus));

  // Pro forma.
  const key = (holderId: string, classId: string, kind: "share" | "option") => `${holderId}\u0000${classId}\u0000${kind}`;
  const before = new Map<string, bigint>();
  const add = (map: Map<string, bigint>, k: string, v: bigint) => map.set(k, (map.get(k) ?? ZERO) + v);
  for (const h of input.holders) for (const p of h.positions) add(before, key(h.holderId, p.classId, p.kind), BigInt(p.shares));
  const after = new Map(before);
  let repurchased = ZERO;
  for (const s of sellers) for (const r of s.rows) {
    if (r.accepted === ZERO) continue;
    add(after, key(s.holder.holderId, r.position.classId, r.kind), -r.accepted);
  }
  const buyerKind = new Map(input.buyers.map(x => [x.buyerId, x.kind]));
  for (const [k, l] of legs.entries()) {
    if (buyerKind.get(l.buyerId) === "company") repurchased += BigInt(l.shares);
    else add(after, key(l.buyerId, legClass[k]!, "share"), BigInt(l.shares));
  }
  const rows: ProFormaRow[] = [...after].map(([k, v]) => {
    const [holderId, classId, kind] = k.split("\u0000") as [string, string, "share" | "option"];
    const was = before.get(k) ?? ZERO;
    return { holderId, classId, kind, before: was.toString(), after: v.toString(), change: (v - was).toString() };
  });
  const sumKind = (map: Map<string, bigint>, kind?: string) =>
    total([...map].filter(([k]) => !kind || k.endsWith(`\u0000${kind}`)).map(([, v]) => v));
  const gross = acceptedTotal * price;
  const cost = total(sellers.flatMap(s => s.rows.map(r => r.kind === "option" && r.accepted > ZERO ? units(r.position.exercisePrice!) * r.accepted : ZERO)));
  return {
    mode: "tender_offer",
    pricePerShare: input.pricePerShare,
    capacityShares: capacity.toString(),
    tenderedShares: total(sellers.flatMap(s => s.rows.map(r => BigInt(r.tenderedShares)))).toString(),
    requestedShares: requested.toString(),
    acceptedShares: acceptedTotal.toString(),
    oversubscribed,
    prorationFactor: requested === ZERO ? "0" : oversubscribed
      ? new D(capacity.toString()).div(requested.toString()).toFixed(18) : "1",
    unallocatedShares: (oversubscribed ? capacity - acceptedTotal : ZERO).toString(),
    buyers: input.buyers.map((buyer, k) => ({
      buyerId: buyer.buyerId, kind: buyer.kind,
      capacityShares: buyerCaps[k] === undefined ? null : buyerCaps[k]!.toString(),
      shares: buyerShares[k]!.toString(), cash: money(buyerShares[k]! * price),
    })),
    sellers: sellerReports,
    legs,
    totals: {
      grossProceeds: money(gross), exerciseCost: money(cost), netProceeds: money(gross - cost),
      companyCash: money(companyCash), thirdPartyCash: money(gross - companyCash),
    },
    checks,
    taxNotes,
    events,
    proForma: {
      rows,
      outstandingBefore: sumKind(before, "share").toString(),
      outstandingAfter: sumKind(after, "share").toString(),
      fullyDilutedBefore: sumKind(before).toString(),
      fullyDilutedAfter: sumKind(after).toString(),
      repurchasedShares: repurchased.toString(),
    },
    rounding: "Pro rata acceptances and buyer shares floor to whole shares using exact integer ratios; cash is exact to 18 decimal places.",
    needsReview: true,
  };
}

// ---------------------------------------------------------------------------------------
// Registered entrypoint
// ---------------------------------------------------------------------------------------

export type SecondaryLiquidityInput =
  | ({ mode: "secondary_transfer" } & SecondaryTransferInput)
  | ({ mode: "tender_offer" } & TenderOfferInput);
export const modelSecondaryLiquidityEntry = entrySpec("modelSecondaryLiquidity", [{
  name: "input",
  schema: z.discriminatedUnion("mode", [
    secondaryTransferSchema.extend({ mode: z.literal("secondary_transfer") }),
    tenderOfferSchema.extend({ mode: z.literal("tender_offer") }),
  ]),
}]);
/** Dispatches to modelSecondaryTransfer or modelTenderOffer by `mode`. */
export function modelSecondaryLiquidity(input: SecondaryLiquidityInput): SecondaryTransferResult | TenderOfferResult {
  modelSecondaryLiquidityEntry.validate(input);
  const { mode, ...rest } = input;
  return mode === "secondary_transfer"
    ? modelSecondaryTransfer(rest as SecondaryTransferInput)
    : modelTenderOffer(rest as TenderOfferInput);
}
