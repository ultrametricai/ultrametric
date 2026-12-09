import { describe, expect, it } from 'vitest'
import { allocateProRata, payToPlayParticipation, planClosings, proRataBasisShares, type ProRataRight } from '../roundAllocation'
import { adjustForIssuances, applyPayToPlay, type Issuance } from '../antiDilution'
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

  it('hand-derives the published super-pro-rata-election-cutback conformance vector', () => {
    // open-modules/conformance/roundAllocation.json, case super-pro-rata-election-cutback.
    // A: 300 of 1,000 basis shares at a 2× multiple entitles 600; B: 500 of 1,000 entitles
    // 500. The 1,100 elected against 1,000 offered cut back by largest remainder:
    // 1,000 × 600/1,100 = 545 remainder 500 and 1,000 × 500/1,100 = 454 remainder 600, so
    // the leftover share goes to B: 545 / 455, cutbacks 55 / 45, and the lead's carve-out
    // reaches zero.
    const r = allocateProRata({
      offeredShares: '1000',
      rights: [
        right({ holderId: 'holder-a', heldShares: '300', multiple: '2' }),
        right({ holderId: 'holder-b', heldShares: '500' }),
      ],
      newInvestors: [{ holderId: 'lead', shares: '1000', lead: true }],
    })
    expect(r.rights.map((x) => x.entitlementShares)).toEqual(['600', '500'])
    expect(r.rights.map((x) => x.allocatedShares)).toEqual(['545', '455'])
    expect(r.rights.map((x) => x.cutbackShares)).toEqual(['55', '45'])
    expect(r.rights.map((x) => x.proRataPct)).toEqual(['60.00000000', '50.00000000'])
    expect(r.newInvestors[0]).toMatchObject({ allocatedShares: '0', cutbackShares: '1000' })
    expect(r.proRataShares).toBe('1000')
    expect(r.unsoldShares).toBe('0')
  })

  it('hand-derives the published nvca-ira-oversubscription conformance vector', () => {
    // open-modules/conformance/roundAllocation.json, case
    // nvca-ira-oversubscription-of-unsubscribed-shares. A takes its 100-share entitlement in
    // full and asks for up to 50 more; B elects 100 of its 200-share entitlement. The 100
    // unsubscribed entitlement shares re-offer to the one Fully Exercising Investor and cap
    // at its 50-share request, so A ends at 150, B keeps its 100, and the lead buys the
    // remaining 750.
    const r = allocateProRata({
      offeredShares: '1000',
      rights: [
        right({ holderId: 'holder-a', heldShares: '100', oversubscribeShares: '50' }),
        right({ holderId: 'holder-b', heldShares: '200', takeUp: 'partial', partialShares: '100' }),
      ],
      newInvestors: [{ holderId: 'lead', shares: '750', lead: true }],
    })
    expect(r.rights.map((x) => x.entitlementShares)).toEqual(['100', '200'])
    expect(r.rights.map((x) => x.electedShares)).toEqual(['100', '100'])
    expect(r.rights.map((x) => x.oversubscriptionShares)).toEqual(['50', '0'])
    expect(r.rights.map((x) => x.allocatedShares)).toEqual(['150', '100'])
    expect(r.newInvestors[0]).toMatchObject({ allocatedShares: '750', cutbackShares: '0' })
    expect(r.proRataShares).toBe('250')
    expect(r.newInvestorShares).toBe('750')
    expect(r.unsoldShares).toBe('0')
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

// One down round with every term at once: pro rata rights with a carve-out, a lead, three
// closings, a pay-to-play whose purchase window ends at the second closing, and broad-based
// weighted-average anti-dilution readjusted across the closings (NVCA charter §4.4.6).
// Fictional company. Before the round: 6,000,000 founder common; Series Seed preferred at a
// $1.00 Original Issue Price (Seed One 1,200,000, Seed Two 500,000, Angel Three 300,000);
// 1,000,000 outstanding options; 1,000,000 unissued pool. The Series A sells at $0.80.
const PRICE = 0.8
const COMPANY = { outstanding: '8000000', derivatives: '1000000', converting: '0', unissuedPool: '1000000' }

// Requests in shares at the round price: the lead's 2,000,000 at the initial closing, Other
// New's 500,000 at the second, and Seed Two's 50,000 new money at each of the second and third.
const requests = [
  { holderId: 'lead', shares: '2000000', lead: true, closing: 'initial' },
  { holderId: 'other-new', shares: '500000', closing: 'second' },
  { holderId: 'seed-two', shares: '50000', closing: 'second' },
  { holderId: 'seed-two', shares: '50000', closing: 'third' },
]
const offered = '2600000'

describe('a round with pro rata, closings, pay-to-play and anti-dilution together', () => {
  // NVCA IRA §4.1(b) fully diluted basis, as it stands before the round: the round's own
  // anti-dilution shares are not "then held" or "then outstanding", so the base is 9,000,000.
  const basis = proRataBasisShares('fully_diluted', { outstanding: '1200000', derivatives: '0', converting: '0' }, COMPANY)
  const allocation = allocateProRata({
    offeredShares: offered,
    rights: [{ holderId: 'seed-one', source: 'investors_rights', ...basis, takeUp: 'full' }],
    newInvestors: requests.map((r, i) => ({ holderId: `n${i}`, shares: r.shares, ...(r.lead ? { lead: true } : {}) })),
  })

  it('carves Seed One’s pro rata out of the non-lead requests across all closings', () => {
    // floor(2,600,000 × 1,200,000 ÷ 9,000,000) = 346,666. The 253,334 left after the lead
    // split 10:1:1 over the non-lead requests: 211,111.67, 21,111.17, 21,111.17, floored to
    // 211,111 + 21,111 + 21,111 and the spare share to the largest remainder (Other New).
    expect(basis).toEqual({ heldShares: '1200000', basisShares: '9000000' })
    expect(allocation.rights[0]).toMatchObject({ entitlementShares: '346666', allocatedShares: '346666', cutbackShares: '0' })
    expect(allocation.newInvestors.map((n) => n.allocatedShares)).toEqual(['2000000', '211112', '21111', '21111'])
    expect(allocation.unsoldShares).toBe('0')
  })

  const closings = [
    { id: 'initial', date: '2027-03-01', purchases: [{ holderId: 'lead', shares: '2000000' }, { holderId: 'seed-one', shares: '346666' }] },
    { id: 'second', date: '2027-04-15', purchases: [{ holderId: 'other-new', shares: '211112' }, { holderId: 'seed-two', shares: '21111' }] },
    { id: 'third', date: '2027-06-01', purchases: [{ holderId: 'seed-two', shares: '21111' }] },
  ]
  const participation = payToPlayParticipation({
    closings: closings.map(({ id, date }) => ({ id, date })),
    windowEnds: '2027-04-15',
    offeredShares: allocation.offeredShares,
    rights: allocation.rights,
    newMoney: allocation.newInvestors.map((n, i) => ({
      holderId: requests[i]!.holderId,
      closingId: requests[i]!.closing,
      requestedShares: n.requestedShares,
      allocatedShares: n.allocatedShares,
    })),
  })

  it('counts purchases inside the window and caps holders that were cut back', () => {
    expect(participation.windowClosingId).toBe('second')
    expect(participation.holders).toEqual([
      { holderId: 'seed-one', purchasedShares: '346666', byClosing: [{ closingId: 'initial', shares: '346666' }] },
      { holderId: 'lead', purchasedShares: '2000000', byClosing: [{ closingId: 'initial', shares: '2000000' }] },
      { holderId: 'other-new', purchasedShares: '211112', byClosing: [{ closingId: 'second', shares: '211112' }], maxPermittedShares: '211112' },
      // The third closing's 21,111 is after the window.
      { holderId: 'seed-two', purchasedShares: '21111', byClosing: [{ closingId: 'second', shares: '21111' }], maxPermittedShares: '21111' },
    ])
  })

  // NVCA charter §5A: the board sets 400,000 Offered Securities aside for the preferred.
  // Pro Rata Amounts on the preferred-only basis: Seed One 240,000, Seed Two 100,000, Angel
  // Three 60,000. Seed Two's is capped at the 21,111 it was permitted after the carve-out.
  const purchased = new Map(participation.holders.map((h) => [h.holderId, h]))
  const pay = applyPayToPlay(
    [
      ['seed-one', 1_200_000],
      ['seed-two', 500_000],
      ['angel-three', 300_000],
    ].map(([holder, shares]) => {
      const p = purchased.get(holder as string)
      return {
        holder: holder as string,
        seriesName: 'Series Seed',
        preferredShares: shares as number,
        originalIssuePrice: 1,
        conversionPriceBefore: 1,
        offeredSecuritiesPurchased: Number(p?.purchasedShares ?? 0),
        ...(p?.maxPermittedShares ? { maxPermitted: Number(p.maxPermittedShares) } : {}),
      }
    }),
    { offeredSecurities: 400_000, conversion: 'applicable-portion', mechanism: 'convert-to-common' },
  )

  it('converts only the holder that bought nothing, at the pre-round conversion price', () => {
    expect(pay.holdings.map((h) => [h.holder, h.groupProRataAmount, h.participated, h.preferredConverted, h.commonIssued])).toEqual([
      ['seed-one', 240_000, true, 0, 0],
      ['seed-two', 21_111, true, 0, 0],
      ['angel-three', 60_000, false, 300_000, 300_000],
    ])
    expect(pay.series[0]).toMatchObject({ preferredRetained: 1_700_000, liquidationPreferenceAfter: 1_700_000 })
  })

  // Anti-dilution on the retained 1,700,000: A = 6,000,000 common + 2,000,000 preferred as
  // converted + 1,000,000 options = 9,000,000 (the pay-to-play conversion keeps the count).
  // Each closing readjusts on the cumulative issuance, as if every closing occurred at the
  // first (§4.4.6); the final closing's price is the charter's readjusted price.
  const cumulative = [2_346_666, 2_578_889, 2_600_000]
  const prices = cumulative.map((shares) => {
    const round: Issuance = { label: 'Series A', category: 'financing', commonShares: shares, considerationDollars: shares * PRICE }
    return adjustForIssuances(
      { name: 'Series Seed', preferredShares: 1_700_000, originalIssuePrice: 1, conversionPriceBefore: 1 },
      [round],
      'broad-based',
      { broadBaseShares: 9_000_000 },
    )
  })

  it('readjusts the conversion price at each closing on every share issued so far', () => {
    // Initial: $1 × (9,000,000 + 1,877,332.80) ÷ 11,346,666 = 0.95864… → $0.9586.
    // Second: $1 × (9,000,000 + 2,063,111.20) ÷ 11,578,889 = 0.95545… → $0.9555.
    // Final: $1 × (9,000,000 + 2,080,000) ÷ 11,600,000 = 0.95517… → $0.9552.
    expect(prices.map((p) => p.conversionPriceAfter)).toEqual([0.9586, 0.9555, 0.9552])
    // Seed One 1,200,000 and Seed Two 500,000 at $1 ÷ $0.9552: 1,256,281 + 523,450.
    expect(prices[2]!.asConvertedAfter).toBe(1_779_731)
  })

  it('lays the closings out with the purchases the allocation produced', () => {
    const plan = planClosings({
      holdings: [{ holderId: 'founder', shares: '6000000' }, { holderId: 'seed', shares: '2000000' }, { holderId: 'options', shares: '1000000' }],
      availablePoolShares: '1000000',
      poolIncreaseShares: '0',
      poolTopUp: 'initial',
      conversions: [],
      closings,
    })
    expect(plan.closings.map((c) => c.cumulativePurchasedShares)).toEqual(cumulative.map(String))
  })
})

describe('payToPlayParticipation', () => {
  const closings = [
    { id: 'initial', date: '2027-03-01' },
    { id: 'second', date: '2027-04-01' },
  ]
  const request = (holderId: string, closingId: string, requestedShares: string, allocatedShares = requestedShares) =>
    ({ holderId, closingId, requestedShares, allocatedShares })

  it('defaults the window to the initial closing', () => {
    const r = payToPlayParticipation({ closings, newMoney: [request('a', 'initial', '100'), request('b', 'second', '50')] })
    expect(r.windowClosingId).toBe('initial')
    expect(r.holders).toEqual([{ holderId: 'a', purchasedShares: '100', byClosing: [{ closingId: 'initial', shares: '100' }] }])
  })

  it('caps every pro rata right in proportion when elections exceed the shares offered', () => {
    // Super pro rata elections of 900 and 300 for 1,000 offered: × ⅚ → 750 and 250. A
    // The fictional notice separately documents a 500-share maximum for holder c, who declined.
    // Right b buys at the second closing and keeps its cap.
    const allocation = allocateProRata({
      offeredShares: '1000',
      rights: [
        { holderId: 'a', source: 'investors_rights', heldShares: '300', basisShares: '1000', multiple: '3', takeUp: 'full' },
        { holderId: 'b', source: 'investors_rights', heldShares: '100', basisShares: '1000', multiple: '3', takeUp: 'full' },
        { holderId: 'c', source: 'investors_rights', heldShares: '200', basisShares: '1000', multiple: '3', takeUp: 'none' },
      ],
      newInvestors: [],
    })
    expect(allocation.rights.map((r) => r.allocatedShares)).toEqual(['750', '250', '0'])
    const r = payToPlayParticipation({
      closings,
      windowEnds: '2027-04-01',
      offeredShares: allocation.offeredShares,
      rights: allocation.rights.map((x) => (x.holderId === 'b' ? { ...x, closingId: 'second' }
        : x.holderId === 'c' ? { ...x, maxPermittedShares: '500' } : x)),
    })
    expect(r.holders.map((h) => [h.holderId, h.purchasedShares, h.maxPermittedShares])).toEqual([
      ['a', '750', '750'],
      ['b', '250', '250'],
      ['c', '0', '500'],
    ])
  })

  it('keeps a full election that rounding left whole at its allocation', () => {
    // Elections of 1 and 2 for 2 offered: largest remainder gives 1 each, with no cutback for a.
    const allocation = allocateProRata({
      offeredShares: '2',
      rights: [
        { holderId: 'a', source: 'investors_rights', heldShares: '1', basisShares: '2', takeUp: 'full' },
        { holderId: 'b', source: 'investors_rights', heldShares: '1', basisShares: '1', takeUp: 'full' },
      ],
      newInvestors: [],
    })
    expect(allocation.rights.map((x) => [x.allocatedShares, x.cutbackShares])).toEqual([['1', '0'], ['1', '1']])
    const r = payToPlayParticipation({ closings, offeredShares: allocation.offeredShares, rights: allocation.rights })
    expect(r.holders.map((h) => h.maxPermittedShares)).toEqual(['1', '1'])
  })

  it('requires a supported maximum for a partial election and carries the shortfall into conversion', () => {
    const allocation = allocateProRata({
      offeredShares: '1000',
      rights: [
        { holderId: 'a', source: 'investors_rights', heldShares: '900', basisShares: '1000', takeUp: 'full' },
        { holderId: 'b', source: 'investors_rights', heldShares: '600', basisShares: '1000', takeUp: 'partial', partialShares: '300' },
      ],
      newInvestors: [],
    })
    // The actual 900:300 elections allocate 750:250. They do not establish the maximum
    // B was permitted to buy. This fictional notice states 400, supplied independently.
    const input = { closings, offeredShares: '1000', rights: allocation.rights }
    expect(() => payToPlayParticipation(input)).toThrow(/documented maxPermittedShares/)
    const result = payToPlayParticipation({ ...input,
      rights: allocation.rights.map((r) => r.holderId === 'b' ? { ...r, maxPermittedShares: '400' } : r),
    })
    const b = result.holders.find((h) => h.holderId === 'b')!
    expect(b).toMatchObject({ purchasedShares: '250', maxPermittedShares: '400' })
    const converted = applyPayToPlay([{
      holder: 'b', seriesName: 'Seed', preferredShares: 1000, originalIssuePrice: 1,
      conversionPriceBefore: 1, offeredSecuritiesPurchased: Number(b.purchasedShares),
      maxPermitted: Number(b.maxPermittedShares),
    }], { offeredSecurities: 1000, conversion: 'applicable-portion', mechanism: 'convert-to-common' })
    // 1,000 preferred × (400 required − 250 purchased) ÷ 400 required = 375 converted.
    expect(converted.holdings[0]).toMatchObject({ preferredConverted: 375, commonIssued: 375 })
    expect(() => payToPlayParticipation({ ...input,
      rights: allocation.rights.map((r) => r.holderId === 'b' ? { ...r, maxPermittedShares: '249' } : r),
    })).toThrow(/below allocatedShares/)
  })

  it('accepts a full election whose entitlement rounded to zero', () => {
    const allocation = allocateProRata({
      offeredShares: '2',
      rights: [
        { holderId: 'small', source: 'investors_rights', heldShares: '1', basisShares: '10', takeUp: 'full' },
        { holderId: 'large', source: 'investors_rights', heldShares: '1', basisShares: '1', multiple: '2', takeUp: 'full' },
      ],
      newInvestors: [],
    })
    // floor(2 × 1/10) = 0; the other right elects 4 and is allocated the 2 offered.
    expect(allocation.rights.map((r) => [r.entitlementShares, r.allocatedShares])).toEqual([['0', '0'], ['4', '2']])
    const result = payToPlayParticipation({ closings, offeredShares: '2', rights: allocation.rights })
    expect(result.holders.map((h) => [h.holderId, h.purchasedShares, h.maxPermittedShares]))
      .toEqual([['small', '0', '0'], ['large', '2', '2']])
  })

  it('excludes later rights from the purchase-window caps', () => {
    const allocation = allocateProRata({
      offeredShares: '100',
      rights: [{ holderId: 'a', source: 'investors_rights', heldShares: '50', basisShares: '100', takeUp: 'full' }],
      newInvestors: [],
    })
    const result = payToPlayParticipation({
      closings,
      offeredShares: '100',
      rights: allocation.rights.map((r) => ({ ...r, closingId: 'second' })),
      newMoney: [request('a', 'initial', '100', '50')],
    })
    // Only the initial 50-share allocation is available inside this purchase window.
    // The later uncapped right must not erase its cap or contribute a purchase.
    expect(result.holders).toEqual([{
      holderId: 'a', purchasedShares: '50', byClosing: [{ closingId: 'initial', shares: '50' }], maxPermittedShares: '50',
    }])
    expect(payToPlayParticipation({ closings, offeredShares: '100',
      rights: allocation.rights.map((r) => ({ ...r, closingId: 'second' })),
    }).holders).toEqual([])
  })

  it('caps a request cut to zero, and leaves a holder uncapped when any request was not cut back', () => {
    const r = payToPlayParticipation({
      closings,
      windowEnds: '2027-04-01',
      newMoney: [request('a', 'initial', '200', '100'), request('a', 'second', '10'), request('z', 'second', '40', '0')],
    })
    expect(r.holders).toEqual([
      { holderId: 'a', purchasedShares: '110', byClosing: [{ closingId: 'initial', shares: '100' }, { closingId: 'second', shares: '10' }] },
      { holderId: 'z', purchasedShares: '0', byClosing: [], maxPermittedShares: '0' },
    ])
  })

  it('rejects repeated closing ids, a window before the initial closing and rights without the shares offered', () => {
    expect(() => payToPlayParticipation({ closings: [closings[0]!, { ...closings[1]!, id: 'initial' }] })).toThrow(/unique/)
    expect(() => payToPlayParticipation({ closings, windowEnds: '2027-02-01' })).toThrow(/before the initial closing/)
    expect(() => payToPlayParticipation({ closings, rights: [] })).toThrow(/offeredShares/)
  })
})
