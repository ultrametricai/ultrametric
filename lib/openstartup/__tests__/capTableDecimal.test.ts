import { describe, expect, it } from 'vitest'
import { Decimal } from 'decimal.js'
import { convertAtAssumption, modelDecimalRound, vestedMonthlyShares, type DecimalRoundInput } from '../capTableDecimal'
import { buildCapTable } from '../capTable'
import { addMonthsClamped } from '../calendar'

const base = (): DecimalRoundInput => ({
  fullyDilutedShares: '10000000', availablePoolShares: '750000',
  safes: [], preMoney: '15000000', poolTargetPct: 10,
  investments: [{ holderId: 'investor', amount: '5000000' }],
})

describe('decimal-string financing contract', () => {
  it('replays YC Appendix II SAFE ownership while retaining higher price precision', () => {
    const input = base()
    input.safes = [
      { id: 'a', holderId: 'a', amount: '200000', cap: '4000000' },
      { id: 'b', holderId: 'b', amount: '800000', cap: '8000000' },
    ]
    const result = modelDecimalRound(input)
    expect(result.conversions.map(s => s.shares)).toEqual(['588235', '1176470'])
    expect(result.poolPct).toMatch(/^10\.00000/)
    expect(result.pricePerShare).toMatch(/^\d+\.\d{18}$/)
    const report = buildCapTable([
      { kind: 'found', founders: [{ name: 'Founder', shares: 9250000 }], poolShares: 750000 },
      { kind: 'safe', name: 'a', amount: 200000, cap: 4000000 },
      { kind: 'safe', name: 'b', amount: 800000, cap: 8000000 },
      { kind: 'priced', name: 'A', preMoney: 15000000, newMoney: 5000000, poolTargetPct: 10 },
    ])
    expect(report.error).toBeUndefined()
    // Legacy educational output remains rounded to four places.
    expect(report.snapshots.at(-1)?.round?.pps).toBe(1.1802)
    expect(Number(result.pricePerShare)).not.toBe(1.1802)
  })
  it('supports prices below four decimal places without floating-point loss', () => {
    const result = modelDecimalRound({ ...base(), preMoney: '0.10', poolTargetPct: 0,
      investments: [{ holderId: 'investor', amount: '0.025' }] })
    expect(result.pricePerShare).toBe('0.000000010000000000')
    expect(result.allocations[0].shares).toBe('2500000')
  })
  it('allocates exact whole-share boundaries despite repeating display prices', () => {
    const result = modelDecimalRound({ ...base(), fullyDilutedShares: '6000000',
      availablePoolShares: '0', preMoney: '1000000', poolTargetPct: 0,
      investments: [{ holderId: 'investor', amount: '1000000' }] })
    expect(result.allocations[0].shares).toBe('6000000')
    expect(result.allocations[0].unallocatedCash).toBe('0.000000000000000000')
    expect(result.fullyDilutedShares).toBe('12000000')
  })
  it('floors exact cap ratios without first rounding ownership fractions', () => {
    const result = modelDecimalRound({ ...base(), fullyDilutedShares: '4', availablePoolShares: '0',
      preMoney: '100', poolTargetPct: 0, safes: [{ id: 'safe', holderId: 'safe', amount: '1', cap: '3' }],
      investments: [{ holderId: 'investor', amount: '100' }] })
    expect(result.conversions[0].shares).toBe('2')
    expect(result.allocations[0].shares).toBe('6')
  })
  it('ceils exact pool top-ups without rounding the target ratio', () => {
    const result = modelDecimalRound({ ...base(), fullyDilutedShares: '2', availablePoolShares: '0',
      preMoney: '3', poolTargetPct: 50, investments: [{ holderId: 'investor', amount: '1' }] })
    expect(result.poolIncrease).toBe('4')
    expect(result.fullyDilutedShares).toBe('8')
    expect(result.poolPct).toBe('50.00000000')
  })
  it('uses the better discount or cap conversion route', () => {
    const input = base()
    input.safes = [{ id: 'a', holderId: 'a', amount: '500000', discountPct: 20 }]
    expect(modelDecimalRound(input).conversions[0].method).toBe('discount')
    input.safes[0].cap = '5000000'
    expect(modelDecimalRound(input).conversions[0].method).toBe('cap')
  })
  it('conserves capitalization and reports sub-share cash for synthetic rounds', () => {
    for (let i = 1; i <= 80; i++) {
      const input = base()
      input.preMoney = String(10000000 + i * 12345)
      input.poolTargetPct = i % 20
      input.safes = [{ id: 'a', holderId: 'a', amount: String(i * 1000), cap: '9000000' }]
      input.investments.push({ holderId: 'second', amount: String(i * 1234) })
      const result = modelDecimalRound(input)
      const shares = [input.fullyDilutedShares, result.poolIncrease,
        ...result.conversions.map(s => s.shares), ...result.allocations.map(s => s.shares)]
      expect(shares.reduce((n, s) => n.plus(s), new Decimal(0)).toFixed()).toBe(result.fullyDilutedShares)
      for (const allocation of result.allocations) {
        expect(new Decimal(allocation.unallocatedCash).gte(0)).toBe(true)
        expect(new Decimal(allocation.unallocatedCash).lte(result.pricePerShare)).toBe(true)
      }
      expect(modelDecimalRound(input)).toEqual(result)
    }
  })
  it.each([
    { preMoney: '0' }, { preMoney: 'NaN' }, { preMoney: '1e10' },
    { fullyDilutedShares: '0' }, { fullyDilutedShares: '1.5' },
    { availablePoolShares: '10000001' }, { poolTargetPct: -1 }, { poolTargetPct: Infinity },
    { investments: [] }, { investments: [{ holderId: 'a', amount: '-1' }] },
    { safes: [{ id: 'a', holderId: 'a', amount: '1', discountPct: 100 }] },
    { safes: [{ id: 'a', holderId: 'a', amount: '1', cap: '0' }] },
    { safes: [{ id: 'a', holderId: 'a', amount: '0' }] },
    { safes: [{ id: 'a', holderId: 'a', amount: '1' }, { id: 'a', holderId: 'b', amount: '1' }] },
  ])('rejects invalid standalone inputs %j', invalid => {
    expect(() => modelDecimalRound({ ...base(), ...invalid })).toThrow(RangeError)
  })
  it('rejects unreachable pool targets and overcommitted SAFE claims', () => {
    expect(() => modelDecimalRound({ ...base(), poolTargetPct: 90 })).toThrow(/unreachable/)
    expect(() => modelDecimalRound({ ...base(), safes: [
      { id: 'a', holderId: 'a', amount: '8000000', cap: '9000000' },
      { id: 'b', holderId: 'b', amount: '2000000', cap: '3000000' },
    ] })).toThrow(/100%/)
  })
  it('uses the public clamped-calendar convention for month-end anniversaries', () => {
    expect(addMonthsClamped('2024-01-31', 1)).toBe('2024-02-29')
    expect(addMonthsClamped('2023-01-31', 1)).toBe('2023-02-28')
    expect(addMonthsClamped('2024-02-29', 12)).toBe('2025-02-28')
    expect(() => addMonthsClamped('2023-02-29', 1)).toThrow(RangeError)
  })
})

it('vests monthly on public calendar dates with cliff and termination cutoffs', () => {
  const input = { shares: '10000001', start: '2024-01-31', months: 48, cliffMonths: 12, asOf: '2025-01-30' };
  expect(vestedMonthlyShares(input)).toBe('0');
  expect(vestedMonthlyShares({ ...input, asOf: '2025-01-31' })).toBe('2500000');
  expect(vestedMonthlyShares({ ...input, asOf: '2028-01-31' })).toBe('10000001');
  expect(vestedMonthlyShares({ ...input, asOf: '2028-01-31', terminatedAt: '2025-01-31' })).toBe('2500000');
});

it('accepts aggregate capitalization above an individual security limit', () => {
  const result = modelDecimalRound({ ...base(), fullyDilutedShares: '1999999999999998',
    availablePoolShares: '0', poolTargetPct: 0 });
  expect(new Decimal(result.fullyDilutedShares).gt('1999999999999998')).toBe(true);
});
it('preserves early calendar years and rejects out-of-range anniversaries', () => {
  expect(addMonthsClamped('0099-01-31', 1)).toBe('0099-02-28');
  expect(addMonthsClamped('0000-01-31', 1)).toBe('0000-02-29');
  expect(() => addMonthsClamped('9999-12-31', 1)).toThrow(RangeError);
});

// Ashurst Perkins Coie, "What is the Difference Between 'Pre-Money' and 'Post-Money'
// Valuation Cap SAFEs?" (June 15, 2021): Company A has 8,000,000 founder shares and a
// 2,000,000-share option pool, and sells SAFEs at a $10MM valuation cap.
describe('Ashurst Perkins Coie Company A SAFE tables', () => {
  const companyA = (raised: string, capBasis: 'pre_money' | 'post_money') =>
    convertAtAssumption({
      fullyDilutedShares: '10000000',
      instruments: [{ id: 'safes', amount: raised, cap: '10000000', capBasis }],
    })
  it.each([
    ['2500000', '2500000', '12500000'],
    ['4000000', '4000000', '14000000'],
    ['5000000', '5000000', '15000000'],
  ])('pre-money: $%s raised converts at $1.00 into %s shares of %s', (raised, shares, total) => {
    const result = companyA(raised, 'pre_money')
    expect(result.conversions[0]).toMatchObject({ shares, method: 'cap' })
    expect(Number(result.conversions[0]!.price)).toBe(1)
    expect(result.fullyDilutedShares).toBe(total)
  })
  it.each([
    ['2500000', '3333333', '13333333', '0.75', 25],
    ['4000000', '6666666', '16666666', '0.60', 40],
    ['5000000', '10000000', '20000000', '0.50', 50],
  ])('post-money: $%s raised converts into %s shares of %s at $%s', (raised, shares, total, price, pct) => {
    const result = companyA(raised, 'post_money')
    expect(result.conversions[0]!.shares).toBe(shares)
    expect(result.fullyDilutedShares).toBe(total)
    expect(new Decimal(10_000_000).div(total).toDecimalPlaces(2).toFixed(2)).toBe(price)
    expect(Math.round((Number(shares) / Number(total)) * 100)).toBe(pct)
  })
  it('converts pre-money SAFEs in a priced round at the table price', () => {
    const result = modelDecimalRound({
      fullyDilutedShares: '10000000', availablePoolShares: '2000000', poolTargetPct: 0,
      safes: [{ id: 'safes', holderId: 'safes', amount: '2500000', cap: '10000000', valuationType: 'pre_money' }],
      preMoney: '20000000', investments: [{ holderId: 'investor', amount: '5000000' }],
    })
    expect(result.conversions[0]).toMatchObject({ shares: '2500000', method: 'cap' })
    expect(result.pricePerShare).toBe('1.600000000000000000')
    // A 0% pool target adds no pool shares.
    expect(result.poolIncrease).toBe('0')
  })
})

describe('conversion at an assumed price', () => {
  // Cooley GO, "Calculating Share Price With Outstanding Convertible Notes or Safes": at the
  // pre-money method's $8.00 price, $1M of notes at a 30% discount converts at $5.60 into
  // 178,571 shares.
  it('replays the Cooley GO discount conversion', () => {
    const result = convertAtAssumption({
      fullyDilutedShares: '1000000', pricePerShare: '8',
      instruments: [{ id: 'notes', amount: '1000000', discountPct: 30, capBasis: 'pre_money' }],
    })
    expect(result.conversions[0]).toMatchObject({ shares: '178571', method: 'discount' })
  })
  it('takes the lowest of round, discount and cap prices and leaves uncapped SAFEs unconverted at cap only', () => {
    const instruments = [
      { id: 'capped', amount: '1000000', cap: '5000000', discountPct: 20, capBasis: 'pre_money' as const },
      { id: 'uncapped', amount: '500000', capBasis: 'post_money' as const },
    ]
    const priced = convertAtAssumption({ fullyDilutedShares: '10000000', pricePerShare: '1', instruments })
    expect(priced.conversions.map(c => [c.id, c.shares, c.method])).toEqual([
      ['capped', '2000000', 'cap'], ['uncapped', '500000', 'round'],
    ])
    const high = convertAtAssumption({ fullyDilutedShares: '10000000', pricePerShare: '0.4', instruments })
    expect(high.conversions[0]).toMatchObject({ shares: '3125000', method: 'discount' })
    const capOnly = convertAtAssumption({ fullyDilutedShares: '10000000', instruments })
    expect(capOnly.unconverted).toEqual([{ id: 'uncapped', reason: 'no_cap_or_price' }])
    expect(capOnly.fullyDilutedShares).toBe('12000000')
  })
  it('solves several post-money SAFEs inside each other\'s capitalization', () => {
    // YC Post-Money Safe User Guide Appendix II: $200k at $4M and $800k at $8M on 10M shares.
    const result = convertAtAssumption({
      fullyDilutedShares: '10000000',
      instruments: [
        { id: 'a', amount: '200000', cap: '4000000', capBasis: 'post_money' },
        { id: 'b', amount: '800000', cap: '8000000', capBasis: 'post_money' },
      ],
    })
    expect(result.conversions.map(c => c.shares)).toEqual(['588235', '1176470'])
  })
  it('labels the route with the lowest exact price and reports sub-share amounts as unconverted', () => {
    // Both routes floor to one share; the $0.55 round price is below the $0.60 cap price.
    const close = convertAtAssumption({ fullyDilutedShares: '10', pricePerShare: '0.55',
      instruments: [{ id: 'a', amount: '1', cap: '6', capBasis: 'pre_money' }] })
    expect(close.conversions[0]).toMatchObject({ shares: '1', method: 'round' })
    const small = convertAtAssumption({ fullyDilutedShares: '10', pricePerShare: '2',
      instruments: [{ id: 'a', amount: '1', capBasis: 'post_money' }] })
    expect(small.conversions).toEqual([])
    expect(small.unconverted).toEqual([{ id: 'a', reason: 'below_one_share' }])
  })
  it('accepts a pre-money cap at or below the investment in a round', () => {
    const result = modelDecimalRound({
      fullyDilutedShares: '10000000', availablePoolShares: '0', poolTargetPct: 0,
      safes: [{ id: 's', holderId: 's', amount: '1000000', cap: '1000000', valuationType: 'pre_money' }],
      preMoney: '100000000', investments: [{ holderId: 'investor', amount: '1000000' }],
    })
    expect(result.conversions[0]).toMatchObject({ shares: '10000000', method: 'cap' })
  })
  it('rejects caps that sell the whole company and duplicate ids', () => {
    expect(() => convertAtAssumption({ fullyDilutedShares: '100', instruments: [
      { id: 'a', amount: '6', cap: '10', capBasis: 'post_money' },
      { id: 'b', amount: '6', cap: '10', capBasis: 'post_money' },
    ] })).toThrow(/100%/)
    expect(() => convertAtAssumption({ fullyDilutedShares: '100', instruments: [
      { id: 'a', amount: '1', capBasis: 'pre_money' }, { id: 'a', amount: '1', capBasis: 'pre_money' },
    ], pricePerShare: '1' })).toThrow(/unique/)
  })
})
