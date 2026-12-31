import { describe, expect, it } from 'vitest'
import {
  allocateCapitalCall,
  fundWaterfall,
  gpClawback,
  managementFeeSchedule,
  type FundTerms,
  type FundWaterfallInput,
  type FundWaterfallReport,
} from '../fundEconomics'

// Deterministic pseudo-random generator (mulberry32) so the property runs are replayable.
function rng(seed: number) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const cents = (x: number) => Math.round(x * 100)
const total = (values: number[]) => values.reduce((n, v) => n + cents(v), 0)
const M = 1_000_000

const clawbackOf = (r: FundWaterfallReport, terms: FundTerms, carryTaxes?: number) =>
  gpClawback({
    contributed: r.totals.contributed,
    distributed: r.totals.limitedPartners,
    preferredReturnAccrued: r.totals.preferredReturnAccrued,
    carryReceived: r.totals.carry,
    carryTaxes,
    carryPct: terms.carryPct,
    catchUpPct: terms.catchUpPct,
  })

describe('EisnerAmper: a $3,000 distribution with a 10% GP commitment', () => {
  // GP $100 and LP $900 contributed January 1, $3,000 distributed December 31, 8%, 100%
  // catch-up, 80/20. The article charges a full year of preferred return; December 31 is a day
  // short of one, so the replay distributes on the anniversary.
  const report = fundWaterfall({
    terms: { preferredReturnPct: 8, catchUpPct: 100, carryPct: 20 },
    partners: [{ id: 'gp', commitment: 100, affiliated: true }, { id: 'lp', commitment: 900 }],
    contributions: [{ date: '2025-01-01', amount: 1000 }],
    distributions: [{ date: '2026-01-01', amount: 3000 }],
  })

  it('pays the GP its pro rata share first, then each tier', () => {
    expect(report.distributions[0]).toMatchObject({
      affiliated: 300,
      returnOfCapital: 900,
      preferredReturn: 72,
      catchUp: { limitedPartners: 0, carry: 18 },
      split: { limitedPartners: 1368, carry: 342 },
      limitedPartners: 2340,
      carry: 360,
    })
  })

  it('gives the GP $660 and the LP $2,340 in all', () => {
    expect(report.partners.map((p) => p.distributed)).toEqual([300, 2340])
    expect(report.partners[0]!.distributed + report.totals.carry).toBe(660)
  })
})

describe('FundCount: $100 million for five years at 8% compounded annually', () => {
  const run = (distributed: number, catchUpPct = 100) =>
    fundWaterfall({
      terms: { preferredReturnPct: 8, catchUpPct, carryPct: 20 },
      partners: [{ id: 'lps', commitment: 100 * M }],
      contributions: [{ date: '2025-01-01', amount: 100 * M }],
      distributions: [{ date: '2030-01-01', amount: distributed * M }],
    })

  // The catch-up guide's table, in $ million: no catch-up, 50%, 80%, 100%.
  const published: [number, number[]][] = [
    [150, [0.6, 1.5, 2.5, 3.1]],
    [160, [2.6, 6.5, 10.5, 12.0]],
    [170, [4.6, 11.5, 14.0, 14.0]],
    [180, [6.6, 16.0, 16.0, 16.0]],
    [200, [10.6, 20.0, 20.0, 20.0]],
  ]
  it.each(published)('at $%i million pays the published carry under each catch-up', (distributed, carries) => {
    const model = [0, 50, 80, 100].map((c) => (run(distributed, c).totals.carry / M).toFixed(1))
    expect(model).toEqual(carries.map((c) => c.toFixed(1)))
  })

  it('splits $160 million across the tiers as published: 100, 46.9, 11.7, 1.1 and 0.3', () => {
    const row = run(160).distributions[0]!
    expect(row.returnOfCapital).toBe(100 * M)
    expect(row.preferredReturn).toBe(46_932_807.68) // 100,000,000 × (1.08^5 − 1)
    expect(row.catchUp).toEqual({ limitedPartners: 0, carry: 11_733_201.92 })
    expect(row.split).toEqual({ limitedPartners: 1_067_192.32, carry: 266_798.08 })
  })

  it('returns only capital and preferred return below the hurdle', () => {
    const report = run(140)
    expect(report.totals).toMatchObject({ limitedPartners: 140 * M, carry: 0, profit: 40 * M, carryPctOfProfit: 0 })
    expect(report.unpaidPreferredReturn).toBe(6_932_807.68)
  })

  it.each([[100, 158.67], [80, 162.58], [50, 178.22]])('ends a %i% catch-up at the published total', (c, at) => {
    // At the published total (rounded to $10,000) the split tier is still within rounding of empty.
    const below = run(at - 0.01, c).distributions[0]!
    const above = run(at + 0.01, c).distributions[0]!
    expect(below.split.carry).toBe(0)
    expect(above.split.carry).toBeGreaterThan(0)
    expect(above.carry / above.limitedPartners).toBeGreaterThan(below.carry / below.limitedPartners)
  })
})

describe('AngelList: two distributions with no preferred return', () => {
  // $5 million from 25 LPs at $200,000, 20% carry: $2.5 million, then $3 million.
  const report = fundWaterfall({
    terms: { preferredReturnPct: 0, catchUpPct: 0, carryPct: 20 },
    partners: Array.from({ length: 25 }, (_, i) => ({ id: `lp-${i + 1}`, commitment: 200_000 })),
    contributions: [{ date: '2020-01-01', amount: 5 * M }],
    distributions: [{ date: '2024-06-30', amount: 2.5 * M }, { date: '2026-06-30', amount: 3 * M }],
  })

  it('returns $100,000 to each LP, then $116,000, with $4,000 per LP to the GP', () => {
    expect(report.distributions.map((d) => [d.limitedPartners / 25, d.carry / 25])).toEqual([[100_000, 0], [116_000, 4_000]])
    expect(report.partners.every((p) => p.distributed === 216_000)).toBe(true)
  })
})

describe("O'Connell: two exits at 8% simple", () => {
  const terms: FundTerms = { preferredReturnPct: 8, compounding: 'simple', catchUpPct: 100, carryPct: 20 }
  const report = fundWaterfall({
    terms,
    partners: [{ id: 'lp', commitment: 10 * M }],
    contributions: [{ date: '2026-01-01', amount: 10 * M }],
    distributions: [{ date: '2027-01-01', amount: 8 * M }, { date: '2028-01-01', amount: 4 * M }],
  })

  it('leaves $2,000,000 of capital and $800,000 of preferred return after the first exit', () => {
    expect(report.distributions[0]).toMatchObject({ limitedPartners: 8 * M, carry: 0, unreturnedCapital: 2 * M, unpaidPreferredReturn: 800_000 })
  })

  it('pays $960,000, $240,000 and 640,000/160,000 from the second', () => {
    expect(report.distributions[1]).toMatchObject({
      returnOfCapital: 2 * M,
      preferredReturn: 960_000,
      catchUp: { limitedPartners: 0, carry: 240_000 },
      split: { limitedPartners: 640_000, carry: 160_000 },
      limitedPartners: 3.6 * M,
      carry: 400_000,
    })
    expect(clawbackOf(report, terms).clawback).toBe(0)
  })

  it('claws back $200,000 of the $600,000 carry the deal-by-deal route pays', () => {
    // Deal A alone pays $600,000 of carry and $7.4 million to the LP; Deal B pays the LP $4 million.
    const input = {
      contributed: 10 * M, distributed: 11.4 * M, preferredReturnAccrued: 960_000,
      carryReceived: 600_000, carryPct: 20, catchUpPct: 100,
    }
    expect(gpClawback(input)).toMatchObject({ carryEntitlement: 400_000, excessCarry: 200_000, limitedPartnerShortfall: 0, clawback: 200_000 })
    expect(gpClawback({ ...input, carryTaxes: 450_000 })).toMatchObject({ afterTaxCarry: 150_000, clawback: 150_000 })
  })
})

describe('fundWaterfall over time', () => {
  it('charges the preferred return on each contribution from its own date', () => {
    // 100 for two years and 50 for one, at 10%: 100 × 0.21 + 50 × 0.10 = 26.
    const report = fundWaterfall({
      terms: { preferredReturnPct: 10, catchUpPct: 100, carryPct: 20 },
      partners: [{ id: 'lp', commitment: 200 }],
      contributions: [{ date: '2026-03-01', amount: 50 }, { date: '2025-03-01', amount: 100 }],
      distributions: [],
      asOf: '2027-03-01',
    })
    expect(report).toMatchObject({ unreturnedCapital: 150, unpaidPreferredReturn: 26 })
    expect(report.totals.preferredReturnAccrued).toBe(26)
  })

  it('counts a same-day contribution before the distribution', () => {
    const report = fundWaterfall({
      terms: { preferredReturnPct: 8, catchUpPct: 100, carryPct: 20 },
      partners: [{ id: 'lp', commitment: 200 }],
      contributions: [{ date: '2025-01-01', amount: 100 }],
      distributions: [{ date: '2025-01-01', amount: 100 }],
    })
    expect(report.distributions[0]).toMatchObject({ returnOfCapital: 100, carry: 0, unreturnedCapital: 0 })
  })

  it.each([
    { tier: 'carry split', preferredReturnPct: 0, catchUpPct: 0, returned: 100, expectedCarry: 0.6 },
    { tier: 'partial catch-up', preferredReturnPct: 8, catchUpPct: 50, returned: 108, expectedCarry: 1.5 },
  ])('pays the same $tier when a profit distribution is split into rows', ({ preferredReturnPct, catchUpPct, returned, expectedCarry }) => {
    const terms: FundTerms = { preferredReturnPct, catchUpPct, carryPct: 20 }
    const input: FundWaterfallInput = {
      terms,
      partners: [{ id: 'lp', commitment: 100 }],
      contributions: [{ date: '2025-01-01', amount: 100 }],
      distributions: [{ date: '2026-01-01', amount: returned }],
    }
    const profit = { date: '2026-01-01', amount: 3 }
    const single = fundWaterfall({ ...input, distributions: [...input.distributions, profit] })
    const split = fundWaterfall({
      ...input,
      distributions: [...input.distributions, ...Array.from({ length: 100 }, () => ({ ...profit, amount: 0.03 }))],
    })
    expect(single.totals.carry).toBe(expectedCarry)
    expect(split.totals).toEqual(single.totals)
    expect(clawbackOf(split, terms).clawback).toBe(0)
  })

  it('reopens the first two tiers for a call made after carry was paid, and the clawback recovers the overpayment', () => {
    const terms: FundTerms = { preferredReturnPct: 0, catchUpPct: 0, carryPct: 20 }
    const input: FundWaterfallInput = {
      terms,
      partners: [{ id: 'lp', commitment: 200 }],
      contributions: [{ date: '2025-01-01', amount: 100 }, { date: '2026-06-01', amount: 100 }],
      distributions: [{ date: '2026-01-01', amount: 200 }, { date: '2027-01-01', amount: 40 }],
    }
    const report = fundWaterfall(input)
    // 200 − 100 = 100 of profit paid 20 of carry; the second 100 came back as 40.
    expect(report.distributions.map((d) => d.carry)).toEqual([20, 0])
    expect(report.unreturnedCapital).toBe(60)
    // Cumulative profit is 240 − 200 = 40, so the GP should hold 8.
    expect(clawbackOf(report, terms)).toMatchObject({ carryEntitlement: 8, excessCarry: 12, limitedPartnerShortfall: 0, clawback: 12 })
    expect(clawbackOf(report, terms, 15).clawback).toBe(5)
  })

  it('claws back the preferred return shortfall when it exceeds the excess carry', () => {
    // LPs put in 200, are owed 30 of preferred return and hold 215; the GP holds 25.
    // Profit 40, entitlement min(20% × 40, 40 − 30) = 8, excess 17, shortfall 15.
    const base = { contributed: 200, preferredReturnAccrued: 30, carryPct: 20, catchUpPct: 100 }
    expect(gpClawback({ ...base, distributed: 215, carryReceived: 25 })).toMatchObject({ excessCarry: 17, limitedPartnerShortfall: 15, clawback: 17 })
    // At 195 the shortfall (35) is larger, and the carry received caps the repayment.
    expect(gpClawback({ ...base, distributed: 195, carryReceived: 25 })).toMatchObject({ excessCarry: 25, limitedPartnerShortfall: 35, clawback: 25 })
  })

  it('uses the hard hurdle entitlement when there is no catch-up', () => {
    const report = gpClawback({ contributed: 100, distributed: 170, preferredReturnAccrued: 50, carryReceived: 30, carryPct: 20, catchUpPct: 0 })
    expect(report).toMatchObject({ carryEntitlement: 10, excessCarry: 20, clawback: 20 })
  })
})

describe('fundWaterfall properties', () => {
  const iso = (days: number) => new Date(Date.UTC(2024, 1, 29) + days * 86_400_000).toISOString().slice(0, 10)
  const random = rng(20261230)
  const pick = <T,>(xs: readonly T[]) => xs[Math.floor(random() * xs.length)]!
  const flows = (n: number, from: number, to: number) =>
    Array.from({ length: n }, () => ({
      date: iso(from + Math.floor(random() * (to - from))),
      amount: Math.round(random() * 5e8) / 100,
    }))
  const cases = Array.from({ length: 400 }, (_, i) => {
    const carryPct = pick([0, 15, 20, 25])
    const lateCalls = i % 2 === 1
    const input: FundWaterfallInput = {
      terms: {
        preferredReturnPct: pick([0, 6, 8, 12.5]),
        compounding: pick(['annual', 'simple'] as const),
        catchUpPct: pick([0, 50, 80, 100]),
        carryPct,
      },
      partners: [
        { id: 'gp', commitment: Math.round(random() * 1e6), affiliated: true },
        ...Array.from({ length: 1 + Math.floor(random() * 5) }, (_, k) => ({ id: `lp-${k}`, commitment: 1 + Math.round(random() * 1e7) })),
      ],
      contributions: [{ date: iso(0), amount: 1 + Math.round(random() * 1e6) }, ...flows(3, 0, lateCalls ? 3000 : 900)],
      distributions: flows(1 + Math.floor(random() * 6), 900, 3650),
    }
    return { lateCalls, input, report: fundWaterfall(input) }
  })

  it('pays out exactly each distribution, to the cent, and never a negative amount', () => {
    for (const { input, report } of cases) {
      for (const d of report.distributions) {
        const lp = [d.returnOfCapital, d.preferredReturn, d.catchUp.limitedPartners, d.split.limitedPartners]
        const gp = [d.catchUp.carry, d.split.carry]
        expect(total(lp)).toBe(cents(d.limitedPartners))
        expect(total(gp)).toBe(cents(d.carry))
        expect(total([d.affiliated, d.limitedPartners, d.carry])).toBe(cents(d.amount))
        expect(Math.min(...lp, ...gp, d.affiliated, d.unreturnedCapital, d.unpaidPreferredReturn)).toBeGreaterThanOrEqual(0)
        // No carry while the limited partners are owed capital or preferred return.
        if (d.carry > 0) expect([d.unreturnedCapital, d.unpaidPreferredReturn]).toEqual([0, 0])
      }
      expect(total(report.partners.map((p) => p.distributed)) + cents(report.totals.carry)).toBe(total(input.distributions.map((d) => d.amount)))
      expect(total(report.partners.map((p) => p.contributed))).toBe(total(input.contributions.map((c) => c.amount)))
    }
  })

  it('pays the entitlement the clawback measures against when no capital is called after a distribution', () => {
    let withCarry = 0
    for (const { input, report } of cases.filter((c) => !c.lateCalls)) {
      const { terms } = input
      const claw = clawbackOf(report, terms)
      // Each distribution rounds its catch-up and split once.
      const tolerance = 0.02 * report.distributions.length + 0.01
      expect(Math.abs(claw.carryEntitlement - report.totals.carry)).toBeLessThanOrEqual(tolerance)
      if (report.totals.carry > 0) withCarry++
    }
    expect(withCarry).toBeGreaterThan(50)
  })

  it('never claws back more than the after-tax carry', () => {
    let owed = 0
    for (const { input, report } of cases) {
      const claw = clawbackOf(report, input.terms, report.totals.carry / 4)
      expect(claw.clawback).toBeGreaterThanOrEqual(0)
      expect(claw.clawback).toBeLessThanOrEqual(claw.afterTaxCarry)
      if (claw.clawback > 0) owed++
    }
    expect(owed).toBeGreaterThan(10)
  })

  it('discounts the limited partners\' capital and preferred return to zero at the preferred rate', () => {
    // An independent check of tiers 1 and 2: paying exactly what is owed at the end is an
    // internal rate of return equal to the compounded preferred return.
    const terms: FundTerms = { preferredReturnPct: 8, catchUpPct: 100, carryPct: 20 }
    let checked = 0
    for (let i = 0; i < 50; i++) {
      const contributions = [0, 1, 2, 3].map((y) => ({ date: `${2021 + y}-01-01`, amount: 1000 + Math.round(random() * 1e6) }))
      const early = { date: '2025-01-01', amount: Math.round(random() * 1e6) / 2 }
      const partners = [{ id: 'lp', commitment: 1 }]
      const open = fundWaterfall({ terms, partners, contributions, distributions: [early], asOf: '2028-01-01' })
      const owed = open.unreturnedCapital + open.unpaidPreferredReturn
      const last = { date: '2028-01-01', amount: owed }
      const closed = fundWaterfall({ terms, partners, contributions, distributions: [early, last] })
      if (closed.distributions[0]!.carry > 0) continue
      expect(closed.totals.carry).toBe(0)
      expect(closed.unreturnedCapital + closed.unpaidPreferredReturn).toBeLessThanOrEqual(0.01)
      const value = (year: number, amount: number) => amount / Math.pow(1.08, year)
      const npv =
        value(4, early.amount) + value(7, owed) - contributions.reduce((n, c, y) => n + value(y, c.amount), 0)
      expect(Math.abs(npv)).toBeLessThanOrEqual(0.02)
      checked++
    }
    expect(checked).toBeGreaterThan(40)
  })

  it('never pays either side less from a larger distribution', () => {
    for (const { input, report } of cases.slice(0, 200)) {
      const [first, ...rest] = [...input.distributions].sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0))
      const more = fundWaterfall({ ...input, distributions: [...rest, { ...first!, amount: first!.amount + 1000 }] })
      expect(more.totals.carry).toBeGreaterThanOrEqual(report.totals.carry - 0.02)
      expect(more.totals.limitedPartners).toBeGreaterThanOrEqual(report.totals.limitedPartners - 0.02)
    }
  })
})

describe('managementFeeSchedule', () => {
  const base = { commitmentPeriodRatePct: 2, postCommitmentRatePct: 2, postCommitmentBase: 'commitments' as const }

  it('replays AngelList: 2% of $5 million is $100,000 a year, and of $15 million $3 million over ten', () => {
    const one = managementFeeSchedule({ ...base, commitments: 5 * M, installmentsPerYear: 1, installments: [{ period: 'commitment' }] })
    expect(one.totalNet).toBe(100_000)
    const ten = managementFeeSchedule({
      ...base, commitments: 15 * M, installmentsPerYear: 1,
      installments: Array.from({ length: 10 }, (_, i) => ({ period: i < 5 ? ('commitment' as const) : ('post_commitment' as const) })),
    })
    expect(ten.installments.every((i) => i.netFee === 300_000)).toBe(true)
    expect(ten.totalNet).toBe(3 * M)
  })

  it('replays the ILPA sample letter: $3,000,000 less 50% of $1,000,000 of monitoring fees', () => {
    // The letter states the gross quarterly fee; $600 million at 2% is one fund that produces it.
    const report = managementFeeSchedule({ ...base, commitments: 600 * M, offsetPct: 50, installments: [{ period: 'commitment', feeIncome: M }] })
    expect(report.installments[0]).toEqual({ base: 600 * M, grossFee: 3 * M, offset: 500_000, netFee: 2.5 * M, offsetCarriedForward: 0 })
  })

  it('steps down to net invested capital and carries an unused offset forward', () => {
    const report = managementFeeSchedule({
      commitments: 100 * M, commitmentPeriodRatePct: 2, postCommitmentRatePct: 1.5, postCommitmentBase: 'net_invested_capital',
      installments: [
        { period: 'commitment', feeIncome: 700_000 },
        { period: 'post_commitment', netInvestedCapital: 60 * M },
        { period: 'post_commitment', netInvestedCapital: 40 * M, feeIncome: 200_000 },
      ],
    })
    // 100m × 2% ÷ 4 = 500,000; 60m × 1.5% ÷ 4 = 225,000; 40m × 1.5% ÷ 4 = 150,000.
    expect(report.installments.map((i) => [i.grossFee, i.offset, i.netFee, i.offsetCarriedForward])).toEqual([
      [500_000, 500_000, 0, 200_000],
      [225_000, 200_000, 25_000, 0],
      [150_000, 150_000, 0, 50_000],
    ])
    expect(report).toMatchObject({ totalGross: 875_000, totalOffset: 850_000, totalNet: 25_000, unusedOffset: 50_000 })
  })
})

describe('allocateCapitalCall', () => {
  it("replays AngelList's $100,000 commitment to a $100 million fund: 30%, then 20%", () => {
    const partners = (contributed: number) => [
      { id: 'you', commitment: 100_000, contributed },
      { id: 'others', commitment: 99_900_000, contributed: contributed * 999 },
    ]
    const first = allocateCapitalCall({ amount: 30 * M, partners: partners(0) })
    expect(first.partners[0]).toMatchObject({ call: 30_000, remainingCommitment: 70_000 })
    const second = allocateCapitalCall({ amount: 20 * M, partners: partners(30_000) })
    expect(second.partners[0]).toMatchObject({ call: 20_000, remainingCommitment: 50_000 })
    expect(second.remainingCommitments).toBe(50 * M)
  })

  it('reallocates an excused share by remaining commitment, up to the limit', () => {
    // 400 called from 1,000 each: 100 a partner, d excused. After it, a, b and c have 900, 600 and
    // 300 left, so the excused 100 splits 50, 33.33 and 16.67.
    const partners = [
      { id: 'a', commitment: 1000 },
      { id: 'b', commitment: 1000, contributed: 300 },
      { id: 'c', commitment: 1000, contributed: 600 },
      { id: 'd', commitment: 1000, excused: true },
    ]
    const report = allocateCapitalCall({ amount: 400, partners })
    expect(report.partners.map((p) => [p.originalCall, p.additionalCall])).toEqual([[100, 50], [100, 33.33], [100, 16.67], [0, 0]])
    expect(report).toMatchObject({ totalCalled: 400, shortfall: 0 })
    // At 20% no partner can be asked for more than 20 on top, so 40 stays unfunded.
    const capped = allocateCapitalCall({ amount: 400, partners, additionalLimitPct: 20 })
    expect(capped.partners.map((p) => p.additionalCall)).toEqual([20, 20, 20, 0])
    expect(capped.shortfall).toBe(40)
  })

  it('includes the GP commitment in the original call and reallocates the excused share only to LPs', () => {
    const report = allocateCapitalCall({
      amount: 300,
      partners: [
        { id: 'gp', commitment: 1000, affiliated: true },
        { id: 'lp', commitment: 1000 },
        { id: 'excused', commitment: 1000, excused: true },
      ],
    })
    expect(report.partners.map((p) => [p.originalCall, p.additionalCall])).toEqual([[100, 0], [100, 50], [0, 0]])
    expect(report).toMatchObject({ totalCalled: 250, shortfall: 50 })
  })

  it('conserves cents and never exceeds a remaining commitment or the limit', () => {
    const random = rng(7)
    for (let i = 0; i < 500; i++) {
      const partners = Array.from({ length: 1 + Math.floor(random() * 8) }, (_, k) => {
        const commitment = 1 + Math.round(random() * 1e8) / 100
        return { id: `p${k}`, commitment, contributed: Math.floor(random() * commitment * 100) / 100, excused: random() < 0.25 }
      })
      const amount = Math.round(random() * 1e8) / 100
      const report = allocateCapitalCall({ amount, partners })
      expect(total(report.partners.map((p) => p.call))).toBe(cents(report.totalCalled))
      expect(cents(report.totalCalled) + cents(report.shortfall)).toBe(cents(amount))
      expect(report.shortfall).toBeGreaterThanOrEqual(0)
      report.partners.forEach((p, k) => {
        expect(p.remainingCommitment).toBeGreaterThanOrEqual(0)
        expect(cents(p.call) + cents(p.remainingCommitment)).toBe(cents(partners[k]!.commitment) - cents(partners[k]!.contributed))
        expect(cents(p.additionalCall)).toBeLessThanOrEqual(cents(p.originalCall) / 2)
        if (partners[k]!.excused) expect(p.call).toBe(0)
      })
    }
  })
})

describe('input checks', () => {
  const input: FundWaterfallInput = {
    terms: { preferredReturnPct: 8, catchUpPct: 100, carryPct: 20 },
    partners: [{ id: 'lp', commitment: 100 }],
    contributions: [{ date: '2025-01-01', amount: 100 }],
    distributions: [{ date: '2026-01-01', amount: 100 }],
  }
  const bad: [string, Partial<FundWaterfallInput>, RegExp][] = [
    ['a catch-up at the carry rate', { terms: { ...input.terms, catchUpPct: 20 } }, /never ends/],
    ['a distribution before any contribution', { contributions: [{ date: '2026-06-01', amount: 100 }] }, /first cash flow/],
    ['an asOf before the last cash flow', { asOf: '2025-06-01' }, /asOf/],
    ['no limited partner', { partners: [{ id: 'gp', commitment: 1, affiliated: true }] }, /limited partner/],
    ['a repeated partner', { partners: [...input.partners, ...input.partners] }, /once/],
    ['a negative amount', { distributions: [{ date: '2026-01-01', amount: -1 }] }, />= 0/],
    ['an impossible date', { distributions: [{ date: '2026-02-30', amount: 1 }] }, /date|ISO|distribution/],
  ]
  it.each(bad)('rejects %s', (_, change, message) => {
    expect(() => fundWaterfall({ ...input, ...change })).toThrow(RangeError)
    expect(() => fundWaterfall({ ...input, ...change })).toThrow(message)
  })

  it('rejects inconsistent fee, call and clawback inputs', () => {
    const fee = { commitments: 100, commitmentPeriodRatePct: 2, postCommitmentRatePct: 2, postCommitmentBase: 'net_invested_capital' as const }
    expect(() => managementFeeSchedule({ ...fee, installments: [{ period: 'post_commitment' }] })).toThrow(/netInvestedCapital/)
    expect(() => managementFeeSchedule({ ...fee, installments: [{ period: 'post_commitment', netInvestedCapital: 1 }, { period: 'commitment' }] })).toThrow(/already ended/)
    expect(() => allocateCapitalCall({ amount: 1, partners: [{ id: 'a', commitment: 1, contributed: 2 }] })).toThrow(/exceeds the commitment/)
    expect(() => gpClawback({ contributed: 1, distributed: 1, preferredReturnAccrued: 0, carryReceived: 1, carryTaxes: 2, carryPct: 20, catchUpPct: 100 })).toThrow(/carryTaxes/)
  })
})
