// Stock-based compensation (ASC 718): the Codification's own illustrations replayed, as
// reproduced in Grant Thornton, "Share-based payments: Navigating the guidance in ASC 718"
// (June 2019), with 20X5 mapped to 2025. The illustrations print whole dollars, so dollar
// figures are asserted within $1; unit counts and per-unit values are exact. Also SAB 110's
// simplified expected term, Hull's Black-Scholes example through the grant valuation path, and
// the invariants: periods sum to the total, later events leave earlier periods unchanged,
// as-they-occur forfeitures reverse cost, and cancellation recognizes the unrecognized cost.

import { describe, expect, it } from 'vitest'
import {
  simplifiedExpectedTerm,
  stockCompensationReport,
  tranchesFromSchedule,
  type StockCompEvent,
  type StockCompGrant,
  type StockCompInput,
  type EpsPeriodInput,
} from '../stockComp'

const years = (from: string, to: string) => ({ from, to, frequency: 'year' as const })
const byLabel = (r: ReturnType<typeof stockCompensationReport>) => Object.fromEntries(r.periods.map((p) => [p.label, p.expense]))
const within = (actual: number, expected: number, tol = 1) => expect(Math.abs(actual - expected)).toBeLessThanOrEqual(tol)

// Example 1, Case A (ASC 718-20-55-10; 55-123): 900,000 at-the-money options, $30 strike,
// three-year cliff, grant-date fair value $14.69, 10-year term.
const caseA: StockCompGrant = {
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
}
// Actual forfeitures: 5% in 20X5, then enough for 900,000 × 0.94³ = 747,526 to vest.
const caseAForfeits: StockCompEvent[] = [
  { type: 'forfeit', grantId: 'case-a', date: '2025-07-01', quantity: 45_000 },
  { type: 'forfeit', grantId: 'case-a', date: '2026-07-01', quantity: 50_526 },
  { type: 'forfeit', grantId: 'case-a', date: '2027-07-01', quantity: 56_948 },
]

describe('Example 1, Case A: cliff vesting with estimated forfeitures (ASC 718-20-55-10, 55-96, 55-123)', () => {
  const r = stockCompensationReport({
    policy: { attribution: 'graded', forfeitures: 'estimate' },
    grants: [caseA],
    events: caseAForfeits,
    report: years('2025-01-01', '2027-12-31'),
  })

  it('821,406 options expected to vest (900,000 × 0.97³) cost $12,066,454; $4,022,151 in 20X5', () => {
    within(byLabel(r)['2025'], 4_022_151)
  })

  it('with the estimate revised to 6%, 747,526 options vest and cumulative cost is $10,981,157', () => {
    within(r.totalExpense, 10_981_157)
    expect(r.unrecognizedCost).toBe(0)
  })

  it('Example 12, Case A (55-94 to 55-96): repricing vested options $30 → $20 adds $3.47 × 747,526 = $2,593,915 at once', () => {
    const repriced = stockCompensationReport({
      policy: { attribution: 'graded', forfeitures: 'estimate' },
      grants: [caseA],
      events: [
        ...caseAForfeits,
        { type: 'modify', grantId: 'case-a', date: '2029-01-01', kind: 'reprice', fairValueBefore: 3.67, fairValueAfter: 7.14, newExercisePrice: 20 },
      ],
      report: years('2025-01-01', '2029-12-31'),
    })
    expect(repriced.modifications[0].incrementalPerUnit).toBe(3.47)
    expect(repriced.modifications[0].unitsAffected).toBe(747_526)
    within(byLabel(repriced)['2029'], 2_593_915)
    within(byLabel(repriced)['2025'] + byLabel(repriced)['2026'] + byLabel(repriced)['2027'], 10_981_157)
    const rf = repriced.optionRollForwards[0]
    expect(rf.outstandingEnding.weightedAverageExercisePrice).toBe(20)
    expect(rf.repricedUnits).toBe(747_526)
  })
})

describe('Example 12, Case C: repricing nonvested options (ASC 718-20-55-98 to 55-101)', () => {
  const grant: StockCompGrant = { ...caseA, id: 'case-c', forfeitureEstimates: undefined }
  const r = stockCompensationReport({
    policy: { attribution: 'graded', forfeitures: 'as-occur' },
    grants: [grant],
    events: [{ type: 'modify', grantId: 'case-c', date: '2026-01-01', kind: 'reprice', fairValueBefore: 5.36, fairValueAfter: 8.59, newExercisePrice: 20 }],
    report: years('2025-01-01', '2027-12-31'),
  })
  it('incremental value $8.59 − $5.36 = $3.23 per option', () => {
    expect(r.modifications[0].incrementalPerUnit).toBe(3.23)
  })
  it('$3.23 + the $9.79 unrecognized = $13.02 per option, recognized ratably over 20X6 and 20X7', () => {
    const p = byLabel(r)
    expect((p['2026'] + p['2027']) / 900_000).toBeCloseTo(13.02, 2)
    within(p['2026'], p['2027'], 0.01)
    expect(p['2025'] / 900_000).toBeCloseTo(4.9, 2)
  })
})

describe('Example 1, Case B: graded vesting (ASC 718-20-55-25 to 55-32)', () => {
  const grant: StockCompGrant = {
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
  }
  // 90, 87 and 85 of 3,000 employees leave in 20X5-20X7, each forfeiting all unvested options.
  const forfeits: StockCompEvent[] = [
    { type: 'forfeit', grantId: 'case-b', date: '2025-07-01', quantity: 27_000 },
    { type: 'forfeit', grantId: 'case-b', date: '2026-07-01', quantity: 19_575 },
    { type: 'forfeit', grantId: 'case-b', date: '2027-07-01', quantity: 12_750 },
  ]
  const run = (attribution: 'graded' | 'straight-line') =>
    stockCompensationReport({ policy: { attribution, forfeitures: 'estimate' }, grants: [grant], events: forfeits, report: years('2025-01-01', '2027-12-31') })

  it('graded attribution: $6,444,412 / $3,511,133 / $2,011,061, total $11,966,606', () => {
    const p = byLabel(run('graded'))
    within(p['2025'], 6_444_412)
    within(p['2026'], 3_511_133)
    within(p['2027'], 2_011_061)
    within(run('graded').totalExpense, 11_966_606)
  })

  it('straight-line attribution: $3,988,868 a year ($11,966,606 ÷ 3)', () => {
    const p = byLabel(run('straight-line'))
    for (const y of ['2025', '2026', '2027']) within(p[y], 3_988_868)
  })

  it('straight-line floor (55-32): with 50% vesting in year one, $5,866,560 (436,500 × $13.44) in 20X5', () => {
    const front: StockCompGrant = {
      ...grant,
      tranches: [
        { vestDate: '2026-01-01', quantity: 450_000, fairValuePerUnit: 13.44 },
        { vestDate: '2027-01-01', quantity: 225_000, fairValuePerUnit: 14.17 },
        { vestDate: '2028-01-01', quantity: 225_000, fairValuePerUnit: 14.69 },
      ],
      forfeitureEstimates: [{ asOf: '2025-01-01', expectedToVestByTranche: [436_500, 211_725, 205_350] }],
    }
    const r = stockCompensationReport({
      policy: { attribution: 'straight-line', forfeitures: 'estimate' },
      grants: [front],
      events: [{ type: 'forfeit', grantId: 'case-b', date: '2025-07-01', quantity: 27_000 }],
      report: years('2025-01-01', '2025-12-31'),
    })
    expect(byLabel(r)['2025']).toBe(5_866_560)
  })
})

describe('Example 2: number of options varies with a performance condition (ASC 718-20-55-36 to 55-40)', () => {
  const grant: StockCompGrant = {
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
  }
  const r = stockCompensationReport({
    policy: { attribution: 'graded', forfeitures: 'estimate' },
    grants: [grant],
    events: [
      { type: 'forfeit', grantId: 'example-2', date: '2025-07-01', quantity: 15_000 },
      { type: 'forfeit', grantId: 'example-2', date: '2026-07-01', quantity: 18_000 },
      { type: 'forfeit', grantId: 'example-2', date: '2027-07-01', quantity: 17_700 },
    ],
    report: years('2025-01-01', '2027-12-31'),
  })
  it('cumulative $447,066 / $813,826 / $2,441,478; period cost $447,066 / $366,760 / $1,627,652', () => {
    const cum = r.periods.map((p) => p.cumulative)
    within(cum[0], 447_066)
    within(cum[1], 813_826)
    within(cum[2], 2_441_478)
    within(r.periods[1].expense, 366_760)
    within(r.periods[2].expense, 1_627_652)
  })
  it('not probable means no accrual (ASC 718-10-25-20)', () => {
    const none = stockCompensationReport({
      policy: { attribution: 'graded', forfeitures: 'as-occur' },
      grants: [{ ...grant, performance: [{ asOf: '2025-01-01', probable: false }], forfeitureEstimates: undefined }],
      report: years('2025-01-01', '2027-12-31'),
    })
    expect(none.totalExpense).toBe(0)
  })
})

describe('Example 14: modifications of performance awards (ASC 718-20-55-109 to 55-117)', () => {
  const sales: StockCompGrant = {
    id: 'sales',
    type: 'option',
    grantDate: '2025-01-01',
    quantity: 10_000,
    exercisePrice: 30,
    expirationDate: '2035-01-01',
    fairValuePerUnit: 14.69,
    tranches: [{ vestDate: '2028-01-01', quantity: 10_000 }],
  }
  it('Case A, Type I (probable to probable): no incremental cost; cumulative $146,900', () => {
    const r = stockCompensationReport({
      policy: { attribution: 'graded', forfeitures: 'as-occur' },
      grants: [{ ...sales, performance: [{ asOf: '2025-01-01', probable: true }] }],
      events: [{ type: 'modify', grantId: 'sales', date: '2027-01-01', kind: 'other', fairValueBefore: 8, fairValueAfter: 8 }],
      report: years('2025-01-01', '2027-12-31'),
    })
    expect(r.modifications[0].incrementalCost).toBe(0)
    within(r.totalExpense, 146_900)
  })
  it('Case C, Type III (improbable to probable): incremental cost $80,000 (10,000 × $8), all recognized', () => {
    const r = stockCompensationReport({
      policy: { attribution: 'graded', forfeitures: 'as-occur' },
      grants: [{ ...sales, performance: [{ asOf: '2025-01-01', probable: false }, { asOf: '2027-01-01', probable: true }] }],
      events: [
        { type: 'modify', grantId: 'sales', date: '2027-01-01', kind: 'other', probability: 'improbable-to-probable', fairValueBefore: 8, fairValueAfter: 8 },
      ],
      report: years('2025-01-01', '2027-12-31'),
    })
    expect(r.modifications[0].incrementalCost).toBe(80_000)
    expect(r.modifications[0].modificationType).toBe('III')
    expect(byLabel(r)).toEqual({ 2025: 0, 2026: 0, 2027: 80_000 })
  })
  // Case B (55-113 to 55-115): the original target stays probable, the raised one is not.
  const typeII = (performance: StockCompGrant['performance']) =>
    stockCompensationReport({
      policy: { attribution: 'graded', forfeitures: 'as-occur' },
      grants: [{ ...sales, performance }],
      events: [
        { type: 'modify', grantId: 'sales', date: '2027-01-01', kind: 'other', probability: 'probable-to-improbable', fairValueBefore: 8, fairValueAfter: 8 },
      ],
      report: years('2025-01-01', '2027-12-31'),
    })
  it('Case B, Type II (probable to improbable): no incremental cost; $146,900 when the original target is met', () => {
    const r = typeII([{ asOf: '2025-01-01', probable: true }])
    expect(r.modifications[0].modificationType).toBe('II')
    expect(r.modifications[0].incrementalCost).toBe(0)
    within(r.totalExpense, 146_900)
  })
  it('Case B, outcome 2 with the conditions tracked apart: $146,900 recognized, yet no option vests', () => {
    const r = stockCompensationReport({
      policy: { attribution: 'graded', forfeitures: 'as-occur' },
      grants: [
        {
          ...sales,
          performance: [
            { asOf: '2025-01-01', probable: true },
            { asOf: '2027-01-01', conditionId: 'raised', probable: false },
          ],
        },
      ],
      events: [
        {
          type: 'modify',
          grantId: 'sales',
          date: '2027-01-01',
          kind: 'other',
          probability: 'probable-to-improbable',
          fairValueBefore: 8,
          fairValueAfter: 8,
          modifiedConditionId: 'raised',
        },
      ],
      report: years('2025-01-01', '2028-12-31'),
    })
    within(r.totalExpense, 146_900)
    const rf = r.optionRollForwards[0]
    expect(rf.exercisableEnding.units).toBe(0)
    expect(rf.forfeited.units).toBe(10_000)
  })
  it('Case B, outcome 1: the raised target is met and the options vest; cost is still $146,900', () => {
    const r = stockCompensationReport({
      policy: { attribution: 'graded', forfeitures: 'as-occur' },
      grants: [{ ...sales, performance: [{ asOf: '2025-01-01', probable: true }, { asOf: '2027-12-31', conditionId: 'raised', probable: true }] }],
      events: [
        { type: 'modify', grantId: 'sales', date: '2027-01-01', kind: 'other', probability: 'probable-to-improbable', fairValueBefore: 8, fairValueAfter: 8, modifiedConditionId: 'raised' },
      ],
      report: years('2025-01-01', '2028-12-31'),
    })
    within(r.totalExpense, 146_900)
    expect(r.optionRollForwards[0].exercisableEnding.units).toBe(10_000)
  })
  const modII = (extra: Partial<Extract<StockCompEvent, { type: 'modify' }>> = {}): StockCompEvent => ({
    type: 'modify',
    grantId: 'sales',
    date: '2027-01-01',
    kind: 'other',
    probability: 'probable-to-improbable',
    fairValueBefore: 8,
    fairValueAfter: 8,
    modifiedConditionId: 'raised',
    ...extra,
  })
  const runModII = (performance: StockCompGrant['performance'], events: StockCompEvent[]) =>
    stockCompensationReport({
      policy: { attribution: 'graded', forfeitures: 'as-occur' },
      grants: [{ ...sales, performance }],
      events,
      report: years('2025-01-01', '2028-12-31'),
    })
  it('grant-date cost stays when the modified condition succeeds and the original fails', () => {
    const r = runModII(
      [
        { asOf: '2025-01-01', probable: true },
        { asOf: '2027-12-31', probable: false },
        { asOf: '2027-12-31', conditionId: 'raised', probable: true },
      ],
      [modII()],
    )
    within(r.totalExpense, 146_900)
    expect(r.optionRollForwards[0].exercisableEnding.units).toBe(10_000)
  })
  it('a later condition change leaves earlier periods unchanged', () => {
    const performance: StockCompGrant['performance'] = [
      { asOf: '2025-01-01', probable: true },
      { asOf: '2027-01-01', conditionId: 'raised', probable: true },
      { asOf: '2027-06-01', conditionId: 'again', probable: true },
    ]
    const one = runModII(performance.slice(0, 2), [modII({ fairValueAfter: 9 })])
    const two = runModII(performance, [modII({ fairValueAfter: 9 }), modII({ date: '2027-06-01', modifiedConditionId: 'again' })])
    // 2025 and 2026, and the first half of 2027 under the first change, are unchanged.
    expect(two.periods.slice(0, 2)).toEqual(one.periods.slice(0, 2))
    expect(two.totalExpense).toBe(one.totalExpense)
  })
  it('an acceleration with a modified condition that is not met does not vest the units', () => {
    const r = runModII(
      [
        { asOf: '2025-01-01', probable: true },
        { asOf: '2027-01-01', conditionId: 'raised', probable: false },
      ],
      [modII({ kind: 'accelerate' })],
    )
    expect(r.optionRollForwards[0].exercisableEnding.units).toBe(0)
  })
  it('a partial acceleration applies its condition only to the accelerated units', () => {
    const r = runModII(
      [
        { asOf: '2025-01-01', probable: true },
        { asOf: '2027-01-01', conditionId: 'raised', probable: false },
      ],
      [modII({ kind: 'accelerate', quantity: 2_000 })],
    )
    // The 8,000 untouched options still vest on the original condition.
    expect(r.optionRollForwards[0].exercisableEnding.units).toBe(8_000)
  })
  it('after a Type III replacement, later cost follows the replacement condition only', () => {
    const r = runModII(
      [
        { asOf: '2025-01-01', probable: true },
        { asOf: '2026-01-01', conditionId: 'new', probable: true },
        { asOf: '2027-06-01', conditionId: 'new', probable: false },
      ],
      [
        modII({ date: '2026-01-01', probability: 'improbable-to-probable', modifiedConditionId: 'new' }),
        { type: 'modify', grantId: 'sales', date: '2027-01-01', kind: 'reprice', fairValueBefore: 8, fairValueAfter: 9, newExercisePrice: 20 },
      ],
    )
    // The replacement condition fails, so neither the replacement nor the repricing costs anything.
    expect(r.totalExpense).toBe(0)
  })
  it('a second Type III replacement leaves the periods between them unchanged', () => {
    const performance: StockCompGrant['performance'] = [
      { asOf: '2025-01-01', probable: true },
      { asOf: '2026-01-01', conditionId: 'new', probable: true },
      { asOf: '2027-06-01', conditionId: 'new', probable: false },
      { asOf: '2027-12-31', conditionId: 'newer', probable: true },
    ]
    const first = modII({ date: '2026-01-01', probability: 'improbable-to-probable', modifiedConditionId: 'new' })
    const reprice: StockCompEvent = { type: 'modify', grantId: 'sales', date: '2027-01-01', kind: 'reprice', fairValueBefore: 8, fairValueAfter: 9, newExercisePrice: 20 }
    const second = modII({ date: '2027-12-01', probability: 'improbable-to-probable', modifiedConditionId: 'newer' })
    const one = stockCompensationReport({ policy: { attribution: 'graded', forfeitures: 'as-occur' }, grants: [{ ...sales, performance: performance.slice(0, 3) }], events: [first, reprice], report: years('2025-01-01', '2027-11-30') })
    const two = stockCompensationReport({ policy: { attribution: 'graded', forfeitures: 'as-occur' }, grants: [{ ...sales, performance }], events: [first, reprice, second], report: years('2025-01-01', '2027-11-30') })
    expect(two.periods).toEqual(one.periods)
  })
  it('a partial acceleration measures a quantified outcome against the modified units', () => {
    const input: StockCompInput = {
      policy: { attribution: 'graded', forfeitures: 'as-occur' },
      grants: [{
        id: 'partial-outcome', type: 'option', grantDate: '2024-01-01', quantity: 100,
        exercisePrice: 1, expirationDate: '2030-01-01', fairValuePerUnit: 8,
        tranches: [{ vestDate: '2025-01-01', quantity: 100 }],
        performance: [
          { asOf: '2024-01-01', probable: false },
          { asOf: '2024-07-01', conditionId: 'new', probable: true, quantity: 50 },
        ],
      }],
      events: [{
        type: 'modify', grantId: 'partial-outcome', date: '2024-07-01', kind: 'accelerate',
        quantity: 50, probability: 'improbable-to-probable', fairValueBefore: 8, fairValueAfter: 8,
        modifiedConditionId: 'new',
      }],
      report: years('2024-01-01', '2025-01-02'),
    }
    const result = stockCompensationReport(input)
    expect(result.totalExpense).toBe(400)
    expect(result.optionRollForwards[0].exercisableEnding.units).toBe(50)
    const grant = input.grants[0]!
    const performance = grant.performance!.map((a) => a.conditionId === 'new' ? { ...a, quantity: 60 } : a)
    expect(() => stockCompensationReport({ ...input, grants: [{ ...grant, performance }] }))
      .toThrow(/modified condition new.*50 modified units/)
  })
  it.each([40, 60])('unrecognized cost keeps the whole group for a %s-unit modified outcome', (quantity) => {
    const result = stockCompensationReport({
      policy: { attribution: 'graded', forfeitures: 'as-occur' },
      grants: [{
        id: 'cohort', type: 'option', grantDate: '2025-01-01', quantity: 100,
        exercisePrice: 1, expirationDate: '2035-01-01', fairValuePerUnit: 8,
        tranches: [{ vestDate: '2026-01-01', quantity: 50 }, { vestDate: '2027-01-01', quantity: 50 }],
        performance: [
          { asOf: '2025-01-01', probable: false },
          { asOf: '2025-06-01', conditionId: 'modified', probable: true, quantity },
        ],
      }],
      events: [{
        type: 'modify', grantId: 'cohort', date: '2025-06-01', kind: 'other',
        probability: 'improbable-to-probable', fairValueBefore: 8, fairValueAfter: 8,
        modifiedConditionId: 'modified',
      }],
      report: years('2025-01-01', '2025-12-31'),
    })
    // Recognized plus remaining cost is the whole group's outcome, never one copy per tranche.
    within(result.totalExpense + result.unrecognizedCost, quantity * 8, 0.02)
  })
  it('rejects a quantified modified condition shared by different original condition groups', () => {
    const input: StockCompInput = {
      policy: { attribution: 'graded', forfeitures: 'estimate' },
      grants: [{
        id: 'combined-outcome', type: 'option', grantDate: '2024-01-01', quantity: 100,
        exercisePrice: 1, expirationDate: '2030-01-01', fairValuePerUnit: 8,
        tranches: [
          { vestDate: '2025-01-01', quantity: 50, conditionId: 'a' },
          { vestDate: '2025-01-01', quantity: 50, conditionId: 'b' },
        ],
        performance: [
          { asOf: '2024-01-01', conditionId: 'a', probable: false },
          { asOf: '2024-01-01', conditionId: 'b', probable: false },
          { asOf: '2024-07-01', conditionId: 'combined', probable: true, quantity: 50 },
        ],
      }],
      events: [{
        type: 'modify', grantId: 'combined-outcome', date: '2024-07-01', kind: 'other',
        probability: 'improbable-to-probable', fairValueBefore: 8, fairValueAfter: 8,
        modifiedConditionId: 'combined',
      }],
      report: years('2024-01-01', '2025-01-02'),
    }
    // Applying the same 50-unit outcome to both original 50-unit groups used to report
    // 100 exercisable options and $800. Their allocation is not specified by this input.
    expect(() => stockCompensationReport(input)).toThrow(/modified condition combined.*multiple original condition groups/)
    // All-or-none outcomes need no quantity allocation and remain supported.
    const grant = input.grants[0]!
    for (const probable of [true, false]) {
      const performance = grant.performance!.map((a) => a.conditionId === 'combined'
        ? { asOf: a.asOf, conditionId: 'combined', probable }
        : a)
      const result = stockCompensationReport({ ...input, grants: [{ ...grant, performance }] })
      expect(result.totalExpense).toBe(probable ? 800 : 0)
      expect(result.optionRollForwards[0]!.exercisableEnding.units).toBe(probable ? 100 : 0)
    }
  })
  it("a modified condition's quantity cannot exceed the grant", () => {
    expect(() => runModII([{ asOf: '2027-01-01', conditionId: 'raised', probable: true, quantity: 20_000 }], [modII()])).toThrow(/performance quantity must be in \[0, 10000\]/)
  })
  it('Case B, outcome 3: neither target met, cumulative cost $0', () => {
    const r = typeII([
      { asOf: '2025-01-01', probable: true },
      { asOf: '2027-12-31', probable: false },
    ])
    expect(r.totalExpense).toBe(0)
  })
  // Case D (55-118 to 55-119): improbable before and after; $8 modification-date fair value.
  const typeIV = (performance: StockCompGrant['performance']) =>
    stockCompensationReport({
      policy: { attribution: 'graded', forfeitures: 'as-occur' },
      grants: [{ ...sales, performance }],
      events: [
        { type: 'modify', grantId: 'sales', date: '2027-01-01', kind: 'other', probability: 'improbable-to-improbable', fairValueBefore: 8, fairValueAfter: 8 },
      ],
      report: years('2025-01-01', '2027-12-31'),
    })
  it('Case D, Type IV (improbable to improbable): no incremental cost at the modification date', () => {
    const r = typeIV([{ asOf: '2025-01-01', probable: false }])
    expect(r.modifications[0].modificationType).toBe('IV')
    expect(r.modifications[0].incrementalCost).toBe(0)
    expect(r.totalExpense).toBe(0)
  })
  it('Case D, outcome 1: the modified target is met, cumulative cost $80,000 (10,000 × $8)', () => {
    const r = typeIV([
      { asOf: '2025-01-01', probable: false },
      { asOf: '2027-12-31', probable: true },
    ])
    expect(byLabel(r)).toEqual({ 2025: 0, 2026: 0, 2027: 80_000 })
  })
  it('a Type III or IV modification without the modified fair value is refused', () => {
    expect(() =>
      stockCompensationReport({
        policy: { attribution: 'graded', forfeitures: 'as-occur' },
        grants: [sales],
        events: [{ type: 'modify', grantId: 'sales', date: '2027-01-01', kind: 'other', probability: 'improbable-to-improbable' }],
        report: years('2025-01-01', '2027-12-31'),
      }),
    ).toThrow(/Type IV modification needs the modified award's fair value/)
  })
})

describe('Vesting-schedule change, Resource Group Method 2 (Grant Thornton §8.10.1)', () => {
  // $8 options, four-year cliff; after two years repriced (fair value $3 before, $5 after) and
  // the vesting extended to five years: $4 of original cost remains, $2 is incremental, and the
  // $6 is spread over the three remaining years.
  const grant: StockCompGrant = {
    id: 'rg',
    type: 'option',
    grantDate: '2025-01-01',
    quantity: 1_000,
    exercisePrice: 10,
    expirationDate: '2035-01-01',
    fairValuePerUnit: 8,
    tranches: [{ vestDate: '2029-01-01', quantity: 1_000 }],
  }
  const modify: StockCompEvent = {
    type: 'modify',
    grantId: 'rg',
    date: '2027-01-01',
    kind: 'change-vesting',
    fairValueBefore: 3,
    fairValueAfter: 5,
    newExercisePrice: 5,
    newTranches: [{ vestDate: '2030-01-01', quantity: 1_000 }],
  }
  const run = (events: StockCompEvent[]) =>
    stockCompensationReport({
      policy: { attribution: 'graded', forfeitures: 'as-occur' },
      grants: [grant],
      events,
      report: years('2025-01-01', '2029-12-31'),
    })
  it('total cost is the $8 grant-date value plus $2 incremental; the remainder accrues by day over 2027-2029', () => {
    const r = run([modify])
    const p = byLabel(r)
    expect(r.modifications[0].incrementalPerUnit).toBe(2)
    expect(r.modifications[0].modificationType).toBe('I')
    expect(r.totalExpense).toBe(10_000)
    // Two of four years (730 of 1,461 days) before the change.
    within(p['2025'] + p['2026'], 8_000 * (730 / 1_461), 0.01)
    const remaining = 10_000 - (p['2025'] + p['2026'])
    within(p['2027'], remaining * (365 / 1_096), 0.01)
    within(p['2028'], remaining * (366 / 1_096), 0.01)
    expect(r.optionRollForwards[0].exercisableEnding.units).toBe(0)
  })
  it('a holder who leaves after the original vest date keeps the $8 grant-date cost; the incremental cost reverses', () => {
    const r = run([modify, { type: 'forfeit', grantId: 'rg', date: '2029-06-01', quantity: 100 }])
    expect(r.totalExpense).toBe(10_000 - 100 * 2)
    expect(r.optionRollForwards[0].forfeited.units).toBe(100)
  })
  it('a holder who leaves before the original vest date forfeits all cost', () => {
    const r = run([modify, { type: 'forfeit', grantId: 'rg', date: '2028-06-01', quantity: 100 }])
    expect(r.totalExpense).toBe(9_000)
  })
  it('a shortened schedule under straight-line ends the expense on the new vest date', () => {
    const r = stockCompensationReport({
      policy: { attribution: 'straight-line', forfeitures: 'as-occur' },
      grants: [grant],
      events: [{ type: 'modify', grantId: 'rg', date: '2026-01-01', kind: 'change-vesting', newTranches: [{ vestDate: '2028-01-01', quantity: 1_000 }] }],
      report: years('2025-01-01', '2028-12-31'),
    })
    const p = byLabel(r)
    expect(r.totalExpense).toBe(8_000)
    expect(p['2028']).toBe(0)
    within(p['2026'], p['2027'], 1)
  })
  it('newTranches must cover every unvested unit', () => {
    expect(() => run([{ ...modify, newTranches: [{ vestDate: '2030-01-01', quantity: 900 }] }])).toThrow(/sum to the 1000 unvested units/)
  })
  it('splits a graded schedule across new dates in vesting order', () => {
    const graded: StockCompGrant = {
      ...grant,
      tranches: [
        { vestDate: '2026-01-01', quantity: 500 },
        { vestDate: '2027-01-01', quantity: 500 },
      ],
    }
    const r = stockCompensationReport({
      policy: { attribution: 'graded', forfeitures: 'as-occur' },
      grants: [graded],
      events: [
        {
          type: 'modify',
          grantId: 'rg',
          date: '2025-07-01',
          kind: 'change-vesting',
          newTranches: [
            { vestDate: '2026-01-01', quantity: 250 },
            { vestDate: '2028-01-01', quantity: 750 },
          ],
        },
      ],
      report: years('2025-01-01', '2028-12-31'),
    })
    expect(r.totalExpense).toBe(8_000)
    expect(r.modifications[0].incrementalCost).toBe(0)
    expect(r.optionRollForwards[0].exercisableEnding.units).toBe(1_000)
  })
})

describe('Share splits after grant (ASC 718-20-35-2A, 35-6; Example 13, Case A)', () => {
  const grant: StockCompGrant = { ...caseA, id: 'split', forfeitureEstimates: undefined }
  const base: StockCompInput = {
    policy: { attribution: 'graded', forfeitures: 'as-occur' },
    grants: [grant],
    events: [
      { type: 'forfeit', grantId: 'split', date: '2025-07-01', quantity: 45_000 },
      // After the 2-for-1 split, quantities are post-split units.
      { type: 'forfeit', grantId: 'split', date: '2026-07-01', quantity: 101_052 },
    ],
    splits: [{ date: '2026-01-15', ratio: 2 }],
    report: years('2025-01-01', '2028-12-31'),
  }
  it('restates units, exercise price and fair value retroactively; total cost is unchanged', () => {
    const r = stockCompensationReport({ ...base, report: { ...base.report, sharePriceAtEnd: 40 } })
    expect(r.valuations[0].fairValuePerUnit).toEqual([7.345])
    // 900,000 − 45,000 − 50,526 pre-split units vest: 804,474 × $14.69 = $11,817,723.06.
    expect(r.totalExpense).toBe(11_817_723.06)
    const rf = r.optionRollForwards[0]
    expect(rf.granted.units).toBe(1_800_000)
    expect(rf.granted.weightedAverageExercisePrice).toBe(15)
    expect(rf.forfeited.units).toBe(90_000 + 101_052)
    expect(rf.outstandingEnding.units).toBe(1_608_948)
    expect(rf.outstandingEnding.aggregateIntrinsicValue).toBe(1_608_948 * 25)
    expect(r.splits).toEqual([{ date: '2026-01-15', ratio: 2, grantsRestated: ['split'], grantsNotAdjusted: [] }])
  })
  it('a split before the grant date leaves the grant alone', () => {
    const r = stockCompensationReport({ ...base, events: [], splits: [{ date: '2024-06-01', ratio: 2 }] })
    expect(r.optionRollForwards[0].granted.units).toBe(900_000)
    expect(r.splits[0].grantsRestated).toEqual([])
  })
  it('a grant without antidilution terms keeps its units and price', () => {
    const r = stockCompensationReport({ ...base, events: [], splits: [{ date: '2026-01-15', ratio: 2, unadjustedGrantIds: ['split'] }] })
    expect(r.optionRollForwards[0].granted.units).toBe(900_000)
    expect(r.optionRollForwards[0].granted.weightedAverageExercisePrice).toBe(30)
    expect(r.notes.join(' ')).toMatch(/not adjusted for a split/)
  })
  it('offsetting splits still restate items dated between them', () => {
    const perf: StockCompGrant = {
      id: 'p',
      type: 'rsu',
      grantDate: '2025-01-01',
      quantity: 100,
      fairValuePerUnit: 10,
      tranches: [{ vestDate: '2028-01-01', quantity: 100 }],
      // Dated after the 2-for-1 split and before the 1-for-2: 100 of the 200 post-split units.
      performance: [{ asOf: '2026-06-01', probable: true, quantity: 100 }],
    }
    const r = stockCompensationReport({
      policy: { attribution: 'graded', forfeitures: 'as-occur' },
      grants: [perf],
      splits: [
        { date: '2026-01-01', ratio: 2 },
        { date: '2027-01-01', ratio: 0.5 },
      ],
      report: years('2025-01-01', '2028-12-31'),
    })
    expect(r.totalExpense).toBe(500)
  })
  it('a grant quantity that disagrees with its tranches still fails after a split', () => {
    expect(() =>
      stockCompensationReport({ ...base, grants: [{ ...grant, quantity: 1_000_000 }], events: [] }),
    ).toThrow(/tranche quantities must sum to quantity/)
  })
  it('a modeled value is divided by the split ratio without re-rounding', () => {
    const rsu: StockCompGrant = {
      id: 'm',
      type: 'option',
      grantDate: '2025-01-01',
      quantity: 1_000_000,
      exercisePrice: 0,
      expirationDate: '2035-01-01',
      valuation: { sharePrice: 1.2345, volatility: 0.5, riskFreeRate: 0.04, expectedTerm: { years: 5 } },
      tranches: [{ vestDate: '2026-01-01', quantity: 1_000_000 }],
    }
    const input: StockCompInput = { policy: { attribution: 'graded', forfeitures: 'as-occur' }, grants: [rsu], report: years('2025-01-01', '2026-12-31') }
    const plain = stockCompensationReport(input)
    const split = stockCompensationReport({ ...input, splits: [{ date: '2025-06-01', ratio: 2 }] })
    expect(plain.totalExpense).toBe(1_234_500)
    expect(split.totalExpense).toBe(plain.totalExpense)
  })
  it.each([2, 0.5, 4])('a %s split preserves modeled modification cost without re-rounding', (ratio) => {
    const input: StockCompInput = {
      policy: { attribution: 'graded', forfeitures: 'as-occur' },
      grants: [{
        id: 'modeled-modification', type: 'option', grantDate: '2024-01-01',
        quantity: 1_000_000, exercisePrice: 0, expirationDate: '2030-01-01', fairValuePerUnit: 1,
        tranches: [{ vestDate: '2025-01-01', quantity: 1_000_000 }],
      }],
      events: [{
        type: 'modify', grantId: 'modeled-modification', date: '2024-07-01', kind: 'other',
        valuationBefore: { sharePrice: 1.2345, exercisePrice: 0, volatility: 0.2, expectedTermYears: 1, riskFreeRate: 0 },
        valuationAfter: { sharePrice: 1.3456, exercisePrice: 0, volatility: 0.2, expectedTermYears: 1, riskFreeRate: 0 },
      }],
      report: years('2024-01-01', '2025-01-02'),
    }
    // Zero strike and no dividends give call value S. Incremental cost is
    // (1.3456 - 1.2345) × 1,000,000 = 111,100, regardless of a later split.
    const plain = stockCompensationReport(input)
    expect(plain.totalExpense).toBe(1_111_100)
    const split = stockCompensationReport({ ...input, splits: [{ date: '2024-10-01', ratio }] })
    expect(split.totalExpense).toBe(plain.totalExpense)
    expect(split.modifications[0].incrementalCost).toBe(111_100)
    expect(split.modifications[0].fairValueBefore).toBe(1.2345 / ratio)
    expect(split.modifications[0].fairValueAfter).toBe(1.3456 / ratio)
    // An explicitly supplied value retains precedence over its modeled alternative.
    const override = stockCompensationReport({
      ...input,
      events: [{ ...input.events![0], fairValueBefore: 1, fairValueAfter: 1.5 } as StockCompEvent],
      splits: [{ date: '2024-10-01', ratio }],
    })
    expect(override.totalExpense).toBe(1_500_000)
  })
  it('a reverse split that leaves fractional units is refused', () => {
    expect(() =>
      stockCompensationReport({ ...base, events: [], splits: [{ date: '2026-01-15', ratio: 1 / 7 }] }),
    ).toThrow(/fractional unit/)
  })
})

describe('Cash-settled SARs (ASC 718-20-55-135 to 55-136; ASC 718-30-35-4)', () => {
  it('821,406 SARs remeasured to $10 at the end of 20X5: liability $2,738,020 (one third of $8,214,060)', () => {
    const r = stockCompensationReport({
      policy: { attribution: 'graded', forfeitures: 'estimate' },
      grants: [
        {
          ...caseA,
          id: 'sars',
          type: 'sar',
          settlement: 'cash',
          forfeitureEstimates: [{ asOf: '2025-01-01', annualRate: 0.03 }],
          remeasurements: [{ date: '2025-12-31', fairValuePerUnit: 10 }],
        },
      ],
      report: years('2025-01-01', '2025-12-31'),
    })
    expect(r.valuations[0].classification).toBe('liability')
    expect(byLabel(r)['2025']).toBe(2_738_020)
  })
})

describe('Expected term and Black-Scholes', () => {
  it('SAB 110 footnote 77: four 25% annual tranches and a 10-year term give 6.25 years', () => {
    expect(simplifiedExpectedTerm([1, 2, 3, 4].map((y) => ({ vestingYears: y, quantity: 25 })), 10)).toBe(6.25)
    const r = stockCompensationReport({
      policy: { attribution: 'graded', forfeitures: 'as-occur' },
      grants: [
        {
          id: 'plain-vanilla',
          type: 'option',
          grantDate: '2026-01-01',
          quantity: 4_000,
          exercisePrice: 1,
          expirationDate: '2036-01-01',
          tranches: tranchesFromSchedule({ quantity: 4_000, start: '2026-01-01', months: 48, frequencyMonths: 12 }),
          valuation: { sharePrice: 1, volatility: 0.6, riskFreeRate: 0.04, expectedTerm: { method: 'simplified' } },
        },
      ],
      report: years('2026-01-01', '2026-12-31'),
    })
    expect(r.valuations[0].expectedTermYears[0]).toBe(6.25)
  })

  it('ASC 718-10-30-20A(a) practical expedient: four-year service, 10-year term, midpoint 7 years', () => {
    const r = stockCompensationReport({
      policy: { attribution: 'straight-line', forfeitures: 'as-occur' },
      grants: [
        {
          id: 'expedient',
          type: 'option',
          grantDate: '2026-01-01',
          quantity: 4_800,
          exercisePrice: 1,
          expirationDate: '2036-01-01',
          tranches: tranchesFromSchedule({ quantity: 4_800, start: '2026-01-01', months: 48, cliffMonths: 12 }),
          valuation: { sharePrice: 1, peerVolatilities: [0.5, 0.6, 0.7], riskFreeRate: 0.04, expectedTerm: { method: 'practical-expedient' } },
        },
      ],
      report: years('2026-01-01', '2026-12-31'),
    })
    expect(r.valuations[0].expectedTermYears[0]).toBe(7)
    expect(r.valuations[0].volatility).toBeCloseTo(0.6, 12)
  })

  it('Hull 8th ed. pp. 315-316 through the grant path: S = 42, K = 40, r = 10%, σ = 20%, T = 0.5 → $4.76', () => {
    const r = stockCompensationReport({
      policy: { attribution: 'graded', forfeitures: 'as-occur' },
      grants: [
        {
          id: 'hull',
          type: 'option',
          grantDate: '2026-01-01',
          quantity: 100,
          exercisePrice: 40,
          tranches: [{ vestDate: '2027-01-01', quantity: 100 }],
          valuation: { sharePrice: 42, volatility: 0.2, riskFreeRate: 0.1, expectedTerm: { years: 0.5 } },
        },
      ],
      report: years('2026-01-01', '2026-12-31'),
    })
    expect(r.valuations[0].method).toBe('black-scholes')
    expect(r.valuations[0].fairValuePerUnit[0]).toBeCloseTo(4.76, 2)
  })
})

describe('tranchesFromSchedule (the ledger convention: cliff, then cumulative floor)', () => {
  it('4,800 over 48 months with a 12-month cliff: 1,200 at the cliff, then 100 a month', () => {
    const t = tranchesFromSchedule({ quantity: 4_800, start: '2026-01-31', months: 48, cliffMonths: 12 })
    expect(t).toHaveLength(37)
    expect(t[0]).toEqual({ vestDate: '2027-01-31', quantity: 1_200 })
    expect(t[1]).toEqual({ vestDate: '2027-02-28', quantity: 100 })
    expect(t.reduce((s, x) => s + x.quantity, 0)).toBe(4_800)
  })
})

describe('Option roll-forward in the ASC 718-10-55-136 layout (Example 9, Case A)', () => {
  const lot = (id: string, grantDate: string, vestDate: string, quantity: number, exercisePrice: number): StockCompGrant => ({
    id,
    type: 'option',
    grantDate,
    quantity,
    exercisePrice,
    expirationDate: `${Number(grantDate.slice(0, 4)) + 10}${grantDate.slice(4)}`,
    fairValuePerUnit: 10,
    tranches: [{ vestDate, quantity }],
  })
  const r = stockCompensationReport({
    policy: { attribution: 'graded', forfeitures: 'as-occur' },
    grants: [
      lot('a', '2026-01-01', '2027-01-01', 800, 36),
      lot('b', '2030-06-01', '2032-06-01', 80, 59),
      lot('c1', '2025-01-01', '2026-01-01', 1_780, 40),
      lot('c2', '2029-01-01', '2033-01-01', 2_000, 45.5),
      lot('d', '2031-03-01', '2035-03-01', 950, 60),
    ],
    events: [
      { type: 'exercise', grantId: 'a', date: '2031-06-01', quantity: 800, sharePrice: 65 },
      { type: 'forfeit', grantId: 'b', date: '2031-03-01', quantity: 80 },
    ],
    report: { ...years('2031-01-01', '2031-12-31'), sharePriceAtEnd: 65 },
  })
  const rf = r.optionRollForwards[0]
  it('reproduces the published rows: 4,660 at $42, +950 at $60, −800 at $36, −80 at $59, 4,730 outstanding', () => {
    expect(rf.outstandingBeginning).toEqual({ units: 4_660, weightedAverageExercisePrice: 42 })
    expect(rf.granted).toEqual({ units: 950, weightedAverageExercisePrice: 60 })
    expect(rf.exercised).toEqual({ units: 800, weightedAverageExercisePrice: 36 })
    expect(rf.forfeited).toEqual({ units: 80, weightedAverageExercisePrice: 59 })
    expect(rf.outstandingEnding.units).toBe(4_730)
  })
  it('the ending weighted-average price follows from the rows ($219,200 ÷ 4,730 = $46.3425; the illustration prints $47)', () => {
    expect(rf.outstandingEnding.weightedAverageExercisePrice).toBe(46.3425)
    expect(rf.outstandingEnding.aggregateIntrinsicValue).toBe(88_250) // 4,730 × ($65 − $46.3425)
    expect(rf.exercisableEnding).toMatchObject({ units: 1_780, weightedAverageExercisePrice: 40, aggregateIntrinsicValue: 44_500 })
    const intrinsic = r.disclosures.find((d) => d.item === 'Total intrinsic value of awards exercised or settled')
    expect(intrinsic?.value).toBe(23_200) // 800 × ($65 − $36)
  })
})

describe('invariants', () => {
  const grant: StockCompGrant = {
    id: 'g',
    type: 'option',
    grantDate: '2026-03-15',
    quantity: 4_800,
    exercisePrice: 1,
    expirationDate: '2036-03-15',
    fairValuePerUnit: 0.6312,
    tranches: tranchesFromSchedule({ quantity: 4_800, start: '2026-03-15', months: 48, cliffMonths: 12 }),
  }
  const base: StockCompInput = {
    policy: { attribution: 'graded', forfeitures: 'as-occur' },
    grants: [grant],
    report: { from: '2026-01-01', to: '2030-12-31', frequency: 'month' },
  }

  it('monthly periods sum exactly to the grant-date value once fully vested', () => {
    const r = stockCompensationReport(base)
    expect(r.periods).toHaveLength(60)
    expect(r.totalExpense).toBe(3_029.76)
    expect(r.periods.reduce((s, p) => Math.round((s + p.expense) * 100) / 100, 0)).toBe(r.totalExpense)
  })

  it('graded front-loads relative to straight-line; both reach the same total', () => {
    const graded = stockCompensationReport(base)
    const straight = stockCompensationReport({ ...base, policy: { attribution: 'straight-line', forfeitures: 'as-occur' } })
    expect(graded.periods[11].cumulative).toBeGreaterThan(straight.periods[11].cumulative)
    expect(straight.totalExpense).toBe(graded.totalExpense)
  })

  it('a later forfeiture leaves earlier periods unchanged and reverses cost for the unvested units (as-occur)', () => {
    const events: StockCompEvent[] = [{ type: 'forfeit', grantId: 'g', date: '2027-01-10', quantity: 4_800 }]
    const before = stockCompensationReport(base)
    const after = stockCompensationReport({ ...base, events })
    expect(after.periods.slice(0, 12)).toEqual(before.periods.slice(0, 12))
    expect(after.totalExpense).toBe(0)
  })

  it('a forfeit without a quantity (a termination) forfeits every unvested unit and keeps vested cost', () => {
    const r = stockCompensationReport({ ...base, events: [{ type: 'forfeit', grantId: 'g', date: '2027-09-20' }] })
    // 1,200 at the cliff plus six monthly tranches of 100 had vested: 1,800 × $0.6312.
    expect(r.totalExpense).toBe(1_136.16)
    expect(r.optionRollForwards[0].forfeited.units).toBe(3_000)
  })

  it('a termination deadline shortens the remaining term of the vested units', () => {
    const r = stockCompensationReport({
      ...base,
      events: [{ type: 'forfeit', grantId: 'g', date: '2027-09-20', exerciseDeadline: '2027-12-19' }],
      report: { from: '2027-01-01', to: '2027-09-30', frequency: 'year' },
    })
    expect(r.optionRollForwards[0].outstandingEnding.weightedAverageRemainingTermYears).toBe(0.22)
  })

  it('cancellation without replacement recognizes the unrecognized cost at once (ASC 718-20-35-9)', () => {
    const r = stockCompensationReport({ ...base, events: [{ type: 'cancel', grantId: 'g', date: '2027-06-30' }] })
    const june = r.periods.find((p) => p.label === '2027-06')!
    expect(june.cumulative).toBe(3_029.76)
    expect(r.optionRollForwards[0].cancelled.units).toBe(4_800)
    expect(r.unrecognizedCost).toBe(0)
  })

  it('acceleration vests the latest tranches now and recognizes their remaining cost', () => {
    const r = stockCompensationReport({ ...base, events: [{ type: 'modify', grantId: 'g', date: '2028-03-15', kind: 'accelerate' }] })
    const march = r.periods.find((p) => p.label === '2028-03')!
    expect(march.cumulative).toBe(3_029.76)
  })

  it('quarterly fiscal periods (July year start) label FY by end year', () => {
    const r = stockCompensationReport({ ...base, report: { from: '2026-07-01', to: '2027-06-30', frequency: 'quarter', fiscalYearStartMonth: 7 } })
    expect(r.periods.map((p) => p.label)).toEqual(['FY2027-Q1', 'FY2027-Q2', 'FY2027-Q3', 'FY2027-Q4'])
  })

  it('reports unrecognized cost and its weighted-average recognition period', () => {
    const r = stockCompensationReport({ ...base, report: { from: '2026-01-01', to: '2026-12-31', frequency: 'year' } })
    expect(r.unrecognizedCost).toBeCloseTo(3_029.76 - r.totalExpense, 2)
    expect(r.weightedAverageRecognitionYears).toBeGreaterThan(0)
    expect(r.needsReview).toBe(true)
  })

  it('RSUs measure at the share price and appear in the nonvested table', () => {
    const r = stockCompensationReport({
      ...base,
      grants: [{ id: 'r', type: 'rsu', grantDate: '2026-01-01', quantity: 1_000, valuation: { sharePrice: 2.5 }, tranches: tranchesFromSchedule({ quantity: 1_000, start: '2026-01-01', months: 12, frequencyMonths: 12 }) }],
      report: years('2026-01-01', '2027-12-31'),
    })
    expect(r.valuations[0].fairValuePerUnit).toEqual([2.5])
    expect(r.totalExpense).toBe(2_500)
    expect(r.nonvestedRollForward?.granted).toEqual({ units: 1_000, weightedAverageGrantDateFairValue: 2.5 })
    expect(r.nonvestedRollForward?.vested.units).toBe(1_000)
    expect(r.nonvestedRollForward?.nonvestedEnding.units).toBe(0)
  })

  const simple = (over: Partial<StockCompGrant> = {}): StockCompGrant => ({
    id: 's',
    type: 'option',
    grantDate: '2025-01-01',
    quantity: 100,
    exercisePrice: 1,
    expirationDate: '2035-01-01',
    fairValuePerUnit: 1,
    tranches: [{ vestDate: '2027-01-01', quantity: 100 }],
    ...over,
  })

  it('units vest on vestDate itself: the day before, they are neither exercisable nor counted as vested', () => {
    const run = (date: string) =>
      stockCompensationReport({
        ...base,
        grants: [simple()],
        events: [{ type: 'exercise', grantId: 's', date, quantity: 100 }],
        report: years('2025-01-01', '2027-12-31'),
      })
    expect(() => run('2026-12-31')).toThrow(/vested outstanding/)
    expect(run('2027-01-01').optionRollForwards[0].exercised.units).toBe(100)
    const r = stockCompensationReport({ ...base, grants: [simple({ type: 'rsu', exercisePrice: undefined })], report: years('2026-01-01', '2026-12-31') })
    expect(r.nonvestedRollForward?.vested.units).toBe(0)
    expect(r.totalExpense).toBe(50) // the second year of service is fully attributed by Dec 31
  })

  it('a later partial acceleration leaves earlier periods unchanged under estimated forfeitures', () => {
    const grant = simple({ forfeitureEstimates: [{ asOf: '2025-01-01', expectedToVest: 80 }] })
    const policy = { attribution: 'graded' as const, forfeitures: 'estimate' as const }
    const report = years('2025-01-01', '2026-12-31')
    const forfeit: StockCompEvent = { type: 'forfeit', grantId: 's', date: '2025-03-01', quantity: 20 }
    const before = stockCompensationReport({ policy, grants: [grant], events: [forfeit], report })
    const after = stockCompensationReport({
      policy,
      grants: [grant],
      events: [forfeit, { type: 'modify', grantId: 's', date: '2026-01-01', kind: 'accelerate', quantity: 40 }],
      report,
    })
    expect(after.periods[0]).toEqual(before.periods[0])
    expect(after.periods[0].expense).toBe(40) // 80 expected × $1 × 365/730
  })

  it('a partial cancellation under straight-line recognizes the cancelled units at once', () => {
    const r = stockCompensationReport({
      policy: { attribution: 'straight-line', forfeitures: 'as-occur' },
      grants: [simple()],
      events: [{ type: 'cancel', grantId: 's', date: '2026-01-01', quantity: 50 }],
      report: years('2025-01-01', '2026-01-01'),
    })
    // $50 for the cancelled half plus 366/730 of the remaining $50.
    expect(r.totalExpense).toBe(75.07)
  })

  it('dated histories use the latest date, whatever the input order', () => {
    const r = stockCompensationReport({
      policy: { attribution: 'graded', forfeitures: 'as-occur' },
      grants: [
        simple({
          type: 'sar',
          settlement: 'cash',
          tranches: [{ vestDate: '2026-01-01', quantity: 100 }],
          remeasurements: [
            { date: '2025-12-31', fairValuePerUnit: 10 },
            { date: '2025-06-30', fairValuePerUnit: 6 },
          ],
        }),
      ],
      report: years('2025-01-01', '2025-12-31'),
    })
    expect(r.totalExpense).toBe(1_000)
  })

  it('units whose performance condition is not probable at vesting cannot be exercised and roll into forfeited', () => {
    const grant = simple({ performance: [{ asOf: '2025-01-01', probable: false }] })
    const reportSpec = years('2025-01-01', '2027-12-31')
    expect(() =>
      stockCompensationReport({ ...base, grants: [grant], events: [{ type: 'exercise', grantId: 's', date: '2027-06-01', quantity: 1 }], report: reportSpec }),
    ).toThrow(/vested outstanding/)
    const r = stockCompensationReport({ ...base, grants: [grant], report: reportSpec })
    expect(r.optionRollForwards[0].forfeited.units).toBe(100)
    expect(r.optionRollForwards[0].outstandingEnding.units).toBe(0)
  })

  it('fixes the performance outcome at vesting and allocates it in whole units', () => {
    const two = { tranches: [{ vestDate: '2026-01-01', quantity: 50 }, { vestDate: '2026-01-01', quantity: 50 }] }
    const late = simple({ ...two, performance: [{ asOf: '2025-01-01', probable: false }, { asOf: '2026-06-01', probable: true }] })
    const r = stockCompensationReport({ ...base, grants: [late], report: years('2025-01-01', '2026-12-31') })
    expect(r.totalExpense).toBe(0)
    expect(r.optionRollForwards[0].outstandingEnding.units).toBe(0)
    const partial = simple({ ...two, performance: [{ asOf: '2025-01-01', probable: true, quantity: 51 }] })
    const p = stockCompensationReport({ ...base, grants: [partial], report: years('2025-01-01', '2026-12-31') })
    expect(p.optionRollForwards[0].outstandingEnding.units).toBe(51)
    expect(p.totalExpense).toBe(51)
    expect(() =>
      stockCompensationReport({ ...base, grants: [partial], events: [{ type: 'exercise', grantId: 's', date: '2026-02-01', quantity: 52 }], report: years('2025-01-01', '2026-12-31') }),
    ).toThrow(/vested outstanding/)
  })

  it('counts an assessment dated on the vest date, freezes cancelled units, and leaves future grants out of unrecognized cost', () => {
    const onTheDay = simple({ performance: [{ asOf: '2025-01-01', probable: false }, { asOf: '2027-01-01', probable: true }] })
    const r = stockCompensationReport({ ...base, grants: [onTheDay], report: years('2025-01-01', '2027-12-31') })
    expect(r.optionRollForwards[0].outstandingEnding.units).toBe(100)
    expect(r.totalExpense).toBe(100)
    const cancelled = simple({ performance: [{ asOf: '2025-01-01', probable: true }, { asOf: '2026-06-01', probable: false }] })
    const c = stockCompensationReport({
      ...base,
      grants: [cancelled],
      events: [{ type: 'cancel', grantId: 's', date: '2026-01-01' }],
      report: years('2025-01-01', '2027-12-31'),
    })
    expect(c.totalExpense).toBe(100)
    const future = stockCompensationReport({ ...base, grants: [grant, simple({ grantDate: '2027-01-01', tranches: [{ vestDate: '2028-01-01', quantity: 100 }] })], report: years('2026-01-01', '2026-12-31') })
    const alone = stockCompensationReport({ ...base, report: years('2026-01-01', '2026-12-31') })
    expect(future.unrecognizedCost).toBe(alone.unrecognizedCost)
  })

  it('keeps earlier vested allocations fixed as later tranches vest', () => {
    const g3 = simple({
      quantity: 20,
      tranches: [{ vestDate: '2026-01-01', quantity: 6 }, { vestDate: '2027-01-01', quantity: 7 }, { vestDate: '2028-01-01', quantity: 7 }],
      performance: [{ asOf: '2025-01-01', probable: true, quantity: 2 }],
    })
    const ex = (date: string): StockCompEvent => ({ type: 'exercise', grantId: 's', date, quantity: 1 })
    const run = (events: StockCompEvent[]) => stockCompensationReport({ ...base, grants: [g3], events, report: years('2025-01-01', '2028-12-31') })
    expect(run([ex('2026-01-02'), ex('2028-01-02')]).optionRollForwards[0].outstandingEnding.units).toBe(0)
    expect(() => run([ex('2026-01-02'), ex('2027-01-02'), ex('2028-01-02')])).toThrow(/vested outstanding/)
  })

  it('rejects a negative fair-value override even when other tranches use the model', () => {
    const g2 = simple({
      type: 'rsu',
      exercisePrice: undefined,
      fairValuePerUnit: undefined,
      valuation: { sharePrice: 1 },
      tranches: [{ vestDate: '2026-01-01', quantity: 50, fairValuePerUnit: -2 }, { vestDate: '2027-01-01', quantity: 50 }],
    })
    expect(() => stockCompensationReport({ ...base, grants: [g2], report: years('2025-01-01', '2025-12-31') })).toThrow(/fairValuePerUnit/)
  })

  it('a latest-first forfeiture keeps the earlier tranches vesting in full', () => {
    const g2 = simple({ tranches: [{ vestDate: '2026-01-01', quantity: 50 }, { vestDate: '2027-01-01', quantity: 50 }] })
    const r = stockCompensationReport({
      ...base,
      grants: [g2],
      events: [
        { type: 'forfeit', grantId: 's', date: '2025-06-01', quantity: 40, allocation: 'latest-first' },
        { type: 'exercise', grantId: 's', date: '2026-02-01', quantity: 50 },
      ],
      report: years('2025-01-01', '2026-12-31'),
    })
    expect(r.optionRollForwards[0].exercised.units).toBe(50)
  })

  it('a partial acceleration adds incremental value only to the accelerated units', () => {
    const r = stockCompensationReport({
      ...base,
      grants: [simple()],
      events: [{ type: 'modify', grantId: 's', date: '2026-01-01', kind: 'accelerate', quantity: 20, fairValueBefore: 1, fairValueAfter: 2 }],
      report: years('2025-01-01', '2027-12-31'),
    })
    expect(r.modifications[0]).toMatchObject({ unitsAffected: 20, incrementalCost: 20 })
    expect(r.totalExpense).toBe(120)
  })

  it('an award vested at grant can be exercised that day and costs its full value at once', () => {
    const r = stockCompensationReport({
      ...base,
      grants: [simple({ tranches: [{ vestDate: '2025-01-01', quantity: 100 }] })],
      events: [{ type: 'exercise', grantId: 's', date: '2025-01-01', quantity: 100, sharePrice: 3 }],
      report: { from: '2025-01-01', to: '2025-01-31', frequency: 'month' },
    })
    expect(r.totalExpense).toBe(100)
    expect(r.optionRollForwards[0].exercised.units).toBe(100)
  })

  it('expense uses the same whole vested units as the share table', () => {
    const g2 = simple({
      fairValuePerUnit: undefined,
      tranches: [{ vestDate: '2026-01-01', quantity: 50, fairValuePerUnit: 100 }, { vestDate: '2026-01-01', quantity: 50, fairValuePerUnit: 1_000 }],
      performance: [{ asOf: '2025-01-01', probable: true, quantity: 51 }],
    })
    const r = stockCompensationReport({ ...base, grants: [g2], report: years('2025-01-01', '2026-12-31') })
    expect(r.totalExpense).toBe(27_600) // 26 × $100 + 25 × $1,000
    expect(r.optionRollForwards[0].outstandingEnding.units).toBe(51)
  })

  it('a cash-settled SAR vested at grant costs nothing before its grant date', () => {
    const r = stockCompensationReport({
      policy: { attribution: 'straight-line', forfeitures: 'as-occur' },
      grants: [simple({ type: 'sar', settlement: 'cash', tranches: [{ vestDate: '2025-01-01', quantity: 100 }] })],
      report: { from: '2025-01-01', to: '2025-01-31', frequency: 'month' },
    })
    expect(r.totalExpense).toBe(100)
  })

  it('a same-day repricing after an exercise leaves the exercised row at the old price', () => {
    const r = stockCompensationReport({
      ...base,
      grants: [simple({ tranches: [{ vestDate: '2025-06-01', quantity: 100 }] })],
      events: [
        { type: 'exercise', grantId: 's', date: '2025-07-01', quantity: 40, sharePrice: 3 },
        { type: 'modify', grantId: 's', date: '2025-07-01', kind: 'reprice', fairValueBefore: 1, fairValueAfter: 1, newExercisePrice: 2 },
      ],
      report: years('2025-01-01', '2025-12-31'),
    })
    expect(r.optionRollForwards[0].exercised).toEqual({ units: 40, weightedAverageExercisePrice: 1 })
    expect(r.disclosures.find((d) => d.item.startsWith('Total intrinsic value'))?.value).toBe(80)
  })

  it('rejects malformed forfeiture estimates and performance quantities', () => {
    const two = { tranches: [{ vestDate: '2026-01-01', quantity: 50 }, { vestDate: '2027-01-01', quantity: 50 }] }
    const run = (g: StockCompGrant) => stockCompensationReport({ policy: { attribution: 'graded', forfeitures: 'estimate' }, grants: [g], report: years('2025-01-01', '2025-12-31') })
    expect(() => run(simple({ ...two, forfeitureEstimates: [{ asOf: '2025-01-01', expectedToVestByTranche: [40] }] }))).toThrow(/one entry per tranche/)
    expect(() => run(simple({ forfeitureEstimates: [{ asOf: '2025-01-01', annualRate: 1.5 }] }))).toThrow(/annualRate/)
    expect(() => run(simple({ forfeitureEstimates: [{ asOf: '2025-01-01', expectedToVest: -1 }] }))).toThrow(/expectedToVest/)
    expect(() => run(simple({ performance: [{ asOf: '2025-01-01', probable: true, quantity: 101 }] }))).toThrow(/performance quantity/)
  })

  it('counts units repriced at the repricing date even when exercised later in the period', () => {
    const r = stockCompensationReport({
      ...base,
      grants: [simple({ tranches: [{ vestDate: '2025-06-01', quantity: 100 }] })],
      events: [
        { type: 'modify', grantId: 's', date: '2025-07-01', kind: 'reprice', fairValueBefore: 0.5, fairValueAfter: 0.8, newExercisePrice: 0.5 },
        { type: 'exercise', grantId: 's', date: '2025-09-01', quantity: 100, sharePrice: 2 },
      ],
      report: years('2025-01-01', '2025-12-31'),
    })
    expect(r.optionRollForwards[0].repricedUnits).toBe(100)
    expect(r.optionRollForwards[0].exercised).toEqual({ units: 100, weightedAverageExercisePrice: 0.5 })
  })

  it('IFRS 2 mode refuses the US GAAP-only elections', () => {
    expect(() => stockCompensationReport({ ...base, framework: 'ifrs' })).toThrow(/as-they-occur/)
    expect(() => stockCompensationReport({ ...base, framework: 'ifrs', policy: { attribution: 'straight-line', forfeitures: 'estimate' } })).toThrow(/graded/)
  })

  it('rejects malformed input with named errors', () => {
    expect(() => stockCompensationReport({ ...base, grants: [{ ...grant, quantity: 10 }] })).toThrow(/sum to quantity/)
    expect(() => stockCompensationReport({ ...base, events: [{ type: 'exercise', grantId: 'g', date: '2026-04-01', quantity: 1 }] })).toThrow(/vested outstanding/)
    expect(() => stockCompensationReport({ ...base, events: [{ type: 'forfeit', grantId: 'nope', date: '2026-04-01', quantity: 1 }] })).toThrow(/unknown grant/)
    expect(() => stockCompensationReport({ policy: base.policy, grants: [], report: base.report })).toThrow(RangeError)
  })
})

describe('Early exercise of unvested options (ASC 718-10-55-31(a))', () => {
  // Fictional: 4,800 options at $1, a 12-month cliff then monthly vesting, $0.6312 grant-date
  // fair value; the holder exercises every option two weeks after grant.
  const grant: StockCompGrant = {
    id: 'early',
    type: 'option',
    grantDate: '2026-03-15',
    quantity: 4_800,
    exercisePrice: 1,
    expirationDate: '2036-03-15',
    fairValuePerUnit: 0.6312,
    tranches: tranchesFromSchedule({ quantity: 4_800, start: '2026-03-15', months: 48, cliffMonths: 12 }),
  }
  const early: StockCompEvent = { type: 'early-exercise', grantId: 'early', date: '2026-04-01', quantity: 4_800, sharePrice: 1 }
  const run = (events: StockCompEvent[], from: string, to: string) =>
    stockCompensationReport({
      policy: { attribution: 'graded', forfeitures: 'as-occur' },
      grants: [grant],
      events,
      report: { from, to, frequency: 'year' },
    })
  it('is not substantive: expense follows the original vesting, unchanged', () => {
    const plain = run([], '2026-01-01', '2030-12-31')
    const r = run([early], '2026-01-01', '2030-12-31')
    expect(r.periods).toEqual(plain.periods)
    expect(r.totalExpense).toBe(3_029.76)
  })
  it('records the $4,800 received as a liability; the shares stay unvested options', () => {
    const r = run([early], '2026-01-01', '2026-12-31')
    expect(r.earlyExercise).toEqual([
      {
        grantId: 'early',
        exercisedUnits: 4_800,
        cashReceived: 4_800,
        liabilityBeginning: 0,
        liabilityEnding: 4_800,
        unvestedSharesEnding: 4_800,
        vestedUnits: 0,
        reclassifiedToEquity: 0,
        repurchasedUnits: 0,
        liabilityReleased: 0,
      },
    ])
    expect(r.optionRollForwards[0].exercised.units).toBe(0)
    expect(r.optionRollForwards[0].outstandingEnding.units).toBe(4_800)
  })
  it('reclassifies the liability to equity as shares vest and counts them exercised then', () => {
    // 2027: the 1,200-share cliff on March 15, then 100 a month from April 15 to December 15.
    const r = run([early], '2027-01-01', '2027-12-31')
    expect(r.earlyExercise[0]).toMatchObject({ liabilityBeginning: 4_800, vestedUnits: 2_100, reclassifiedToEquity: 2_100, liabilityEnding: 2_700, unvestedSharesEnding: 2_700 })
    const rf = r.optionRollForwards[0]
    expect(rf.exercised).toEqual({ units: 2_100, weightedAverageExercisePrice: 1 })
    expect(rf.outstandingEnding.units).toBe(2_700)
    expect(rf.exercisableEnding.units).toBe(0)
  })
  it('a termination repurchases the unvested shares and releases their liability', () => {
    const r = run([early, { type: 'forfeit', grantId: 'early', date: '2027-09-20' }], '2027-01-01', '2027-12-31')
    expect(r.earlyExercise[0]).toMatchObject({ vestedUnits: 1_800, reclassifiedToEquity: 1_800, repurchasedUnits: 3_000, liabilityReleased: 3_000, liabilityEnding: 0 })
    expect(run([early, { type: 'forfeit', grantId: 'early', date: '2027-09-20' }], '2026-01-01', '2030-12-31').totalExpense).toBe(1_136.16)
  })
  it('an accelerated early-exercised share vests, and is exercised, at the acceleration', () => {
    const r = run([early, { type: 'modify', grantId: 'early', date: '2026-06-01', kind: 'accelerate', quantity: 1_000 }], '2026-01-01', '2026-12-31')
    expect(r.earlyExercise[0]).toMatchObject({ vestedUnits: 1_000, liabilityEnding: 3_800, unvestedSharesEnding: 3_800 })
    expect(r.optionRollForwards[0].exercised.units).toBe(1_000)
  })
  it('a partial early exercise leaves the rest exercisable as options when they vest', () => {
    const r = run([{ ...early, quantity: 1_000 }], '2027-01-01', '2027-03-31')
    // The cliff vests 1,200 on March 15: the 1,000 early-exercised shares and 200 options.
    expect(r.earlyExercise[0]).toMatchObject({ vestedUnits: 1_000, liabilityEnding: 0 })
    expect(r.optionRollForwards[0].exercisableEnding.units).toBe(200)
  })
  const small = (tranches: StockCompGrant['tranches'], exercisePrice = 4): StockCompGrant => ({
    id: 's',
    type: 'option',
    grantDate: '2026-01-01',
    quantity: tranches.reduce((n, t) => n + t.quantity, 0),
    exercisePrice,
    expirationDate: '2036-01-01',
    fairValuePerUnit: 1,
    tranches,
  })
  const runSmall = (g: StockCompGrant, events: StockCompEvent[], from: string, to: string) =>
    stockCompensationReport({ policy: { attribution: 'graded', forfeitures: 'as-occur' }, grants: [g], events, report: { from, to, frequency: 'year' } })
  it('each balance uses the lots held on its date: a later lot at a repriced $6 leaves the first year at $400', () => {
    const g = small([{ vestDate: '2029-01-01', quantity: 200 }])
    const events: StockCompEvent[] = [
      { type: 'early-exercise', grantId: 's', date: '2026-03-01', quantity: 100 },
      { type: 'modify', grantId: 's', date: '2027-02-01', kind: 'reprice', fairValueBefore: 1, fairValueAfter: 1, newExercisePrice: 6 },
      { type: 'early-exercise', grantId: 's', date: '2027-03-01', quantity: 100 },
    ]
    expect(runSmall(g, events, '2026-01-01', '2026-12-31').earlyExercise[0].liabilityEnding).toBe(400)
    const y2 = runSmall(g, events, '2027-01-01', '2027-12-31').earlyExercise[0]
    expect(y2).toMatchObject({ liabilityBeginning: 400, cashReceived: 600, liabilityEnding: 1_000 })
  })
  const pricedLots: StockCompEvent[] = [
    { type: 'early-exercise', grantId: 's', date: '2026-03-01', quantity: 100 },
    { type: 'modify', grantId: 's', date: '2026-04-01', kind: 'reprice', fairValueBefore: 1, fairValueAfter: 1, newExercisePrice: 6 },
    { type: 'early-exercise', grantId: 's', date: '2026-05-01', quantity: 100 },
  ]
  it('outstanding balances retain paid lot prices and calculate intrinsic value per lot', () => {
    const g = small([{ vestDate: '2029-01-01', quantity: 200 }])
    const report = (sharePriceAtEnd: number) => stockCompensationReport({
      policy: { attribution: 'graded', forfeitures: 'as-occur' }, grants: [g], events: pricedLots,
      report: { ...years('2027-01-01', '2027-12-31'), sharePriceAtEnd },
    }).optionRollForwards[0]
    const ten = report(10)
    expect(ten.outstandingBeginning).toEqual({ units: 200, weightedAverageExercisePrice: 5 })
    expect(ten.outstandingEnding).toMatchObject({ units: 200, weightedAverageExercisePrice: 5, aggregateIntrinsicValue: 1_000 })
    // At $5 only the 100 options already paid at $4 are in the money.
    expect(report(5).outstandingEnding.aggregateIntrinsicValue).toBe(100)
  })
  it.each(['forfeit', 'cancel'] as const)('%s rows retain the prices paid for early lots', (type) => {
    const g = small([{ vestDate: '2029-01-01', quantity: 200 }])
    const r = runSmall(g, [...pricedLots, { type, grantId: 's', date: '2027-03-01', quantity: 200 }], '2027-01-01', '2027-12-31')
    const row = type === 'forfeit' ? r.optionRollForwards[0].forfeited : r.optionRollForwards[0].cancelled
    expect(row).toEqual({ units: 200, weightedAverageExercisePrice: 5 })
    expect(r.optionRollForwards[0].outstandingEnding.units).toBe(0)
  })
  it('a partial repurchase reports the removed oldest lot at its paid price', () => {
    const g = small([{ vestDate: '2029-01-01', quantity: 200 }])
    const r = runSmall(g, [...pricedLots, { type: 'forfeit', grantId: 's', date: '2027-03-01', quantity: 50 }], '2027-01-01', '2027-12-31')
    expect(r.optionRollForwards[0].forfeited).toEqual({ units: 50, weightedAverageExercisePrice: 4 })
    expect(r.optionRollForwards[0].outstandingEnding).toMatchObject({ units: 150, weightedAverageExercisePrice: 5.3333 })
  })
  it('a performance shortfall removes early lots at their paid prices', () => {
    const g = { ...small([{ vestDate: '2027-01-01', quantity: 200 }]),
      performance: [{ asOf: '2026-01-01', probable: true, quantity: 50 }],
    }
    const r = runSmall(g, pricedLots, '2027-01-01', '2027-12-31').optionRollForwards[0]
    expect(r.forfeited).toEqual({ units: 150, weightedAverageExercisePrice: 5 })
    expect(r.exercised).toEqual({ units: 50, weightedAverageExercisePrice: 5 })
  })
  it('a Method 2 forfeiture retains the paid prices after the original vest date', () => {
    const g = small([{ vestDate: '2027-01-01', quantity: 200 }])
    const r = runSmall(g, [...pricedLots,
      { type: 'modify', grantId: 's', date: '2026-06-01', kind: 'change-vesting', newTranches: [{ vestDate: '2030-01-01', quantity: 200 }] },
      { type: 'forfeit', grantId: 's', date: '2028-03-01', quantity: 200 },
    ], '2028-01-01', '2028-12-31')
    expect(r.optionRollForwards[0].forfeited).toEqual({ units: 200, weightedAverageExercisePrice: 5 })
  })
  it('a forfeiture takes options not early-exercised from every tranche before repurchasing shares', () => {
    const g = small([
      { vestDate: '2027-01-01', quantity: 100 },
      { vestDate: '2028-01-01', quantity: 100 },
    ])
    const r = runSmall(
      g,
      [
        { type: 'early-exercise', grantId: 's', date: '2026-03-01', quantity: 100 },
        { type: 'forfeit', grantId: 's', date: '2026-06-01', quantity: 100 },
      ],
      '2026-01-01',
      '2026-12-31',
    )
    expect(r.earlyExercise[0]).toMatchObject({ repurchasedUnits: 0, liabilityEnding: 400, unvestedSharesEnding: 100 })
  })
  it('a repurchase of early-exercised shares takes only those shares', () => {
    const g = small([{ vestDate: '2029-01-01', quantity: 100 }])
    const r = runSmall(
      g,
      [
        { type: 'early-exercise', grantId: 's', date: '2026-03-01', quantity: 60 },
        { type: 'forfeit', grantId: 's', date: '2026-04-01', quantity: 20, earlyExercised: true },
      ],
      '2026-01-01',
      '2026-12-31',
    )
    expect(r.earlyExercise[0]).toMatchObject({ repurchasedUnits: 20, liabilityReleased: 80, unvestedSharesEnding: 40 })
    expect(r.optionRollForwards[0].outstandingEnding.units).toBe(80)
  })
  it('shares a performance shortfall leaves unvested are repurchased at vesting', () => {
    const g: StockCompGrant = { ...small([{ vestDate: '2027-01-01', quantity: 100 }]), performance: [{ asOf: '2026-01-01', probable: true, quantity: 50 }] }
    const r = runSmall(g, [{ type: 'early-exercise', grantId: 's', date: '2026-03-01', quantity: 100 }], '2027-01-01', '2027-12-31')
    expect(r.earlyExercise[0]).toMatchObject({ vestedUnits: 50, reclassifiedToEquity: 200, repurchasedUnits: 50, liabilityReleased: 200, liabilityEnding: 0 })
  })
  it('a repurchase after a vesting extension, past the original vest date, takes the early-exercised shares', () => {
    const g = small([{ vestDate: '2027-01-01', quantity: 100 }])
    const r = runSmall(
      g,
      [
        { type: 'early-exercise', grantId: 's', date: '2026-03-01', quantity: 60 },
        { type: 'modify', grantId: 's', date: '2026-06-01', kind: 'change-vesting', newTranches: [{ vestDate: '2028-01-01', quantity: 100 }] },
        { type: 'forfeit', grantId: 's', date: '2027-03-01', quantity: 20, earlyExercised: true },
      ],
      '2027-01-01',
      '2027-12-31',
    )
    expect(r.earlyExercise[0]).toMatchObject({ repurchasedUnits: 20, liabilityEnding: 160 })
  })
  it('an acceleration after a forfeiture vests the surviving early-exercised shares', () => {
    const g = small([{ vestDate: '2029-01-01', quantity: 100 }])
    const r = runSmall(
      g,
      [
        { type: 'early-exercise', grantId: 's', date: '2026-03-01', quantity: 60 },
        { type: 'forfeit', grantId: 's', date: '2026-04-01', quantity: 50 },
        { type: 'modify', grantId: 's', date: '2026-05-01', kind: 'accelerate', quantity: 25 },
      ],
      '2026-01-01',
      '2026-12-31',
    )
    // 40 unexercised options and 10 shares go first; the 25 accelerated units are early-exercised shares.
    expect(r.earlyExercise[0]).toMatchObject({ repurchasedUnits: 10, liabilityReleased: 40, vestedUnits: 25, unvestedSharesEnding: 25 })
    expect(r.optionRollForwards[0].exercised.units).toBe(25)
  })
  it('an acceleration with incremental value includes the early-exercised shares it vests', () => {
    const g = small([{ vestDate: '2029-01-01', quantity: 100 }])
    const r = runSmall(
      g,
      [
        { type: 'early-exercise', grantId: 's', date: '2026-03-01', quantity: 100 },
        { type: 'modify', grantId: 's', date: '2026-05-01', kind: 'accelerate', fairValueBefore: 1, fairValueAfter: 2 },
      ],
      '2026-01-01',
      '2026-12-31',
    )
    expect(r.modifications[0]).toMatchObject({ unitsAffected: 100, incrementalCost: 100 })
    expect(r.totalExpense).toBe(200)
  })
  it('a same-day repricing after an acceleration leaves the already-exercised shares out', () => {
    const g = small([{ vestDate: '2029-01-01', quantity: 100 }])
    const r = runSmall(
      g,
      [
        { type: 'early-exercise', grantId: 's', date: '2026-03-01', quantity: 100 },
        { type: 'modify', grantId: 's', date: '2026-05-01', kind: 'accelerate' },
        { type: 'modify', grantId: 's', date: '2026-05-01', kind: 'reprice', fairValueBefore: 1, fairValueAfter: 2, newExercisePrice: 1 },
      ],
      '2026-01-01',
      '2026-12-31',
    )
    expect(r.modifications[1].unitsAffected).toBe(0)
    expect(r.totalExpense).toBe(100)
  })
  it('intrinsic value is computed lot by lot: an underwater lot does not offset another', () => {
    const g = small([{ vestDate: '2027-01-01', quantity: 100 }], 2)
    const r = runSmall(
      g,
      [
        { type: 'early-exercise', grantId: 's', date: '2026-03-01', quantity: 50, sharePrice: 4 },
        { type: 'early-exercise', grantId: 's', date: '2026-04-01', quantity: 50, sharePrice: 1 },
      ],
      '2027-01-01',
      '2027-12-31',
    )
    expect(r.disclosures.find((x) => x.item === 'Total intrinsic value of awards exercised or settled')!.value).toBe(100)
  })
  it('a repurchase of one lot releases that lot’s price', () => {
    // 100 shares at $4, then the rest repriced to $2 and 100 more: buying back the second lot
    // releases 100 × $2.
    const g = small([
      { vestDate: '2027-01-01', quantity: 100 },
      { vestDate: '2028-01-01', quantity: 100 },
    ])
    const r = runSmall(
      g,
      [
        { type: 'early-exercise', grantId: 's', date: '2026-03-01', quantity: 100 },
        { type: 'modify', grantId: 's', date: '2026-04-01', kind: 'reprice', fairValueBefore: 1, fairValueAfter: 1, newExercisePrice: 2 },
        { type: 'early-exercise', grantId: 's', date: '2026-05-01', quantity: 100 },
        { type: 'forfeit', grantId: 's', date: '2026-06-01', quantity: 100, earlyExercised: true, earlyExercisedOn: '2026-05-01' },
      ],
      '2026-01-01',
      '2026-12-31',
    )
    expect(r.earlyExercise[0]).toMatchObject({ repurchasedUnits: 100, liabilityReleased: 200, liabilityEnding: 400 })
  })
  it('a vesting change keeps early-exercised shares in the earliest positions', () => {
    // 1,000 options vesting together, 500 early-exercised, rescheduled into two annual halves:
    // the early-exercised 500 take the first.
    const g = small([{ vestDate: '2027-01-01', quantity: 1_000 }])
    const r = runSmall(
      g,
      [
        { type: 'early-exercise', grantId: 's', date: '2026-03-01', quantity: 500 },
        {
          type: 'modify',
          grantId: 's',
          date: '2026-06-01',
          kind: 'change-vesting',
          newTranches: [
            { vestDate: '2027-01-01', quantity: 500 },
            { vestDate: '2028-01-01', quantity: 500 },
          ],
        },
      ],
      '2027-01-01',
      '2027-12-31',
    )
    expect(r.earlyExercise[0]).toMatchObject({ vestedUnits: 500, reclassifiedToEquity: 2_000, liabilityEnding: 0 })
    expect(r.optionRollForwards[0].exercisableEnding.units).toBe(0)
  })
  it('repeated repurchases after a vesting extension take the oldest shares first', () => {
    const g = small([{ vestDate: '2027-01-01', quantity: 200 }])
    const r = runSmall(
      g,
      [
        { type: 'early-exercise', grantId: 's', date: '2026-03-01', quantity: 100 },
        { type: 'modify', grantId: 's', date: '2026-04-01', kind: 'reprice', fairValueBefore: 1, fairValueAfter: 1, newExercisePrice: 2 },
        { type: 'early-exercise', grantId: 's', date: '2026-05-01', quantity: 100 },
        { type: 'modify', grantId: 's', date: '2026-06-01', kind: 'change-vesting', newTranches: [{ vestDate: '2028-01-01', quantity: 200 }] },
        { type: 'forfeit', grantId: 's', date: '2027-03-01', quantity: 50, earlyExercised: true },
        { type: 'forfeit', grantId: 's', date: '2027-04-01', quantity: 50, earlyExercised: true },
      ],
      '2027-01-01',
      '2027-12-31',
    )
    expect(r.earlyExercise[0]).toMatchObject({ repurchasedUnits: 100, liabilityReleased: 400, liabilityEnding: 200 })
  })
  it('a lot repurchase after a vesting extension releases that lot’s price', () => {
    const g = small([{ vestDate: '2027-01-01', quantity: 200 }])
    const r = runSmall(
      g,
      [
        { type: 'early-exercise', grantId: 's', date: '2026-03-01', quantity: 100 },
        { type: 'modify', grantId: 's', date: '2026-04-01', kind: 'reprice', fairValueBefore: 1, fairValueAfter: 1, newExercisePrice: 2 },
        { type: 'early-exercise', grantId: 's', date: '2026-05-01', quantity: 100 },
        { type: 'modify', grantId: 's', date: '2026-06-01', kind: 'change-vesting', newTranches: [{ vestDate: '2028-01-01', quantity: 200 }] },
        { type: 'forfeit', grantId: 's', date: '2027-03-01', quantity: 100, earlyExercised: true, earlyExercisedOn: '2026-05-01' },
      ],
      '2027-01-01',
      '2027-12-31',
    )
    expect(r.earlyExercise[0]).toMatchObject({ repurchasedUnits: 100, liabilityReleased: 200, liabilityEnding: 400 })
  })
  it('a fully repurchased lot without a share price leaves the known gains reported', () => {
    const g = small([{ vestDate: '2027-01-01', quantity: 100 }], 2)
    const r = runSmall(
      g,
      [
        { type: 'early-exercise', grantId: 's', date: '2026-03-01', quantity: 50 },
        { type: 'early-exercise', grantId: 's', date: '2026-04-01', quantity: 50, sharePrice: 5 },
        { type: 'forfeit', grantId: 's', date: '2026-06-01', quantity: 50, earlyExercised: true },
      ],
      '2027-01-01',
      '2027-12-31',
    )
    expect(r.disclosures.find((x) => x.item === 'Total intrinsic value of awards exercised or settled')!.value).toBe(150)
  })
  it('refuses an early exercise beyond the unvested units or of a non-option', () => {
    expect(() => run([early, { ...early, date: '2026-05-01', quantity: 1 }], '2026-01-01', '2026-12-31')).toThrow(/up to the 0 unvested units/)
    expect(() =>
      stockCompensationReport({
        policy: { attribution: 'graded', forfeitures: 'as-occur' },
        grants: [{ ...grant, type: 'rsu', exercisePrice: undefined, expirationDate: undefined }],
        events: [early],
        report: { from: '2026-01-01', to: '2026-12-31', frequency: 'year' },
      }),
    ).toThrow(/early exercise applies to options/)
  })
})

describe('Income tax effects (ASC 718-740; ASC 718-20-55-20 to 55-23 as amended by ASU 2016-09)', () => {
  // Example 1, Case A with the enacted 35% rate: the deferred tax asset follows cost, and at
  // exercise ($60 share price) the deduction is 747,526 × ($60 − $30) = $22,425,780.
  const exercise: StockCompEvent = { type: 'exercise', grantId: 'case-a', date: '2028-01-01', quantity: 747_526, sharePrice: 60 }
  const run = (events: StockCompEvent[], tax: StockCompInput['tax'], to = '2028-12-31') =>
    stockCompensationReport({
      policy: { attribution: 'graded', forfeitures: 'estimate' },
      grants: [caseA],
      events: [...caseAForfeits, ...events],
      tax,
      report: years('2025-01-01', to),
    })
  const nso = { rate: 0.35, treatments: [{ grantId: 'case-a', treatment: 'deductible' as const }] }
  it('20X5: deferred tax asset of $1,407,753 ($4,022,151 × .35) (55-12 to 55-16)', () => {
    const t = run([exercise], nso).taxEffects
    expect(t.status).toBe('computed')
    within(t.periods[0].deferredTaxBenefit, 1_407_753)
    within(t.periods[0].incomeTaxBenefit, 1_407_753)
  })
  it('exercise: $3,843,405 asset written off, $7,849,023 current benefit, $4,005,618 excess benefit in income tax expense (55-20, 55-21)', () => {
    const t = run([exercise], nso).taxEffects
    const y = t.periods[3]
    expect(y.label).toBe('2028')
    within(y.deferredTaxAssetWrittenOff, 3_843_405)
    within(y.currentTaxBenefit, 7_849_023)
    within(y.excessTaxBenefit, 4_005_618)
    expect(t.deferredTaxAssetEnding).toBe(0)
    within(run([], nso, '2027-12-31').taxEffects.deferredTaxAssetEnding, 3_843_405)
  })
  it('expiry unexercised: the whole $3,843,405 asset is charged to income tax expense (55-23)', () => {
    const t = run([{ type: 'expire', grantId: 'case-a', date: '2034-12-31' }], nso, '2034-12-31').taxEffects
    const y = t.periods.find((p) => p.label === '2034')!
    within(y.excessTaxBenefit, -3_843_405)
    within(y.incomeTaxBenefit, -3_843_405)
  })
  it('cash-settled SARs: deferred tax asset of $958,307 on the $2,738,020 liability (55-136)', () => {
    const r = stockCompensationReport({
      policy: { attribution: 'graded', forfeitures: 'estimate' },
      grants: [
        {
          ...caseA,
          id: 'sars',
          type: 'sar',
          settlement: 'cash',
          forfeitureEstimates: [{ asOf: '2025-01-01', annualRate: 0.03 }],
          remeasurements: [{ date: '2025-12-31', fairValuePerUnit: 10 }],
        },
      ],
      tax: { rate: 0.35 },
      report: years('2025-01-01', '2025-12-31'),
    })
    within(r.taxEffects.deferredTaxAssetEnding, 958_307)
  })
  it('without a rate the tax effects need review', () => {
    const t = run([exercise], undefined).taxEffects
    expect(t.status).toBe('needs_review')
    expect(t.missing[0]).toMatch(/tax\.rate/)
    expect(t.periods).toEqual([])
  })
  it('an option grant needs its ISO or NSO treatment', () => {
    const t = run([exercise], { rate: 0.35 }).taxEffects
    expect(t.status).toBe('needs_review')
    expect(t.missing).toEqual(["tax.treatments for option grant case-a: 'deductible' (NSO) or 'iso'"])
    expect(t.periods[0].deferredTaxBenefit).toBe(0)
  })
  it('an exercise without a share price leaves the deduction unknown', () => {
    const t = run([{ ...exercise, sharePrice: undefined }], nso).taxEffects
    expect(t.missing[0]).toMatch(/deduction for grant case-a: exercise on 2028-01-01/)
  })

  // Fictional ISO: 1,000 options at $10, $2.50 fair value, one-year cliff; exercised when the
  // share is worth $14 and sold seven months later.
  const isoGrant: StockCompGrant = {
    id: 'iso',
    type: 'option',
    grantDate: '2025-01-01',
    quantity: 1_000,
    exercisePrice: 10,
    expirationDate: '2035-01-01',
    fairValuePerUnit: 2.5,
    tranches: [{ vestDate: '2026-01-01', quantity: 1_000 }],
  }
  const runIso = (salePrice: number, saleDate = '2026-09-01') =>
    stockCompensationReport({
      policy: { attribution: 'graded', forfeitures: 'as-occur' },
      grants: [isoGrant],
      events: [{ type: 'exercise', grantId: 'iso', date: '2026-02-01', quantity: 1_000, sharePrice: 14 }],
      tax: {
        rate: 0.21,
        treatments: [{ grantId: 'iso', treatment: 'iso' }],
        dispositions: [{ grantId: 'iso', date: saleDate, exerciseDate: '2026-02-01', units: 1_000, lossWouldBeRecognized: true, fairValueAtExercise: 14, salePrice }],
      },
      report: years('2025-01-01', '2027-12-31'),
    }).taxEffects
  it('ISOs: no deferred tax asset as cost is recognized (ASC 718-740-25-3)', () => {
    const t = runIso(20)
    expect(t.periods[0].deferredTaxBenefit).toBe(0)
    expect(t.deferredTaxAssetEnding).toBe(0)
  })
  it('a disqualifying disposition is recognized when it occurs: 1,000 × ($14 − $10) × 21% = $840', () => {
    const t = runIso(20)
    expect(t.periods[1].disqualifyingDispositionBenefit).toBe(840)
    expect(t.periods[1].incomeTaxBenefit).toBe(840)
  })
  it('the deduction is capped at the gain on sale (§422(c)(2)): sold at $12, 1,000 × $2 × 21% = $420', () => {
    expect(runIso(12).periods[1].disqualifyingDispositionBenefit).toBe(420)
  })
  it('a sale after both holding periods is not a disqualifying disposition (§422(a)(1))', () => {
    expect(() => runIso(20, '2027-03-01')).toThrow(/holding periods/)
  })

  it('two dispositions cannot sell the same exercised shares twice', () => {
    expect(() =>
      stockCompensationReport({
        policy: { attribution: 'graded', forfeitures: 'as-occur' },
        grants: [isoGrant],
        events: [{ type: 'exercise', grantId: 'iso', date: '2026-02-01', quantity: 1_000, sharePrice: 14 }],
        tax: {
          rate: 0.21,
          treatments: [{ grantId: 'iso', treatment: 'iso' }],
          dispositions: [
            { grantId: 'iso', date: '2026-09-01', exerciseDate: '2026-02-01', units: 1_000, lossWouldBeRecognized: true, fairValueAtExercise: 14, salePrice: 20 },
            { grantId: 'iso', date: '2026-10-01', exerciseDate: '2026-02-01', units: 1_000, lossWouldBeRecognized: true, fairValueAtExercise: 14, salePrice: 20 },
          ],
        },
        report: years('2025-01-01', '2027-12-31'),
      }),
    ).toThrow(/sales exceed the 1000 shares exercised on 2026-02-01/)
  })
  it('a disqualifying sale of early-exercised ISO shares is matched to the early-exercise lot', () => {
    const t = stockCompensationReport({
      policy: { attribution: 'graded', forfeitures: 'as-occur' },
      grants: [isoGrant],
      events: [{ type: 'early-exercise', grantId: 'iso', date: '2025-02-01', quantity: 1_000, sharePrice: 12 }],
      tax: {
        rate: 0.21,
        treatments: [{ grantId: 'iso', treatment: 'iso' }],
        dispositions: [{ grantId: 'iso', date: '2026-06-01', exerciseDate: '2025-02-01', units: 1_000, lossWouldBeRecognized: true, fairValueAtExercise: 12, salePrice: 20 }],
      },
      report: years('2025-01-01', '2026-12-31'),
    }).taxEffects
    expect(t.periods[1].disqualifyingDispositionBenefit).toBe(420)
  })
  it('an exercise and sale either side of a split use their own dates’ factors: 2,000 × $2 × 21% = $840', () => {
    const t = stockCompensationReport({
      policy: { attribution: 'graded', forfeitures: 'as-occur' },
      grants: [isoGrant],
      events: [{ type: 'exercise', grantId: 'iso', date: '2026-02-01', quantity: 1_000, sharePrice: 14 }],
      splits: [{ date: '2026-04-01', ratio: 2 }],
      tax: {
        rate: 0.21,
        treatments: [{ grantId: 'iso', treatment: 'iso' }],
        dispositions: [{ grantId: 'iso', date: '2026-09-01', exerciseDate: '2026-02-01', units: 2_000, lossWouldBeRecognized: true, fairValueAtExercise: 14, salePrice: 10 }],
      },
      report: years('2025-01-01', '2026-12-31'),
    }).taxEffects
    expect(t.periods[1].disqualifyingDispositionBenefit).toBe(840)
  })
  it('a sale uses the price paid at exercise when the option is repriced later that day', () => {
    const t = stockCompensationReport({
      policy: { attribution: 'graded', forfeitures: 'as-occur' },
      grants: [isoGrant],
      events: [
        { type: 'exercise', grantId: 'iso', date: '2026-02-01', quantity: 500, sharePrice: 14 },
        { type: 'modify', grantId: 'iso', date: '2026-02-01', kind: 'reprice', fairValueBefore: 5, fairValueAfter: 9, newExercisePrice: 5 },
      ],
      tax: {
        rate: 0.2,
        treatments: [{ grantId: 'iso', treatment: 'iso' }],
        dispositions: [{ grantId: 'iso', date: '2026-06-01', exerciseDate: '2026-02-01', units: 500, lossWouldBeRecognized: true, fairValueAtExercise: 14, salePrice: 20 }],
      },
      report: years('2025-01-01', '2026-12-31'),
    }).taxEffects
    // 500 × ($14 − $10) × 20%.
    expect(t.periods[1].disqualifyingDispositionBenefit).toBe(400)
  })
  it('early-exercised shares repurchased before the sale cannot be sold', () => {
    expect(() =>
      stockCompensationReport({
        policy: { attribution: 'graded', forfeitures: 'as-occur' },
        grants: [isoGrant],
        events: [
          { type: 'early-exercise', grantId: 'iso', date: '2025-02-01', quantity: 1_000, sharePrice: 12 },
          { type: 'forfeit', grantId: 'iso', date: '2025-06-01' },
        ],
        tax: {
          rate: 0.2,
          treatments: [{ grantId: 'iso', treatment: 'iso' }],
          dispositions: [{ grantId: 'iso', date: '2025-09-01', exerciseDate: '2025-02-01', units: 1_000, lossWouldBeRecognized: true, fairValueAtExercise: 12, salePrice: 20 }],
        },
        report: years('2025-01-01', '2025-12-31'),
      }),
    ).toThrow(/sales exceed the 0 shares/)
  })
  it('negative disposition prices are refused', () => {
    expect(() => runIso(-1)).toThrow(/prices must be >= 0/)
  })
  it('early-exercised shares a failed condition repurchases cannot be sold', () => {
    expect(() =>
      stockCompensationReport({
        policy: { attribution: 'graded', forfeitures: 'as-occur' },
        grants: [{ ...isoGrant, performance: [{ asOf: '2025-01-01', probable: false }] }],
        events: [{ type: 'early-exercise', grantId: 'iso', date: '2025-02-01', quantity: 1_000 }],
        tax: { rate: 0.2, treatments: [{ grantId: 'iso', treatment: 'iso' }], dispositions: [{ grantId: 'iso', date: '2026-02-01', exerciseDate: '2025-02-01', units: 1_000, lossWouldBeRecognized: true, fairValueAtExercise: 12, salePrice: 20 }] },
        report: years('2025-01-01', '2026-12-31'),
      }),
    ).toThrow(/sales exceed the 0 shares/)
  })
  it('an option that expires without an event writes its deferred tax asset off', () => {
    const t = stockCompensationReport({
      policy: { attribution: 'graded', forfeitures: 'as-occur' },
      grants: [{ ...isoGrant, id: 'nso', quantity: 100, fairValuePerUnit: 10, expirationDate: '2026-06-30', tranches: [{ vestDate: '2026-01-01', quantity: 100 }] }],
      tax: { rate: 0.25, treatments: [{ grantId: 'nso', treatment: 'deductible' }] },
      report: years('2025-01-01', '2026-12-31'),
    }).taxEffects
    expect(t.deferredTaxAssetEnding).toBe(0)
    expect(t.periods[1].excessTaxBenefit).toBe(-250)
  })
  it('negative ISO sale prices are rejected on the tax-effects branch', () => {
    expect(() => runIso(-1)).toThrow(/prices must be >= 0/)
  })
  it('ISO shares repurchased by a failed vesting condition cannot be sold later', () => {
    const input: StockCompInput = {
      policy: { attribution: 'graded', forfeitures: 'as-occur' },
      grants: [{ ...isoGrant, performance: [{ asOf: '2025-01-01', probable: false }] }],
      events: [{ type: 'early-exercise', grantId: 'iso', date: '2025-02-01', quantity: 1_000, sharePrice: 12 }],
      tax: { rate: 0.21, treatments: [{ grantId: 'iso', treatment: 'iso' }],
        dispositions: [{ grantId: 'iso', date: '2026-06-01', exerciseDate: '2025-02-01', units: 1_000, lossWouldBeRecognized: true, fairValueAtExercise: 12, salePrice: 20 }],
      },
      report: years('2025-01-01', '2026-12-31'),
    }
    const withoutSale = stockCompensationReport({ ...input, tax: { ...input.tax!, dispositions: [] } })
    expect(withoutSale.earlyExercise[0].repurchasedUnits).toBe(1_000)
    expect(() => stockCompensationReport(input)).toThrow(/sales exceed the 0 shares/)
    // A half-vested outcome leaves 500 shares saleable, matching the report's allocation.
    const partial = { ...input, grants: [{ ...isoGrant, performance: [{ asOf: '2025-01-01', probable: true, quantity: 500 }] }] }
    expect(() => stockCompensationReport(partial)).toThrow(/sales exceed the 500 shares/)
    const sold = stockCompensationReport({ ...partial, tax: { ...input.tax!, dispositions: [{ ...input.tax!.dispositions![0], units: 500 }] } })
    expect(sold.taxEffects.periods[1].disqualifyingDispositionBenefit).toBe(210)
  })
  it('the gain cap applies to each exercise of a date at its own strike', () => {
    const run = (units: number[]) =>
      stockCompensationReport({
        policy: { attribution: 'graded', forfeitures: 'as-occur' },
        grants: [isoGrant],
        events: [
          { type: 'exercise', grantId: 'iso', date: '2026-02-01', quantity: 500, sharePrice: 14 },
          { type: 'modify', grantId: 'iso', date: '2026-02-01', kind: 'reprice', fairValueBefore: 1, fairValueAfter: 1, newExercisePrice: 5 },
          { type: 'exercise', grantId: 'iso', date: '2026-02-01', quantity: 500, sharePrice: 14 },
        ],
        tax: { rate: 0.2, treatments: [{ grantId: 'iso', treatment: 'iso' }], dispositions: units.map((n, i) => ({ grantId: 'iso', date: `2026-0${6 + i}-01`, exerciseDate: '2026-02-01', units: n, lossWouldBeRecognized: true, fairValueAtExercise: 14, salePrice: 8 })) },
        report: years('2025-01-01', '2026-12-31'),
      }).taxEffects.periods[1].disqualifyingDispositionBenefit
    // 500 × $0 + 500 × $3 at 20% when sold together. A partial sale must identify its lots.
    expect(run([1_000])).toBe(300)
    expect(() => run([600, 400])).toThrow(/identify.*exercisePrice/)
  })
  it('partial same-day ISO sales identify the exercise-price lot and cannot oversell it', () => {
    const sale = (units: number, exercisePrice?: number, date = '2026-06-01') => ({
      grantId: 'iso', date, exerciseDate: '2026-02-01', units, lossWouldBeRecognized: true, fairValueAtExercise: 14, salePrice: 8, exercisePrice,
    })
    const report = (dispositions: NonNullable<StockCompInput['tax']>['dispositions']) => stockCompensationReport({
      policy: { attribution: 'graded', forfeitures: 'as-occur' }, grants: [isoGrant],
      events: [
        { type: 'exercise', grantId: 'iso', date: '2026-02-01', quantity: 500, sharePrice: 14 },
        { type: 'modify', grantId: 'iso', date: '2026-02-01', kind: 'reprice', fairValueBefore: 1, fairValueAfter: 1, newExercisePrice: 5 },
        { type: 'exercise', grantId: 'iso', date: '2026-02-01', quantity: 500, sharePrice: 14 },
      ],
      tax: { rate: 0.2, treatments: [{ grantId: 'iso', treatment: 'iso' }], dispositions },
      report: years('2025-01-01', '2026-12-31'),
    }).taxEffects
    expect(report([sale(1_000)]).periods[1].disqualifyingDispositionBenefit).toBe(300)
    expect(() => report([sale(500)])).toThrow(/identify.*exercisePrice/)
    expect(report([sale(500, 5), sale(500, 10, '2026-07-01')]).periods[1].disqualifyingDispositionBenefit).toBe(300)
    expect(() => report([sale(600, 5)])).toThrow(/sales exceed the 500 shares/)
    expect(() => report([sale(300, 5), sale(300, 5, '2026-07-01')])).toThrow(/sales exceed the 500 shares/)
    expect(() => report([sale(1, 7)])).toThrow(/does not match/)
  })
  it.each([undefined, false])('ISO gain-cap eligibility %s leaves the tax result for review', (lossWouldBeRecognized) => {
    const result = stockCompensationReport({
      policy: { attribution: 'graded', forfeitures: 'as-occur' }, grants: [isoGrant],
      events: [{ type: 'exercise', grantId: 'iso', date: '2026-02-01', quantity: 1_000, sharePrice: 14 }],
      tax: { rate: 0.21, treatments: [{ grantId: 'iso', treatment: 'iso' }],
        dispositions: [{ grantId: 'iso', date: '2026-06-01', exerciseDate: '2026-02-01', units: 1_000,
          fairValueAtExercise: 14, salePrice: 20, lossWouldBeRecognized }],
      },
      report: years('2025-01-01', '2026-12-31'),
    }).taxEffects
    expect(result.status).toBe('needs_review')
    expect(result.missing.join(' ')).toMatch(/lossWouldBeRecognized/)
    expect(result.grants).toEqual([])
    expect(result.periods[1].disqualifyingDispositionBenefit).toBe(0)
  })
  it('sales draw on their own exercise dates: newer shares can sell first', () => {
    const t = stockCompensationReport({
      policy: { attribution: 'graded', forfeitures: 'as-occur' },
      grants: [isoGrant],
      events: [
        { type: 'exercise', grantId: 'iso', date: '2026-02-01', quantity: 500, sharePrice: 14 },
        { type: 'exercise', grantId: 'iso', date: '2026-05-01', quantity: 500, sharePrice: 16 },
      ],
      tax: {
        rate: 0.2,
        treatments: [{ grantId: 'iso', treatment: 'iso' }],
        dispositions: [
          { grantId: 'iso', date: '2026-06-01', exerciseDate: '2026-05-01', units: 500, lossWouldBeRecognized: true, fairValueAtExercise: 16, salePrice: 20 },
          { grantId: 'iso', date: '2026-07-01', exerciseDate: '2026-02-01', units: 500, lossWouldBeRecognized: true, fairValueAtExercise: 14, salePrice: 20 },
        ],
      },
      report: years('2025-01-01', '2026-12-31'),
    }).taxEffects
    // 500 × $6 + 500 × $4 = $5,000 of deductions at 20%.
    expect(t.periods[1].disqualifyingDispositionBenefit).toBe(1_000)
  })
  it('value added to the options on the vest date is not part of early-exercised shares’ cost', () => {
    const t = stockCompensationReport({
      policy: { attribution: 'graded', forfeitures: 'as-occur' },
      grants: [{ ...isoGrant, id: 'nso', fairValuePerUnit: 1, quantity: 100, tranches: [{ vestDate: '2025-06-01', quantity: 100 }] }],
      events: [
        { type: 'early-exercise', grantId: 'nso', date: '2025-02-01', quantity: 40 },
        { type: 'modify', grantId: 'nso', date: '2025-06-01', kind: 'other', fairValueBefore: 1, fairValueAfter: 2 },
      ],
      tax: { rate: 0.25, treatments: [{ grantId: 'nso', treatment: 'deductible', deductionTiming: 'vesting' }], deductions: [{ grantId: 'nso', date: '2025-06-01', amount: 0 }] },
      report: years('2025-01-01', '2025-12-31'),
    }).taxEffects
    expect(t.periods[0].deferredTaxAssetWrittenOff).toBe(10)
    expect(t.deferredTaxAssetEnding).toBe(30)
  })
  it('an exercise keeps the cost of its units when a same-day modification follows', () => {
    const t = stockCompensationReport({
      policy: { attribution: 'graded', forfeitures: 'as-occur' },
      grants: [{ ...isoGrant, id: 'nso', fairValuePerUnit: 1, quantity: 100, tranches: [{ vestDate: '2025-06-01', quantity: 100 }] }],
      events: [
        { type: 'exercise', grantId: 'nso', date: '2025-09-01', quantity: 40, sharePrice: 10 },
        { type: 'modify', grantId: 'nso', date: '2025-09-01', kind: 'other', fairValueBefore: 1, fairValueAfter: 2 },
      ],
      tax: { rate: 0.25, treatments: [{ grantId: 'nso', treatment: 'deductible' }] },
      report: years('2025-01-01', '2025-12-31'),
    }).taxEffects
    // $40 of cost written off for the 40 exercised; the other 60 carry $1 + $1 = $120.
    expect(t.periods[0].deferredTaxAssetWrittenOff).toBe(10)
    expect(t.deferredTaxAssetEnding).toBe(30)
  })
  it('cost kept after a modified condition fails writes its deferred tax asset off at vesting', () => {
    // Example 14, Case B, outcome 2: $146,900 is recognized and no option vests.
    const t = stockCompensationReport({
      policy: { attribution: 'graded', forfeitures: 'as-occur' },
      grants: [
        {
          ...isoGrant,
          id: 'nso',
          quantity: 10_000,
          fairValuePerUnit: 14.69,
          tranches: [{ vestDate: '2028-01-01', quantity: 10_000 }],
          performance: [
            { asOf: '2025-01-01', probable: true },
            { asOf: '2027-01-01', conditionId: 'raised', probable: false },
          ],
        },
      ],
      events: [
        { type: 'modify', grantId: 'nso', date: '2027-01-01', kind: 'other', probability: 'probable-to-improbable', fairValueBefore: 8, fairValueAfter: 8, modifiedConditionId: 'raised' },
      ],
      tax: { rate: 0.35, treatments: [{ grantId: 'nso', treatment: 'deductible' }] },
      report: years('2025-01-01', '2028-12-31'),
    }).taxEffects
    expect(t.deferredTaxAssetEnding).toBe(0)
    expect(t.periods[3].excessTaxBenefit).toBe(-51_415)
  })
  it('failed units exclude a cost layer added only to the units that vested', () => {
    const t = stockCompensationReport({
      policy: { attribution: 'graded', forfeitures: 'as-occur' },
      grants: [{ ...isoGrant, id: 'nso', quantity: 100, fairValuePerUnit: 1,
        tranches: [{ vestDate: '2026-01-01', quantity: 100 }],
        performance: [{ asOf: '2025-01-01', probable: true },
          { asOf: '2026-01-01', conditionId: 'raised', probable: true, quantity: 50 }],
      }],
      events: [
        { type: 'modify', grantId: 'nso', date: '2025-06-01', kind: 'other', probability: 'probable-to-improbable',
          fairValueBefore: 1, fairValueAfter: 1, modifiedConditionId: 'raised' },
        { type: 'modify', grantId: 'nso', date: '2026-01-01', kind: 'other', fairValueBefore: 1, fairValueAfter: 2 },
      ],
      tax: { rate: 0.25, treatments: [{ grantId: 'nso', treatment: 'deductible' }] },
      report: years('2025-01-01', '2026-12-31'),
    }).taxEffects
    // Only the 50 failed units' original $1 cost is written off; the 50 vested units carry $2 each.
    expect(t.periods[1].deferredTaxAssetWrittenOff).toBe(12.5)
    expect(t.deferredTaxAssetEnding).toBe(25)
  })
  it('a cancelled unvested award writes its deferred tax asset off at cancellation', () => {
    const t = stockCompensationReport({
      policy: { attribution: 'graded', forfeitures: 'as-occur' },
      grants: [{ ...isoGrant, id: 'nso', fairValuePerUnit: 10, quantity: 100, tranches: [{ vestDate: '2027-01-01', quantity: 100 }] }],
      events: [{ type: 'cancel', grantId: 'nso', date: '2025-07-01' }],
      tax: { rate: 0.25, treatments: [{ grantId: 'nso', treatment: 'deductible' }] },
      report: years('2025-01-01', '2025-12-31'),
    }).taxEffects
    expect(t.deferredTaxAssetEnding).toBe(0)
    expect(t.periods[0].excessTaxBenefit).toBe(-250)
  })
  it('a stated deduction covers only its own date; an uncovered vesting stays missing', () => {
    const rsa: StockCompGrant = {
      id: 'rsa2',
      type: 'rsa',
      grantDate: '2025-01-01',
      quantity: 100,
      fairValuePerUnit: 10,
      tranches: [
        { vestDate: '2026-01-01', quantity: 50 },
        { vestDate: '2027-01-01', quantity: 50 },
      ],
    }
    const t = stockCompensationReport({
      policy: { attribution: 'graded', forfeitures: 'as-occur' },
      grants: [rsa],
      tax: { rate: 0.25, treatments: [{ grantId: 'rsa2', treatment: 'deductible', deductionTiming: 'vesting' }], deductions: [{ grantId: 'rsa2', date: '2026-01-01', amount: 600 }] },
      report: years('2025-01-01', '2027-12-31'),
    }).taxEffects
    expect(t.status).toBe('needs_review')
    expect(t.missing).toEqual(['deduction for grant rsa2: restricted stock vesting on 2027-01-01 (give sharePrice or tax.deductions)'])
  })
  it.each([undefined, 'upfront-election'] as const)('early-election timing %s requires liability-model review', (deductionTiming) => {
    for (const type of ['option', 'rsa'] as const) {
      const r = stockCompensationReport({
        policy: { attribution: 'graded', forfeitures: 'as-occur' },
        grants: [{ id: 'upfront', type, grantDate: '2025-01-01', quantity: 100, exercisePrice: 1,
          purchasePrice: 1, expirationDate: '2035-01-01', fairValuePerUnit: 10,
          tranches: [{ vestDate: '2026-01-01', quantity: 100 }],
        }],
        events: type === 'option' ? [{ type: 'early-exercise', grantId: 'upfront', date: '2025-01-01', quantity: 100, sharePrice: 11 }] : [],
        tax: { rate: 0.25, treatments: [{ grantId: 'upfront', treatment: 'deductible', deductionTiming }],
          deductions: [{ grantId: 'upfront', date: '2025-01-01', amount: 1_000 }],
        },
        report: years('2025-01-01', '2025-06-30'),
      }).taxEffects
      expect(r.status).toBe('needs_review')
      expect(r.missing.join(' ')).toMatch(/deductionTiming/)
      expect(r.grants).toEqual([])
      expect(r.periods[0].incomeTaxBenefit).toBe(0)
    }
  })
  it('a positive stated deduction without a modeled taxable event requires review', () => {
    const r = stockCompensationReport({
      policy: { attribution: 'graded', forfeitures: 'as-occur' },
      grants: [isoGrant],
      tax: { rate: 0.25, treatments: [{ grantId: 'iso', treatment: 'deductible' }],
        deductions: [{ grantId: 'iso', date: '2025-01-01', amount: 1_000 }],
      },
      report: years('2025-01-01', '2025-06-30'),
    }).taxEffects
    expect(r.status).toBe('needs_review')
    expect(r.missing.join(' ')).toMatch(/modeled taxable event/)
    expect(r.grants).toEqual([])
    expect(r.periods[0].incomeTaxBenefit).toBe(0)
  })
  it('RSUs deduct the share value at settlement; restricted stock needs its vesting deduction stated', () => {
    const rsu: StockCompGrant = { id: 'rsu', type: 'rsu', grantDate: '2025-01-01', quantity: 100, fairValuePerUnit: 10, tranches: [{ vestDate: '2026-01-01', quantity: 100 }] }
    const r = stockCompensationReport({
      policy: { attribution: 'graded', forfeitures: 'as-occur' },
      grants: [rsu, { ...rsu, id: 'rsa', type: 'rsa' }],
      events: [{ type: 'exercise', grantId: 'rsu', date: '2026-01-01', quantity: 100, sharePrice: 15 }],
      tax: { rate: 0.25, treatments: [{ grantId: 'rsa', treatment: 'deductible', deductionTiming: 'vesting' }] },
      report: years('2025-01-01', '2026-12-31'),
    })
    expect(r.taxEffects.missing).toEqual(['deduction for grant rsa: restricted stock vesting on 2026-01-01 (give sharePrice or tax.deductions)'])
    // RSU: deduction $1,500 against $1,000 of cost: $125 excess benefit.
    expect(r.taxEffects.grants).toEqual([{ grantId: 'rsu', treatment: 'deductible', deferredTaxAssetEnding: 0, deductions: 1_500, excessTaxBenefit: 125 }])
    const stated = stockCompensationReport({
      policy: { attribution: 'graded', forfeitures: 'as-occur' },
      grants: [{ ...rsu, id: 'rsa', type: 'rsa' }],
      tax: { rate: 0.25, treatments: [{ grantId: 'rsa', treatment: 'deductible', deductionTiming: 'vesting' }], deductions: [{ grantId: 'rsa', date: '2026-01-01', amount: 800 }] },
      report: years('2025-01-01', '2026-12-31'),
    })
    expect(stated.taxEffects.status).toBe('computed')
    // $800 deduction against $1,000 of cost: a $50 deficiency.
    expect(stated.taxEffects.periods[1].excessTaxBenefit).toBe(-50)
  })
})

describe('Earnings per share (ASC 260-10-45-22 to 45-29A; 45-60B to 45-68B)', () => {
  // Example 8 (ASC 260-10-55-68 to 55-70, as amended by ASU 2016-09), 20X7 mapped to 2025:
  // 900,000 at-the-money options at $30, three-year cliff, $14.69 grant-date value, a 3%
  // forfeiture estimate. 15,000 options are forfeited during the year; the illustration takes
  // them as ratable, so (900,000 + 885,000) ÷ 2 = 892,500 are outstanding on average. Two
  // forfeitures of 7,500 with 273 and 92 days left in the year give the same 892,500.
  const ex8: StockCompGrant = {
    id: 'ex8',
    type: 'option',
    grantDate: '2025-01-01',
    quantity: 900_000,
    exercisePrice: 30,
    expirationDate: '2035-01-01',
    fairValuePerUnit: 14.69,
    tranches: [{ vestDate: '2028-01-01', quantity: 900_000 }],
    forfeitureEstimates: [{ asOf: '2025-01-01', annualRate: 0.03 }],
  }
  const ex8Input = (netIncome: number): StockCompInput => ({
    policy: { attribution: 'graded', forfeitures: 'estimate' },
    grants: [ex8],
    events: [
      { type: 'forfeit', grantId: 'ex8', date: '2025-04-03', quantity: 7_500 },
      { type: 'forfeit', grantId: 'ex8', date: '2025-10-01', quantity: 7_500 },
    ],
    eps: { periods: [{ from: '2025-01-01', to: '2025-12-31', netIncome, weightedAverageShares: 25_000_000, averageSharePrice: 44 }] },
    report: years('2025-01-01', '2025-12-31'),
  })
  it('Example 8: 892,500 options, $26,775,000 + $10,944,050 assumed proceeds, 857,251 repurchased, 35,249 incremental shares', () => {
    const r = stockCompensationReport(ex8Input(97_385_602))
    const p = r.eps.periods[0]
    expect(r.eps.status).toBe('computed')
    expect(p.grants[0]).toMatchObject({ averageUnits: 892_500, averageUnrecognizedCost: 10_944_050, assumedProceeds: 37_719_050 })
    expect(Math.floor(p.grants[0].repurchasedShares)).toBe(857_251)
    expect(p.incrementalShares).toBe(35_249)
    expect(p.dilutedShares).toBe(25_035_249)
  })
  it('Example 8: basic EPS $3.90, diluted EPS $3.89', () => {
    const p = stockCompensationReport(ex8Input(97_385_602)).eps.periods[0]
    expect(p.basic).toBe(3.9)
    expect(p.diluted).toBe(3.89)
    expect(p.dilutedMethod).toBe('treasury-stock')
  })
  it('a loss period adds no incremental shares (ASC 260-10-45-19)', () => {
    const p = stockCompensationReport(ex8Input(-1_000_000)).eps.periods[0]
    expect(p.incrementalShares).toBe(0)
    expect(p.diluted).toBe(p.basic)
  })
  it('an out-of-the-money award is antidilutive and excluded (ASC 260-10-45-25)', () => {
    const input = ex8Input(97_385_602)
    const p = stockCompensationReport({ ...input, eps: { periods: [{ ...input.eps!.periods[0], averageSharePrice: 25 }] } }).eps.periods[0]
    expect(p.grants[0].antidilutive).toBe(true)
    expect(p.incrementalShares).toBe(0)
  })
  it('Grant Thornton §10.1.1: 6,000 unvested $5 options, $4,500 average unrecognized cost, $6 average price: 250 incremental shares, $1.99', () => {
    // $2 fair value, four-year vesting from January 1, 2018; the year 2020.
    const r = stockCompensationReport({
      policy: { attribution: 'straight-line', forfeitures: 'as-occur' },
      grants: [
        {
          id: 'gt',
          type: 'option',
          grantDate: '2018-01-01',
          quantity: 6_000,
          exercisePrice: 5,
          expirationDate: '2028-01-01',
          fairValuePerUnit: 2,
          tranches: [{ vestDate: '2022-01-01', quantity: 6_000 }],
        },
      ],
      eps: { periods: [{ from: '2020-01-01', to: '2020-12-31', netIncome: 100_000, weightedAverageShares: 50_000, averageSharePrice: 6 }] },
      report: years('2020-01-01', '2020-12-31'),
    })
    const p = r.eps.periods[0]
    // The guide uses whole years; by day the unrecognized cost at each year end is within $5 of $6,000 and $3,000.
    expect(Math.abs(p.grants[0].averageUnrecognizedCost - 4_500)).toBeLessThan(5)
    expect(Math.abs(p.incrementalShares - 250)).toBeLessThanOrEqual(1)
    expect(p.diluted).toBe(1.99)
  })
  const epsRun = (grants: StockCompGrant[], period: Partial<EpsPeriodInput>, extra: Partial<StockCompInput> = {}) =>
    stockCompensationReport({
      policy: { attribution: 'graded', forfeitures: 'as-occur' },
      grants,
      eps: { periods: [{ from: '2025-01-01', to: '2025-12-31', netIncome: 100_000, weightedAverageShares: 50_000, averageSharePrice: 6, ...period }] },
      report: years('2025-01-01', '2025-12-31'),
      ...extra,
    }).eps
  it('vested restricted stock is already in the share count; only unvested shares are potential shares', () => {
    const rsa: StockCompGrant = {
      id: 'r',
      type: 'rsa',
      grantDate: '2024-01-01',
      quantity: 200,
      fairValuePerUnit: 1,
      tranches: [
        { vestDate: '2024-06-01', quantity: 100 },
        { vestDate: '2027-01-01', quantity: 100 },
      ],
    }
    expect(epsRun([rsa], {}).periods[0].grants[0].averageUnits).toBe(100)
  })
  it('an award that finishes vesting mid-period drops out of the average unrecognized cost', () => {
    // $6,000 left on January 1, fully recognized by July 2: about $1,500 on average.
    const g: StockCompGrant = {
      id: 'o',
      type: 'option',
      grantDate: '2024-07-02',
      quantity: 6_000,
      exercisePrice: 5,
      expirationDate: '2034-07-02',
      fairValuePerUnit: 2,
      tranches: [{ vestDate: '2025-07-02', quantity: 6_000 }],
    }
    const row = epsRun([g], {}).periods[0].grants[0]
    expect(Math.abs(row.averageUnrecognizedCost - 1_500)).toBeLessThan(20)
  })
  it('a participating balance that changes in the period needs the dividends paid to the awards', () => {
    const rsa: StockCompGrant = { id: 'p', type: 'rsa', grantDate: '2025-07-01', quantity: 1_000, fairValuePerUnit: 5, tranches: [{ vestDate: '2028-07-01', quantity: 1_000 }] }
    const without = epsRun([rsa], { dividendsPerShare: 1 }, { eps: undefined })
    expect(without.status).toBe('needs_review')
    const changed = stockCompensationReport({
      policy: { attribution: 'graded', forfeitures: 'as-occur' },
      grants: [rsa],
      eps: {
        periods: [{ from: '2025-01-01', to: '2025-12-31', netIncome: 100_000, weightedAverageShares: 50_000, averageSharePrice: 6, dividendsPerShare: 1 }],
        participatingGrantIds: ['p'],
      },
      report: years('2025-01-01', '2025-12-31'),
    }).eps
    expect(changed.missing[0]).toMatch(/give dividendsToAwards/)
    const stated = stockCompensationReport({
      policy: { attribution: 'graded', forfeitures: 'as-occur' },
      grants: [rsa],
      eps: {
        periods: [{ from: '2025-01-01', to: '2025-12-31', netIncome: 100_000, weightedAverageShares: 50_000, averageSharePrice: 6, dividendsPerShare: 1, dividendsToAwards: 0 }],
        participatingGrantIds: ['p'],
      },
      report: years('2025-01-01', '2025-12-31'),
    }).eps
    expect(stated.status).toBe('computed')
    expect(stated.periods[0].twoClass!.distributedToAwards).toBe(0)
  })
  it('a service award given a performance condition by modification is listed for review', () => {
    const g: StockCompGrant = { ...ex8, id: 'm', forfeitureEstimates: undefined }
    const r = stockCompensationReport({
      policy: { attribution: 'graded', forfeitures: 'as-occur' },
      grants: [{ ...g, performance: undefined }],
      events: [{ type: 'modify', grantId: 'm', date: '2025-06-01', kind: 'other', fairValueBefore: 1, fairValueAfter: 1, modifiedConditionId: 'new' }],
      eps: { periods: [{ from: '2025-01-01', to: '2025-12-31', netIncome: 1, weightedAverageShares: 10, averageSharePrice: 44 }] },
      report: years('2025-01-01', '2025-12-31'),
    })
    expect(r.eps.missing[0]).toMatch(/grant m: performance-condition awards/)
  })
  it('cost a repricing adds near year end counts only from the repricing date', () => {
    const g: StockCompGrant = { ...ex8, id: 'rp', forfeitureEstimates: undefined }
    const run = (events: StockCompEvent[]) =>
      stockCompensationReport({
        policy: { attribution: 'graded', forfeitures: 'as-occur' },
        grants: [g],
        events,
        eps: { periods: [{ from: '2025-01-01', to: '2025-12-31', netIncome: 97_385_602, weightedAverageShares: 25_000_000, averageSharePrice: 44 }] },
        report: years('2025-01-01', '2025-12-31'),
      }).eps.periods[0].grants[0].averageUnrecognizedCost
    const before = run([])
    // $1 more per option from December 1: at most a month of the added cost enters the average.
    const after = run([{ type: 'modify', grantId: 'rp', date: '2025-12-01', kind: 'other', fairValueBefore: 1, fairValueAfter: 2 }])
    expect(after - before).toBeGreaterThan(0)
    expect(after - before).toBeLessThan((900_000 * 31) / 365)
  })
  it('an award granted before its service starts carries its whole value as unrecognized cost', () => {
    // Zero-strike options granted January 1, service from July 1, $10 value, $10 share price:
    // the assumed proceeds of the unrecognized cost buy back every share for the first half.
    const g: StockCompGrant = {
      id: 'late',
      type: 'option',
      grantDate: '2025-01-01',
      serviceStart: '2025-07-01',
      quantity: 1_000,
      exercisePrice: 0,
      expirationDate: '2035-01-01',
      fairValuePerUnit: 10,
      tranches: [{ vestDate: '2028-07-01', quantity: 1_000 }],
    }
    const r = stockCompensationReport({
      policy: { attribution: 'graded', forfeitures: 'as-occur' },
      grants: [g],
      eps: { periods: [{ from: '2025-01-01', to: '2025-06-30', netIncome: 100_000, weightedAverageShares: 50_000, averageSharePrice: 10 }] },
      report: years('2025-01-01', '2025-06-30'),
    }).eps.periods[0]
    expect(r.grants[0].averageUnrecognizedCost).toBe(10_000)
    expect(r.incrementalShares).toBe(0)
  })
  it('cost a cancellation recognized before service starts leaves the EPS proceeds', () => {
    // 1,000 zero-strike options at $10, service from July 1; 500 cancelled in February. From
    // March to June the other 500 carry $5,000: 500 − $5,000 ÷ $20 = 250 shares.
    const g: StockCompGrant = {
      id: 'c',
      type: 'option',
      grantDate: '2025-01-01',
      serviceStart: '2025-07-01',
      quantity: 1_000,
      exercisePrice: 0,
      expirationDate: '2035-01-01',
      fairValuePerUnit: 10,
      tranches: [{ vestDate: '2028-07-01', quantity: 1_000 }],
    }
    const r = stockCompensationReport({
      policy: { attribution: 'graded', forfeitures: 'as-occur' },
      grants: [g],
      events: [{ type: 'cancel', grantId: 'c', date: '2025-02-01', quantity: 500 }],
      eps: { periods: [{ from: '2025-03-01', to: '2025-06-30', netIncome: 100_000, weightedAverageShares: 50_000, averageSharePrice: 20 }] },
      report: years('2025-01-01', '2025-06-30'),
    }).eps.periods[0]
    expect(r.grants[0].averageUnrecognizedCost).toBe(5_000)
    expect(r.incrementalShares).toBe(250)
  })
  it('early-exercised shares have no further hypothetical exercise proceeds', () => {
    const g: StockCompGrant = { ...ex8, id: 'ee', quantity: 24_000, exercisePrice: 1, fairValuePerUnit: 0, forfeitureEstimates: undefined, tranches: [{ vestDate: '2028-01-01', quantity: 24_000 }] }
    const row = stockCompensationReport({
      policy: { attribution: 'graded', forfeitures: 'as-occur' },
      grants: [g],
      events: [
        { type: 'early-exercise', grantId: 'ee', date: '2025-01-01', quantity: 12_000 },
        { type: 'modify', grantId: 'ee', date: '2025-01-01', kind: 'reprice', fairValueBefore: 0, fairValueAfter: 0, newExercisePrice: 0.5 },
      ],
      eps: { periods: [{ from: '2025-01-02', to: '2025-12-31', netIncome: 1_000_000, weightedAverageShares: 1_000_000, averageSharePrice: 2 }] },
      report: years('2025-01-01', '2025-12-31'),
    }).eps.periods[0].grants[0]
    // The $12,000 already received is excluded. Only 12,000 unexercised options × $0.50 remain.
    expect(row.assumedProceeds).toBe(6_000)
  })
  it('fully early-exercised shares dilute without hypothetical strike cash', () => {
    const r = stockCompensationReport({
      policy: { attribution: 'graded', forfeitures: 'as-occur' },
      grants: [{ id: 'paid', type: 'option', grantDate: '2025-01-01', quantity: 1_000,
        exercisePrice: 10, expirationDate: '2035-01-01', fairValuePerUnit: 0,
        tranches: [{ vestDate: '2028-01-01', quantity: 1_000 }],
      }],
      events: [{ type: 'early-exercise', grantId: 'paid', date: '2025-01-01', quantity: 1_000 }],
      eps: { periods: [{ from: '2025-01-02', to: '2025-12-31', netIncome: 10_000, weightedAverageShares: 1_000, averageSharePrice: 20 }] },
      report: years('2025-01-01', '2025-12-31'),
    })
    // With no remaining compensation cost and all strike cash paid, no shares are hypothetically repurchased.
    expect(r.eps.periods[0].grants[0].assumedProceeds).toBe(0)
    expect(r.eps.periods[0].incrementalShares).toBe(1_000)
    expect(r.eps.periods[0].diluted).toBe(5)
    expect(r.earlyExercise[0].liabilityEnding).toBe(10_000)
    expect(r.optionRollForwards[0].outstandingEnding.weightedAverageExercisePrice).toBe(10)
  })
  it('a front-loaded straight-line award holds its remaining cost at the vested-cost floor', () => {
    // 900 of 1,000 options vest in six months, the rest after two years: through most of 2026
    // the remaining cost stays at $1,000.
    const g: StockCompGrant = {
      id: 'fl',
      type: 'option',
      grantDate: '2025-01-01',
      quantity: 1_000,
      exercisePrice: 0,
      expirationDate: '2035-01-01',
      fairValuePerUnit: 10,
      tranches: [
        { vestDate: '2025-07-01', quantity: 900 },
        { vestDate: '2027-01-01', quantity: 100 },
      ],
    }
    const row = stockCompensationReport({
      policy: { attribution: 'straight-line', forfeitures: 'as-occur' },
      grants: [g],
      eps: { periods: [{ from: '2026-01-01', to: '2026-12-31', netIncome: 1_000_000, weightedAverageShares: 1_000_000, averageSharePrice: 20 }] },
      report: years('2025-01-01', '2026-12-31'),
    }).eps.periods[0].grants[0]
    // Flat at $1,000 for 80% of 2026, then linear to zero: about $900.
    expect(row.averageUnrecognizedCost).toBeGreaterThan(890)
    expect(row.averageUnrecognizedCost).toBeLessThan(910)
  })
  it('a cancellation on the first day of a period leaves its average', () => {
    const row = (date: string) =>
      stockCompensationReport({
        policy: { attribution: 'graded', forfeitures: 'as-occur' },
        grants: [{ id: 'c', type: 'option', grantDate: '2024-06-01', serviceStart: '2025-07-01', quantity: 1_000, exercisePrice: 0, expirationDate: '2035-01-01', fairValuePerUnit: 10, tranches: [{ vestDate: '2028-07-01', quantity: 1_000 }] }],
        events: [{ type: 'cancel', grantId: 'c', date, quantity: 500 }],
        eps: { periods: [{ from: '2025-01-01', to: '2025-06-30', netIncome: 100_000, weightedAverageShares: 50_000, averageSharePrice: 20 }] },
        report: years('2025-01-01', '2025-06-30'),
      }).eps.periods[0].grants[0]
    expect(row('2025-01-01')).toMatchObject({ averageUnits: 500, averageUnrecognizedCost: 5_000, incrementalShares: 250 })
    expect(row('2024-12-31').averageUnrecognizedCost).toBe(5_000)
    // Last day of 181: 180 days at $10,000 and one at $5,000.
    expect(row('2025-06-30').averageUnrecognizedCost).toBe(9_972.38)
  })
  it('value added before service starts leaves the proceeds as it is recognized', () => {
    const r = stockCompensationReport({
      policy: { attribution: 'graded', forfeitures: 'as-occur' },
      grants: [{ id: 'c', type: 'option', grantDate: '2025-01-01', serviceStart: '2025-07-01', quantity: 1_000, exercisePrice: 0, expirationDate: '2035-01-01', fairValuePerUnit: 10, tranches: [{ vestDate: '2026-04-01', quantity: 1_000 }] }],
      events: [{ type: 'modify', grantId: 'c', date: '2025-04-01', kind: 'other', fairValueBefore: 1, fairValueAfter: 3 }],
      eps: { periods: [{ from: '2025-05-01', to: '2025-06-30', netIncome: 100_000, weightedAverageShares: 50_000, averageSharePrice: 20 }] },
      report: years('2025-01-01', '2025-06-30'),
    })
    // $10,000 of original cost, plus $2,000 less the 30 to 91 of 365 days recognized since April 1.
    within(r.eps.periods[0].grants[0].averageUnrecognizedCost, 10_000 + 2_000 * (1 - (30 + 91) / 2 / 365), 1)
  })
  it('expired options leave neither cost in the proceeds nor a share of earnings', () => {
    const base: StockCompGrant = {
      id: 'x', type: 'option', grantDate: '2025-01-01', serviceStart: '2025-12-01', quantity: 1_000, exercisePrice: 0, expirationDate: '2025-06-30', fairValuePerUnit: 10,
      tranches: [{ vestDate: '2028-01-01', quantity: 1_000 }],
    }
    const run = (grant: StockCompGrant, events: StockCompEvent[], from: string, participatingGrantIds: string[]) =>
      stockCompensationReport({
        policy: { attribution: 'graded', forfeitures: 'as-occur' }, grants: [grant], events,
        eps: { periods: [{ from, to: '2025-12-31', netIncome: 10_000, weightedAverageShares: 1_000, averageSharePrice: 20 }], participatingGrantIds },
        report: years('2025-01-01', '2025-12-31'),
      }).eps.periods[0]
    // The 500 surviving shares carry $5,000: 500 − $5,000 ÷ $20 = 250 until service starts.
    const survived = run({ ...base, serviceStart: '2026-01-01' }, [{ type: 'early-exercise', grantId: 'x', date: '2025-02-01', quantity: 500 }], '2025-08-01', [])
    expect(survived.grants[0].averageUnrecognizedCost).toBe(5_000)
    expect(survived.incrementalShares).toBe(250)
    // 1,000 participating units for 181 of 365 days.
    const shared = run({ ...base, fairValuePerUnit: 0 }, [], '2025-01-01', ['x'])
    expect(shared.twoClass!.participatingUnits).toBeCloseTo((1_000 * 181) / 365, 2)
    expect(shared.basic).toBeCloseTo(10_000 / (1_000 + (1_000 * 181) / 365), 1)
  })
  it('expired options leave diluted EPS without an expire event', () => {
    const g: StockCompGrant = {
      id: 'x',
      type: 'option',
      grantDate: '2020-01-01',
      quantity: 1_000,
      exercisePrice: 0,
      expirationDate: '2025-06-30',
      fairValuePerUnit: 1,
      tranches: [{ vestDate: '2021-01-01', quantity: 1_000 }],
    }
    const run = (from: string, to: string) =>
      stockCompensationReport({
        policy: { attribution: 'graded', forfeitures: 'as-occur' },
        grants: [g],
        eps: { periods: [{ from, to, netIncome: 10_000, weightedAverageShares: 1_000, averageSharePrice: 20 }] },
        report: years('2025-01-01', '2026-12-31'),
      }).eps.periods[0]
    expect(run('2026-01-01', '2026-12-31').diluted).toBe(10)
    // Outstanding for 181 of 365 days in 2025.
    expect(run('2025-01-01', '2025-12-31').incrementalShares).toBe(Math.round((1_000 * 181) / 365))
  })
  it('vested options of a participating grant dilute the two-class result', () => {
    // 1,000 common shares, 100 unvested participating shares kept out of the treasury stock
    // method by their remaining cost, and 1,000 vested zero-strike options of another
    // participating grant: $10,000 ÷ (1,000 + 1,000 + 100) = $4.76.
    const r = stockCompensationReport({
      policy: { attribution: 'graded', forfeitures: 'as-occur' },
      grants: [
        { id: 'pa', type: 'rsa', grantDate: '2024-01-01', quantity: 100, fairValuePerUnit: 1_000, tranches: [{ vestDate: '2034-01-01', quantity: 100 }] },
        { id: 'po', type: 'option', grantDate: '2024-01-01', quantity: 1_000, exercisePrice: 0, expirationDate: '2034-01-01', fairValuePerUnit: 1, tranches: [{ vestDate: '2024-06-01', quantity: 1_000 }] },
      ],
      eps: {
        periods: [{ from: '2025-01-01', to: '2025-12-31', netIncome: 10_000, weightedAverageShares: 1_000, averageSharePrice: 20 }],
        participatingGrantIds: ['pa', 'po'],
      },
      report: years('2025-01-01', '2025-12-31'),
    }).eps.periods[0]
    expect(r.dilutedMethod).toBe('two-class')
    expect(r.diluted).toBe(4.76)
  })
  it('a stated common dividend total replaces dividends per share × weighted shares', () => {
    const r = stockCompensationReport({
      policy: { attribution: 'graded', forfeitures: 'as-occur' },
      grants: [{ id: 'pa', type: 'rsa', grantDate: '2024-01-01', quantity: 100, fairValuePerUnit: 1, tranches: [{ vestDate: '2028-01-01', quantity: 100 }] }],
      eps: {
        periods: [
          { from: '2025-01-01', to: '2025-12-31', netIncome: 10_000, weightedAverageShares: 1_500, averageSharePrice: 20, dividendsPerShare: 1, dividendsToCommon: 1_000 },
        ],
        participatingGrantIds: ['pa'],
      },
      report: years('2025-01-01', '2025-12-31'),
    }).eps.periods[0]
    // Undistributed $10,000 − $1,000 − $100 = $8,900, shared 1,500 : 100.
    expect(r.twoClass!.distributedToCommon).toBe(1_000)
    expect(r.basic).toBe(Math.round(((1_000 + (8_900 * 1_500) / 1_600) / 1_500) * 100) / 100)
  })
  it('a common dividend total does not establish the participating awards dividend', () => {
    const run = (dividends: Partial<EpsPeriodInput>) => stockCompensationReport({
      policy: { attribution: 'graded', forfeitures: 'as-occur' },
      grants: [{ id: 'p', type: 'rsa', grantDate: '2024-01-01', quantity: 100,
        fairValuePerUnit: 1, tranches: [{ vestDate: '2028-01-01', quantity: 100 }] }],
      eps: { periods: [{ from: '2025-01-01', to: '2025-12-31', netIncome: 1_000,
        weightedAverageShares: 100, averageSharePrice: 20, dividendsToCommon: 100, ...dividends }],
        participatingGrantIds: ['p'] },
      report: years('2025-01-01', '2025-12-31'),
    }).eps
    const missing = run({})
    expect(missing.status).toBe('needs_review')
    expect(missing.missing.join(' ')).toMatch(/dividendsToAwards/)
    // $100 to each class leaves $800 shared equally: common EPS is ($100 + $400) / 100.
    for (const supplied of [{ dividendsPerShare: 1 }, { dividendsToAwards: 100 }]) {
      const result = run(supplied)
      expect(result.status).toBe('computed')
      expect(result.periods[0].basic).toBe(5)
    }
    // An explicitly stated zero is distinct from an omitted amount.
    expect(run({ dividendsToAwards: 0 }).status).toBe('computed')
  })
  it('omits periods requiring separate dilution choices for multiple participating grants', () => {
    const result = stockCompensationReport({
      policy: { attribution: 'graded', forfeitures: 'estimate' },
      grants: [
        { id: 'costly', type: 'rsa', grantDate: '2024-01-01', quantity: 100, fairValuePerUnit: 1_000,
          tranches: [{ vestDate: '2030-01-01', quantity: 100 }],
          forfeitureEstimates: [{ asOf: '2024-01-01', expectedToVest: 0 }] },
        { id: 'free', type: 'rsa', grantDate: '2024-01-01', quantity: 100, fairValuePerUnit: 0,
          tranches: [{ vestDate: '2030-01-01', quantity: 100 }] },
      ],
      eps: { periods: [
        { label: 'before grants', from: '2023-01-01', to: '2023-12-31', netIncome: 10_000,
          weightedAverageShares: 100, averageSharePrice: 20 },
        { label: 'mixed awards', from: '2025-01-01', to: '2025-12-31', netIncome: 10_000,
          weightedAverageShares: 100, averageSharePrice: 20, dividendsPerShare: 10, dividendsToAwards: 1_000 },
      ], participatingGrantIds: ['costly', 'free'] },
      report: years('2023-01-01', '2025-12-31'),
    }).eps
    // GT §10.1.4 requires the more dilutive result for each participating security.
    // The implementation compares only aggregate alternatives, so withhold this period.
    expect(result.status).toBe('needs_review')
    expect(result.missing.join(' ')).toMatch(/mixed awards.*multiple participating grants/)
    expect(result.periods.map((period) => period.label)).toEqual(['before grants'])
    expect(result.periods[0].basic).toBe(100)
  })
  it('IFRS reporting returns needs_review: IAS 33 is not modeled', () => {
    const r = stockCompensationReport({ ...ex8Input(97_385_602), framework: 'ifrs', grants: [{ ...ex8, forfeitureEstimates: [{ asOf: '2025-01-01', annualRate: 0.03 }] }] })
    expect(r.eps.status).toBe('needs_review')
    expect(r.eps.missing[0]).toMatch(/IAS 33/)
  })
  it('performance awards and missing EPS inputs are listed for review', () => {
    const none = stockCompensationReport({ policy: { attribution: 'graded', forfeitures: 'as-occur' }, grants: [ex8], report: years('2025-01-01', '2025-12-31') })
    expect(none.eps.status).toBe('needs_review')
    expect(none.eps.missing[0]).toMatch(/eps\.periods/)
    const perf = stockCompensationReport({ ...ex8Input(1), grants: [{ ...ex8, performance: [{ asOf: '2025-01-01', probable: true }] }] })
    expect(perf.eps.missing[0]).toMatch(/contingently issuable/)
  })

  // Example 9, Case D (ASC 260-10-55-76A to 55-76C), 20X8 mapped to 2026: 25,000 common shares,
  // 5,000 unvested awards with nonforfeitable 1:1 dividends, net income $100,000, a $1.50
  // dividend, and 300 awards not expected to vest at year end.
  it('Example 9, Case D: two-class basic EPS $3.35 for common, $3.26 for the awards; undistributed $55,450, $1.85 a share', () => {
    const r = stockCompensationReport({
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
      report: years('2026-01-01', '2026-12-31'),
    })
    const p = r.eps.periods[0]
    expect(p.twoClass).toEqual({
      participatingUnits: 5_000,
      unitsNotExpectedToVest: 300,
      distributedToCommon: 37_500,
      distributedToAwards: 7_050,
      undistributedEarnings: 55_450,
      undistributedPerShare: 1.85,
      awardsEps: 3.26,
    })
    expect(p.basic).toBe(3.35)
    expect(p.diluted).toBeLessThanOrEqual(p.basic)
  })
})



describe('one set of outstanding units', () => {
  const g = (over: Partial<StockCompGrant> = {}): StockCompGrant => ({
    id: 'o', type: 'option', grantDate: '2025-01-01', quantity: 200, exercisePrice: 4, expirationDate: '2026-06-30', fairValuePerUnit: 10,
    tranches: [{ vestDate: '2026-01-01', quantity: 100 }, { vestDate: '2027-01-01', quantity: 100 }], ...over,
  })
  const run = (grant: StockCompGrant, events: StockCompEvent[], from: string, to: string, framework?: 'ifrs') =>
    stockCompensationReport({
      framework, policy: { attribution: 'graded', forfeitures: framework ? 'estimate' : 'as-occur' }, grants: [grant], events,
      report: { from, to, frequency: 'year', sharePriceAtEnd: 10 },
    })
  it('an option lapses the day after it expires, recorded or not', () => {
    const silent = run(g(), [], '2026-01-01', '2026-12-31')
    const rf = silent.optionRollForwards[0]
    expect(rf.expired.units).toBe(100)
    expect(rf.forfeited.units).toBe(100)
    expect(rf.outstandingEnding.units).toBe(0)
    expect(silent.unrecognizedCost).toBe(0)
    expect(run(g(), [{ type: 'forfeit', grantId: 'o', date: '2026-07-01', quantity: 100 }, { type: 'expire', grantId: 'o', date: '2026-07-01' }], '2026-01-01', '2026-12-31')).toEqual(silent)
    expect(run(g(), [], '2026-01-01', '2026-06-30').optionRollForwards[0].outstandingEnding.units).toBe(200)
  })
  it('a termination deadline lapses vested options; an extension must precede the lapse', () => {
    const left: StockCompEvent = { type: 'forfeit', grantId: 'o', date: '2026-02-01', exerciseDeadline: '2026-03-01' }
    const extend = (date: string): StockCompEvent => ({ type: 'modify', grantId: 'o', date, kind: 'extend-term', fairValueBefore: 0, fairValueAfter: 0, newExpirationDate: '2028-01-01' })
    expect(run(g(), [left], '2026-01-01', '2026-12-31').optionRollForwards[0].expired.units).toBe(100)
    expect(run(g(), [left, extend('2026-03-01')], '2026-01-01', '2026-12-31').optionRollForwards[0].outstandingEnding.units).toBe(100)
    // An extension after the lapse, in or past the report, cannot rewrite it.
    for (const date of ['2026-04-01', '2027-01-01']) expect(() => run(g(), [left, extend(date)], '2026-01-01', '2026-12-31')).toThrow(/after expiration requires review/)
    expect(() => run(g(), [extend('2027-01-01')], '2026-01-01', '2026-12-31')).toThrow(/expired on 2026-06-30/)
  })
  it('a later event never rewrites an earlier period', () => {
    const events: StockCompEvent[] = [
      { type: 'exercise', grantId: 'o', date: '2026-02-01', quantity: 10 },
      { type: 'modify', grantId: 'o', date: '2026-06-30', kind: 'extend-term', fairValueBefore: 1, fairValueAfter: 2, newExpirationDate: '2026-12-31' },
      { type: 'forfeit', grantId: 'o', date: '2026-09-01' },
    ]
    for (let n = 0; n < events.length; n++)
      expect(run(g(), events.slice(0, n + 1), '2026-01-01', '2026-01-31').optionRollForwards).toEqual(run(g(), [], '2026-01-01', '2026-01-31').optionRollForwards)
    expect(run(g(), events, '2026-01-01', '2026-08-31').optionRollForwards).toEqual(run(g(), events.slice(0, 2), '2026-01-01', '2026-08-31').optionRollForwards)
  })
  it('a repurchase after expiration takes the surviving early-exercised shares', () => {
    const r = run(g({ tranches: [{ vestDate: '2028-01-01', quantity: 200 }] }), [
      { type: 'early-exercise', grantId: 'o', date: '2025-02-01', quantity: 60 },
      { type: 'forfeit', grantId: 'o', date: '2026-07-01', quantity: 140 },
      { type: 'forfeit', grantId: 'o', date: '2026-09-01', quantity: 20 },
    ], '2026-01-01', '2026-12-31')
    expect(r.earlyExercise[0]).toMatchObject({ repurchasedUnits: 20, liabilityEnding: 160 })
    expect(r.optionRollForwards[0].forfeited.units).toBe(160)
  })
  it('units due to vest the day after expiration are forfeited; early-exercised shares vest', () => {
    const grant = g({ tranches: [{ vestDate: '2026-07-01', quantity: 200 }] })
    const r = run(grant, [{ type: 'early-exercise', grantId: 'o', date: '2025-02-01', quantity: 60 }], '2025-01-01', '2026-12-31')
    expect(r.optionRollForwards[0]).toMatchObject({ forfeited: { units: 140 }, expired: { units: 0 }, exercised: { units: 60 }, outstandingEnding: { units: 0 } })
    expect(r.totalExpense).toBe(600)
    expect(run(grant, [], '2025-01-01', '2026-12-31').totalExpense).toBe(0)
  })
  it.each([
    ['2026-06-30', 0, 100, 0, 1_000],
    ['2026-07-01', 0, 0, 100, 0],
    ['2026-07-02', 0, 0, 100, 0],
    ['2026-07-01', 50, 0, 50, 500],
  ] as const)('expiry classifies vesting on %s with %s early-exercised shares', (vestDate, early, expired, forfeited, expense) => {
    const grant = g({ quantity: 100, tranches: [{ vestDate, quantity: 100 }] })
    const events: StockCompEvent[] = early ? [{ type: 'early-exercise', grantId: 'o', date: '2025-02-01', quantity: early }] : []
    const atExpiry = run(grant, events, '2025-01-01', '2026-06-30')
    expect(atExpiry.optionRollForwards[0].outstandingEnding.units).toBe(100)
    const after = run(grant, events, '2025-01-01', '2026-12-31')
    expect(after.optionRollForwards[0].expired.units).toBe(expired)
    expect(after.optionRollForwards[0].forfeited.units).toBe(forfeited)
    expect(after.totalExpense).toBe(expense)
    if (early) expect(after.earlyExercise[0].vestedUnits).toBe(early)
  })
  it.each(['2026-06-15', '2026-07-01'])('expiry checks Method 2 original vesting at the last valid day: %s', (originalVest) => {
    const grant = g({ quantity: 100, tranches: [{ vestDate: originalVest, quantity: 100 }] })
    const r = run(grant, [{ type: 'modify', grantId: 'o', date: '2025-06-01', kind: 'change-vesting',
      newTranches: [{ vestDate: '2027-01-01', quantity: 100 }],
    }], '2025-01-01', '2026-12-31')
    expect(r.optionRollForwards[0].forfeited.units).toBe(100)
    expect(r.totalExpense).toBe(originalVest === '2026-06-15' ? 1_000 : 0)
  })
  it('early-exercised shares survive expiration', () => {
    const r = run(g(), [{ type: 'early-exercise', grantId: 'o', date: '2025-02-01', quantity: 200 }], '2026-01-01', '2026-12-31')
    expect(r.earlyExercise[0].unvestedSharesEnding).toBe(100)
    expect(r.optionRollForwards[0].outstandingEnding.units).toBe(100)
  })
  it('roll-forward rows price early-exercised shares at what was paid, and a repricing costs only options', () => {
    const r = run(g({ expirationDate: '2035-01-01', tranches: [{ vestDate: '2028-01-01', quantity: 200 }] }), [
      { type: 'early-exercise', grantId: 'o', date: '2025-02-01', quantity: 100 },
      { type: 'modify', grantId: 'o', date: '2025-03-01', kind: 'reprice', fairValueBefore: 1, fairValueAfter: 3, newExercisePrice: 6 },
      { type: 'early-exercise', grantId: 'o', date: '2025-04-01', quantity: 100 },
    ], '2025-01-01', '2025-12-31')
    expect(r.optionRollForwards[0].outstandingEnding).toMatchObject({ units: 200, weightedAverageExercisePrice: 5, aggregateIntrinsicValue: 1_000 })
    expect(r.optionRollForwards[0].repricedUnits).toBe(100)
    expect(r.modifications[0]).toMatchObject({ unitsAffected: 100, incrementalCost: 200 })
  })
  it('early exercise is refused under IFRS', () => {
    expect(() => run(g(), [{ type: 'early-exercise', grantId: 'o', date: '2025-02-01', quantity: 1 }], '2025-01-01', '2025-12-31', 'ifrs')).toThrow(/IFRS 2 is not modeled/)
  })
})

describe('quantities keep one unit base', () => {
  const policy = { attribution: 'graded', forfeitures: 'as-occur' } as const
  const two = (a?: string, b?: string): StockCompGrant => ({
    id: 'q', type: 'option', grantDate: '2025-01-01', quantity: 100, exercisePrice: 1, expirationDate: '2035-01-01', fairValuePerUnit: 8,
    tranches: [{ vestDate: '2026-01-01', quantity: 50, conditionId: a }, { vestDate: '2027-01-01', quantity: 50, conditionId: b }],
  })
  it('a grant-level quantity counts only tranches without their own condition', () => {
    const r = stockCompensationReport({ policy, grants: [{ ...two(undefined, 'b'), performance: [{ asOf: '2025-01-01', probable: true, quantity: 50 }] }], report: years('2025-01-01', '2027-12-31') })
    expect(r.totalExpense).toBe(400)
  })
  it('an expected-to-vest count goes to the units probable of vesting', () => {
    const r = stockCompensationReport({
      policy: { attribution: 'graded', forfeitures: 'estimate' },
      grants: [{ ...two(undefined, 'b'), performance: [{ asOf: '2025-01-01', conditionId: 'b', probable: false }], forfeitureEstimates: [{ asOf: '2025-01-01', expectedToVest: 40 }] }],
      report: years('2025-01-01', '2025-06-30'),
    })
    within(r.totalExpense, 40 * 8 * (181 / 365), 0.01)
  })
  it('a condition cannot count one quantity for its own tranche and for one modified into it', () => {
    expect(() =>
      stockCompensationReport({
        policy,
        grants: [{ ...two(undefined, 'b'), performance: [{ asOf: '2025-01-01', conditionId: 'b', probable: true, quantity: 50 }] }],
        events: [{ type: 'modify', grantId: 'q', date: '2025-06-01', kind: 'other', fairValueBefore: 1, fairValueAfter: 1, modifiedConditionId: 'b' }],
        report: years('2025-01-01', '2027-12-31'),
      }),
    ).toThrow(/multiple original condition groups/)
  })
  it('unrecognized cost reads a modified quantity against its whole cohort', () => {
    const r = stockCompensationReport({
      policy,
      grants: [{ ...two(), performance: [{ asOf: '2025-01-01', probable: true }, { asOf: '2025-06-01', conditionId: 'n', probable: true, quantity: 60 }] }],
      events: [{ type: 'modify', grantId: 'q', date: '2025-06-01', kind: 'other', probability: 'improbable-to-probable', fairValueBefore: 8, fairValueAfter: 8, modifiedConditionId: 'n' }],
      report: years('2025-01-01', '2025-12-31'),
    })
    within(r.totalExpense + r.unrecognizedCost, 60 * 8, 0.02)
  })
  it('a split between vestings never takes back vested units', () => {
    const r = stockCompensationReport({
      policy,
      grants: [{ ...two(), tranches: [60, 1, 39].map((quantity, i) => ({ vestDate: `${2026 + i}-01-01`, quantity })), performance: [{ asOf: '2025-01-01', probable: true, quantity: 1 }] }],
      splits: [{ date: '2026-06-01', ratio: 10 }],
      report: { from: '2025-01-01', to: '2028-12-31', frequency: 'year' },
    })
    expect(r.optionRollForwards[0].exercisableEnding.units).toBe(10)
    expect(r.totalExpense).toBe(8)
  })
  it('a Type III modification leaves units that had already vested at their cost', () => {
    const r = stockCompensationReport({
      policy, grants: [two()],
      events: [{ type: 'modify', grantId: 'q', date: '2026-02-01', kind: 'other', probability: 'improbable-to-probable', fairValueBefore: 3, fairValueAfter: 3 }],
      report: years('2025-01-01', '2027-12-31'),
    })
    expect(r.totalExpense).toBe(50 * 8 + 50 * 3)
    expect(r.modifications[0].incrementalCost).toBe(150)
  })
})

describe('properties', () => {
  // A seeded generator: the same fictional histories on every run.
  const rng = (seed: number) => () => {
    seed = (seed * 1_664_525 + 1_013_904_223) % 4_294_967_296
    return seed / 4_294_967_296
  }
  const history = (seed: number, splitDate: string, ratio: number) => {
    const r = rng(seed)
    const int = (a: number, b: number) => a + Math.floor(r() * (b - a + 1))
    const q = [int(101, 399), int(101, 399), int(101, 399)]
    const at = (date: string) => (date >= splitDate ? ratio : 1)
    const u = (n: number, date: string) => n * at(date)
    const px = (n: number, date: string) => n / at(date)
    const estimate = r() < 0.5
    const grant: StockCompGrant = {
      id: 'g', type: 'option', grantDate: '2025-01-01', quantity: q[0] + q[1] + q[2], exercisePrice: 1.23, expirationDate: r() < 0.3 ? '2027-06-30' : '2035-01-01',
      tranches: q.map((quantity, i) => ({ vestDate: `${2026 + i}-01-01`, quantity, ...(r() < 0.5 ? { fairValuePerUnit: int(1, 99) / 7 } : {}) })),
      valuation: { sharePrice: 1.2345, volatility: 0.61, riskFreeRate: 0.037, expectedTerm: { years: 5.5 } },
      ...(estimate ? { forfeitureEstimates: [{ asOf: '2025-01-01', annualRate: 0.0713 }] } : {}),
      ...(r() < 0.3 ? { performance: [{ asOf: '2025-01-01', probable: true, quantity: int(100, 250) }] } : {}),
    }
    const value = (sharePrice: number, exercisePrice: number, date: string) => ({ sharePrice: px(sharePrice, date), exercisePrice: px(exercisePrice, date), volatility: 0.61, riskFreeRate: 0.037, expectedTermYears: 4.5 })
    const maybe: [number, () => StockCompEvent][] = [
      [0.4, () => ({ type: 'early-exercise', grantId: 'g', date: '2025-03-01', quantity: u(int(1, 90), '2025-03-01'), sharePrice: px(1.5, '2025-03-01') })],
      [0.7, () => ({ type: 'forfeit', grantId: 'g', date: '2025-05-01', quantity: u(int(1, 60), '2025-05-01') })],
      // Before the split the fair values come from the model; stated ones are used after it.
      [0.5, () => (at('2025-09-01') === 1
        ? { type: 'modify', grantId: 'g', date: '2025-09-01', kind: 'reprice', valuationBefore: value(0.9, 1.23, '2025-09-01'), valuationAfter: value(0.9, 0.9, '2025-09-01'), newExercisePrice: 0.9 }
        : { type: 'modify', grantId: 'g', date: '2025-09-01', kind: 'reprice', fairValueBefore: px(0.3, '2025-09-01'), fairValueAfter: px(0.4, '2025-09-01'), newExercisePrice: px(0.9, '2025-09-01') })],
      [0.5, () => ({ type: 'modify', grantId: 'g', date: '2026-04-01', kind: 'accelerate', quantity: u(int(1, 40), '2026-04-01') })],
      [0.4, () => ({ type: 'cancel', grantId: 'g', date: '2026-08-01', quantity: u(int(1, 30), '2026-08-01') })],
      [0.6, () => ({ type: 'forfeit', grantId: 'g', date: '2026-10-01', quantity: u(int(1, 40), '2026-10-01') })],
    ]
    const events = maybe.flatMap(([p, f]) => (r() < p ? [f()] : []))
    const input: StockCompInput = {
      policy: { attribution: r() < 0.5 ? 'graded' : 'straight-line', forfeitures: estimate ? 'estimate' : 'as-occur' },
      grants: [grant], events, report: { from: '2025-01-01', to: '2028-12-31', frequency: 'quarter' },
    }
    return ratio === 1 ? input : { ...input, splits: [{ date: splitDate, ratio }] }
  }
  it('a split changes no period’s cost', () => {
    // Once every event and vesting is past, to the cent. Before that, a later pro-rata forfeiture
    // or outcome is in whole post-split units, so it can land within a unit or two.
    for (let seed = 1; seed <= 150; seed++)
      for (const [date, ratio, tolerance] of [['2028-06-01', 7, 0.011], ['2029-06-01', 3, 0.011], ['2025-02-01', 2, 45], ['2026-06-01', 10, 45]] as const) {
        const plain = stockCompensationReport(history(seed, date, 1))
        const split = stockCompensationReport(history(seed, date, ratio))
        const worst = Math.max(...plain.periods.map((p, i) => Math.abs(p.cumulative - split.periods[i].cumulative)))
        expect({ seed, date, worst: worst <= tolerance ? 0 : worst }).toEqual({ seed, date, worst: 0 })
        expect(split.optionRollForwards[0].granted.units).toBe(plain.optionRollForwards[0].granted.units * ratio)
        if (tolerance < 1) expect(split.optionRollForwards[0].forfeited.units).toBe(plain.optionRollForwards[0].forfeited.units * ratio)
      }
  })
  it('a split changes no tax effect, and the deferred tax asset balances', () => {
    for (let seed = 1; seed <= 150; seed++) {
      const run = (ratio: number) =>
        stockCompensationReport({ ...history(seed, '2029-06-01', ratio), tax: { rate: 0.25, treatments: [{ grantId: 'g', treatment: 'deductible', deductionTiming: 'vesting' }], deductions: [1, 2, 3].map((y) => ({ grantId: 'g', date: `202${5 + y}-01-01`, amount: 0 })) } }).taxEffects
      const plain = run(1)
      run(3).periods.forEach((p, i) => within(p.incomeTaxBenefit, plain.periods[i].incomeTaxBenefit, 0.02))
      const moved = plain.periods.reduce((n, p) => n + p.deferredTaxBenefit - p.deferredTaxAssetWrittenOff, plain.deferredTaxAssetBeginning)
      within(moved, plain.deferredTaxAssetEnding, 0.2)
    }
  })
  it('a split restates potential shares and changes no assumed proceeds', () => {
    for (let seed = 1; seed <= 100; seed++) {
      const run = (ratio: number) =>
        stockCompensationReport({
          ...history(seed, '2029-06-01', ratio),
          eps: { periods: [2025, 2026, 2027].map((y) => ({ from: `${y}-01-01`, to: `${y}-12-31`, netIncome: 1_000_000, weightedAverageShares: 100_000, averageSharePrice: 9 })) },
        }).eps.periods
      const plain = run(1)
      run(3).forEach((p, i) =>
        p.grants.forEach((g, n) => {
          within(g.assumedProceeds, plain[i].grants[n].assumedProceeds, 0.02)
          within(g.incrementalShares, plain[i].grants[n].incrementalShares * 3, 0.05)
        }),
      )
    }
  })
  it('every roll-forward balances', () => {
    for (let seed = 1; seed <= 300; seed++) {
      const rf = stockCompensationReport(history(seed, '2026-06-01', 2)).optionRollForwards[0]
      const net = rf.outstandingBeginning.units + rf.granted.units - rf.exercised.units - rf.forfeited.units - rf.cancelled.units - rf.expired.units
      expect({ seed, net }).toEqual({ seed, net: rf.outstandingEnding.units })
    }
  })
  it('the early-exercise liability balances', () => {
    for (let seed = 1; seed <= 300; seed++)
      for (const x of stockCompensationReport(history(seed, '2026-06-01', 2)).earlyExercise)
        within(x.liabilityBeginning + x.cashReceived - x.reclassifiedToEquity - x.liabilityReleased, x.liabilityEnding, 0.02)
  })
})
