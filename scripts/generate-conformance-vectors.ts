// Publish the open modules' worked examples as language-agnostic conformance vectors —
// open-modules/conformance/<module>.json — so an implementation in any language can test
// itself against the same published numbers these modules replay (being the reference
// others test against). Each case calls the module's registered entrypoint (the same one
// open-modules/registry.json documents) with literal JSON inputs and pins the fields the
// module's own tests assert, traced to the cited source or the committed test that derives
// them. Every case is executed at generation time: a vector that the repo's own
// implementation fails never gets written. The drift test
// (__tests__/conformance-vectors.test.ts) fails if the committed files ever diverge from
// what this script generates, or if a committed case stops passing.
// Regenerate with: npx tsx scripts/generate-conformance-vectors.ts
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import * as antiDilution from '../lib/openstartup/antiDilution'
import * as capTable from '../lib/openstartup/capTable'
import * as capTableInternational from '../lib/openstartup/capTableInternational'
import * as capTableSchedules from '../lib/openstartup/capTableSchedules'
import * as convertibleNote from '../lib/openstartup/convertibleNote'
import * as deFranchiseTax from '../lib/openstartup/deFranchiseTax'
import * as deadlines from '../lib/openstartup/deadlines'
import * as deferredRevenue from '../lib/openstartup/deferredRevenue'
import * as form3921 from '../lib/openstartup/form3921'
import * as fundEconomics from '../lib/openstartup/fundEconomics'
import * as election83b from '../lib/openstartup/election83b'
import * as equityComp from '../lib/openstartup/equityComp'
import * as optionTax from '../lib/openstartup/optionTax'
import * as payrollTax from '../lib/openstartup/payrollTax'
import * as qsbs from '../lib/openstartup/qsbs'
import * as rdCredit from '../lib/openstartup/rdCredit'
import * as round from '../lib/openstartup/round'
import * as roundAllocation from '../lib/openstartup/roundAllocation'
import * as roundComposer from '../lib/openstartup/roundComposer'
import * as rule701 from '../lib/openstartup/rule701'
import * as runway from '../lib/openstartup/runway'
import * as stockComp from '../lib/openstartup/stockComp'
import * as syntheticEquity from '../lib/openstartup/syntheticEquity'
import * as secondaryLiquidity from '../lib/openstartup/secondaryLiquidity'
import * as unitEconomics from '../lib/openstartup/unitEconomics'
import * as valuation409a from '../lib/openstartup/valuation409a'
import * as vesting from '../lib/openstartup/vesting'
import * as waterfall from '../lib/openstartup/waterfall'


const GT_SOURCE =
  'Grant Thornton, "Share-based payments: Navigating the guidance in ASC 718" (June 2019, ' +
  'https://grantthornton.com/-/media/content-page-files/audit/pdfs/2019/share-based-payments-navigating-guidance-in-ASC-718.ashx), reproducing '

// Example 1, Case B (ASC 718-20-55-28): 3,000 employees x 300 options, 25% / 25% / 50% graded vesting; 90, 87 and 85
// employees leave in 20X5-20X7, each forfeiting all unvested options.
const CASE_B = (attribution: 'graded' | 'straight-line') => ({
  policy: { attribution, forfeitures: 'estimate' },
  grants: [
    {
      id: 'case-b',
      type: 'option',
      grantDate: '2025-01-01',
      quantity: 900_000,
      exercisePrice: 30,
      expirationDate: '2035-01-01',
      tranches: [
        { vestDate: '2026-01-01', quantity: 225_000, fairValuePerUnit: 13.44 },
        { vestDate: '2027-01-01', quantity: 225_000, fairValuePerUnit: 14.17 },
        { vestDate: '2028-01-01', quantity: 450_000, fairValuePerUnit: 14.69 },
      ],
      forfeitureEstimates: [{ asOf: '2025-01-01', expectedToVestByTranche: [218_250, 211_725, 410_700] }],
    },
  ],
  events: [
    { type: 'forfeit', grantId: 'case-b', date: '2025-07-01', quantity: 27_000 },
    { type: 'forfeit', grantId: 'case-b', date: '2026-07-01', quantity: 19_575 },
    { type: 'forfeit', grantId: 'case-b', date: '2027-07-01', quantity: 12_750 },
  ],
  report: { from: '2025-01-01', to: '2027-12-31', frequency: 'year' },
})

const ROOT = path.resolve(__dirname, '..')
const COOLEY_SOURCE =
  'Cooley GO, "Founder Basics: Founder\'s Stock, Vesting and Founder Departures" (last reviewed April 1, 2022, ' +
  'https://www.cooleygo.com/founder-basics-founders-stock/), computed with the NVCA Model ROFR and Co-Sale Agreement ' +
  '(April 2026) § 2.2(b) fraction'
export const CONFORMANCE_DIR = path.join(ROOT, 'open-modules', 'conformance')

export interface ConformanceCase {
  /** Unique within the module file; stable, kebab-case. */
  name: string
  /** What the case computes, with the published figures spelled out. */
  description: string
  /** The citation the case replays: the published source, or the committed test that derives it. */
  source: string
  /** Absolute tolerance for every numeric comparison in `expected`; omitted = exact. */
  tolerance?: number
  /** Positional arguments for the registered entrypoint (registry.json inputSchema order). */
  inputs: readonly unknown[]
  /** Partial deep match against the entrypoint's return value (see conformance/README.md). */
  expected: unknown
}

export interface ConformanceModuleDef {
  /** The module id = the lib/openstartup file basename (matches registry.json). */
  id: string
  /** The module's namespace, to resolve the entrypoint function. */
  ns: Record<string, unknown>
  /** The registered entrypoint's name (must equal registry.json's entrypoint.function). */
  fn: string
  cases: readonly ConformanceCase[]
}

/**
 * Partial deep match: every field listed in `expected` must match the actual value.
 * Objects compare the listed keys only (extra actual fields pass). Arrays compare
 * index-by-index and must have equal length; `{}` matches any element. Numbers must land
 * within `tolerance` of the expected value (absolute; exact when 0). Everything else is
 * strict equality. Returns the path of the first mismatch, or null on a full match.
 */
export function firstMismatch(expected: unknown, actual: unknown, tolerance: number, at = 'expected'): string | null {
  if (typeof expected === 'number') {
    if (typeof actual !== 'number') return `${at}: expected a number, got ${JSON.stringify(actual)}`
    const ok = tolerance > 0 ? Math.abs(actual - expected) <= tolerance : actual === expected
    return ok ? null : `${at}: expected ${expected}${tolerance > 0 ? ` within ${tolerance}` : ''}, got ${actual}`
  }
  if (expected === null || typeof expected !== 'object') {
    return expected === actual ? null : `${at}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`
  }
  if (Array.isArray(expected)) {
    if (!Array.isArray(actual)) return `${at}: expected an array, got ${JSON.stringify(actual)}`
    if (actual.length !== expected.length) return `${at}: expected length ${expected.length}, got ${actual.length}`
    for (let i = 0; i < expected.length; i += 1) {
      const mismatch = firstMismatch(expected[i], actual[i], tolerance, `${at}[${i}]`)
      if (mismatch !== null) return mismatch
    }
    return null
  }
  if (actual === null || typeof actual !== 'object' || Array.isArray(actual)) {
    return `${at}: expected an object, got ${JSON.stringify(actual)}`
  }
  for (const [key, value] of Object.entries(expected)) {
    const mismatch = firstMismatch(value, (actual as Record<string, unknown>)[key], tolerance, `${at}.${key}`)
    if (mismatch !== null) return mismatch
  }
  return null
}

// Shared source strings (one citation, quoted wherever a case replays it).
const SPRINGMEYER =
  'Bryan Springmeyer, "Anti-Dilution Provisions in Venture Capital Transactions" ' +
  '(https://www.calstartuplawfirm.com/business-lawyer-blog/anti-dilution-provisions.php, verified 2026-10-01)'
const YC_GUIDE = 'YC Post-Money Safe User Guide, Feb 2023 (PDF linked from https://www.ycombinator.com/documents)'
const DE_DIVISION =
  'Delaware Division of Corporations, "How to Calculate Franchise Taxes" published examples ' +
  '(https://corp.delaware.gov/frtaxcalc/, verified 2026-10-01); 8 Del. C. § 503'
const REV_PROC_2012_29 =
  'Rev. Proc. 2012-29 § 5 (https://www.irs.gov/pub/irs-drop/rp-12-29.pdf): 25,000 shares transferred 2012-04-01, ' +
  'vesting 2014-04-01 at a $40,000 FMV'
const REG_1_422_4 = 'Treas. Reg. § 1.422-4(d) (https://www.law.cornell.edu/cfr/text/26/1.422-4, verified 2026-10-01)'

// The YC Appendix II Example 1 company, shared by the capTable and roundComposer cases:
// ABC, Inc. with 10,000,000 fully diluted shares before the round and two post-money SAFEs.
const ABC_HISTORY = [
  { kind: 'found', founders: [{ name: 'Founders', shares: 9_250_000 }], poolShares: 750_000 },
  { kind: 'grant', name: 'Options outstanding', shares: 300_000 },
  { kind: 'grant', name: 'Promised options', shares: 350_000 },
  { kind: 'safe', name: 'Investor A', amount: 200_000, cap: 4_000_000 },
  { kind: 'safe', name: 'Investor B', amount: 800_000, cap: 8_000_000, proRata: true },
] as const
const ABC_ROUND = { name: 'Series A', preMoney: 15_000_000, newMoney: 5_000_000, poolShares: 1_695_000 } as const

// The Springmeyer setup: Series A bought 4,000,000 preferred at $2.00 (conversion price
// $2.00); the dilutive round sells 5,000,000 new shares for $5,000,000 ($1.00 per share);
// the broad base is 8,000,000 founder/pool shares + 4,000,000 as-converted = 12,000,000.
const SPRINGMEYER_SERIES_A = { name: 'Series A', preferredShares: 4_000_000, originalIssuePrice: 2, conversionPriceBefore: 2 } as const
const SPRINGMEYER_DOWN_ROUND = { newShares: 5_000_000, considerationDollars: 5_000_000 } as const

// Thirteen £250,000 EMI grants, each to its own employee at a £1 market value, all on one
// date: the thirteenth takes the company's unexercised EMI total from £3,000,000 to
// £3,250,000, so the company limit in force at that date decides it.
const UK_EMI_TEAM = (grantDate: string) =>
  Array.from({ length: 13 }, (_, i) => ({
    id: `grant-${i + 1}`,
    holderId: `employee-${i + 1}`,
    plan: 'emi',
    grantDate,
    shares: '250000',
    marketValueGbp: '1',
  }))

const SCHEDULES_TEST = 'lib/openstartup/__tests__/capTableSchedules.test.ts'

export const CONFORMANCE_MODULES: readonly ConformanceModuleDef[] = [
  {
    id: 'antiDilution',
    ns: antiDilution,
    fn: 'applyAntiDilution',
    cases: [
      {
        name: 'springmeyer-broad-based',
        description:
          'Broad-based weighted average on the Springmeyer example: CP2 = $2.00 × (12,000,000 + 5,000,000/2.00) / ' +
          '(12,000,000 + 5,000,000) = $1.7059; the 4,000,000 preferred convert to 4,689,606 shares ' +
          '(the article\'s "roughly 4.69 million").',
        source: SPRINGMEYER,
        inputs: [SPRINGMEYER_SERIES_A, SPRINGMEYER_DOWN_ROUND, 'broad-based', 12_000_000],
        expected: {
          seriesName: 'Series A',
          basis: 'broad-based',
          conversionPriceBefore: 2,
          conversionPriceAfter: 1.7059,
          asConvertedBefore: 4_000_000,
          asConvertedAfter: 4_689_606,
          additionalCommonShares: 689_606,
          adjusted: true,
        },
      },
      {
        name: 'springmeyer-narrow-based',
        description:
          'Narrow-based weighted average on the same facts, base = only the series\' 4,000,000 as-converted shares: ' +
          'CP2 = $2.00 × (4,000,000 + 2,500,000) / (4,000,000 + 5,000,000) = $1.4444; conversion yields 5,538,631 shares ' +
          '(the article\'s "5.54 million").',
        source: SPRINGMEYER,
        inputs: [SPRINGMEYER_SERIES_A, SPRINGMEYER_DOWN_ROUND, 'narrow-based'],
        expected: { conversionPriceAfter: 1.4444, asConvertedAfter: 5_538_631, adjusted: true },
      },
      {
        name: 'springmeyer-full-ratchet',
        description:
          'Full ratchet on the same facts drops the conversion price to the $1.00 issue price: the Series A investor ' +
          'can convert their $8 million position into 8,000,000 shares.',
        source: SPRINGMEYER,
        inputs: [SPRINGMEYER_SERIES_A, SPRINGMEYER_DOWN_ROUND, 'full-ratchet'],
        expected: { conversionPriceAfter: 1, asConvertedAfter: 8_000_000, adjusted: true },
      },
      {
        name: 'cooley-full-ratchet',
        description:
          'The Cooley GO full-ratchet example: 1,000 shares bought at $10.00; a $5.00 down round (100,000 shares for ' +
          '$500,000) converts the $10,000 investment into 2,000 shares.',
        source:
          'Cooley GO, "What You Need to Know About Down Round Financings" ' +
          '(https://www.cooleygo.com/down-round-financings/, verified 2026-10-01)',
        inputs: [
          { name: 'Investor', preferredShares: 1_000, originalIssuePrice: 10, conversionPriceBefore: 10 },
          { newShares: 100_000, considerationDollars: 500_000 },
          'full-ratchet',
        ],
        expected: { conversionPriceAfter: 5, asConvertedAfter: 2_000, adjusted: true },
      },
      {
        name: 'springmeyer-up-round-no-adjustment',
        description:
          'The Springmeyer up-round (5,000,000 shares at $4.00 = $20,000,000, above the $2.00 conversion price) ' +
          'adjusts nothing: the conversion price stays $2.00.',
        source: SPRINGMEYER,
        inputs: [SPRINGMEYER_SERIES_A, { newShares: 5_000_000, considerationDollars: 20_000_000 }, 'broad-based', 12_000_000],
        expected: { conversionPriceAfter: 2, additionalCommonShares: 0, adjusted: false },
      },
    ],
  },
  {
    id: 'capTable',
    ns: capTable,
    fn: 'buildCapTable',
    cases: [
      {
        name: 'yc-appendix-ii-example-1',
        description:
          'YC Appendix II Example 1 end to end: $5,000,000 Series A at $15,000,000 pre with a 1,695,000-share pool ' +
          'increase. Company Capitalization 10,000,000 / 0.85 = 11,764,705; the SAFEs convert at their caps into ' +
          '588,235 (5%) and 1,176,470 (10%) shares; PPS = 15,000,000 / 13,459,705 = $1.1144; the round sells ' +
          '4,486,719 shares with Investor B\'s pro rata carved out at 448,671; final table 17,946,424 fully diluted ' +
          'with founders at 51.54% and the pool at 10.00%. Expected pins the sixth (final) snapshot; the five earlier ' +
          'snapshots match any value.',
        source: `${YC_GUIDE}, Appendix II Example 1`,
        tolerance: 0.0005,
        inputs: [[...ABC_HISTORY, { kind: 'priced', ...ABC_ROUND }]],
        expected: {
          snapshots: [
            {},
            {},
            {},
            {},
            {},
            {
              fullyDilutedShares: 17_946_424,
              rows: [
                { id: 'founder-Founders', shares: 9_250_000, pct: 51.5423 },
                { id: 'pool', shares: 1_795_000, pct: 10.002 },
                { id: 'grant-Options outstanding', shares: 300_000 },
                { id: 'grant-Promised options', shares: 350_000 },
                { id: 'safe-Investor A', shares: 588_235 },
                { id: 'safe-Investor B', shares: 1_625_141 },
                { id: 'round-Series A', shares: 4_038_048 },
              ],
              round: {
                pps: 1.1144,
                roundShares: 4_486_719,
                poolIncreaseShares: 1_695_000,
                conversions: [
                  { safeName: 'Investor A', shares: 588_235, method: 'cap', effectivePrice: 0.34 },
                  { safeName: 'Investor B', shares: 1_176_470, method: 'cap', effectivePrice: 0.68, proRataShares: 448_671 },
                ],
              },
            },
          ],
        },
      },
    ],
  },
  {
    id: 'capTableInternational',
    ns: capTableInternational,
    fn: 'checkUkPlanLimits',
    cases: [
      {
        name: 'etassum41230-csop-into-emi-headroom',
        description:
          'The HMRC ETASSUM41230 example: an employee holds an unexercised CSOP option over £60,000 of shares ' +
          '(60,000 shares at a £1 grant-date market value, granted 2024-01-10, within the £60,000 CSOP limit), so a ' +
          '250,000-share EMI grant on 2024-06-01 reaches £310,000 against the £250,000 individual limit and qualifies ' +
          'for 190,000 shares only (£190,000 of headroom, £60,000 of excess). The EMI notification deadline is ' +
          '2025-07-06, 6 July after the 2024-25 tax year of grant (FA 2024 s 13).',
        source:
          'HMRC Employee Tax Advantaged Share Scheme User Manual, ETASSUM41230 ' +
          '(https://www.gov.uk/hmrc-internal-manuals/employee-tax-advantaged-share-scheme-user-manual/etassum41230), ' +
          'via rule cards uk.emi-individual-limit and uk.emi-notification-deadline in open-law/UK/',
        inputs: [
          [
            { id: 'csop-1', holderId: 'employee-1', plan: 'csop', grantDate: '2024-01-10', shares: '60000', marketValueGbp: '1' },
            { id: 'emi-1', holderId: 'employee-1', plan: 'emi', grantDate: '2024-06-01', shares: '250000', marketValueGbp: '1' },
          ],
        ],
        expected: {
          grants: [
            { id: 'csop-1', plan: 'csop', status: 'within_limits', qualifyingShares: '60000', findings: [] },
            {
              id: 'emi-1',
              plan: 'emi',
              status: 'over_limit',
              qualifyingShares: '190000',
              findings: [
                { code: 'EMI_INDIVIDUAL_LIMIT', ruleId: 'uk.emi-individual-limit', limitGbp: '250000', valueGbp: '310000', excessGbp: '60000' },
              ],
              notificationDeadline: '2025-07-06',
            },
          ],
          needsReview: true,
        },
      },
      {
        name: 'csop-individual-limit-prohibits-the-grant',
        description:
          'The CSOP individual limit: a holder with an unexercised £40,000 CSOP option (40,000 shares at £1) is ' +
          'granted 30,000 more at £1 in 2025, taking the total to £70,000 against the £60,000 limit in force from ' +
          '6 April 2023. Sch 4 para 6 prohibits the grant rather than preserving a part, so the second grant reports ' +
          'zero qualifying shares, a £10,000 excess, and the 20,000-share grant that would have fit.',
        source:
          'ITEPA 2003 Sch 4 para 6 and Finance (No. 2) Act 2023 s 16, via rule card uk.csop-individual-limit in ' +
          'open-law/UK/; arithmetic hand-derived in lib/openstartup/__tests__/capTableInternational.test.ts',
        inputs: [
          [
            { id: 'csop-a', holderId: 'employee-1', plan: 'csop', grantDate: '2025-01-01', shares: '40000', marketValueGbp: '1' },
            { id: 'csop-b', holderId: 'employee-1', plan: 'csop', grantDate: '2025-02-01', shares: '30000', marketValueGbp: '1' },
          ],
        ],
        expected: {
          grants: [
            { id: 'csop-a', status: 'within_limits', qualifyingShares: '40000' },
            {
              id: 'csop-b',
              status: 'over_limit',
              qualifyingShares: '0',
              findings: [
                { code: 'CSOP_INDIVIDUAL_LIMIT', ruleId: 'uk.csop-individual-limit', limitGbp: '60000', valueGbp: '70000', excessGbp: '10000' },
              ],
            },
          ],
          needsReview: true,
        },
      },
      {
        name: 'emi-company-limit-3m-before-6-april-2026',
        description:
          'The EMI company limit before 6 April 2026: thirteen £250,000 grants on 2026-01-15. The twelfth closes the ' +
          'company total at exactly £3,000,000 and stays within limits; the thirteenth reaches £3,250,000 against the ' +
          '£3,000,000 limit, leaving no room at the £1 value, so it qualifies for zero shares.',
        source:
          'ITEPA 2003 Sch 5 para 7, via rule card uk.emi-company-option-limit in open-law/UK/; arithmetic ' +
          'hand-derived in lib/openstartup/__tests__/capTableInternational.test.ts',
        inputs: [UK_EMI_TEAM('2026-01-15')],
        expected: {
          grants: [
            {}, {}, {}, {}, {}, {}, {}, {}, {}, {}, {},
            { id: 'grant-12', status: 'within_limits', qualifyingShares: '250000' },
            {
              id: 'grant-13',
              status: 'over_limit',
              qualifyingShares: '0',
              findings: [
                { code: 'EMI_COMPANY_LIMIT', ruleId: 'uk.emi-company-option-limit', limitGbp: '3000000', valueGbp: '3250000', excessGbp: '250000' },
              ],
            },
          ],
          needsReview: true,
        },
      },
      {
        name: 'emi-company-limit-6m-from-6-april-2026',
        description:
          'The same thirteen grants on 2026-05-01: the £6,000,000 company limit from 6 April 2026 (FA 2026 s 13) ' +
          'leaves the £3,250,000 total within limits, and every grant qualifies in full with the 2027-07-06 ' +
          'notification deadline for the 2026-27 tax year of grant.',
        source:
          'ITEPA 2003 Sch 5 para 7 as amended by Finance Act 2026 s 13, via rule card uk.emi-company-option-limit ' +
          'in open-law/UK/',
        inputs: [UK_EMI_TEAM('2026-05-01')],
        expected: {
          grants: [
            {}, {}, {}, {}, {}, {}, {}, {}, {}, {}, {}, {},
            { id: 'grant-13', status: 'within_limits', qualifyingShares: '250000', findings: [], notificationDeadline: '2027-07-06' },
          ],
          needsReview: true,
        },
      },
    ],
  },
  {
    id: 'capTableSchedules',
    ns: capTableSchedules,
    fn: 'vestedScheduleShares',
    cases: [
      {
        name: 'cooley-four-year-one-year-cliff',
        description:
          'The Cooley GO founders-stock convention on a 4,800-share grant starting 2026-01-15, monthly over 48 ' +
          'months with a 12-month cliff: on the cliff anniversary 2027-01-15 the accrued 12 months vest at once ' +
          '(4,800 × 12/48 = 1,200), leaving 3,600 unvested and the next monthly vest on 2027-02-15.',
        source:
          'Cooley GO, "Founder Basics: Founder\'s Stock, Vesting and Founder Departures" ' +
          '(https://www.cooleygo.com/founder-basics-founders-stock/) states the convention; the numbers are ' +
          `hand-derived in ${SCHEDULES_TEST}`,
        inputs: [{ shares: '4800', start: '2026-01-15', months: 48, cliffMonths: 12, asOf: '2027-01-15' }],
        expected: { vested: '1200', unvested: '3600', nextVestDate: '2027-02-15' },
      },
      {
        name: 'naspp-leave-extends-the-cliff',
        description:
          'The NASPP resume-and-extend leave policy on a 48,000-share four-year grant starting 2026-01-15 with a ' +
          '12-month cliff: a 61-day leave from 2026-03-01 to 2026-05-01 (exclusive) stops the clock, so the cliff ' +
          'moves from 2027-01-15 to 2027-03-17 and releases 12,000 shares there; the next vest date 2027-04-17 is ' +
          'the month-13 anniversary 2027-02-15 shifted by the same 61 days.',
        source:
          'NASPP blog, Baker McKenzie Global Equity Services, "Leave of Absence Policies for Equity Awards" ' +
          '(2022-11-09, https://www.naspp.com/blog/equity-awards-and-leave-of-absence-policies) states the policy; ' +
          `the day arithmetic is hand-derived in ${SCHEDULES_TEST}`,
        inputs: [
          {
            shares: '48000',
            start: '2026-01-15',
            months: 48,
            cliffMonths: 12,
            pauses: [{ start: '2026-03-01', end: '2026-05-01' }],
            asOf: '2027-03-17',
          },
        ],
        expected: { vested: '12000', unvested: '36000', nextVestDate: '2027-04-17' },
      },
      {
        name: 'cooley-double-trigger-50-pct',
        description:
          'Double-trigger acceleration on a 48,000-share four-year grant starting 2026-01-01: termination on ' +
          '2027-07-01 (the second trigger) finds 18 months vested (18,000) and accelerates 50% of the 30,000 ' +
          'unvested shares, so 33,000 are vested and accrual stops with no next vest date.',
        source:
          'Cooley GO, "Pulling the Trigger(s): What are Single-Trigger and Double-Trigger Acceleration and How Do ' +
          'They Work?" (https://www.cooleygo.com/what-are-single-and-double-trigger-acceleration-and-how-do-they-work/) ' +
          `defines the triggers; the arithmetic is hand-derived in ${SCHEDULES_TEST}`,
        inputs: [
          {
            shares: '48000',
            start: '2026-01-01',
            months: 48,
            cliffMonths: 12,
            terminatedAt: '2027-07-01',
            asOf: '2028-07-01',
            accelerations: [{ date: '2027-07-01', pct: 50 }],
          },
        ],
        expected: { vested: '33000', unvested: '15000', nextVestDate: null },
      },
      {
        name: 'acceleration-floors-exact-ratios',
        description:
          'Percentage flooring with exact integer ratios: a 4,800-share 48-month grant with no cliff has 1,200 ' +
          'vested at month 12; a 33.3333% acceleration on that date covers 3,600 × 33.3333% = 1,199.99988, which ' +
          'floors to 1,199 accelerated shares for 2,399 vested in all.',
        source: `Module convention (accelerated shares floor on exact integer ratios), hand-derived in ${SCHEDULES_TEST}`,
        inputs: [
          {
            shares: '4800',
            start: '2026-01-15',
            months: 48,
            cliffMonths: 0,
            accelerations: [{ date: '2027-01-15', pct: 33.3333 }],
            asOf: '2027-01-15',
          },
        ],
        expected: { vested: '2399', unvested: '2401', nextVestDate: '2027-02-15' },
      },
    ],
  },
  {
    id: 'convertibleNote',
    ns: convertibleNote,
    fn: 'seriesPricingWithNotes',
    cases: [
      {
        name: 'cooley-three-methods',
        description:
          'The Cooley GO three-method pricing example: $8,000,000 pre-money, $2,000,000 new money, $1,000,000 of notes ' +
          'converting at a 30% discount, 1,000,000 pre-round fully diluted shares. Pre-money method: $8.00 round price, ' +
          '$5.60 conversion price, ownership 70% / 12.5% / 17.5%. Percentage-ownership method: $6.5714 (the article\'s ' +
          '$6.57), $4.60, ownership 65.71% / 14.29% / 20%. Dollars-invested method: $7.5714 ($7.57), $5.30, ownership ' +
          '68.83% / 12.99% / 18.18%.',
        source:
          'Cooley GO, "Calculating Share Price With Outstanding Convertible Notes or Safes" (Derek Colla; ' +
          'https://www.cooleygo.com/calculating-share-price-outstanding-convertible-notes-or-safes/, last reviewed 2022-01-24)',
        tolerance: 0.005,
        inputs: [
          { preMoney: 8_000_000, newMoney: 2_000_000, noteBalanceConverting: 1_000_000, discountPct: 30, preRoundFullyDiluted: 1_000_000 },
        ],
        expected: {
          'pre-money': {
            pps: 8,
            conversionPrice: 5.6,
            noteShares: 178_571,
            newMoneyShares: 250_000,
            ownershipPct: { existing: 70, notes: 12.5, newMoney: 17.5 },
          },
          'percentage-ownership': {
            pps: 6.5714,
            conversionPrice: 4.6,
            noteShares: 217_391,
            ownershipPct: { existing: 65.71, notes: 14.29, newMoney: 20 },
          },
          'dollars-invested': {
            pps: 7.5714,
            conversionPrice: 5.3,
            noteShares: 188_679,
            ownershipPct: { existing: 68.83, notes: 12.99, newMoney: 18.18 },
          },
        },
      },
    ],
  },
  {
    id: 'deFranchiseTax',
    ns: deFranchiseTax,
    fn: 'compareFranchiseTaxMethods',
    cases: [
      {
        name: 'division-published-example',
        description:
          'The Division\'s own example company: $1,000,000 gross assets, 485,000 issued shares, 1,000,000 authorized at ' +
          '$1.00 par plus 250,000 at $5.00 par. Authorized Shares Method on 1,250,000 shares bills $10,790; Assumed Par ' +
          'Value Capital Method carries $1,000,000 / 485,000 to six decimals ($2.061856), builds $3,311,856 of assumed ' +
          'par value capital, rounds up to 4 million, and bills 4 × $400 = $1,600, saving $9,190.',
        source: DE_DIVISION,
        inputs: [
          {
            totalGrossAssets: 1_000_000,
            totalIssuedShares: 485_000,
            authorizedClasses: [
              { shares: 1_000_000, parValue: 1 },
              { shares: 250_000, parValue: 5 },
            ],
          },
        ],
        expected: {
          authorizedShares: { tax: 10_790 },
          assumedPar: { tax: 1_600, assumedPar: 2.061856, assumedParValueCapital: 3_311_856, taxableMillions: 4 },
          cheaper: 'assumed-par-value-capital',
          saving: 9_190,
        },
      },
      {
        name: 'authorized-shares-cheaper',
        description:
          'The comparison going the other way: 1,000 authorized shares with $50,000,000 of gross assets. The default ' +
          'Authorized Shares bill is the $175 minimum; the assumed-par method reaches $20,000 (assumed par $50,000, ' +
          'capital $50,000,000, 50 × $400), so the default bill wins by $19,825.',
        source: '8 Del. C. § 503 arithmetic, hand-derived in lib/openstartup/__tests__/deFranchiseTax.test.ts',
        inputs: [
          { totalGrossAssets: 50_000_000, totalIssuedShares: 1_000, authorizedClasses: [{ shares: 1_000, parValue: 0.01 }] },
        ],
        expected: {
          authorizedShares: { tax: 175 },
          assumedPar: { tax: 20_000 },
          cheaper: 'authorized-shares',
          saving: 19_825,
        },
      },
    ],
  },
  {
    id: 'deadlines',
    ns: deadlines,
    fn: 'complianceCalendar',
    cases: [
      {
        name: 'calendar-year-2026-with-payroll',
        description:
          'The 2026 compliance clock for a calendar-year Delaware C corporation with payroll: Form 941 for 2025 Q4 due ' +
          '2026-01-31, the Delaware annual report and franchise tax due 2026-03-01, Form 1120 for 2025 due 2026-04-15, ' +
          'then the 2026 Q1-Q3 Form 941 dates (2026-04-30, 2026-07-31, 2026-10-31), in due-date order. Dates are ' +
          'nominal: entries whose nominal date lands on a weekend (2026-01-31 Saturday, 2026-03-01 Sunday, 2026-10-31 ' +
          'Saturday) carry needsReview true for the rule\'s next-business-day treatment.',
        source:
          'The dated rule cards named by each entry\'s ruleId in open-law/ (IRS Instructions for Form 941 due-date ' +
          'table; IRS Instructions for Form 1120; 8 Del. C. § 502)',
        inputs: ['2026-01-01', '2026-12-31', { hasPayroll: true }],
        expected: [
          { id: 'form-941-2025-q4', due: '2026-01-31', needsReview: true },
          { id: 'de-franchise-tax-2025', due: '2026-03-01', needsReview: true },
          { id: 'form-1120-2025', due: '2026-04-15', needsReview: false },
          { id: 'form-941-2026-q1', due: '2026-04-30', needsReview: false },
          { id: 'form-941-2026-q2', due: '2026-07-31', needsReview: false },
          { id: 'form-941-2026-q3', due: '2026-10-31', needsReview: true },
        ],
      },
    ],
  },
  {
    id: 'deferredRevenue',
    ns: deferredRevenue,
    fn: 'recognitionReport',
    cases: [
      {
        name: 'stripe-monthly-subscription',
        description:
          'The Stripe monthly example: a $31 invoice for Jan 15 to Feb 14, 2026 recognizes $17 across the 17 January ' +
          'days and $14 across the 14 February days, leaving $14 deferred at the January close.',
        source:
          'Stripe Docs, "Revenue Recognition examples" (https://docs.stripe.com/revenue-recognition/examples, ' +
          'verified 2026-10-02)',
        inputs: [[{ amount: 31, serviceStart: '2026-01-15', serviceEnd: '2026-02-14' }]],
        expected: {
          months: [
            { month: '2026-01', billed: 31, recognized: 17, deferredEnd: 14 },
            { month: '2026-02', billed: 0, recognized: 14, deferredEnd: 0 },
          ],
          totalBilled: 31,
          totalRecognized: 31,
        },
      },
      {
        name: 'cents-exact-largest-remainder',
        description:
          '$100 over the same Jan 15 to Feb 14 period: 100 × 17/31 = 54.8387... splits 54.84 + 45.16 under largest-' +
          'remainder cent allocation, conserving the $100.00 exactly.',
        source:
          'Largest-remainder cent conservation on the Stripe day-count convention, hand-derived in ' +
          'lib/openstartup/__tests__/deferredRevenue.test.ts',
        inputs: [[{ amount: 100, serviceStart: '2026-01-15', serviceEnd: '2026-02-14' }]],
        expected: {
          months: [
            { month: '2026-01', recognized: 54.84, deferredEnd: 45.16 },
            { month: '2026-02', recognized: 45.16, deferredEnd: 0 },
          ],
          totalRecognized: 100,
        },
      },
    ],
  },
  {
    id: 'election83b',
    ns: election83b,
    fn: 'compare83bScenario',
    cases: [
      {
        name: 'rev-proc-2012-29-examples-1-and-2',
        description:
          'Examples 1 and 2 ($25,000 paid at $25,000 FMV): with the election, $0 income at transfer and nothing at ' +
          'vesting, basis $25,000, holding period from transfer; without it, $15,000 compensation at vesting ' +
          '($40,000 FMV minus $25,000 paid) and basis $40,000.',
        source: `${REV_PROC_2012_29}, Examples 1 and 2`,
        inputs: [
          { shares: 25_000, pricePaidPerShare: 1, fmvAtTransferPerShare: 1 },
          [{ label: 'vest 2014-04-01', shares: 25_000, fmvPerShare: 1.6 }],
        ],
        expected: {
          withElection: { incomeAtTransfer: 0, incomeAtVesting: 0, basis: 25_000, holdingPeriodBegins: 'transfer' },
          withoutElection: { incomeAtTransfer: 0, incomeAtVesting: 15_000, basis: 40_000, holdingPeriodBegins: 'each vesting event' },
          zeroSpreadAtTransfer: true,
        },
      },
      {
        name: 'rev-proc-2012-29-examples-4-and-5',
        description:
          'Examples 4 and 5 ($0 paid for shares worth $25,000): with the election, $25,000 compensation at transfer ' +
          'and basis $25,000; without it, $40,000 compensation at vesting and basis $40,000.',
        source: `${REV_PROC_2012_29}, Examples 4 and 5`,
        inputs: [
          { shares: 25_000, pricePaidPerShare: 0, fmvAtTransferPerShare: 1 },
          [{ label: 'vest 2014-04-01', shares: 25_000, fmvPerShare: 1.6 }],
        ],
        expected: {
          withElection: { incomeAtTransfer: 25_000, incomeAtVesting: 0, basis: 25_000 },
          withoutElection: { incomeAtVesting: 40_000, basis: 40_000 },
          zeroSpreadAtTransfer: false,
        },
      },
    ],
  },
  {
    id: 'equityComp',
    ns: equityComp,
    fn: 'offerScenarioTable',
    cases: [
      {
        name: 'offer-three-scenarios',
        description:
          '50,000 options at a $0.40 strike on 10,000,000 fully diluted shares. Downside ($3,000,000 exit, no further ' +
          'dilution): $0.30 per share is under water, net $0. Base ($100,000,000, 20% further dilution): 12,500,000 ' +
          'shares at exit, $8.00 per share, gross $400,000 minus $20,000 exercise cost = $380,000. Upside ' +
          '($1,000,000,000, 33% further dilution): $67.00 per share, net $3,330,000.',
        source:
          'Holloway Guide to Equity Compensation and Index Ventures "Rewarding Talent" conventions; every number ' +
          'hand-derived in lib/openstartup/__tests__/equityComp.test.ts',
        inputs: [
          { optionShares: 50_000, strikePerShare: 0.4, fullyDilutedShares: 10_000_000 },
          [
            { label: 'downside', exitValuation: 3_000_000 },
            { label: 'base', exitValuation: 100_000_000, extraDilutionPct: 20 },
            { label: 'upside', exitValuation: 1_000_000_000, extraDilutionPct: 33 },
          ],
        ],
        expected: [
          { label: 'downside', sharePriceAtExit: 0.3, grossValue: 15_000, exerciseCost: 20_000, netBeforeTax: 0 },
          { label: 'base', fullyDilutedAtExit: 12_500_000, sharePriceAtExit: 8, grossValue: 400_000, netBeforeTax: 380_000 },
          { label: 'upside', sharePriceAtExit: 67, netBeforeTax: 3_330_000 },
        ],
      },
    ],
  },
  {
    id: 'form3921',
    ns: form3921,
    fn: 'form3921Returns',
    cases: [
      {
        name: 'tax-year-2025-due-dates',
        description:
          'One fictional 2025 ISO exercise (granted 2023-03-15 at $0.42, exercised 2025-06-02 at a $1.85 FMV, 12,000 ' +
          'shares) mapped to Boxes 1 to 5, with the 2025 due dates the General Instructions publish: furnish by ' +
          '2026-02-02 and file on paper by 2026-03-02 (January 31 and February 28, 2026 fall on a Saturday), e-file by ' +
          '2026-03-31.',
        source:
          'IRS General Instructions for Certain Information Returns (2025), Parts C, F and M ' +
          '(https://www.irs.gov/instructions/i1099gi); Instructions for Forms 3921 and 3922 (Rev. April 2025), boxes 1-6 ' +
          '(https://www.irs.gov/instructions/i3921)',
        inputs: [
          [
            { exerciseId: 'ex-1', employeeRef: 'holder-a', optionType: 'ISO', grantDate: '2023-03-15', exerciseDate: '2025-06-02', exercisePricePerShare: 0.42, fmvPerShareOnExerciseDate: 1.85, sharesTransferred: 12_000 },
          ],
        ],
        expected: {
          needsReview: true,
          years: [
            {
              taxYear: 2025,
              returnCount: 1,
              eFileRequired: 'needs_review',
              dueDates: { furnishRecipientBy: '2026-02-02', filePaperBy: '2026-03-02', fileElectronicBy: '2026-03-31' },
              rows: [
                {
                  box1DateOptionGranted: '2023-03-15',
                  box2DateOptionExercised: '2025-06-02',
                  box3ExercisePricePerShare: 0.42,
                  box4FmvPerShareOnExerciseDate: 1.85,
                  box5SharesTransferred: 12_000,
                  box6Required: false,
                },
              ],
            },
          ],
        },
      },
    ],
  },
  {
    id: 'fundEconomics',
    ns: fundEconomics,
    fn: 'fundWaterfall',
    cases: [
      {
        name: 'eisneramper-gp-commitment',
        description:
          '$3,000 from $1,000 contributed, 10% of it by the GP: the GP takes 300 pro rata, then the LP 900 of capital and ' +
          '72 of preferred return, the GP 18 of catch-up, and 1,710 splits 1,368 / 342. Dated on the anniversary, because ' +
          'the article charges a full year for January 1 to December 31.',
        source:
          'EisnerAmper, "Calculating Waterfall Distributions When the General Partner Has Committed Capital" ' +
          '(https://www.eisneramper.com/insights/real-estate/waterfall-distributions-general-partners-committed-capital-0724/, read 2026-12-30)',
        inputs: [{
          terms: { preferredReturnPct: 8, catchUpPct: 100, carryPct: 20 },
          partners: [{ id: 'gp', commitment: 100, affiliated: true }, { id: 'lp', commitment: 900 }],
          contributions: [{ date: '2025-01-01', amount: 1000 }],
          distributions: [{ date: '2026-01-01', amount: 3000 }],
        }],
        expected: {
          distributions: [{
            affiliated: 300, returnOfCapital: 900, preferredReturn: 72,
            catchUp: { limitedPartners: 0, carry: 18 }, split: { limitedPartners: 1368, carry: 342 },
          }],
          partners: [{ id: 'gp', distributed: 300 }, { id: 'lp', distributed: 2340 }],
        },
      },
      {
        name: 'fundcount-160m-half-catch-up',
        description:
          '$160 million five years after $100 million was called, 8% compounded annually, 50% catch-up: $46.93 million of ' +
          'preferred return, then the remaining $13.07 million splits evenly, so the GP has $6.5 million.',
        source: 'FundCount, "The GP Catch-Up Clause Explained" (https://www.fundcount.com/gp-catch-up/, read 2026-12-30)',
        tolerance: 50_000,
        inputs: [{
          terms: { preferredReturnPct: 8, catchUpPct: 50, carryPct: 20 },
          partners: [{ id: 'lps', commitment: 100_000_000 }],
          contributions: [{ date: '2025-01-01', amount: 100_000_000 }],
          distributions: [{ date: '2030-01-01', amount: 160_000_000 }],
        }],
        expected: { distributions: [{ preferredReturn: 46_930_000 }], totals: { carry: 6_500_000 } },
      },
      {
        name: 'oconnell-two-exits',
        description:
          'Two exits against $10 million at 8% simple. The first $8 million is all capital; the second $4 million pays ' +
          '$2 million of capital, $960,000 of preferred return, $240,000 of catch-up and an 80/20 split of $800,000.',
        source:
          'Ryan O\'Connell, "Private-Fund Distribution Waterfalls" ' +
          '(https://ryanoconnellfinance.com/private-equity-distribution-waterfall/, read 2026-12-30)',
        inputs: [{
          terms: { preferredReturnPct: 8, compounding: 'simple', catchUpPct: 100, carryPct: 20 },
          partners: [{ id: 'lp', commitment: 10_000_000 }],
          contributions: [{ date: '2026-01-01', amount: 10_000_000 }],
          distributions: [{ date: '2027-01-01', amount: 8_000_000 }, { date: '2028-01-01', amount: 4_000_000 }],
        }],
        expected: {
          distributions: [
            { returnOfCapital: 8_000_000, carry: 0, unpaidPreferredReturn: 800_000 },
            { returnOfCapital: 2_000_000, preferredReturn: 960_000, catchUp: { carry: 240_000 }, split: { limitedPartners: 640_000, carry: 160_000 } },
          ],
          totals: { limitedPartners: 11_600_000, carry: 400_000 },
        },
      },
    ],
  },
  {
    id: 'optionTax',
    ns: optionTax,
    fn: 'iso100kAttribution',
    cases: [
      {
        name: 'reg-1-422-4d-example-2',
        description:
          'Example 2: a $100,000 option (April) and a $75,000 option (December) both first exercisable in 2004. The ' +
          'earlier grant absorbs the whole $100,000 limit, so the later grant is entirely nonstatutory.',
        source: `${REG_1_422_4}, Example 2`,
        inputs: [
          [
            { id: 'y-corp', grantDate: '2004-04-01', grantDateFmvPerShare: 1, firstExercisable: [{ year: 2004, shares: 100_000 }] },
            { id: 'z-corp', grantDate: '2004-12-31', grantDateFmvPerShare: 1, firstExercisable: [{ year: 2004, shares: 75_000 }] },
          ],
        ],
        expected: {
          slices: [
            { grantId: 'y-corp', isoValue: 100_000, nsoValue: 0 },
            { grantId: 'z-corp', isoValue: 0, nsoValue: 75_000 },
          ],
          remainingByYear: { '2004': 0 },
        },
      },
      {
        name: 'reg-1-422-4d-example-3',
        description:
          'Example 3: acceleration pulls $150,000 of grant-date value into 2004 across three options ($60,000 April, ' +
          '$50,000 May, $40,000 June, all at a $10 grant-date FMV). Attribution runs in grant order: $60,000 ISO, then ' +
          'a $40,000/$10,000 ISO/NSO bifurcation (4,000 ISO shares, 1,000 NSO), then $40,000 entirely nonstatutory. ' +
          'Inputs are deliberately out of order; § 422(d)(2) sorts by grant date.',
        source: `${REG_1_422_4}, Example 3`,
        inputs: [
          [
            { id: 'opt3', grantDate: '2004-06-01', grantDateFmvPerShare: 10, firstExercisable: [{ year: 2004, shares: 4_000 }] },
            { id: 'opt1', grantDate: '2004-04-01', grantDateFmvPerShare: 10, firstExercisable: [{ year: 2004, shares: 6_000 }] },
            { id: 'opt2', grantDate: '2004-05-01', grantDateFmvPerShare: 10, firstExercisable: [{ year: 2004, shares: 5_000 }] },
          ],
        ],
        expected: {
          slices: [
            { grantId: 'opt1', isoValue: 60_000, nsoValue: 0 },
            { grantId: 'opt2', isoShares: 4_000, nsoShares: 1_000, isoValue: 40_000, nsoValue: 10_000 },
            { grantId: 'opt3', isoValue: 0, nsoValue: 40_000 },
          ],
          remainingByYear: { '2004': 0 },
        },
      },
    ],
  },
  {
    id: 'payrollTax',
    ns: payrollTax,
    fn: 'employerPayrollCostAnnual',
    cases: [
      {
        name: 'federal-cost-120k',
        description:
          'A $120,000 hire: employer FICA 6.2% + 1.45% = $9,180, net FUTA 0.6% on the first $7,000 = $42, federal ' +
          'employer total $129,222 and load factor 0.0769.',
        source:
          'IRS-published 2026 FICA figures and 2025 Form 940 instructions, pinned via rule cards ' +
          'us-fed.fica-rates-2026 and us-fed.futa-2025 in open-law/US-FED/; totals hand-derived in ' +
          'lib/openstartup/__tests__/payrollTax.test.ts',
        inputs: [120_000],
        expected: {
          fica: { employerSocialSecurity: 7_440, employerMedicare: 1_740, employerFicaTotal: 9_180 },
          futa: { netFuta: 42 },
          federalEmployerTotal: 129_222,
          federalLoadFactor: 0.0769,
        },
      },
    ],
  },
  {
    id: 'qsbs',
    ns: qsbs,
    fn: 'qsbsEligibilityChecklist',
    cases: [
      {
        name: 'post-applicable-date-75m-ceiling',
        description:
          'An issuance after the July 4, 2025 applicable date with $60,000,000 of aggregate gross assets: the ' +
          '$75,000,000 ceiling from P.L. 119-21 applies and the gross-assets condition is met, while the overall ' +
          'verdict stays needs_review (the active-business test is never computable).',
        source:
          '26 U.S.C. § 1202(d)(1) including the P.L. 119-21 (2025) amendments ' +
          '(https://www.law.cornell.edu/uscode/text/26/1202, verified 2026-10-01)',
        inputs: [{ issuanceDate: '2025-08-01', aggregateGrossAssetsAtIssuance: 60_000_000 }],
        expected: {
          overall: 'needs_review',
          grossAssetCeilingApplied: 75_000_000,
          conditions: [{}, {}, { status: 'met' }, { status: 'needs_review' }, {}],
        },
      },
      {
        name: 'applicable-date-boundary-50m-ceiling',
        description:
          'The same $60,000,000 of gross assets on the applicable date itself (2025-07-04, not after it): the classic ' +
          '$50,000,000 ceiling applies and the checklist reports not-met.',
        source:
          '26 U.S.C. § 1202(d)(1) including the P.L. 119-21 (2025) amendments ' +
          '(https://www.law.cornell.edu/uscode/text/26/1202, verified 2026-10-01)',
        inputs: [{ issuanceDate: '2025-07-04', aggregateGrossAssetsAtIssuance: 60_000_000 }],
        expected: { overall: 'not-met', grossAssetCeilingApplied: 50_000_000 },
      },
    ],
  },
  {
    id: 'rdCredit',
    ns: rdCredit,
    fn: 'quarterlyOffsetApplication',
    cases: [
      {
        name: 'form-8974-post-2022-two-quarters',
        description:
          'A $500,000 post-2022 election applied over two quarters: each quarter offsets its employer social security ' +
          'liability first (the election\'s first $250,000 is social-security-only) and Medicare next, carrying ' +
          '$463,000 then $414,000 forward; $86,000 applied in total.',
        source:
          'IRC § 41(h) and the Instructions for Form 8974 (https://www.irs.gov/instructions/i8974, verified ' +
          '2026-10-01), via rule card us-fed.rd-payroll-offset; arithmetic hand-derived in ' +
          'lib/openstartup/__tests__/rdCredit.test.ts',
        inputs: [
          {
            electedAmount: 500_000,
            taxYearBeginsAfter2022: true,
            quarters: [
              { label: '2026-Q2', employerSocialSecurityTax: 30_000, employerMedicareTax: 7_000 },
              { label: '2026-Q3', employerSocialSecurityTax: 40_000, employerMedicareTax: 9_000 },
            ],
          },
        ],
        expected: {
          quarters: [
            { label: '2026-Q2', appliedToSocialSecurity: 30_000, appliedToMedicare: 7_000, carryforwardAfter: 463_000 },
            { label: '2026-Q3', appliedToSocialSecurity: 40_000, appliedToMedicare: 9_000, carryforwardAfter: 414_000 },
          ],
          totalApplied: 86_000,
          remaining: 414_000,
        },
      },
      {
        name: 'form-8974-pre-2023-social-security-only',
        description:
          'A pre-2023 $250,000 election is social-security-only: the quarter\'s $50,000 social security liability is ' +
          'offset and its $20,000 Medicare liability goes untouched.',
        source:
          'IRC § 41(h) and the Instructions for Form 8974 (https://www.irs.gov/instructions/i8974, verified ' +
          '2026-10-01), via rule card us-fed.rd-payroll-offset',
        inputs: [
          {
            electedAmount: 250_000,
            taxYearBeginsAfter2022: false,
            quarters: [{ label: '2022-Q4', employerSocialSecurityTax: 50_000, employerMedicareTax: 20_000 }],
          },
        ],
        expected: {
          quarters: [{ label: '2022-Q4', appliedToSocialSecurity: 50_000, appliedToMedicare: 0 }],
          totalApplied: 50_000,
          remaining: 200_000,
        },
      },
    ],
  },
  {
    id: 'round',
    ns: round,
    fn: 'downRoundModel',
    cases: [
      {
        name: 'springmeyer-down-round-broad-based',
        description:
          'The Springmeyer down round on the full table: 8,000,000 founder/pool shares plus 4,000,000 Series A ' +
          'preferred, a 5,000,000-share $5,000,000 issuance at $1.00. Broad-based protection moves the conversion ' +
          'price to $1.7059 and the Series A to 4,689,606 as-converted shares; fully diluted lands at 17,689,606 with ' +
          'founders falling from 66.67% to 45.22%, the protected Series A at 26.51%, and the new money at 28.27%.',
        source: SPRINGMEYER,
        tolerance: 0.0005,
        inputs: [
          [
            { id: 'founders', name: 'Founders + pool', group: 'founder', shares: 8_000_000, pct: null },
            { id: 'series-a', name: 'Series A', group: 'investor', shares: 4_000_000, pct: null },
          ],
          [{ seriesName: 'Series A', originalIssuePrice: 2, conversionPriceBefore: 2, basis: 'broad-based' }],
          { newShares: 5_000_000, considerationDollars: 5_000_000, investorName: 'Series B' },
        ],
        expected: {
          pps: 1,
          adjustments: [{ conversionPriceAfter: 1.7059, asConvertedAfter: 4_689_606, adjusted: true }],
          fullyDilutedBefore: 12_000_000,
          fullyDilutedAfter: 17_689_606,
          rows: [
            { name: 'Founders + pool', pctBefore: 66.6667, pctAfter: 45.2243 },
            { name: 'Series A', pctBefore: 33.3333, pctAfter: 26.5105 },
            { name: 'Series B', pctBefore: 0, pctAfter: 28.2652 },
          ],
        },
      },
      {
        name: 'springmeyer-down-round-narrow-based',
        description:
          'The same down round under narrow-based protection: conversion price $1.4444, Series A at 5,538,631 ' +
          'as-converted shares, fully diluted 18,538,631.',
        source: SPRINGMEYER,
        inputs: [
          [
            { id: 'founders', name: 'Founders + pool', group: 'founder', shares: 8_000_000, pct: null },
            { id: 'series-a', name: 'Series A', group: 'investor', shares: 4_000_000, pct: null },
          ],
          [{ seriesName: 'Series A', originalIssuePrice: 2, conversionPriceBefore: 2, basis: 'narrow-based' }],
          { newShares: 5_000_000, considerationDollars: 5_000_000, investorName: 'Series B' },
        ],
        expected: {
          adjustments: [{ conversionPriceAfter: 1.4444, asConvertedAfter: 5_538_631 }],
          fullyDilutedAfter: 18_538_631,
        },
      },
    ],
  },
  {
    id: 'roundAllocation',
    ns: roundAllocation,
    fn: 'allocateProRata',
    cases: [
      {
        name: 'yc-appendix-ii-investor-b-pro-rata',
        description:
          'YC Appendix II Example 1 as a decimal-string allocation: Investor B\'s 1,176,470 conversion shares over ' +
          'the 11,764,705 Company Capitalization entitle it to floor(4,486,719 × 1,176,470 / 11,764,705) = 448,671 ' +
          'of the Series A shares under its safe side letter. The purchase is carved out of the new investors not ' +
          'marked lead: the lead keeps its 3,589,375 and the other new investors fall from 897,344 to 448,673, with ' +
          'no shares unsold.',
        source: `${YC_GUIDE}, Appendix II Example 1, with the YC Pro Rata Side Letter ratio (download linked from https://www.ycombinator.com/documents); replayed in lib/openstartup/__tests__/roundAllocation.test.ts`,
        inputs: [
          {
            offeredShares: '4486719',
            rights: [
              { holderId: 'investor-b', source: 'safe_side_letter', heldShares: '1176470', basisShares: '11764705', takeUp: 'full' },
            ],
            newInvestors: [
              { holderId: 'lead', shares: '3589375', lead: true },
              { holderId: 'other-new-investors', shares: '897344' },
            ],
          },
        ],
        expected: {
          rights: [
            { holderId: 'investor-b', entitlementShares: '448671', electedShares: '448671', cutbackShares: '0', oversubscriptionShares: '0', allocatedShares: '448671' },
          ],
          newInvestors: [
            { holderId: 'lead', requestedShares: '3589375', allocatedShares: '3589375', cutbackShares: '0' },
            { holderId: 'other-new-investors', requestedShares: '897344', allocatedShares: '448673', cutbackShares: '448671' },
          ],
          proRataShares: '448671',
          newInvestorShares: '4038048',
          unsoldShares: '0',
          needsReview: true,
        },
      },
      {
        name: 'super-pro-rata-election-cutback',
        description:
          'A super pro rata election over the shares offered: holder A (300 of 1,000 basis shares at a 2× multiple) ' +
          'is entitled to 600 of the 1,000 offered and holder B (500 of 1,000) to 500. The 1,100 elected shares are ' +
          'cut back in proportion under the largest remainder (1,000 × 600/1,100 = 545.45 and 1,000 × 500/1,100 = ' +
          '454.54, with the leftover share to the larger remainder): A keeps 545 and B 455, and the lead\'s request ' +
          'is carved back to zero.',
        source:
          'Holloway Guide to Raising Venture Capital, "Pro Rata Rights" ' +
          '(https://holloway.com/g/venture-capital/sections/pro-rata-rights) for the super pro rata multiple; the ' +
          'proportional cutback is a module convention; these numbers are hand-derived in ' +
          'lib/openstartup/__tests__/roundAllocation.test.ts ("hand-derives the published ' +
          'super-pro-rata-election-cutback conformance vector")',
        inputs: [
          {
            offeredShares: '1000',
            rights: [
              { holderId: 'holder-a', source: 'investors_rights', heldShares: '300', basisShares: '1000', multiple: '2', takeUp: 'full' },
              { holderId: 'holder-b', source: 'investors_rights', heldShares: '500', basisShares: '1000', takeUp: 'full' },
            ],
            newInvestors: [{ holderId: 'lead', shares: '1000', lead: true }],
          },
        ],
        expected: {
          rights: [
            { holderId: 'holder-a', entitlementShares: '600', electedShares: '600', cutbackShares: '55', allocatedShares: '545', proRataPct: '60.00000000' },
            { holderId: 'holder-b', entitlementShares: '500', electedShares: '500', cutbackShares: '45', allocatedShares: '455', proRataPct: '50.00000000' },
          ],
          newInvestors: [{ holderId: 'lead', requestedShares: '1000', allocatedShares: '0', cutbackShares: '1000' }],
          proRataShares: '1000',
          newInvestorShares: '0',
          unsoldShares: '0',
          needsReview: true,
        },
      },
      {
        name: 'nvca-ira-oversubscription-of-unsubscribed-shares',
        description:
          'NVCA IRA §4.1(b) oversubscription: holder A takes its 100-share entitlement in full and asks for up to ' +
          '50 more; holder B elects 100 of its 200-share entitlement. The 100 unsubscribed entitlement shares are ' +
          're-offered to the Fully Exercising Investor and capped at its 50-share request, so A is allocated 150, B ' +
          'keeps its 100, and the lead buys the remaining 750.',
        source:
          'NVCA Model Investors\' Rights Agreement §4.1(b) (Fall 2026 edition, download linked from ' +
          'https://nvca.org/model-legal-documents/); these numbers are hand-derived in ' +
          'lib/openstartup/__tests__/roundAllocation.test.ts ("hand-derives the published ' +
          'nvca-ira-oversubscription conformance vector")',
        inputs: [
          {
            offeredShares: '1000',
            rights: [
              { holderId: 'holder-a', source: 'investors_rights', heldShares: '100', basisShares: '1000', takeUp: 'full', oversubscribeShares: '50' },
              { holderId: 'holder-b', source: 'investors_rights', heldShares: '200', basisShares: '1000', takeUp: 'partial', partialShares: '100' },
            ],
            newInvestors: [{ holderId: 'lead', shares: '750', lead: true }],
          },
        ],
        expected: {
          rights: [
            { holderId: 'holder-a', entitlementShares: '100', electedShares: '100', cutbackShares: '0', oversubscriptionShares: '50', allocatedShares: '150' },
            { holderId: 'holder-b', entitlementShares: '200', electedShares: '100', cutbackShares: '0', oversubscriptionShares: '0', allocatedShares: '100' },
          ],
          newInvestors: [{ holderId: 'lead', requestedShares: '750', allocatedShares: '750', cutbackShares: '0' }],
          proRataShares: '250',
          newInvestorShares: '750',
          unsoldShares: '0',
          needsReview: true,
        },
      },
    ],
  },
  {
    id: 'roundComposer',
    ns: roundComposer,
    fn: 'replayPricedRound',
    cases: [
      {
        name: 'yc-appendix-ii-example-1-replay',
        description:
          'YC Appendix II Example 1 replayed stage by stage: the term sheet ($20,000,000 post, 25% to new investors), ' +
          'the closing (PPS $1.1144, 4,486,719 round shares, 1,695,000-share pool increase, cap conversions of 588,235 ' +
          'and 1,176,470, wires of $4,500,000.69 to the new investors and $499,998.96 for Investor B\'s 448,671-share ' +
          'pro rata), and the post-close table (17,946,424 fully diluted, 6,251,424 new preferred, conversion terms ' +
          '$1.1144 at a 1.0 ratio).',
        source: `${YC_GUIDE}, Appendix II Example 1`,
        inputs: [[...ABC_HISTORY], ABC_ROUND],
        expected: {
          termSheet: { postMoney: 20_000_000, newInvestorsPct: 25 },
          closing: {
            round: { pps: 1.1144, roundShares: 4_486_719, poolIncreaseShares: 1_695_000 },
            conversions: [
              { safeName: 'Investor A', shares: 588_235, method: 'cap' },
              { safeName: 'Investor B', shares: 1_176_470, method: 'cap', proRataShares: 448_671 },
            ],
            wires: [
              { holder: 'Series A — new investors', shares: 4_038_048, dollars: 4_500_000.69 },
              { holder: 'Investor B (pro rata)', shares: 448_671, dollars: 499_998.96 },
            ],
            wireTotal: 4_999_999.65,
          },
          postClose: {
            fullyDilutedShares: 17_946_424,
            newPreferredShares: 6_251_424,
            conversionPriceAtClose: 1.1144,
            conversionRatioAtClose: 1,
          },
        },
      },
    ],
  },
  {
    id: 'rule701',
    ns: rule701,
    fn: 'rule701Report',
    cases: [
      {
        name: 'sec-cdi-271-26-three-fixed-periods',
        description:
          'SEC staff example: options with an aggregate exercise price of $9.9 million, $10.1 million and $9.6 million ' +
          'granted in three consecutive fixed 12-month periods. Only the second period exceeds $10 million, so only its ' +
          'grant requires the Rule 701(e) disclosure. Fictional balance sheets ($80,000,000 total assets) keep every period ' +
          'within the 701(d)(2) limit; the current (third) period has $400,000 of disclosure headroom.',
        source:
          'SEC Division of Corporation Finance, Securities Act Rules C&DIs 271.26 and 271.27 ' +
          '(https://www.sec.gov/rules-regulations/staff-guidance/compliance-disclosure-interpretations/securities-act-rules); ' +
          'replayed in lib/openstartup/__tests__/rule701.test.ts',
        inputs: [
          {
            sales: [
              { id: 'period-1', kind: 'option', date: '2023-06-01', shares: 9_900_000, aggregateSalesPrice: 9_900_000 },
              { id: 'period-2', kind: 'option', date: '2024-06-01', shares: 10_100_000, aggregateSalesPrice: 10_100_000 },
              { id: 'period-3', kind: 'option', date: '2025-06-01', shares: 9_600_000, aggregateSalesPrice: 9_600_000 },
            ],
            balanceSheets: [
              { date: '2022-12-31', totalAssets: 80_000_000, outstandingClassShares: 20_000_000 },
              { date: '2023-12-31', totalAssets: 80_000_000, outstandingClassShares: 20_000_000 },
              { date: '2024-12-31', totalAssets: 80_000_000, outstandingClassShares: 20_000_000 },
            ],
            asOf: '2025-12-31',
            fiscalYearEnd: '12-31',
            fixedPeriodStart: '2023-01-01',
          },
        ],
        expected: {
          method: 'fixed',
          current: { periodStart: '2025-01-01', periodEnd: '2025-12-31', aggregateSalesPrice: 9_600_000, disclosureRequired: false, disclosureHeadroom: 400_000, withinLimit: true },
          firstDisclosureRequiredOn: '2024-06-01',
          firstLimitExceededOn: null,
          salesRequiringDisclosure: ['period-2'],
          needsReview: true,
        },
      },
    ],
  },
  {
    id: 'runway',
    ns: runway,
    fn: 'hiringImpact',
    cases: [
      {
        name: 'default-alive-flips-default-dead',
        description:
          'The default-alive model\'s running example: $200,000 cash, $10,000 MRR growing 10% per month, $30,000 of ' +
          'constant monthly expenses. A $15,000-per-month hire from month 1 flips the plan from default alive to ' +
          'default dead: profitability moves to month 16 (1.1^m must reach 4.5) and cash crosses zero at month 7.',
        source:
          'Paul Graham, "Default Alive or Default Dead?" (October 2015, https://paulgraham.com/aord.html) for the ' +
          'model; arithmetic hand-derived in lib/openstartup/__tests__/runway.test.ts',
        inputs: [
          { cash: 200_000, monthlyRevenue: 10_000, monthlyExpenses: 30_000, revenueGrowthPctMoM: 10 },
          [{ monthlyCost: 15_000, startMonth: 1 }],
        ],
        expected: {
          base: { status: 'default-alive' },
          withHires: { status: 'default-dead', monthsToProfitability: 16, monthsToZeroCash: 7 },
          becomesDefaultDead: true,
          runwayDeltaMonths: null,
        },
      },
    ],
  },
  {
    id: 'stockComp',
    ns: stockComp,
    fn: 'stockCompensationReport',
    cases: [
      {
        name: 'asc718-example1-case-a-cliff-estimated-forfeitures',
        description:
          '900,000 options at $14.69 with three-year cliff vesting (20X5 mapped to 2025). A 3% annual forfeiture estimate gives ' +
          '821,406 options expected to vest and $4,022,151 in the first year; the estimate revised to 6% and actual forfeitures ' +
          'leave 747,526 options vested and $10,981,157 recognized.',
        source: GT_SOURCE + 'ASC 718-20-55-10, 55-96 and 55-123',
        tolerance: 1,
        inputs: [
          {
            policy: { attribution: 'graded', forfeitures: 'estimate' },
            grants: [
              {
                id: 'case-a',
                type: 'option',
                grantDate: '2025-01-01',
                quantity: 900_000,
                exercisePrice: 30,
                expirationDate: '2035-01-01',
                fairValuePerUnit: 14.69,
                tranches: [{ vestDate: '2028-01-01', quantity: 900_000 }],
                forfeitureEstimates: [
                  { asOf: '2025-01-01', annualRate: 0.03 },
                  { asOf: '2026-12-31', annualRate: 0.06 },
                ],
              },
            ],
            events: [
              { type: 'forfeit', grantId: 'case-a', date: '2025-07-01', quantity: 45_000 },
              { type: 'forfeit', grantId: 'case-a', date: '2026-07-01', quantity: 50_526 },
              { type: 'forfeit', grantId: 'case-a', date: '2027-07-01', quantity: 56_948 },
            ],
            report: { from: '2025-01-01', to: '2027-12-31', frequency: 'year' },
          },
        ],
        expected: { periods: [{ label: '2025', expense: 4_022_151 }, {}, { label: '2027', cumulative: 10_981_157 }], totalExpense: 10_981_157 },
      },
      {
        name: 'asc718-example1-case-b-graded-attribution',
        description:
          'Graded vesting of 25% / 25% / 50% with tranche values $13.44 / $14.17 / $14.69 and 218,250 / 211,725 / 410,700 options ' +
          'expected to vest: graded attribution recognizes $6,444,412, $3,511,133 and $2,011,061, total $11,966,606.',
        source: GT_SOURCE + 'ASC 718-20-55-28 to 55-31',
        tolerance: 1,
        inputs: [CASE_B('graded')],
        expected: {
          periods: [
            { label: '2025', expense: 6_444_412 },
            { label: '2026', expense: 3_511_133 },
            { label: '2027', expense: 2_011_061 },
          ],
          totalExpense: 11_966_606,
        },
      },
      {
        name: 'asc718-example1-case-b-straight-line',
        description: 'The same award under the straight-line election: $11,966,606 ÷ 3 = $3,988,868 a year.',
        source: GT_SOURCE + 'ASC 718-20-55-32',
        tolerance: 1,
        inputs: [CASE_B('straight-line')],
        expected: {
          periods: [{ expense: 3_988_868 }, { expense: 3_988_868 }, { expense: 3_988_868 }],
        },
      },
      {
        name: 'asc718-example2-performance-condition',
        description:
          'Up to 300 options for each of 1,000 employees by market-share growth; 100 each probable at grant, 200 achieved. ' +
          'Expected-to-vest 91,300, revised to 83,100, actual 166,200 at $14.69: cumulative $447,066, $813,826, $2,441,478.',
        source: GT_SOURCE + 'ASC 718-20-55-36 to 55-40',
        tolerance: 1,
        inputs: [
          {
            policy: { attribution: 'graded', forfeitures: 'estimate' },
            grants: [
              {
                id: 'example-2',
                type: 'option',
                grantDate: '2025-01-01',
                quantity: 300_000,
                exercisePrice: 30,
                expirationDate: '2035-01-01',
                fairValuePerUnit: 14.69,
                tranches: [{ vestDate: '2028-01-01', quantity: 300_000 }],
                performance: [
                  { asOf: '2025-01-01', probable: true, quantity: 100_000 },
                  { asOf: '2027-12-31', probable: true, quantity: 200_000 },
                ],
                forfeitureEstimates: [
                  { asOf: '2025-01-01', expectedToVest: 91_300 },
                  { asOf: '2026-12-31', expectedToVest: 83_100 },
                  { asOf: '2027-12-31', expectedToVest: 166_200 },
                ],
              },
            ],
            events: [
              { type: 'forfeit', grantId: 'example-2', date: '2025-07-01', quantity: 15_000 },
              { type: 'forfeit', grantId: 'example-2', date: '2026-07-01', quantity: 18_000 },
              { type: 'forfeit', grantId: 'example-2', date: '2027-07-01', quantity: 17_700 },
            ],
            report: { from: '2025-01-01', to: '2027-12-31', frequency: 'year' },
          },
        ],
        expected: {
          periods: [
            { expense: 447_066, cumulative: 447_066 },
            { expense: 366_760, cumulative: 813_826 },
            { expense: 1_627_652, cumulative: 2_441_478 },
          ],
        },
      },
      {
        name: 'asc718-example14-case-c-type-iii-modification',
        description:
          '10,000 options whose sales target is not probable; on Jan 1, 20X7 the target is lowered and becomes probable. ' +
          'The modified award is measured at its $8 modification-date fair value: $80,000, all in 20X7.',
        source: GT_SOURCE + 'ASC 718-20-55-116 to 55-117',
        inputs: [
          {
            policy: { attribution: 'graded', forfeitures: 'as-occur' },
            grants: [
              {
                id: 'sales',
                type: 'option',
                grantDate: '2025-01-01',
                quantity: 10_000,
                exercisePrice: 30,
                expirationDate: '2035-01-01',
                fairValuePerUnit: 14.69,
                tranches: [{ vestDate: '2028-01-01', quantity: 10_000 }],
                performance: [
                  { asOf: '2025-01-01', probable: false },
                  { asOf: '2027-01-01', probable: true },
                ],
              },
            ],
            events: [
              { type: 'modify', grantId: 'sales', date: '2027-01-01', kind: 'other', probability: 'improbable-to-probable', fairValueBefore: 8, fairValueAfter: 8 },
            ],
            report: { from: '2025-01-01', to: '2027-12-31', frequency: 'year' },
          },
        ],
        expected: {
          periods: [{ expense: 0 }, { expense: 0 }, { expense: 80_000 }],
          modifications: [{ incrementalCost: 80_000 }],
        },
      },
      {
        name: 'asc718-example14-case-b-type-ii-modification',
        description:
          '10,000 options whose sales target is probable; on Jan 1, 20X7 the target is raised to one that is not probable while ' +
          'the original stays probable. No incremental cost; the original target is met, so the $146,900 grant-date cost stands.',
        source: GT_SOURCE + 'ASC 718-20-55-113 to 55-115',
        tolerance: 1,
        inputs: [
          {
            policy: { attribution: 'graded', forfeitures: 'as-occur' },
            grants: [
              {
                id: 'sales',
                type: 'option',
                grantDate: '2025-01-01',
                quantity: 10_000,
                exercisePrice: 30,
                expirationDate: '2035-01-01',
                fairValuePerUnit: 14.69,
                tranches: [{ vestDate: '2028-01-01', quantity: 10_000 }],
                performance: [{ asOf: '2025-01-01', probable: true }],
              },
            ],
            events: [
              { type: 'modify', grantId: 'sales', date: '2027-01-01', kind: 'other', probability: 'probable-to-improbable', fairValueBefore: 8, fairValueAfter: 8 },
            ],
            report: { from: '2025-01-01', to: '2027-12-31', frequency: 'year' },
          },
        ],
        expected: { totalExpense: 146_900, modifications: [{ modificationType: 'II', incrementalCost: 0 }] },
      },
      {
        name: 'asc718-example14-case-d-type-iv-modification',
        description:
          '10,000 options whose sales target is not probable; on Jan 1, 20X7 the target is lowered and is still not probable. ' +
          'No incremental cost at the modification date; when the modified target is met, cost is the $8 modification-date fair value: $80,000.',
        source: GT_SOURCE + 'ASC 718-20-55-118 to 55-119',
        inputs: [
          {
            policy: { attribution: 'graded', forfeitures: 'as-occur' },
            grants: [
              {
                id: 'sales',
                type: 'option',
                grantDate: '2025-01-01',
                quantity: 10_000,
                exercisePrice: 30,
                expirationDate: '2035-01-01',
                fairValuePerUnit: 14.69,
                tranches: [{ vestDate: '2028-01-01', quantity: 10_000 }],
                performance: [
                  { asOf: '2025-01-01', probable: false },
                  { asOf: '2027-12-31', probable: true },
                ],
              },
            ],
            events: [
              { type: 'modify', grantId: 'sales', date: '2027-01-01', kind: 'other', probability: 'improbable-to-improbable', fairValueBefore: 8, fairValueAfter: 8 },
            ],
            report: { from: '2025-01-01', to: '2027-12-31', frequency: 'year' },
          },
        ],
        expected: {
          periods: [{ expense: 0 }, { expense: 0 }, { expense: 80_000 }],
          modifications: [{ modificationType: 'IV', incrementalCost: 0 }],
        },
      },
      {
        name: 'asc718-vesting-change-resource-group-method-2',
        description:
          '1,000 options at $8 with four-year cliff vesting; after two years repriced ($3 before, $5 after) and extended to five ' +
          'years. Total cost is the $8,000 grant-date value plus $2,000 incremental; a holder of 100 options who leaves after the ' +
          'original vest date keeps the $800 grant-date cost and reverses $200 of incremental cost.',
        source:
          'Grant Thornton, "Share-based payments: Navigating the guidance in ASC 718" (June 2019), §8.10.1, describing the ' +
          'FASB Statement 123R Resource Group meeting of May 26, 2005 (Method 2)',
        inputs: [
          {
            policy: { attribution: 'graded', forfeitures: 'as-occur' },
            grants: [
              {
                id: 'rg',
                type: 'option',
                grantDate: '2025-01-01',
                quantity: 1_000,
                exercisePrice: 10,
                expirationDate: '2035-01-01',
                fairValuePerUnit: 8,
                tranches: [{ vestDate: '2029-01-01', quantity: 1_000 }],
              },
            ],
            events: [
              {
                type: 'modify',
                grantId: 'rg',
                date: '2027-01-01',
                kind: 'change-vesting',
                fairValueBefore: 3,
                fairValueAfter: 5,
                newExercisePrice: 5,
                newTranches: [{ vestDate: '2030-01-01', quantity: 1_000 }],
              },
              { type: 'forfeit', grantId: 'rg', date: '2029-06-01', quantity: 100 },
            ],
            report: { from: '2025-01-01', to: '2029-12-31', frequency: 'year' },
          },
        ],
        expected: { totalExpense: 9_800, modifications: [{ incrementalPerUnit: 2 }] },
      },
      {
        name: 'asc718-share-split-after-grant',
        description:
          '900,000 options at $30 with a $14.69 grant-date fair value and a 2-for-1 split a year after grant under antidilution ' +
          'terms: units, exercise price and fair value are restated (1,800,000 at $15, $7.345) and total cost is unchanged.',
        source:
          'ASC 718-20-35-2A and 718-20-55-104 (Example 13, Case A) as reproduced in Grant Thornton (June 2019) §8.5; ' +
          'SEC Staff Accounting Bulletin Topic 4C (https://www.sec.gov/interps/account/sabcodet4.htm); arithmetic in ' +
          'lib/openstartup/__tests__/stockComp.test.ts',
        inputs: [
          {
            policy: { attribution: 'graded', forfeitures: 'as-occur' },
            grants: [
              {
                id: 'split',
                type: 'option',
                grantDate: '2025-01-01',
                quantity: 900_000,
                exercisePrice: 30,
                expirationDate: '2035-01-01',
                fairValuePerUnit: 14.69,
                tranches: [{ vestDate: '2028-01-01', quantity: 900_000 }],
              },
            ],
            splits: [{ date: '2026-01-15', ratio: 2 }],
            report: { from: '2025-01-01', to: '2028-12-31', frequency: 'year' },
          },
        ],
        expected: {
          totalExpense: 13_221_000,
          valuations: [{ fairValuePerUnit: [7.345] }],
          optionRollForwards: [{ granted: { units: 1_800_000, weightedAverageExercisePrice: 15 } }],
        },
      },
      {
        name: 'asc718-early-exercise-not-substantive',
        description:
          '4,800 options at $1 (12-month cliff, then monthly over 48 months, $0.6312 fair value) all exercised two weeks after ' +
          'grant. Cost follows the original vesting; in the second year 2,100 shares vest, $2,100 of the $4,800 liability moves ' +
          'to equity and those shares count as exercised; 2,700 shares stay unvested and outside basic EPS.',
        source:
          'ASC 718-10-55-31(a) as reproduced in Grant Thornton (June 2019) §7.6.3, pp. 147-148; Equity Methods, "Stock Option Early Exercises: ' +
          'Accounting Considerations" (December 2021, https://equitymethods.com/articles/stock-option-early-exercises-accounting-considerations/); ' +
          'fictional figures, arithmetic in lib/openstartup/__tests__/stockComp.test.ts',
        inputs: [
          {
            policy: { attribution: 'graded', forfeitures: 'as-occur' },
            grants: [
              {
                id: 'early',
                type: 'option',
                grantDate: '2026-03-15',
                quantity: 4_800,
                exercisePrice: 1,
                expirationDate: '2036-03-15',
                fairValuePerUnit: 0.6312,
                tranches: stockComp.tranchesFromSchedule({ quantity: 4_800, start: '2026-03-15', months: 48, cliffMonths: 12 }),
              },
            ],
            events: [{ type: 'early-exercise', grantId: 'early', date: '2026-04-01', quantity: 4_800, sharePrice: 1 }],
            report: { from: '2027-01-01', to: '2027-12-31', frequency: 'year' },
          },
        ],
        expected: {
          earlyExercise: [{ liabilityBeginning: 4_800, vestedUnits: 2_100, reclassifiedToEquity: 2_100, liabilityEnding: 2_700, unvestedSharesEnding: 2_700 }],
          optionRollForwards: [{ exercised: { units: 2_100 }, exercisableEnding: { units: 0 } }],
        },
      },
      {
        name: 'asc718-example1-case-a-tax-effects-at-exercise',
        description:
          'Example 1, Case A with a 35% enacted rate: a $1,407,753 deferred tax asset in 20X5 ($4,022,151 × .35). At exercise ' +
          '(share price $60) the $3,843,405 asset is written off, the current benefit is $7,849,023 (747,526 × $30 × .35) and the ' +
          '$4,005,618 excess benefit goes to income tax expense.',
        source:
          'FASB Accounting Standards Update No. 2016-09 (March 2016), amended paragraphs 718-20-55-12 to 55-21, pp. 17-20 — ' +
          'https://storage.fasb.org/ASU%202016-09.pdf',
        tolerance: 1,
        inputs: [
          {
            policy: { attribution: 'graded', forfeitures: 'estimate' },
            grants: [
              {
                id: 'case-a',
                type: 'option',
                grantDate: '2025-01-01',
                quantity: 900_000,
                exercisePrice: 30,
                expirationDate: '2035-01-01',
                fairValuePerUnit: 14.69,
                tranches: [{ vestDate: '2028-01-01', quantity: 900_000 }],
                forfeitureEstimates: [
                  { asOf: '2025-01-01', annualRate: 0.03 },
                  { asOf: '2026-12-31', annualRate: 0.06 },
                ],
              },
            ],
            events: [
              { type: 'forfeit', grantId: 'case-a', date: '2025-07-01', quantity: 45_000 },
              { type: 'forfeit', grantId: 'case-a', date: '2026-07-01', quantity: 50_526 },
              { type: 'forfeit', grantId: 'case-a', date: '2027-07-01', quantity: 56_948 },
              { type: 'exercise', grantId: 'case-a', date: '2028-01-01', quantity: 747_526, sharePrice: 60 },
            ],
            tax: { rate: 0.35, treatments: [{ grantId: 'case-a', treatment: 'deductible' }] },
            report: { from: '2025-01-01', to: '2028-12-31', frequency: 'year' },
          },
        ],
        expected: {
          taxEffects: {
            status: 'computed',
            periods: [
              { label: '2025', deferredTaxBenefit: 1_407_753 },
              {},
              {},
              { label: '2028', deferredTaxAssetWrittenOff: 3_843_405, currentTaxBenefit: 7_849_023, excessTaxBenefit: 4_005_618 },
            ],
            deferredTaxAssetEnding: 0,
          },
        },
      },
      {
        name: 'asc718-iso-disqualifying-disposition',
        description:
          '1,000 ISOs at $10 exercised when the share is worth $14 and sold seven months later at $20, a 21% rate: no deferred ' +
          'tax asset as cost is recognized; the disposition deduction, the lesser of the $4 spread and the $10 gain, gives $840 ' +
          'in the year of sale.',
        source:
          'ASC 718-740-25-3 as reproduced in Grant Thornton (June 2019) §9.6; 26 U.S.C. §422(a)(1), (c)(2) and §421(b) ' +
          '(https://www.law.cornell.edu/uscode/text/26/422, https://www.law.cornell.edu/uscode/text/26/421); fictional figures',
        inputs: [
          {
            policy: { attribution: 'graded', forfeitures: 'as-occur' },
            grants: [
              {
                id: 'iso',
                type: 'option',
                grantDate: '2025-01-01',
                quantity: 1_000,
                exercisePrice: 10,
                expirationDate: '2035-01-01',
                fairValuePerUnit: 2.5,
                tranches: [{ vestDate: '2026-01-01', quantity: 1_000 }],
              },
            ],
            events: [{ type: 'exercise', grantId: 'iso', date: '2026-02-01', quantity: 1_000, sharePrice: 14 }],
            tax: {
              rate: 0.21,
              treatments: [{ grantId: 'iso', treatment: 'iso' }],
              dispositions: [{ grantId: 'iso', date: '2026-09-01', exerciseDate: '2026-02-01', units: 1_000, lossWouldBeRecognized: true, fairValueAtExercise: 14, salePrice: 20 }],
            },
            report: { from: '2025-01-01', to: '2026-12-31', frequency: 'year' },
          },
        ],
        expected: {
          taxEffects: {
            periods: [
              { deferredTaxBenefit: 0 },
              { disqualifyingDispositionBenefit: 840, incomeTaxBenefit: 840 },
            ],
            deferredTaxAssetEnding: 0,
          },
        },
      },
      {
        name: 'asc260-example8-treasury-stock-method',
        description:
          '900,000 options at $30 with a $14.69 grant-date value, 15,000 forfeited during the year (two forfeitures of 7,500 with ' +
          '273 and 92 days left reproduce the illustration\'s ratable 892,500 average), average share price $44, net income ' +
          '$97,385,602 and 25,000,000 weighted-average shares: assumed proceeds $37,719,050, 35,249 incremental shares, basic ' +
          'EPS $3.90, diluted $3.89.',
        source:
          'ASC 260-10-55-68 to 55-70 (Example 8) as amended by FASB Accounting Standards Update No. 2016-09, pp. 7-9 — ' +
          'https://storage.fasb.org/ASU%202016-09.pdf; also reproduced in Grant Thornton (June 2019) §10.1.1',
        inputs: [
          {
            policy: { attribution: 'graded', forfeitures: 'estimate' },
            grants: [
              {
                id: 'ex8',
                type: 'option',
                grantDate: '2025-01-01',
                quantity: 900_000,
                exercisePrice: 30,
                expirationDate: '2035-01-01',
                fairValuePerUnit: 14.69,
                tranches: [{ vestDate: '2028-01-01', quantity: 900_000 }],
                forfeitureEstimates: [{ asOf: '2025-01-01', annualRate: 0.03 }],
              },
            ],
            events: [
              { type: 'forfeit', grantId: 'ex8', date: '2025-04-03', quantity: 7_500 },
              { type: 'forfeit', grantId: 'ex8', date: '2025-10-01', quantity: 7_500 },
            ],
            eps: { periods: [{ from: '2025-01-01', to: '2025-12-31', netIncome: 97_385_602, weightedAverageShares: 25_000_000, averageSharePrice: 44 }] },
            report: { from: '2025-01-01', to: '2025-12-31', frequency: 'year' },
          },
        ],
        expected: {
          eps: {
            status: 'computed',
            periods: [
              {
                basic: 3.9,
                diluted: 3.89,
                incrementalShares: 35_249,
                dilutedShares: 25_035_249,
                grants: [{ averageUnits: 892_500, averageUnrecognizedCost: 10_944_050, assumedProceeds: 37_719_050 }],
              },
            ],
          },
        },
      },
      {
        name: 'asc260-example9-case-d-two-class-method',
        description:
          '25,000 common shares and 5,000 unvested awards with nonforfeitable 1:1 dividends, net income $100,000, a $1.50 dividend, ' +
          '300 awards not expected to vest: $7,050 distributed to the awards, $55,450 undistributed ($1.85 a share), basic EPS ' +
          '$3.35 for common stock and $3.26 for the awards.',
        source: GT_SOURCE + 'ASC 260-10-55-76A to 55-76C (§10.1.4)',
        inputs: [
          {
            policy: { attribution: 'graded', forfeitures: 'estimate' },
            grants: [
              {
                id: 'rsa',
                type: 'rsa',
                grantDate: '2025-01-01',
                quantity: 5_000,
                fairValuePerUnit: 10,
                tranches: [{ vestDate: '2028-01-01', quantity: 5_000 }],
                forfeitureEstimates: [
                  { asOf: '2025-01-01', expectedToVest: 4_800 },
                  { asOf: '2026-12-31', expectedToVest: 4_700 },
                ],
              },
            ],
            eps: {
              periods: [{ from: '2026-01-01', to: '2026-12-31', netIncome: 100_000, weightedAverageShares: 25_000, averageSharePrice: 20, dividendsPerShare: 1.5 }],
              participatingGrantIds: ['rsa'],
            },
            report: { from: '2026-01-01', to: '2026-12-31', frequency: 'year' },
          },
        ],
        expected: {
          eps: {
            periods: [
              {
                basic: 3.35,
                twoClass: { distributedToAwards: 7_050, undistributedEarnings: 55_450, undistributedPerShare: 1.85, awardsEps: 3.26 },
              },
            ],
          },
        },
      },
      {
        name: 'asc718-cash-settled-sar-remeasurement',
        description:
          'Cash-settled SARs: 821,406 expected to vest, remeasured to $10 at the end of 20X5; one third of $8,214,060 = $2,738,020.',
        source: GT_SOURCE + 'ASC 718-20-55-135 to 55-136',
        inputs: [
          {
            policy: { attribution: 'graded', forfeitures: 'estimate' },
            grants: [
              {
                id: 'sars',
                type: 'sar',
                settlement: 'cash',
                grantDate: '2025-01-01',
                quantity: 900_000,
                exercisePrice: 30,
                expirationDate: '2035-01-01',
                fairValuePerUnit: 14.69,
                tranches: [{ vestDate: '2028-01-01', quantity: 900_000 }],
                forfeitureEstimates: [{ asOf: '2025-01-01', annualRate: 0.03 }],
                remeasurements: [{ date: '2025-12-31', fairValuePerUnit: 10 }],
              },
            ],
            report: { from: '2025-01-01', to: '2025-12-31', frequency: 'year' },
          },
        ],
        expected: { periods: [{ expense: 2_738_020 }], valuations: [{ classification: 'liability' }] },
      },
      {
        name: 'sab110-simplified-expected-term',
        description:
          'Plain-vanilla options vesting 25% a year over four years with a ten-year term: simplified expected term ' +
          '(((1 + 2 + 3 + 4) / 4) + 10) / 2 = 6.25 years.',
        source: 'SEC Staff Accounting Bulletin No. 110, footnote 77 (https://www.sec.gov/interps/account/sab110.htm)',
        inputs: [
          {
            policy: { attribution: 'graded', forfeitures: 'as-occur' },
            grants: [
              {
                id: 'plain-vanilla',
                type: 'option',
                grantDate: '2026-01-01',
                quantity: 4_000,
                exercisePrice: 1,
                expirationDate: '2036-01-01',
                tranches: [
                  { vestDate: '2027-01-01', quantity: 1_000 },
                  { vestDate: '2028-01-01', quantity: 1_000 },
                  { vestDate: '2029-01-01', quantity: 1_000 },
                  { vestDate: '2030-01-01', quantity: 1_000 },
                ],
                valuation: { sharePrice: 1, volatility: 0.6, riskFreeRate: 0.04, expectedTerm: { method: 'simplified' } },
              },
            ],
            report: { from: '2026-01-01', to: '2026-12-31', frequency: 'year' },
          },
        ],
        expected: { valuations: [{ expectedTermYears: [6.25, 6.25, 6.25, 6.25] }] },
      },
    ],
  },
  {
    id: 'syntheticEquity',
    ns: syntheticEquity,
    fn: 'profitsInterestSafeHarbor',
    cases: [
      {
        name: 'tax-adviser-hurdle-at-grant-value',
        description:
          'Partnership P valued at $1,000: X and Y hold 500 Class A units each; Z holds 250 Class B units with a $1.00 ' +
          'threshold (the $1,000 hurdle over 1,000 Class A units). A liquidation at $1,000 pays Z nothing, so the grant ' +
          'is a profits interest (Rev. Proc. 93-27 sec. 2.02).',
        source: 'Foreman and Kabel, "Profits interests: The most tax-efficient equity grant to employees", The Tax Adviser, Jan 2025',
        inputs: [
          {
            structure: {
              common: [
                { name: 'X', shares: 500, class: 'Class A' },
                { name: 'Y', shares: 500, class: 'Class A' },
              ],
              profitsInterests: [{ name: 'Z', units: 250, thresholdPerUnit: 1, class: 'Class B' }],
            },
            grant: 'Z',
            equityValueAtGrant: 1000,
            unvestedAtGrant: false,
            facts: { predictableIncomeStream: false, disposedWithinTwoYears: false, publiclyTradedPartnership: false },
          },
        ],
        expected: { liquidationValueAtGrant: 0, minimumThresholdPerUnit: 1, status: 'within-safe-harbor', election83b: 'not-applicable' },
      },
      {
        name: 'tax-adviser-ten-percent-above-100-at-500',
        description:
          'A 10% interest above the first $100 (100 units over 900 member units, threshold $100 / 900 per unit) granted ' +
          'when the partnership was worth $500: "the 10% interest was in fact worth $40 when granted", 10% x ($500 - $100).',
        source: 'Foreman and Kabel, "Profits interests: The most tax-efficient equity grant to employees", The Tax Adviser, Jan 2025',
        tolerance: 0.000001,
        inputs: [
          {
            structure: { common: [{ name: 'Members', shares: 900 }], profitsInterests: [{ name: 'Grant', units: 100, thresholdPerUnit: 100 / 900 }] },
            grant: 'Grant',
            equityValueAtGrant: 500,
            unvestedAtGrant: false,
          },
        ],
        expected: { liquidationValueAtGrant: 40, minimumThresholdPerUnit: 0.555556, status: 'outside-safe-harbor' },
      },
    ],
  },
  {
    id: 'secondaryLiquidity',
    ns: secondaryLiquidity,
    fn: 'modelSecondaryLiquidity',
    cases: [
      {
        name: 'cooley-co-sale-all-parties',
        description:
          'Two founders hold 40% each and an investor 20%, all party to the co-sale right; one founder finds a buyer ' +
          'for 10,000 shares. The other founder sells 4,000, the investor 2,000 and the selling founder 4,000.',
        source: COOLEY_SOURCE,
        inputs: [{
          mode: 'secondary_transfer', sellerId: 'founder-a', buyerId: 'buyer', classId: 'common', shares: '10000',
          pricePerShare: '2.5', sellerShares: '4000000', sellerVestedShares: '4000000',
          restrictions: { bylawsRef: 'Bylaws transfer restrictions' },
          rofr: { documentRef: 'ROFR and Co-Sale Agreement § 2.1', company: { decision: 'waived' } },
          coSale: {
            documentRef: 'ROFR and Co-Sale Agreement § 2.2',
            participants: [
              { holderId: 'founder-b', capitalStock: '4000000', electedShares: '10000' },
              { holderId: 'investor', capitalStock: '2000000', electedShares: '10000' },
            ],
          },
        }],
        expected: { coSaleShares: '6000', sellerSharesSold: '4000', buyerShares: '10000', sellerProceeds: '10000' },
      },
      {
        name: 'cooley-co-sale-investor-only',
        description:
          'The same sale where only the investor has the co-sale right: the investor sells floor(10,000 × 20 ÷ 60) = ' +
          '3,333 and the selling founder 6,667.',
        source: COOLEY_SOURCE,
        inputs: [{
          mode: 'secondary_transfer', sellerId: 'founder-a', buyerId: 'buyer', classId: 'common', shares: '10000',
          pricePerShare: '2.5', sellerShares: '4000000', sellerVestedShares: '4000000',
          restrictions: { bylawsRef: 'Bylaws transfer restrictions' },
          rofr: { documentRef: 'ROFR and Co-Sale Agreement § 2.1', company: { decision: 'waived' } },
          coSale: {
            documentRef: 'ROFR and Co-Sale Agreement § 2.2',
            participants: [{ holderId: 'investor', capitalStock: '2000000', electedShares: '10000' }],
          },
        }],
        expected: { coSaleShares: '3333', sellerSharesSold: '6667', buyerShares: '10000' },
      },
      {
        name: 'tender-proration-fictional',
        description:
          'Fictional tender at $10 for up to 68,000 common shares with a 50% per-holder cap. Capped requests of ' +
          '25,000 (stock), 10,000 (vested options, $1 strike) and 50,000 (stock) total 85,000 and prorate at 0.8 to ' +
          '20,000, 8,000 and 40,000. The company buys its 40,000 cap first; the fund takes 28,000.',
        source:
          '17 CFR § 240.13e-4(f)(3) pro rata method (https://www.law.cornell.edu/cfr/text/17/240.13e-4); arithmetic ' +
          'derived in lib/openstartup/__tests__/secondaryLiquidity.test.ts',
        inputs: [{
          mode: 'tender_offer', pricePerShare: '10', maxShares: '68000', eligibleClassIds: ['common'],
          perHolderCap: { pctOfEligible: 50 },
          buyers: [
            { buyerId: 'company', kind: 'company', maxShares: '40000' },
            { buyerId: 'fund', kind: 'third_party', maxAmount: '600000' },
          ],
          buyerAllocation: 'priority',
          holders: [
            { holderId: 'emp-1', positions: [{ securityId: 'cs-1', classId: 'common', kind: 'share', shares: '50000', vestedShares: '50000' }], tenders: [{ securityId: 'cs-1', shares: '50000' }] },
            { holderId: 'emp-2', positions: [{ securityId: 'op-1', classId: 'common', kind: 'option', shares: '30000', vestedShares: '20000', exercisePrice: '1', optionType: 'NSO' }], tenders: [{ securityId: 'op-1', shares: '30000' }] },
            { holderId: 'emp-3', positions: [{ securityId: 'cs-3', classId: 'common', kind: 'share', shares: '100000' }], tenders: [{ securityId: 'cs-3', shares: '80000' }] },
          ],
        }],
        expected: {
          requestedShares: '85000', acceptedShares: '68000', prorationFactor: '0.800000000000000000',
          totals: { grossProceeds: '680000', exerciseCost: '8000', netProceeds: '672000', companyCash: '400000', thirdPartyCash: '280000' },
        },
      },
    ],
  },
  {
    id: 'unitEconomics',
    ns: unitEconomics,
    fn: 'burnMultiple',
    cases: [
      {
        name: 'sacks-two-x',
        description: 'The post\'s first example: $2,000,000 of net burn for $1,000,000 of net new ARR is a 2x burn multiple.',
        source:
          'David Sacks, "The Burn Multiple" (Craft Ventures, 2020-04-23, ' +
          'https://sacks.substack.com/p/the-burn-multiple-51a7e43cb200)',
        inputs: [{ netBurn: 2_000_000, netNewArr: 1_000_000 }],
        expected: { multiple: 2, computable: true },
      },
      {
        name: 'sacks-five-x',
        description: 'The post\'s second example: $5,000,000 of net burn for the same $1,000,000 of net new ARR is 5x.',
        source:
          'David Sacks, "The Burn Multiple" (Craft Ventures, 2020-04-23, ' +
          'https://sacks.substack.com/p/the-burn-multiple-51a7e43cb200)',
        inputs: [{ netBurn: 5_000_000, netNewArr: 1_000_000 }],
        expected: { multiple: 5, computable: true },
      },
    ],
  },
  {
    id: 'vesting',
    ns: vesting,
    fn: 'vestedAsOf',
    cases: [
      {
        name: 'standard-48-12-before-cliff',
        description:
          '4,800,000 shares on the standard 4-year schedule with a 1-year cliff, commencing 2026-01-15: nothing vests ' +
          'the day before the cliff (2027-01-14).',
        source:
          'Cooley GO, "Founder\'s Stock, Vesting and Founder Departures" ' +
          '(https://www.cooleygo.com/founder-basics-founders-stock/, verified 2026-10-01): the standard 4-year / ' +
          '1-year-cliff monthly convention; share arithmetic hand-derived in lib/openstartup/__tests__/vesting.test.ts',
        inputs: [
          { shares: 4_800_000, commencement: '2026-01-15', schedule: { kind: 'periodic', totalMonths: 48, cliffMonths: 12, periodMonths: 1 } },
          '2027-01-14',
        ],
        expected: { vestedShares: 0, unvestedShares: 4_800_000 },
      },
      {
        name: 'standard-48-12-at-cliff',
        description: 'Exactly 25% (12/48 of 4,800,000 = 1,200,000 shares) vests on the first anniversary, 2027-01-15.',
        source:
          'Cooley GO, "Founder\'s Stock, Vesting and Founder Departures" ' +
          '(https://www.cooleygo.com/founder-basics-founders-stock/, verified 2026-10-01); hand-derived in ' +
          'lib/openstartup/__tests__/vesting.test.ts',
        inputs: [
          { shares: 4_800_000, commencement: '2026-01-15', schedule: { kind: 'periodic', totalMonths: 48, cliffMonths: 12, periodMonths: 1 } },
          '2027-01-15',
        ],
        expected: { vestedShares: 1_200_000, unvestedShares: 3_600_000, nextVestingDate: '2027-02-15' },
      },
      {
        name: 'standard-48-12-month-13',
        description: 'One month past the cliff (2027-02-15), 13/48 of the grant has vested: 1,300,000 shares.',
        source:
          'Cooley GO, "Founder\'s Stock, Vesting and Founder Departures" ' +
          '(https://www.cooleygo.com/founder-basics-founders-stock/, verified 2026-10-01); hand-derived in ' +
          'lib/openstartup/__tests__/vesting.test.ts',
        inputs: [
          { shares: 4_800_000, commencement: '2026-01-15', schedule: { kind: 'periodic', totalMonths: 48, cliffMonths: 12, periodMonths: 1 } },
          '2027-02-15',
        ],
        expected: { vestedShares: 1_300_000, unvestedShares: 3_500_000 },
      },
      {
        name: 'standard-48-12-fully-vested',
        description: 'On the fourth anniversary (2030-01-15) the grant is fully vested at 4,800,000 shares.',
        source:
          'Cooley GO, "Founder\'s Stock, Vesting and Founder Departures" ' +
          '(https://www.cooleygo.com/founder-basics-founders-stock/, verified 2026-10-01); hand-derived in ' +
          'lib/openstartup/__tests__/vesting.test.ts',
        inputs: [
          { shares: 4_800_000, commencement: '2026-01-15', schedule: { kind: 'periodic', totalMonths: 48, cliffMonths: 12, periodMonths: 1 } },
          '2030-01-15',
        ],
        expected: { vestedShares: 4_800_000, unvestedShares: 0 },
      },
    ],
  },
  {
    id: 'valuation409a',
    ns: valuation409a,
    fn: 'estimate409aPrototype',
    cases: [
      {
        name: 'cpa-journal-2020-forward-opm',
        description:
          'Forward OPM on the CPA Journal Cotopaxi Tech structure at $40,000,000 total equity, 3.0 years, 80% volatility, ' +
          '2.0% risk-free: the Exhibit 4 call values at the seven breakpoints and the Exhibit 6 class totals ' +
          '(Series B $10,873,779, Series A $16,908,325, common $1,923,585, options $759,759, Warrants I $4,907,048, ' +
          'Warrants II $1,085,754, Series A dividend $3,541,751). The result is a prototype estimate, not a valuation.',
        source:
          'Frank Kiepura, "Valuing Securities Using the Option Pricing Method", The CPA Journal, September 2020, Exhibits 1-6 ' +
          '(https://www.cpajournal.com/2020/09/09/valuing-securities-using-the-option-pricing-method/)',
        tolerance: 0.5,
        inputs: [
          {
            structure: {
              common: [{ name: 'Common', shares: 2_000_000 }],
              options: [
                { name: 'Options', shares: 1_000_000, exercisePrice: 0.75 },
                { name: 'Warrants I', kind: 'warrant', shares: 10_000_000, exercisePrice: 2, class: 'Warrants I' },
                { name: 'Warrants II', kind: 'warrant', shares: 3_000_000, exercisePrice: 3, class: 'Warrants II' },
              ],
              series: [
                { name: 'Series B', shares: 5_000_000, originalIssuePrice: 1.5, seniority: 1, participation: 'participating' },
                { name: 'Series A', shares: 15_000_000, originalIssuePrice: 1.3, seniority: 2, dividends: { annualRatePct: 10, cumulative: true, accruedAmount: 6_000_000, survivesConversion: true } },
              ],
            },
            method: { method: 'opm-forward', equityValue: 40_000_000, option: { volatility: 0.8, termYears: 3, riskFreeRate: 0.02 } },
            dlom: { method: 'none' },
          },
        ],
        expected: {
          prototype: true,
          notAValuation: true,
          notAStrikePrice: true,
          needsReview: true,
          opmEquityValue: 40_000_000,
          opm: {
            tranches: [
              { callAtFrom: 40_000_000 },
              { callAtFrom: 33_935_184 },
              { callAtFrom: 30_393_433 },
              { callAtFrom: 22_895_835 },
              { callAtFrom: 21_481_600 },
              { callAtFrom: 20_422_584 },
              { callAtFrom: 17_279_014 },
              { callAtFrom: 13_029_043 },
            ],
          },
          classes: [
            { class: 'Common', value: 1_923_585 },
            { class: 'Options', value: 759_759 },
            { class: 'Warrants I', value: 4_907_048 },
            { class: 'Warrants II', value: 1_085_754 },
            { class: 'Series B', value: 10_873_779 },
            { class: 'Series A', value: 16_908_325 },
            { class: 'Series A dividends', value: 3_541_751 },
          ],
        },
      },
    ],
  },
  {
    id: 'waterfall',
    ns: waterfall,
    fn: 'liquidityWaterfall',
    cases: [
      {
        name: 'yc-appendix-ii-q3-10m-both-convert',
        description:
          'Appendix II Example 1 Q3, the $10,000,000 acquisition: both safes convert (561,764 and 1,123,529 shares on ' +
          'the 9,550,000 / 85% Liquidity Capitalization, at liquidity prices $0.3560 and $0.7120), the per-share ' +
          'consideration is $0.8901 over 11,235,293 shares, and the module allocates the actual price exactly in ' +
          'cents: $8,232,985.11 / $267,015.74 / $499,999.42 / $999,999.73.',
        source: `${YC_GUIDE}, Appendix II Example 1 Q3`,
        inputs: [
          {
            holders: [
              { name: 'Founders', shares: 9_250_000, group: 'common' },
              { name: 'Options outstanding', shares: 300_000, group: 'options' },
            ],
            safes: [
              { name: 'Investor A', amount: 200_000, postMoneyCap: 4_000_000 },
              { name: 'Investor B', amount: 800_000, postMoneyCap: 8_000_000 },
            ],
            unissuedPoolShares: 450_000,
          },
          10_000_000,
        ],
        expected: {
          residualShares: 11_235_293,
          perShare: 0.8901,
          safeConversions: [
            { name: 'Investor A', shares: 561_764, liquidityPrice: 0.356, allConvertPerShare: 0.8901, decision: 'convert' },
            { name: 'Investor B', shares: 1_123_529, liquidityPrice: 0.712, allConvertPerShare: 0.8901, decision: 'convert' },
          ],
          rows: [
            { name: 'Founders', total: 8_232_985.11 },
            { name: 'Options outstanding', total: 267_015.74 },
            { name: 'Investor A', total: 499_999.42 },
            { name: 'Investor B', total: 999_999.73 },
          ],
          unissuedPoolSharesExcluded: 450_000,
        },
      },
      {
        name: 'yc-appendix-ii-q4-3m-both-cash-out',
        description:
          'Appendix II Example 1 Q4, the $3,000,000 acquisition: at $0.2670 per all-convert share both safes\' ' +
          'as-converted values ($149,990.99 and $299,982.24) fall below their Purchase Amounts, so both cash out at ' +
          '$200,000 and $800,000 and the remaining $2,000,000 goes pro rata to the 9,550,000 outstanding shares.',
        source: `${YC_GUIDE}, Appendix II Example 1 Q4`,
        inputs: [
          {
            holders: [
              { name: 'Founders', shares: 9_250_000, group: 'common' },
              { name: 'Options outstanding', shares: 300_000, group: 'options' },
            ],
            safes: [
              { name: 'Investor A', amount: 200_000, postMoneyCap: 4_000_000 },
              { name: 'Investor B', amount: 800_000, postMoneyCap: 8_000_000 },
            ],
            unissuedPoolShares: 450_000,
          },
          3_000_000,
        ],
        expected: {
          safeConversions: [
            { name: 'Investor A', allConvertPerShare: 0.267, decision: 'cash-out' },
            { name: 'Investor B', allConvertPerShare: 0.267, decision: 'cash-out' },
          ],
          rows: [
            { name: 'Founders', total: 1_937_172.77 },
            { name: 'Options outstanding', total: 62_827.23 },
            { name: 'Investor A', total: 200_000 },
            { name: 'Investor B', total: 800_000 },
          ],
        },
      },
      {
        name: 'participating-preferred-30m',
        description:
          'Participating preferred on a $30,000,000 sale: 2,500,000 Series A shares (25%) for $5,000,000 at 1x take ' +
          'the $5,000,000 preference plus 25% of the remaining $25,000,000, totaling $11,250,000; common takes ' +
          '$18,750,000.',
        source:
          'Cooley GO glossary, "Preferred Stock" (https://www.cooleygo.com/glossary/preferred-stock/, verified ' +
          '2026-10-01) and Brad Feld, "Term Sheet: Liquidation Preference" (2005-01-04, ' +
          'https://feld.com/archives/2005/01/term-sheet-liquidation-preference/); arithmetic hand-derived in ' +
          'lib/openstartup/__tests__/waterfall.test.ts',
        inputs: [
          {
            holders: [{ name: 'Common', shares: 7_500_000, group: 'common' }],
            preferred: { name: 'Series A', shares: 2_500_000, invested: 5_000_000, participating: true },
          },
          30_000_000,
        ],
        expected: {
          rows: [
            { name: 'Common', total: 18_750_000 },
            { name: 'Series A', decision: 'participate', preferencePayout: 5_000_000, residualPayout: 6_250_000, total: 11_250_000 },
          ],
        },
      },
    ],
  },
]

/** Run one case through its module's registered entrypoint; null on success, else the mismatch. */
export function runConformanceCase(def: ConformanceModuleDef, c: ConformanceCase): string | null {
  const fn = def.ns[def.fn]
  if (typeof fn !== 'function') return `module ${def.id}: entrypoint ${def.fn} is not an exported function`
  const result = (fn as (...args: unknown[]) => unknown)(...(structuredClone(c.inputs) as unknown[]))
  return firstMismatch(c.expected, result, c.tolerance ?? 0)
}

/**
 * The committed JSON for one module's vector file. Every case is executed first; a case
 * the repo's own implementation fails throws instead of being written. Deterministic: the
 * cases are literals, the entrypoints are pure functions of them, and the sha256 is a pure
 * function of the committed module source.
 */
export function conformanceVectorJson(def: ConformanceModuleDef): string {
  const names = new Set<string>()
  for (const c of def.cases) {
    if (names.has(c.name)) throw new Error(`module ${def.id}: duplicate case name ${c.name}`)
    names.add(c.name)
    const mismatch = runConformanceCase(def, c)
    if (mismatch !== null) throw new Error(`${def.id}/${c.name}: ${mismatch}`)
  }
  const file = `lib/openstartup/${def.id}.ts`
  const sha256 = crypto.createHash('sha256').update(fs.readFileSync(path.join(ROOT, file))).digest('hex')
  const doc = {
    module: def.id,
    entrypoint: def.fn,
    implementation: { file, sha256 },
    readme: 'open-modules/conformance/README.md',
    cases: def.cases.map((c) => ({
      name: c.name,
      description: c.description,
      source: c.source,
      ...(c.tolerance === undefined ? {} : { tolerance: c.tolerance }),
      inputs: c.inputs,
      expected: c.expected,
    })),
  }
  return `${JSON.stringify(doc, null, 2)}\n`
}

function main(): void {
  fs.mkdirSync(CONFORMANCE_DIR, { recursive: true })
  const expectedFiles = new Set(CONFORMANCE_MODULES.map((def) => `${def.id}.json`))
  for (const stale of fs.readdirSync(CONFORMANCE_DIR)) {
    if (stale.endsWith('.json') && !expectedFiles.has(stale)) fs.unlinkSync(path.join(CONFORMANCE_DIR, stale))
  }
  let caseCount = 0
  for (const def of CONFORMANCE_MODULES) {
    fs.writeFileSync(path.join(CONFORMANCE_DIR, `${def.id}.json`), conformanceVectorJson(def))
    caseCount += def.cases.length
  }
  console.log(
    `wrote ${CONFORMANCE_MODULES.length} vector files (${caseCount} cases) to ${path.relative(ROOT, CONFORMANCE_DIR)}`,
  )
}

if (require.main === module) main()
