// Rule 701 sales tracking: the 12-month sales limit of 17 CFR § 230.701(d) and the
// $10 million enhanced-disclosure trigger of § 230.701(e).
//
// Pure, client-safe, deterministic; UTC ISO-date arithmetic and integer-cent sums. Every
// legal proposition cites a dated rule in open-law/US-FED/ (the vitest gate resolves each
// id from disk), and the tests replay the SEC staff's published examples (Securities Act
// Rules C&DIs 271.08, 271.10, 271.11, 271.26 and 271.27).
//
// Conventions (explicit, and the reason every result is needsReview):
// - The caller supplies only sales made in reliance on Rule 701 ((d)(3)(iv)), each with
//   its aggregate sales price ((d)(3)(i): options at exercise price x shares; non-cash
//   consideration and services valued by the caller) and its share count (options,
//   warrants and RSUs count their underlying shares, (d)(3)(iii)).
// - Options and RSUs are dated at grant ((d)(3)(ii); C&DI 271.24); other securities at sale.
// - Cancelled or forfeited option shares stop counting from their removal date (C&DI
//   271.11). A repricing removes the original grant and the caller records the repriced
//   option as a new sale on the repricing date (C&DI 271.10). Other securities take no
//   removals: the staff positions cover options only.
// - Rolling period: a sale dated d counts in the period ending on E when E - 12 months < d
//   <= E, with E - 12 months clamped to the month's last day (Feb 29 - 12 months = Feb 28).
//   Fixed period: 12-month periods from a caller anchor (C&DI 271.06 allows either, used
//   consistently).
// - The dollar limits ($1,000,000; 15% of total assets) apply to the aggregate sales price
//   and the 15%-of-class limit applies to the number of securities sold. A period is within
//   the limit when either measure is within its limit. Counsel confirms this reading.
// - The percentage tests use the latest balance sheet on or before the evaluation date,
//   and only when it is no older than the last fiscal year end ((d)(2)(ii)-(iii); C&DI
//   271.09). Without a usable balance sheet only the $1,000,000 amount applies.
// Educational decision support, not legal advice; it never authorizes a grant or a sale.
// ---------------------------------------------------------------------------

import { z } from 'zod'
import { addMonthsClamped, parseIso } from './calendar'
import { entrySpec } from './entryValidation'

/** The rules this module cites. The vitest gate asserts every id resolves to a committed
 * rule with the matching jurisdiction. */
export const RULE_701_RULE_IDS = {
  exemption: { ruleId: 'us-fed.rule-701-compensatory-exemption', jurisdiction: 'US-FED' },
  saleMeasurement: { ruleId: 'us-fed.rule-701-sale-measurement', jurisdiction: 'US-FED' },
  calculationPeriod: { ruleId: 'us-fed.rule-701-calculation-period', jurisdiction: 'US-FED' },
  cancelledRepriced: { ruleId: 'us-fed.rule-701-cancelled-repriced-options', jurisdiction: 'US-FED' },
  disclosureTrigger: { ruleId: 'us-fed.rule-701-disclosure-trigger', jurisdiction: 'US-FED' },
} as const

/** 17 CFR § 230.701(d)(2)(i)-(iii) and (e). */
export const RULE_701_PARAMS = {
  floorDollars: 1_000_000,
  totalAssetsPct: 15,
  outstandingClassPct: 15,
  disclosureThresholdDollars: 10_000_000,
} as const

export type Rule701SaleKind = 'option' | 'rsu' | 'restricted_stock' | 'stock' | 'other'
export type Rule701RemovalReason = 'cancelled' | 'forfeited' | 'repriced'

export interface Rule701Removal {
  date: string
  shares: number
  reason: Rule701RemovalReason
}

export interface Rule701Sale {
  id: string
  kind: Rule701SaleKind
  /** Grant date for options and RSUs; sale date otherwise. */
  date: string
  /** Securities sold; underlying shares for options, warrants and RSUs. */
  shares: number
  /** Aggregate sales price in dollars; options: exercise price x shares. */
  aggregateSalesPrice: number
  /** Options only. */
  removals?: Rule701Removal[]
}

export interface Rule701BalanceSheet {
  date: string
  totalAssets: number
  /** Outstanding securities of the class sold under Rule 701, counting currently
   * exercisable or convertible securities other than those issued under Rule 701. */
  outstandingClassShares: number
}

export interface Rule701Inputs {
  sales: Rule701Sale[]
  balanceSheets: Rule701BalanceSheet[]
  asOf: string
  /** Fiscal year end as MM-DD; without it the balance-sheet age is not tested. */
  fiscalYearEnd?: string
  /** Anchor of fixed 12-month periods; omitted means rolling periods. */
  fixedPeriodStart?: string
}

const RemovalSchema = z.object({
  date: z.string(),
  shares: z.number(),
  reason: z.enum(['cancelled', 'forfeited', 'repriced']),
})

export const Rule701SaleSchema = z.object({
  id: z.string(),
  kind: z.enum(['option', 'rsu', 'restricted_stock', 'stock', 'other']),
  date: z.string(),
  shares: z.number(),
  aggregateSalesPrice: z.number(),
  removals: z.array(RemovalSchema).optional(),
})

export const Rule701BalanceSheetSchema = z.object({
  date: z.string(),
  totalAssets: z.number(),
  outstandingClassShares: z.number(),
})

export const Rule701InputsSchema = z.object({
  sales: z.array(Rule701SaleSchema),
  balanceSheets: z.array(Rule701BalanceSheetSchema),
  asOf: z.string(),
  fiscalYearEnd: z.string().optional(),
  fixedPeriodStart: z.string().optional(),
})

/** Registered entrypoint arguments (open-modules/registry.json). */
export const rule701ReportEntry = entrySpec('rule701Report', [{ name: 'inputs', schema: Rule701InputsSchema }])

export interface Rule701Period {
  evaluatedOn: string
  periodStart: string
  periodEnd: string
  saleIds: string[]
  aggregateSalesPrice: number
  sharesSold: number
  balanceSheetDate: string | null
  /** False when the balance sheet predates the last fiscal year end; null when untested. */
  balanceSheetCurrent: boolean | null
  /** Greatest of $1,000,000 and 15% of total assets (assets only from a usable sheet). */
  dollarLimit: number
  /** 15% of the outstanding class, rounded down; null without a usable balance sheet. */
  shareLimit: number | null
  dollarHeadroom: number
  shareHeadroom: number | null
  withinLimit: boolean
  /** Aggregate sales price above $10,000,000. */
  disclosureRequired: boolean
  disclosureHeadroom: number
}

export interface Rule701Report {
  method: 'rolling' | 'fixed'
  current: Rule701Period
  /** Periods evaluated on each sale date (and asOf) that exceed the limit or require
   * the § 230.701(e) disclosure. */
  exceptions: Rule701Period[]
  firstLimitExceededOn: string | null
  firstDisclosureRequiredOn: string | null
  /** Sales dated on a day their period exceeds the limit (C&DI 271.07). */
  salesOverLimit: string[]
  /** Sales in a period that requires the disclosure (C&DI 271.12, 271.26). */
  salesRequiringDisclosure: string[]
  warnings: string[]
  ruleIds: string[]
  jurisdiction: 'US-FED'
  needsReview: true
  note: string
}

const DISCLAIMER =
  'Rule 701 arithmetic from caller-supplied sales and balance-sheet figures, not legal advice; it never authorizes a grant or a sale. State compensatory exemptions are separate.'

const cents = (dollars: number): number => Math.round(dollars * 100)
const dollars = (c: number): number => c / 100

function shiftDays(iso: string, days: number): string {
  const d = parseIso(iso, 'date')
  d.setUTCDate(d.getUTCDate() + days)
  return d.toISOString().slice(0, 10)
}

/** iso minus 12 months, clamped to the target month's last day. */
function minusTwelveMonths(iso: string): string {
  const d = parseIso(iso, 'date')
  const year = d.getUTCFullYear() - 1
  const month = d.getUTCMonth()
  const last = new Date(0)
  last.setUTCFullYear(year, month + 1, 0)
  const day = Math.min(d.getUTCDate(), last.getUTCDate())
  return `${String(year).padStart(4, '0')}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`
}

function lastFiscalYearEnd(fiscalYearEnd: string, on: string): string {
  const year = Number(on.slice(0, 4))
  const candidate = `${on.slice(0, 4)}-${fiscalYearEnd}`
  return candidate < on ? candidate : `${String(year - 1).padStart(4, '0')}-${fiscalYearEnd}`
}

function fixedPeriod(anchor: string, on: string): { start: string; end: string } {
  let k = 0
  while (addMonthsClamped(anchor, 12 * (k + 1)) <= on) k++
  return { start: addMonthsClamped(anchor, 12 * k), end: shiftDays(addMonthsClamped(anchor, 12 * (k + 1)), -1) }
}

function validate(inputs: Rule701Inputs): void {
  parseIso(inputs.asOf, 'asOf')
  if (inputs.fixedPeriodStart !== undefined) {
    parseIso(inputs.fixedPeriodStart, 'fixedPeriodStart')
    if (inputs.fixedPeriodStart > inputs.asOf) throw new RangeError('fixedPeriodStart must be on or before asOf')
  }
  if (inputs.fiscalYearEnd !== undefined) {
    if (!/^\d{2}-\d{2}$/.test(inputs.fiscalYearEnd) || inputs.fiscalYearEnd === '02-29') {
      throw new RangeError('fiscalYearEnd must be MM-DD (02-29 is not supported)')
    }
    parseIso(`2001-${inputs.fiscalYearEnd}`, 'fiscalYearEnd')
  }
  const ids = new Set<string>()
  for (const s of inputs.sales) {
    if (ids.has(s.id)) throw new RangeError(`sale ${s.id}: duplicate id`)
    ids.add(s.id)
    parseIso(s.date, `sale ${s.id}: date`)
    if (inputs.fixedPeriodStart !== undefined && s.date < inputs.fixedPeriodStart) {
      throw new RangeError(`sale ${s.id}: dated before fixedPeriodStart`)
    }
    if (!Number.isInteger(s.shares) || s.shares <= 0) throw new RangeError(`sale ${s.id}: shares must be a positive integer`)
    if (!(s.aggregateSalesPrice >= 0) || !Number.isFinite(s.aggregateSalesPrice)) {
      throw new RangeError(`sale ${s.id}: aggregateSalesPrice must be a finite number >= 0`)
    }
    if (s.kind !== 'option' && (s.removals ?? []).length > 0) {
      throw new RangeError(`sale ${s.id}: removals apply only to options (C&DIs 271.10, 271.11)`)
    }
    let removed = 0
    for (const r of s.removals ?? []) {
      parseIso(r.date, `sale ${s.id}: removal date`)
      if (r.date < s.date) throw new RangeError(`sale ${s.id}: removal before the sale date`)
      if (!Number.isInteger(r.shares) || r.shares <= 0) throw new RangeError(`sale ${s.id}: removal shares must be a positive integer`)
      removed += r.shares
    }
    if (removed > s.shares) throw new RangeError(`sale ${s.id}: removals exceed the shares sold`)
  }
  for (const b of inputs.balanceSheets) {
    parseIso(b.date, 'balance sheet date')
    if (!(b.totalAssets >= 0) || !Number.isFinite(b.totalAssets)) throw new RangeError('totalAssets must be a finite number >= 0')
    if (!Number.isInteger(b.outstandingClassShares) || b.outstandingClassShares < 0) {
      throw new RangeError('outstandingClassShares must be a non-negative integer')
    }
  }
}

function evaluate(inputs: Rule701Inputs, on: string): Rule701Period {
  const fixed = inputs.fixedPeriodStart !== undefined ? fixedPeriod(inputs.fixedPeriodStart, on) : null
  const periodStart = fixed ? fixed.start : shiftDays(minusTwelveMonths(on), 1)
  const periodEnd = fixed ? fixed.end : on
  const saleIds: string[] = []
  let priceCents = 0
  let shares = 0
  for (const s of inputs.sales) {
    if (s.date < periodStart || s.date > on) continue
    const removed = (s.removals ?? []).filter((r) => r.date <= on).reduce((n, r) => n + r.shares, 0)
    const remaining = s.shares - removed
    if (remaining === 0) continue
    saleIds.push(s.id)
    shares += remaining
    priceCents += Math.round((cents(s.aggregateSalesPrice) * remaining) / s.shares)
  }

  const sheet = inputs.balanceSheets
    .filter((b) => b.date <= on)
    .sort((a, b) => b.date.localeCompare(a.date))[0]
  const current = sheet && inputs.fiscalYearEnd !== undefined ? sheet.date >= lastFiscalYearEnd(inputs.fiscalYearEnd, on) : null
  const usable = sheet !== undefined && current !== false
  const floorCents = cents(RULE_701_PARAMS.floorDollars)
  const assetsCents = usable ? Math.floor((cents(sheet.totalAssets) * RULE_701_PARAMS.totalAssetsPct) / 100) : 0
  const dollarLimitCents = Math.max(floorCents, assetsCents)
  const shareLimit = usable ? Math.floor((sheet.outstandingClassShares * RULE_701_PARAMS.outstandingClassPct) / 100) : null
  const thresholdCents = cents(RULE_701_PARAMS.disclosureThresholdDollars)
  return {
    evaluatedOn: on,
    periodStart,
    periodEnd,
    saleIds,
    aggregateSalesPrice: dollars(priceCents),
    sharesSold: shares,
    balanceSheetDate: sheet?.date ?? null,
    balanceSheetCurrent: current,
    dollarLimit: dollars(dollarLimitCents),
    shareLimit,
    dollarHeadroom: dollars(dollarLimitCents - priceCents),
    shareHeadroom: shareLimit === null ? null : shareLimit - shares,
    withinLimit: priceCents <= dollarLimitCents || (shareLimit !== null && shares <= shareLimit),
    disclosureRequired: priceCents > thresholdCents,
    disclosureHeadroom: dollars(thresholdCents - priceCents),
  }
}

/**
 * Rule 701 usage, headroom and the enhanced-disclosure trigger at `asOf`, plus every
 * earlier sale-date period that exceeded the limit or required disclosure. Rules
 * `us-fed.rule-701-compensatory-exemption`, `us-fed.rule-701-sale-measurement`,
 * `us-fed.rule-701-calculation-period`, `us-fed.rule-701-cancelled-repriced-options` and
 * `us-fed.rule-701-disclosure-trigger`.
 */
export function rule701Report(inputs: Rule701Inputs): Rule701Report {
  rule701ReportEntry.validate(inputs)
  validate(inputs)
  const dates = [...new Set([...inputs.sales.map((s) => s.date).filter((d) => d <= inputs.asOf), inputs.asOf])].sort()
  const periods = dates.map((on) => evaluate(inputs, on))
  const current = periods[periods.length - 1]!
  const exceptions = periods.filter((p) => !p.withinLimit || p.disclosureRequired)
  const salesOverLimit = new Set<string>()
  const salesRequiringDisclosure = new Set<string>()
  for (const p of periods) {
    if (!p.withinLimit) {
      for (const s of inputs.sales) if (s.date === p.evaluatedOn && p.saleIds.includes(s.id)) salesOverLimit.add(s.id)
    }
    if (p.disclosureRequired) for (const id of p.saleIds) salesRequiringDisclosure.add(id)
  }
  // In a fixed period the disclosure duty reaches every sale of that period (C&DI 271.26).
  if (inputs.fixedPeriodStart !== undefined) {
    for (const p of exceptions.filter((x) => x.disclosureRequired)) {
      for (const s of inputs.sales) {
        if (s.date >= p.periodStart && s.date <= p.periodEnd && s.date <= inputs.asOf) salesRequiringDisclosure.add(s.id)
      }
    }
  }

  const warnings: string[] = []
  if (current.balanceSheetDate === null) {
    warnings.push('No balance sheet on or before the evaluation date: only the $1,000,000 amount applies.')
  } else if (current.balanceSheetCurrent === false) {
    warnings.push(
      `The ${current.balanceSheetDate} balance sheet predates the last fiscal year end: the percentage tests need a balance sheet no older than the last fiscal year end, so only the $1,000,000 amount applies.`,
    )
  } else if (current.balanceSheetCurrent === null) {
    warnings.push('fiscalYearEnd not supplied: the balance-sheet age test was not run.')
  }
  if (!current.withinLimit) warnings.push(`Sales in the current period exceed the Rule 701(d)(2) limit (${current.periodStart} to ${current.periodEnd}).`)
  if (current.disclosureRequired) {
    warnings.push(
      'Sales in the current period exceed $10,000,000: the Rule 701(e) disclosure, with financial statements no more than 180 days old, is required for every sale in the period (before exercise for options).',
    )
  }
  const earlier = exceptions.filter((p) => p.evaluatedOn !== current.evaluatedOn)
  if (earlier.some((p) => !p.withinLimit)) warnings.push('An earlier period exceeded the Rule 701(d)(2) limit: sales above the limit need another exemption.')
  if (earlier.some((p) => p.disclosureRequired)) warnings.push('An earlier period required the Rule 701(e) disclosure: confirm it was delivered.')

  return {
    method: inputs.fixedPeriodStart !== undefined ? 'fixed' : 'rolling',
    current,
    exceptions,
    firstLimitExceededOn: periods.find((p) => !p.withinLimit)?.evaluatedOn ?? null,
    firstDisclosureRequiredOn: periods.find((p) => p.disclosureRequired)?.evaluatedOn ?? null,
    salesOverLimit: [...salesOverLimit],
    salesRequiringDisclosure: [...salesRequiringDisclosure],
    warnings,
    ruleIds: Object.values(RULE_701_RULE_IDS).map((r) => r.ruleId),
    jurisdiction: 'US-FED',
    needsReview: true,
    note: `Disclosure is also owed when sales are expected to exceed $10,000,000 in the coming 12-month period (C&DI 271.12). ${DISCLAIMER}`,
  }
}
