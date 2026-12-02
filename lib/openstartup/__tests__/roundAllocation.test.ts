import { describe, expect, it } from 'vitest'
import { allocateProRata, planClosings, proRataBasisShares, type ProRataRight } from '../roundAllocation'
import { proRataShares } from '../round'
import { modelDecimalRound } from '../capTableDecimal'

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

const right = (overrides: Partial<ProRataRight> & Pick<ProRataRight, 'holderId'>): ProRataRight => ({
  source: 'investors_rights', heldShares: '100', basisShares: '1000', takeUp: 'full', ...overrides,
})

describe('YC Post-Money Safe User Guide, Appendix II Example 1', () => {
  // ABC, Inc.: 9,250,000 founder common; 300,000 options and 350,000 promised options;
  // 100,000 unissued pool. Investor A converts 588,235 shares, Investor B (pro rata side
  // letter) 1,176,470. Company Capitalization 11,764,705. The Series A sells 4,486,719
  // shares: the lead's $4,000,000 buys 3,589,375 and other new investors 897,344.
  const basis = proRataBasisShares(
    'safe_company_capitalization',
    { outstanding: '0', derivatives: '0', converting: '1176470' },
    { outstanding: '9250000', derivatives: '650000', converting: '1764705', unissuedPool: '100000' },
  )

  it('takes the side letter ratio over the Company Capitalization', () => {
    expect(basis).toEqual({ heldShares: '1176470', basisShares: '11764705' })
  })

  it('replays Investor B’s pro rata (448,671) and the guide’s carve-out from the other new investors', () => {
    const result = allocateProRata({
      offeredShares: '4486719',
      rights: [{ holderId: 'investor-b', source: 'safe_side_letter', ...basis, takeUp: 'full' }],
      newInvestors: [
        { holderId: 'lead', shares: '3589375', lead: true },
        { holderId: 'other-new-investors', shares: '897344' },
      ],
    })
    expect(result.rights[0]!.allocatedShares).toBe('448671')
    expect(result.newInvestors.map((n) => n.allocatedShares)).toEqual(['3589375', '448673'])
    expect(result.newInvestorShares).toBe('4038048')
    expect(result.unsoldShares).toBe('0')
    expect(result.notes.some((n) => n.includes('initial closing'))).toBe(true)
  })
})

describe('proRataBasisShares', () => {
  const holder = { outstanding: '1000', derivatives: '200', converting: '300' }
  const company = { outstanding: '8000', derivatives: '1000', converting: '1000', unissuedPool: '500' }
  it('distinguishes the NVCA fully diluted, with-pool and outstanding bases', () => {
    expect(proRataBasisShares('fully_diluted', holder, company)).toEqual({ heldShares: '1500', basisShares: '10000' })
    expect(proRataBasisShares('fully_diluted_with_pool', holder, company)).toEqual({ heldShares: '1500', basisShares: '10500' })
    expect(proRataBasisShares('outstanding', holder, company)).toEqual({ heldShares: '1000', basisShares: '8000' })
  })
  it('rejects a holder larger than its basis', () => {
    expect(() => proRataBasisShares('outstanding', { ...holder, outstanding: '9000' }, company)).toThrow(RangeError)
    expect(() => proRataBasisShares('fully_diluted', holder, { ...company, derivatives: '-100' })).toThrow(RangeError)
    expect(() => proRataBasisShares('fully_diluted', { ...holder, converting: '1.5' }, company)).toThrow(RangeError)
  })
})

describe('allocateProRata', () => {
  it('matches round.ts proRataShares within one share, and exactly where the percentage is exact', () => {
    const next = rng(20261202)
    for (let i = 0; i < 500; i++) {
      const offered = Math.floor(next() * 50_000_000) + 1
      const basisShares = Math.floor(next() * 100_000_000) + 1
      const held = Math.floor(next() * basisShares)
      const exact = allocateProRata({
        offeredShares: String(offered),
        rights: [right({ holderId: 'h', heldShares: String(held), basisShares: String(basisShares) })],
        newInvestors: [],
      }).rights[0]!.entitlementShares
      const approx = proRataShares(offered, (held / basisShares) * 100)
      expect(Math.abs(Number(exact) - approx)).toBeLessThanOrEqual(1)
    }
    expect(proRataShares(4_486_719, 10)).toBe(448_671)
    const tenPct = allocateProRata({ offeredShares: '4486719', rights: [right({ holderId: 'h', heldShares: '1', basisShares: '10' })], newInvestors: [] })
    expect(tenPct.rights[0]!.entitlementShares).toBe('448671')
  })

  it('handles partial take-up and a declined right', () => {
    const r = allocateProRata({
      offeredShares: '1000',
      rights: [
        right({ holderId: 'a', takeUp: 'partial', partialShares: '40' }),
        right({ holderId: 'b', takeUp: 'none' }),
      ],
      newInvestors: [{ holderId: 'new', shares: '1000' }],
    })
    expect(r.rights.map((x) => x.allocatedShares)).toEqual(['40', '0'])
    expect(r.newInvestors[0]!.allocatedShares).toBe('960')
    expect(() =>
      allocateProRata({ offeredShares: '1000', rights: [right({ holderId: 'a', takeUp: 'partial', partialShares: '101' })], newInvestors: [] }),
    ).toThrow(/exceeds the entitlement/)
  })

  it('allocates the unsubscribed shares to Fully Exercising Investors by held shares, capped at each request (NVCA IRA §4.1(b))', () => {
    const r = allocateProRata({
      offeredShares: '1000',
      rights: [
        right({ holderId: 'a', heldShares: '100', takeUp: 'none' }),
        right({ holderId: 'b', heldShares: '200', oversubscribeShares: '1000' }),
        right({ holderId: 'c', heldShares: '300', oversubscribeShares: '50' }),
      ],
      newInvestors: [{ holderId: 'new', shares: '1000' }],
    })
    // Entitlements 100 / 200 / 300; A declines its 100. B and C split it 200:300 = 40 / 60,
    // C is capped at 50, and the 10 left goes to B.
    expect(r.rights.map((x) => x.oversubscriptionShares)).toEqual(['0', '50', '50'])
    expect(r.rights.map((x) => x.allocatedShares)).toEqual(['0', '250', '350'])
    expect(r.newInvestorShares).toBe('400')
  })

  it('gives the shares that flooring leaves in an oversubscription to the largest remainders', () => {
    const r = allocateProRata({
      offeredShares: '310',
      rights: [
        right({ holderId: 'a', heldShares: '100', basisShares: '310', takeUp: 'none' }),
        right({ holderId: 'b', heldShares: '70', basisShares: '310', oversubscribeShares: '1000' }),
        right({ holderId: 'c', heldShares: '70', basisShares: '310', oversubscribeShares: '1000' }),
        right({ holderId: 'd', heldShares: '70', basisShares: '310', oversubscribeShares: '1000' }),
      ],
      newInvestors: [],
    })
    // A declines 100; B, C and D split it equally: 33 each and the last share to B.
    expect(r.rights.map((x) => x.oversubscriptionShares)).toEqual(['0', '34', '33', '33'])
    expect(r.unsoldShares).toBe('0')
  })

  it('keeps the flooring remainder within each oversubscription request', () => {
    // 99 unsubscribed shares split 90:1×10 give the large holder 89 and the others 0 each;
    // the 10 left go one each to the ten small holders, whose remainders are largest.
    const small = Array.from({ length: 10 }, (_, k) =>
      right({ holderId: `s${k}`, heldShares: '1', basisShares: '1000', oversubscribeShares: '50' }))
    const r = allocateProRata({
      offeredShares: '1000',
      rights: [
        right({ holderId: 'declines', heldShares: '99', basisShares: '1000', takeUp: 'none' }),
        right({ holderId: 'large', heldShares: '90', basisShares: '1000', oversubscribeShares: '90' }),
        ...small,
      ],
      newInvestors: [],
    })
    const over = Object.fromEntries(r.rights.map((x) => [x.holderId, x.oversubscriptionShares]))
    expect(over.large).toBe('89')
    for (let k = 0; k < 10; k++) expect(over[`s${k}`]).toBe('1')
  })

  it('applies a super pro rata multiple and cuts back elections that exceed the offering', () => {
    const r = allocateProRata({
      offeredShares: '1000',
      rights: [
        right({ holderId: 'a', heldShares: '300', multiple: '2' }),
        right({ holderId: 'b', heldShares: '300', multiple: '1.5' }),
      ],
      newInvestors: [{ holderId: 'new', shares: '1000' }],
    })
    // 600 + 450 = 1,050 elected against 1,000 offered: cut back 600:450.
    expect(r.rights.map((x) => x.entitlementShares)).toEqual(['600', '450'])
    expect(r.rights.map((x) => x.allocatedShares)).toEqual(['571', '429'])
    expect(r.rights.map((x) => x.cutbackShares)).toEqual(['29', '21'])
    expect(r.newInvestors[0]!.allocatedShares).toBe('0')
  })

  it('cuts back non-lead new investors first, then leads', () => {
    const r = allocateProRata({
      offeredShares: '1000',
      rights: [right({ holderId: 'a', heldShares: '500' })],
      newInvestors: [
        { holderId: 'lead', shares: '800', lead: true },
        { holderId: 'x', shares: '100' },
        { holderId: 'y', shares: '100' },
      ],
    })
    expect(r.newInvestors.map((n) => n.allocatedShares)).toEqual(['500', '0', '0'])
    expect(r.newInvestors.map((n) => n.cutbackShares)).toEqual(['300', '100', '100'])
  })

  it('never allocates more than the shares offered', () => {
    const next = rng(7)
    for (let i = 0; i < 300; i++) {
      const offered = Math.floor(next() * 100_000)
      const rights = Array.from({ length: 1 + Math.floor(next() * 5) }, (_, k) => {
        const takeUp = (['full', 'partial', 'none'] as const)[Math.floor(next() * 3)]!
        return right({
          holderId: `r${k}`,
          heldShares: String(Math.floor(next() * 300)),
          multiple: next() < 0.3 ? '2.5' : undefined,
          takeUp,
          partialShares: takeUp === 'partial' ? '0' : undefined,
          oversubscribeShares: takeUp === 'full' && next() < 0.5 ? String(Math.floor(next() * 50_000)) : undefined,
        })
      })
      const r = allocateProRata({ offeredShares: String(offered), rights, newInvestors: [{ holderId: 'new', shares: String(offered) }] })
      const sum = BigInt(r.proRataShares) + BigInt(r.newInvestorShares) + BigInt(r.unsoldShares)
      expect(sum).toBe(BigInt(offered))
      for (const x of r.rights) expect(BigInt(x.allocatedShares)).toBeGreaterThanOrEqual(BigInt(0))
    }
  })

  it('rejects a holder listed as both a rights holder and a new investor', () => {
    expect(() =>
      allocateProRata({ offeredShares: '10', rights: [right({ holderId: 'a' })], newInvestors: [{ holderId: 'a', shares: '10' }] }),
    ).toThrow(/under rights/)
  })
})

describe('planClosings', () => {
  const base = {
    holdings: [{ holderId: 'founders', shares: '8000000' }, { holderId: 'options', shares: '1000000' }],
    availablePoolShares: '1000000',
    poolIncreaseShares: '600000',
    conversions: [{ holderId: 'safe-holder', shares: '500000' }],
    closings: [
      { id: 'initial', date: '2027-03-01', purchases: [{ holderId: 'lead', shares: '3000000' }] },
      { id: 'second', date: '2027-04-15', purchases: [{ holderId: 'angel', shares: '1000000' }] },
    ],
  }

  it('reserves the whole top-up at the initial closing', () => {
    const plan = planClosings({ ...base, poolTopUp: 'initial' })
    expect(plan.closings.map((c) => c.poolIncreaseShares)).toEqual(['600000', '0'])
    expect(plan.closings[0]!.fullyDilutedShares).toBe('14100000')
    expect(plan.final.fullyDilutedShares).toBe('15100000')
    expect(plan.final.availablePoolShares).toBe('1600000')
    expect(Number(plan.closings[0]!.poolPct)).toBeGreaterThan(Number(plan.final.poolPct))
    expect(plan.closings[0]!.conversionShares).toBe('500000')
    expect(plan.closings[1]!.conversionShares).toBe('0')
  })

  it('spreads the top-up in proportion to shares sold, ending at the same final table', () => {
    const spread = planClosings({ ...base, poolTopUp: 'spread' })
    expect(spread.closings.map((c) => c.poolIncreaseShares)).toEqual(['450000', '150000'])
    const initial = planClosings({ ...base, poolTopUp: 'initial' })
    expect(spread.final.rows).toEqual(initial.final.rows)
    expect(spread.final.fullyDilutedShares).toBe(initial.final.fullyDilutedShares)
  })

  it('enforces the SPA deadline and additional-share limit, and initial-closing-only rights', () => {
    expect(() => planClosings({ ...base, poolTopUp: 'initial', additionalClosingDeadline: '2027-04-01' })).toThrow(/deadline/)
    expect(() => planClosings({ ...base, poolTopUp: 'initial', maxAdditionalShares: '999999' })).toThrow(/allowed/)
    expect(() => planClosings({ ...base, poolTopUp: 'initial', initialClosingOnly: ['angel'] })).toThrow(/initial closing/)
    expect(() =>
      planClosings({ ...base, poolTopUp: 'initial', closings: [base.closings[1]!, { ...base.closings[0]!, id: 'late' }] }),
    ).toThrow(/before the closing it follows/)
  })

  it('reports ownership that sums to 100% after each closing', () => {
    for (const c of planClosings({ ...base, poolTopUp: 'spread' }).closings) {
      const held = c.rows.reduce((n, r) => n + BigInt(r.shares), BigInt(0)) + BigInt(c.availablePoolShares)
      expect(held.toString()).toBe(c.fullyDilutedShares)
    }
  })
})

describe('modelDecimalRound sizingNewMoney', () => {
  const round = {
    fullyDilutedShares: '10000000', availablePoolShares: '750000',
    safes: [{ id: 'safe-a', holderId: 'angel-a', amount: '200000', cap: '4000000' }],
    preMoney: '15000000', poolTargetPct: 10,
  }
  it('prices an initial closing like the whole round when sized to the whole round', () => {
    const whole = modelDecimalRound({ ...round, investments: [{ holderId: 'lead', amount: '4000000' }, { holderId: 'angel', amount: '1000000' }] })
    const initial = modelDecimalRound({ ...round, investments: [{ holderId: 'lead', amount: '4000000' }], sizingNewMoney: '5000000' })
    expect(initial.pricePerShare).toBe(whole.pricePerShare)
    expect(initial.poolIncrease).toBe(whole.poolIncrease)
    expect(initial.pricingShares).toBe(whole.pricingShares)
    expect(initial.postMoney).toBe(whole.postMoney)
    expect(initial.allocations[0]).toEqual(whole.allocations[0])
    expect(() => modelDecimalRound({ ...round, investments: [{ holderId: 'lead', amount: '4000000' }], sizingNewMoney: '0' })).toThrow(/positive/)
  })
})
