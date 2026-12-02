// High-precision counterpart of capTable.ts. Formula sources: YC Post-Money
// Safe User Guide, Q&A B/D and Appendix II (https://www.ycombinator.com/documents).
// Pre-money SAFE capitalization: Ashurst Perkins Coie, "What is the Difference Between
// 'Pre-Money' and 'Post-Money' Valuation Cap SAFEs?" (June 15, 2021,
// https://www.ashurstperkinscoie.com/en/insights/what-is-the-difference-between-pre-money-and-post-money-valuation-cap-safes/):
// the pre-money SAFE price is the cap divided by the capitalization before the SAFEs,
// so it stays fixed as more SAFEs are sold; its Company A tables are replayed in tests.
// McLane Middleton, "Pre-Money vs. Post-Money SAFEs: Why the Definition of 'Company
// Capitalization' Matters More Than You Think" (David Wittmann, August 11, 2026,
// https://www.mclane.com/insights/pre-money-vs-post-money-safes-why-the-definition-of-company-capitalization-matters-more-than-you-think/):
// pre-money Company Capitalization includes plan reserves created or increased in the
// financing and excludes other SAFEs.
// Discount conversion: Cooley GO, "Calculating Share Price With Outstanding Convertible
// Notes or Safes" (https://www.cooleygo.com/calculating-share-price-outstanding-convertible-notes-or-safes/).
// This interface retains full decimal precision during pricing, unlike the legacy
// four-decimal educational examples. Whole shares floor, pool top-ups ceil.
// Inputs describe a single proposed financing. MFN elections and note conversions
// must be resolved by the caller. No grants, transfers or legal actions are authorized.
import { Decimal } from "decimal.js";
import { z } from "zod";
import { entrySpec } from "./entryValidation";
import { addMonthsClamped, parseIso } from "./calendar";
const D = Decimal.clone({ precision: 60, rounding: Decimal.ROUND_HALF_UP });
const dec = (value: Decimal.Value = 0) => new D(value);
const sum = (values: Decimal.Value[]) => values.reduce<Decimal>((n, value) => n.plus(value), dec());
const fail = (message: string): never => { throw new RangeError(message); };
// Validated cash strings have at most 18 fractional places. Keep share decisions
// as exact integer ratios rather than dividing by rounded prices.
const moneyScale = BigInt(10) ** BigInt(18);
const moneyUnits = (value: string): bigint => {
  const [whole, fraction = ""] = value.split(".");
  return BigInt(whole!) * moneyScale + BigInt(fraction.padEnd(18, "0"));
};
const percentage = (value: number): [bigint, bigint] => {
  const [whole, fraction = ""] = dec(value).toFixed().split(".");
  return [BigInt(whole! + fraction), BigInt(100) * BigInt(10) ** BigInt(fraction.length)];
};
const totalShares = (values: bigint[]) => values.reduce((total, value) => total + value, BigInt(0));

export type RoundResult = {
  pricePerShare: string;
  preMoney: string;
  newMoney: string;
  postMoney: string;
  poolIncrease: string;
  conversions: {
    securityId: string;
    holderId: string;
    shares: string;
    method: "cap" | "discount" | "round";
    price: string;
  }[];
  allocations: { holderId: string; shares: string; amount: string; unallocatedCash: string }[];
  fullyDilutedShares: string;
  /** Shares the pre-money buys: fully diluted after conversions and the pool top-up, before new money. */
  pricingShares: string;
  poolPct: string;
  rounding: string;
};
export type DecimalRoundInput = {
  fullyDilutedShares: string;
  availablePoolShares: string;
  safes: {
    id: string; holderId: string; amount: string; cap?: string; discountPct?: number;
    valuationType?: "post_money" | "pre_money";
  }[];
  preMoney: string;
  poolTargetPct: number;
  investments: { holderId: string; amount: string }[];
  /** New money that sizes the post-money pool target, when it differs from the sum of
   * investments: the whole round when this call issues only the initial closing, or the
   * term-sheet amount when pro rata carve-outs change individual purchases (re-cut purchases
   * round up to whole cents, so their sum can exceed it by cents). */
  sizingNewMoney?: string;
};
// Bounded decimal strings prevent Number precision loss and unbounded parse work.
const quantity = z.string().regex(/^(0|[1-9]\d{0,29})$/);
const amount = z.string().regex(/^(0|[1-9]\d{0,19})(\.\d{1,18})?$/);
const id = z.string().min(1).max(256);
export const modelDecimalRoundEntry = entrySpec("modelDecimalRound", [{
  name: "input",
  schema: z.object({
    fullyDilutedShares: quantity,
    availablePoolShares: quantity,
    preMoney: amount,
    poolTargetPct: z.number().min(0).max(100),
    safes: z.array(z.object({ id, holderId: id, amount, cap: amount.optional(),
      discountPct: z.number().min(0).lt(100).optional(),
      valuationType: z.enum(["post_money", "pre_money"]).optional() })).max(10000),
    investments: z.array(z.object({ holderId: id, amount })).min(1).max(10000),
    sizingNewMoney: amount.optional(),
  }),
}]);
/**
 * YC post-money SAFE cap ownership = investment/cap; discount chooses the lower
 * conversion price. A pre-money SAFE converts at cap / (shares before the SAFEs plus the
 * pool top-up); other SAFEs are outside its capitalization. Pool top-up is solved against
 * post-financing capitalization.
 * See capTable.ts for formula derivations and the legacy rounded-price contract.
 * Throws RangeError for invalid inputs, unsupported scale or nonconvergence.
 */
export function modelDecimalRound(input: DecimalRoundInput): RoundResult {
  modelDecimalRoundEntry.validate(input);
  if (dec(input.preMoney).lte(0)) fail("preMoney must be positive.");
  if (dec(input.availablePoolShares).gt(input.fullyDilutedShares))
    fail("availablePoolShares exceeds fullyDilutedShares.");
  if (new Set(input.safes.map(s => s.id)).size !== input.safes.length)
    fail("SAFE ids must be unique.");
  for (const safe of input.safes) {
    if (dec(safe.amount).lte(0)) fail("SAFE amount must be positive.");
    if (safe.cap !== undefined && dec(safe.cap).lte(safe.valuationType === "pre_money" ? 0 : safe.amount))
      fail("SAFE cap must be positive; a post-money cap must exceed its investment.");
  }
  for (const investment of input.investments)
    if (dec(investment.amount).lte(0)) fail("Investment amount must be positive.");
  const { safes } = input;
  const terms = input;
  const pre = dec(terms.preMoney);
  const cash = sum(terms.investments.map((x) => x.amount));
  const fd = dec(input.fullyDilutedShares);
  if (fd.lte(0)) fail("A round requires existing shares.");
  if (sum(safes.map((s) => (s.cap && s.valuationType !== "pre_money" ? dec(s.amount).div(s.cap) : 0))).gte(1))
    fail("SAFE caps allocate 100% or more before the round.");
  if (
    sum(safes.map((s) => dec(s.amount).div(dec(1).minus(dec(s.discountPct ?? 0).div(100))))).gte(
      pre,
    )
  )
    fail("SAFE price claims reach the pre-money valuation.");
  const preUnits = moneyUnits(terms.preMoney);
  const investedUnits = totalShares(terms.investments.map(x => moneyUnits(x.amount)));
  const cashUnits = terms.sizingNewMoney === undefined ? investedUnits : moneyUnits(terms.sizingNewMoney);
  if (cashUnits <= BigInt(0)) fail("sizingNewMoney must be positive.");
  const fdShares = BigInt(input.fullyDilutedShares);
  const available = BigInt(input.availablePoolShares);
  const [targetNumerator, targetDenominator] = percentage(terms.poolTargetPct);
  const targetCapital = targetNumerator * (preUnits + cashUnits);
  const poolDenominator = targetDenominator * preUnits - targetCapital;
  if (poolDenominator <= BigInt(0)) fail("The pool target is unreachable at this valuation.");
  const safeTerms = safes.map(s => ({
    amount: moneyUnits(s.amount), cap: s.cap === undefined ? undefined : moneyUnits(s.cap),
    discount: percentage(s.discountPct ?? 0), preMoney: s.valuationType === "pre_money",
  }));
  let conversion = safes.map(() => BigInt(0));
  let increase = BigInt(0);
  let pricingShares = BigInt(0);
  let converged = false;
  const routes: ("cap" | "discount" | "round")[] = [];
  for (let iteration = 0; iteration < 2000; iteration++) {
    const totalConversion = totalShares(conversion);
    const company = fdShares + totalConversion;
    const poolNumerator = targetCapital * company - available * targetDenominator * preUnits;
    increase = poolNumerator > BigInt(0) ? (poolNumerator + poolDenominator - BigInt(1)) / poolDenominator : BigInt(0);
    pricingShares = company + increase;
    const next = safes.map((s, i) => {
      const term = safeTerms[i]!;
      const [discountNumerator, discountDenominator] = term.discount;
      const byPrice = term.amount * pricingShares * discountDenominator
        / (preUnits * (discountDenominator - discountNumerator));
      const byCap = term.cap === undefined ? BigInt(0)
        : term.preMoney ? term.amount * (fdShares + increase) / term.cap
        : term.amount * (fdShares + totalConversion - (conversion[i] ?? BigInt(0))) / (term.cap - term.amount);
      routes[i] = byCap >= byPrice && s.cap ? "cap" : s.discountPct ? "discount" : "round";
      return byCap > byPrice ? byCap : byPrice;
    });
    if (next.every((n, i) => n === conversion[i])) {
      converged = true;
      break;
    }
    conversion = next;
  }
  if (!converged) fail("SAFE conversion did not converge. Use a reviewed conversion schedule.");
  if (conversion.some(shares => shares <= BigInt(0)))
    fail("A SAFE converts to less than one whole share. Use a reviewed conversion schedule.");
  const price = pre.div(pricingShares.toString());
  if (price.toDecimalPlaces(18).lte(0))
    fail("The share price is below the supported decimal scale.");
  const allocations = terms.investments.map(x => {
    const numerator = moneyUnits(x.amount) * pricingShares;
    const shares = numerator / preUnits;
    if (shares <= BigInt(0)) fail("An investment is too small to buy one whole share.");
    const remainder = numerator - shares * preUnits;
    return {
      holderId: x.holderId,
      shares: shares.toString(),
      amount: x.amount,
      unallocatedCash: dec(remainder.toString()).div((pricingShares * moneyScale).toString()).toFixed(18),
    };
  });
  const fullyDiluted = fdShares + totalShares(conversion) + increase
    + totalShares(allocations.map(a => BigInt(a.shares)));
  return {
    pricePerShare: price.toFixed(18),
    preMoney: terms.preMoney,
    newMoney: cash.toFixed(),
    postMoney: pre.plus(terms.sizingNewMoney ?? cash).toFixed(),
    poolIncrease: increase.toString(),
    conversions: safes.map((s, i) => ({
      securityId: s.id,
      holderId: s.holderId,
      shares: (conversion[i] ?? BigInt(0)).toString(),
      method: routes[i] ?? "round",
      price: dec(s.amount)
        .div((conversion[i] ?? BigInt(1)).toString())
        .toFixed(18),
    })),
    allocations,
    fullyDilutedShares: fullyDiluted.toString(),
    pricingShares: pricingShares.toString(),
    poolPct: dec((available + increase).toString()).div(fullyDiluted.toString()).times(100).toFixed(8),
    rounding:
      "Whole shares floor and pool increases ceil using exact integer ratios; prices calculate at 60 significant digits and display at 18 decimal places. Residual cash is reported.",
  };
}

export type ConvertibleAssumptionInput = {
  /** Fully diluted shares before any listed instrument converts, including the plan reserve. */
  fullyDilutedShares: string;
  instruments: {
    id: string;
    /** Converting amount: SAFE purchase amount, or note principal plus the interest that converts. */
    amount: string;
    cap?: string;
    discountPct?: number;
    /** post_money: cap / (shares + all converting instruments); pre_money: cap / shares. */
    capBasis: "post_money" | "pre_money";
  }[];
  /** Assumed price per share of the financing. Omit to convert at the cap only. */
  pricePerShare?: string;
};
export type ConvertibleAssumptionResult = {
  conversions: { id: string; shares: string; method: "cap" | "discount" | "round"; price: string }[];
  unconverted: { id: string; reason: "no_cap_or_price" | "below_one_share" }[];
  convertedShares: string;
  fullyDilutedShares: string;
  rounding: string;
};
export const convertAtAssumptionEntry = entrySpec("convertAtAssumption", [{
  name: "input",
  schema: z.object({
    fullyDilutedShares: quantity,
    pricePerShare: amount.optional(),
    instruments: z.array(z.object({ id, amount, cap: amount.optional(),
      discountPct: z.number().min(0).lt(100).optional(),
      capBasis: z.enum(["post_money", "pre_money"]) })).max(10000),
  }),
}]);
/**
 * Converts outstanding SAFEs and notes at a stated assumption: at the cap only, or at an
 * assumed financing price where each instrument takes the lowest of the round price, the
 * discount price and the cap price (Cooley GO). A post-money cap prices against shares plus
 * every converting instrument (YC Post-Money Safe User Guide §C.1, solved as a fixed point);
 * a pre-money cap prices against the shares before the instruments (Ashurst Perkins Coie).
 * Without a cap or a price, an instrument does not convert. Whole shares floor.
 * Throws RangeError for invalid inputs or nonconvergence.
 */
export function convertAtAssumption(input: ConvertibleAssumptionInput): ConvertibleAssumptionResult {
  convertAtAssumptionEntry.validate(input);
  if (new Set(input.instruments.map(s => s.id)).size !== input.instruments.length)
    fail("Instrument ids must be unique.");
  const fd = BigInt(input.fullyDilutedShares);
  if (fd <= BigInt(0)) fail("Conversion requires existing shares.");
  const price = input.pricePerShare === undefined ? undefined : moneyUnits(input.pricePerShare);
  if (price !== undefined && price <= BigInt(0)) fail("pricePerShare must be positive.");
  for (const s of input.instruments) {
    if (dec(s.amount).lte(0)) fail("Instrument amount must be positive.");
    if (s.cap !== undefined && dec(s.cap).lte(s.capBasis === "post_money" ? s.amount : 0))
      fail("A cap must be positive; a post-money cap must exceed its investment.");
  }
  const converting = input.instruments.filter(s => s.cap !== undefined || price !== undefined);
  if (sum(converting.map(s => (s.cap && s.capBasis === "post_money" ? dec(s.amount).div(s.cap) : 0))).gte(1))
    fail("Post-money caps allocate 100% or more.");
  const terms = converting.map(s => ({
    amount: moneyUnits(s.amount), cap: s.cap === undefined ? undefined : moneyUnits(s.cap),
    discount: percentage(s.discountPct ?? 0), post: s.capBasis === "post_money",
  }));
  let shares = converting.map(() => BigInt(0));
  const routes: ("cap" | "discount" | "round")[] = [];
  let converged = false;
  for (let iteration = 0; iteration < 2000 && !converged; iteration++) {
    const total = totalShares(shares);
    const next = terms.map((t, i) => {
      const [n, d] = t.discount;
      // Exact share quantities as [numerator, denominator]; the larger one is the lower price.
      const byPrice = price === undefined ? undefined : [t.amount * d, price * (d - n)] as const;
      const byCap = t.cap === undefined ? undefined
        : t.post ? [t.amount * (fd + total - shares[i]!), t.cap - t.amount] as const
        : [t.amount * fd, t.cap] as const;
      const capWins = byCap !== undefined
        && (byPrice === undefined || byCap[0] * byPrice[1] >= byPrice[0] * byCap[1]);
      routes[i] = capWins ? "cap" : n > BigInt(0) ? "discount" : "round";
      const [num, den] = (capWins ? byCap : byPrice)!;
      return num / den;
    });
    converged = next.every((value, i) => value === shares[i]);
    shares = next;
  }
  if (!converged) fail("Conversion did not converge.");
  const convertedShares = totalShares(shares);
  return {
    conversions: converting.flatMap((s, i) => shares[i]! > BigInt(0) ? [{
      id: s.id,
      shares: shares[i]!.toString(),
      method: routes[i]!,
      price: dec(s.amount).div(shares[i]!.toString()).toFixed(18),
    }] : []),
    unconverted: input.instruments.flatMap((s): ConvertibleAssumptionResult["unconverted"] =>
      !converting.includes(s) ? [{ id: s.id, reason: "no_cap_or_price" as const }]
      : shares[converting.indexOf(s)] === BigInt(0) ? [{ id: s.id, reason: "below_one_share" as const }]
      : []),
    convertedShares: convertedShares.toString(),
    fullyDilutedShares: (fd + convertedShares).toString(),
    rounding: "Whole shares floor using exact integer ratios; prices display at 18 decimal places.",
  };
}

/**
 * Monthly vesting convention from Cooley GO, Founder's Stock, Vesting and Founder
 * Departures (https://www.cooleygo.com/founder-basics-founders-stock/).
 * Cumulative whole shares floor. Calendar anniversaries clamp to month end;
 * termination caps the accrual date. Contract terms determine applicability.
 */
export function vestedMonthlyShares(input: {
  shares: string; start: string; months: number; cliffMonths?: number;
  asOf: string; terminatedAt?: string;
}): string {
  const parsed = z.object({
    shares: quantity, start: z.string(), months: z.number().int().min(1).max(1200),
    cliffMonths: z.number().int().min(0).max(1200).optional(), asOf: z.string(),
    terminatedAt: z.string().optional(),
  }).safeParse(input);
  if (!parsed.success) fail(`vestedMonthlyShares: ${parsed.error.message}`);
  parseIso(input.start, "start");
  parseIso(input.asOf, "asOf");
  if (input.terminatedAt !== undefined) parseIso(input.terminatedAt, "terminatedAt");
  if ((input.cliffMonths ?? 0) > input.months) fail("Cliff exceeds the vesting duration.");
  const at = input.terminatedAt && input.terminatedAt < input.asOf ? input.terminatedAt : input.asOf;
  if (at < input.start) return "0";
  let elapsed = 0;
  while (elapsed < input.months && addMonthsClamped(input.start, elapsed + 1) <= at) elapsed++;
  if (elapsed < (input.cliffMonths ?? 0)) return "0";
  return (BigInt(input.shares) * BigInt(elapsed) / BigInt(input.months)).toString();
}
