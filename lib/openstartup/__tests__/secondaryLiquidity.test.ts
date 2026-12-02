import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  SECONDARY_LIQUIDITY_RULE_IDS,
  modelSecondaryLiquidity,
  modelSecondaryTransfer,
  modelTenderOffer,
  type SecondaryTransferInput,
  type TenderOfferInput,
} from '../secondaryLiquidity'

// Fictional fixtures only. Share counts scale the Cooley GO percentages (40% / 40% / 20%).
const cooley = (overrides: Partial<SecondaryTransferInput> = {}): SecondaryTransferInput => ({
  sellerId: 'founder-a', buyerId: 'buyer', classId: 'common', shares: '10000', pricePerShare: '2.5',
  sellerShares: '4000000', sellerVestedShares: '4000000',
  restrictions: { bylawsRef: 'Bylaws § 8.2' },
  rofr: { documentRef: 'ROFR Agreement § 2.1', company: { decision: 'waived' } },
  coSale: {
    documentRef: 'ROFR Agreement § 2.2',
    participants: [
      { holderId: 'founder-b', capitalStock: '4000000', electedShares: '10000' },
      { holderId: 'investor', capitalStock: '2000000', electedShares: '10000' },
    ],
  },
  ...overrides,
})

describe('modelSecondaryTransfer: Cooley GO co-sale worked example', () => {
  it('replays 4,000 / 2,000 / 4,000 when both the other founder and the investor have co-sale rights', () => {
    const r = modelSecondaryTransfer(cooley())
    const coSale = Object.fromEntries(r.legs.filter(l => l.kind === 'co_sale').map(l => [l.sellerId, l.shares]))
    expect(coSale).toEqual({ 'founder-b': '4000', investor: '2000' })
    expect(r.sellerSharesSold).toBe('4000')
    expect(r.buyerShares).toBe('10000')
    expect(r.sellerProceeds).toBe('10000')
    expect(r.transferStatus).toBe('pass')
  })

  it('leaves a holder who elects nothing out of the co-sale fraction', () => {
    const r = modelSecondaryTransfer(cooley({
      coSale: { documentRef: 'ROFR Agreement § 2.2', participants: [
        { holderId: 'founder-b', capitalStock: '4000000', electedShares: '0' },
        { holderId: 'investor', capitalStock: '2000000', electedShares: '10000' },
      ] },
    }))
    expect(r.coSaleShares).toBe('3333')
    expect(r.sellerSharesSold).toBe('6667')
  })

  it('replays 6,667 / 3,333 when only the investor has the co-sale right', () => {
    const r = modelSecondaryTransfer(cooley({
      coSale: { documentRef: 'ROFR Agreement § 2.2', participants: [{ holderId: 'investor', capitalStock: '2000000', electedShares: '10000' }] },
    }))
    expect(r.coSaleShares).toBe('3333')
    expect(r.sellerSharesSold).toBe('6667')
    expect(r.holdingChanges).toEqual([
      { holderId: 'founder-a', classId: 'common', change: '-6667' },
      { holderId: 'investor', classId: 'common', change: '-3333' },
      { holderId: 'buyer', classId: 'common', change: '10000' },
    ])
    expect(r.events.map(e => [e.action, e.shares])).toEqual([['transfer', '6667'], ['transfer', '3333']])
  })
})

describe('modelSecondaryTransfer: NVCA ROFR sequence', () => {
  const rofrCase = (overrides: Partial<NonNullable<SecondaryTransferInput['rofr']>> = {}) => cooley({
    shares: '100000', pricePerShare: '3', companySurplus: '1000000',
    rofr: {
      documentRef: 'ROFR Agreement § 2.1',
      company: { decision: 'partial', shares: '40000' },
      investors: [
        { holderId: 'fund-a', capitalStock: '3000000', electedShares: '45000', additionalShares: '20000' },
        { holderId: 'fund-b', capitalStock: '1000000', electedShares: '5000' },
      ],
      ...overrides,
    },
    coSale: undefined,
  })

  it('caps each Secondary Refusal at its Capital Stock share and gives undersubscribed shares to full exercisers', () => {
    // 60,000 left after the company: caps 45,000 (3/4) and 15,000 (1/4). fund-b takes 5,000,
    // leaving 10,000 for fund-a, the only full exerciser, against a 20,000 request.
    const r = modelSecondaryTransfer(rofrCase())
    expect(r.companyRofrShares).toBe('40000')
    expect(r.legs.map(l => [l.kind, l.buyerId, l.shares, l.requestedShares])).toEqual([
      ['company_rofr', 'company', '40000', '40000'],
      ['investor_rofr', 'fund-a', '45000', '45000'],
      ['investor_undersubscription', 'fund-a', '10000', '20000'],
      ['investor_rofr', 'fund-b', '5000', '5000'],
    ])
    expect(r.buyerShares).toBe('0')
    expect(r.checks.find(c => c.check === 'dgcl_160_surplus')?.status).toBe('pass')
    expect(r.events[0]).toMatchObject({ action: 'repurchase', holderId: 'founder-a', shares: '40000', reason: 'rofr' })
  })

  it('splits oversubscribed undersubscription requests pro rata to Secondary Refusal elections', () => {
    const r = modelSecondaryTransfer(rofrCase({
      company: { decision: 'waived' },
      investors: [
        { holderId: 'fund-a', capitalStock: '3000000', electedShares: '75000', additionalShares: '100000' },
        { holderId: 'fund-b', capitalStock: '1000000', electedShares: '25000', additionalShares: '100000' },
        { holderId: 'fund-c', capitalStock: '1000000', electedShares: '0' },
      ],
    }))
    // Caps 60,000 / 20,000 / 20,000; fund-c declines 20,000. Split 3:1 → 15,000 / 5,000.
    const extra = r.legs.filter(l => l.kind === 'investor_undersubscription').map(l => l.shares)
    expect(extra).toEqual(['15000', '5000'])
    expect(r.investorRofrShares).toBe('100000')
  })

  it('passes shares a capped undersubscription request leaves to the other requesters', () => {
    // 100 offered; caps 33 each. fund-c declines, leaving 34: fund-a asks 1 more, fund-b 100.
    // The first split gives 17 / 17 capped to 1 / 17; the 16 left go to fund-b.
    const r = modelSecondaryTransfer({ ...rofrCase({
      company: { decision: 'waived' },
      investors: [
        { holderId: 'fund-a', capitalStock: '1', electedShares: '33', additionalShares: '1' },
        { holderId: 'fund-b', capitalStock: '1', electedShares: '33', additionalShares: '100' },
        { holderId: 'fund-c', capitalStock: '1', electedShares: '0' },
      ],
    }), shares: '100' })
    expect(r.legs.filter(l => l.kind === 'investor_undersubscription').map(l => [l.buyerId, l.shares])).toEqual([
      ['fund-a', '1'], ['fund-b', '33'],
    ])
    expect(r.buyerShares).toBe('0')
  })

  it('applies the bracketed forfeiture when the rights are undersubscribed', () => {
    const r = modelSecondaryTransfer(rofrCase({ forfeitIfUndersubscribed: true }))
    expect(r.rofrForfeited).toBe(false) // fully taken above
    const f = modelSecondaryTransfer(rofrCase({
      forfeitIfUndersubscribed: true,
      investors: [{ holderId: 'fund-a', capitalStock: '3000000', electedShares: '1000' }],
    }))
    expect(f.rofrForfeited).toBe(true)
    expect(f.companyRofrShares).toBe('0')
    expect(f.buyerShares).toBe('100000')
  })

  it('blocks a company purchase above surplus and flags missing surplus', () => {
    expect(modelSecondaryTransfer(rofrCase()).checks.at(-1)?.status).toBe('pass')
    const over = modelSecondaryTransfer({ ...rofrCase(), companySurplus: '100000' })
    expect(over.checks.find(c => c.check === 'dgcl_160_surplus')?.status).toBe('blocked')
    expect(over.transferStatus).toBe('blocked')
    const unknown = modelSecondaryTransfer({ ...rofrCase(), companySurplus: undefined })
    expect(unknown.checks.find(c => c.check === 'dgcl_160_surplus')?.status).toBe('needs_review')
  })
})

describe('modelSecondaryTransfer: restrictions and tax notes', () => {
  it('blocks unvested or outstanding-consent transfers and needs review without references', () => {
    expect(modelSecondaryTransfer(cooley({ sellerVestedShares: '1000' })).transferStatus).toBe('blocked')
    expect(modelSecondaryTransfer(cooley({ restrictions: { consents: [{ ref: 'Board consent', obtained: false }] } })).transferStatus).toBe('blocked')
    const bare = modelSecondaryTransfer(cooley({ restrictions: {}, rofr: undefined, sellerVestedShares: undefined }))
    expect(bare.transferStatus).toBe('needs_review')
    expect(bare.checks.filter(c => c.status === 'needs_review').map(c => c.check)).toEqual(['vested', 'bylaws', 'rofr'])
  })

  it('flags the premium over FMV by buyer kind for a service provider', () => {
    const r = modelSecondaryTransfer(cooley({
      shares: '100000', pricePerShare: '3', fairMarketValue: '1.25', sellerServiceProvider: true, coSale: undefined,
      rofr: { documentRef: 'ROFR', company: { decision: 'partial', shares: '20000' } },
    }))
    expect(r.taxNotes.map(t => [t.code, t.amount])).toEqual([
      ['premium_over_fmv_company_buyer', '35000'],
      ['premium_over_fmv_third_party_buyer', '140000'],
    ])
    const noFmv = modelSecondaryTransfer(cooley({ sellerServiceProvider: true }))
    expect(noFmv.taxNotes.map(t => t.code)).toEqual(['fmv_not_provided'])
  })

  it('builds a pro forma for the class and conserves shares except company repurchases', () => {
    const r = modelSecondaryTransfer(cooley({
      rofr: { documentRef: 'ROFR', company: { decision: 'partial', shares: '1000' } },
      capTable: [
        { holderId: 'founder-a', classId: 'common', shares: '4000000' },
        { holderId: 'founder-b', classId: 'common', shares: '4000000' },
        { holderId: 'investor', classId: 'common', shares: '2000000' },
        { holderId: 'investor', classId: 'series-a', shares: '1000000' },
      ],
    }))
    // 9,000 left for the buyer: founder-b 3,600, investor 1,800, founder-a 3,600 + 1,000 to the company.
    expect(r.proForma?.outstandingBefore).toBe('10000000')
    expect(r.proForma?.outstandingAfter).toBe('9999000')
    expect(r.proForma?.rows.find(x => x.holderId === 'buyer')?.after).toBe('9000')
    expect(r.sellerSharesSold).toBe('4600')
  })

  it('rejects malformed and inconsistent input', () => {
    expect(() => modelSecondaryTransfer({ ...cooley(), shares: '1.5' })).toThrow(/modelSecondaryTransfer: input.shares/)
    expect(() => modelSecondaryTransfer(cooley({ buyerId: 'founder-a' }))).toThrow(/differ/)
    expect(() => modelSecondaryTransfer(cooley({ rofr: { documentRef: 'x', company: { decision: 'waived' }, investors: [{ holderId: 'founder-a', capitalStock: '1', electedShares: '1' }] } }))).toThrow(/own shares/)
    expect(() => modelSecondaryTransfer(cooley({ rofr: { documentRef: 'x', company: { decision: 'partial', shares: '20000' } } }))).toThrow(/more than the offered/)
  })
})

const tender = (overrides: Partial<TenderOfferInput> = {}): TenderOfferInput => ({
  pricePerShare: '10', maxShares: '68000', eligibleClassIds: ['common'],
  perHolderCap: { pctOfEligible: 50 },
  buyers: [
    { buyerId: 'company', kind: 'company', maxShares: '40000' },
    { buyerId: 'fund', kind: 'third_party', maxAmount: '600000' },
  ],
  buyerAllocation: 'priority',
  fairMarketValue: '6', companySurplus: '1000000', issuerReporting: false,
  offerPeriod: { commencement: '2026-03-02', expiration: '2026-03-30', holidays: [] },
  holders: [
    { holderId: 'emp-1', serviceProvider: true,
      positions: [{ securityId: 'cs-1', classId: 'common', kind: 'share', shares: '50000', vestedShares: '50000' }],
      tenders: [{ securityId: 'cs-1', shares: '50000' }] },
    { holderId: 'emp-2', serviceProvider: true,
      positions: [{ securityId: 'op-1', classId: 'common', kind: 'option', shares: '30000', vestedShares: '20000', exercisePrice: '1', optionType: 'NSO' }],
      tenders: [{ securityId: 'op-1', shares: '30000' }] },
    { holderId: 'emp-3', serviceProvider: true,
      positions: [{ securityId: 'cs-3', classId: 'common', kind: 'share', shares: '100000' }],
      tenders: [{ securityId: 'cs-3', shares: '80000' }] },
    { holderId: 'vc', positions: [{ securityId: 'pa-1', classId: 'series-a', kind: 'share', shares: '500000' }],
      tenders: [{ securityId: 'pa-1', shares: '100000' }] },
  ],
  ...overrides,
})

describe('modelTenderOffer: eligibility, caps and proration', () => {
  it('prorates capped requests at 0.8 and fills the company before the third-party buyer', () => {
    // Requests after the 50% cap: 25,000 + 10,000 (vested options) + 50,000 = 85,000 against 68,000.
    const r = modelTenderOffer(tender())
    expect(r.requestedShares).toBe('85000')
    expect(r.capacityShares).toBe('68000')
    expect(r.prorationFactor).toBe('0.800000000000000000')
    expect(r.sellers.map(s => [s.holderId, s.acceptedShares, s.grossProceeds, s.exerciseCost, s.netProceeds])).toEqual([
      ['emp-1', '20000', '200000', '0', '200000'],
      ['emp-2', '8000', '80000', '8000', '72000'],
      ['emp-3', '40000', '400000', '0', '400000'],
      ['vc', '0', '0', '0', '0'],
    ])
    expect(r.sellers[3]!.positions[0]!.ineligibleReason).toBe('class_not_eligible')
    expect(r.sellers[1]!.positions[0]).toMatchObject({ eligibleShares: '20000', requestedShares: '10000', ineligibleReason: 'tender_exceeds_eligible' })
    expect(r.buyers.map(b => [b.buyerId, b.shares, b.cash])).toEqual([['company', '40000', '400000'], ['fund', '28000', '280000']])
    expect(r.legs.map(l => [l.sellerId, l.buyerId, l.shares])).toEqual([
      ['emp-1', 'company', '20000'], ['emp-2', 'company', '8000'], ['emp-3', 'company', '12000'], ['emp-3', 'fund', '28000'],
    ])
    expect(r.totals).toEqual({ grossProceeds: '680000', exerciseCost: '8000', netProceeds: '672000', companyCash: '400000', thirdPartyCash: '280000' })
  })

  it('proposes the exercise, repurchase and transfer events in order', () => {
    const r = modelTenderOffer(tender())
    expect(r.events.map(e => [e.ref, e.action, e.shares, 'sourceEventRef' in e ? e.sourceEventRef : undefined])).toEqual([
      ['e1', 'repurchase', '20000', undefined],
      ['e2', 'exercise', '8000', undefined],
      ['e3', 'repurchase', '8000', 'e2'],
      ['e4', 'repurchase', '12000', undefined],
      ['e5', 'transfer', '28000', undefined],
    ])
    expect(r.events[1]).toMatchObject({ exercisePrice: '1', exerciseCost: '8000', payment: 'deducted_from_proceeds' })
  })

  it('produces the pro forma: repurchases retire shares, options leave fully diluted', () => {
    const p = modelTenderOffer(tender()).proForma
    expect(p).toMatchObject({
      outstandingBefore: '650000', outstandingAfter: '618000',
      fullyDilutedBefore: '680000', fullyDilutedAfter: '640000', repurchasedShares: '40000',
    })
    expect(p.rows.find(r => r.holderId === 'emp-2')).toMatchObject({ kind: 'option', after: '22000', change: '-8000' })
    expect(p.rows.find(r => r.holderId === 'fund')).toMatchObject({ kind: 'share', before: '0', after: '28000' })
  })

  it('flags premiums over FMV, the NSO spread and the compliance checks', () => {
    const r = modelTenderOffer(tender())
    expect(r.taxNotes.map(t => [t.holderId, t.code, t.amount])).toEqual([
      ['emp-1', 'premium_over_fmv_company_buyer', '80000'],
      ['emp-2', 'premium_over_fmv_company_buyer', '32000'],
      ['emp-2', 'nso_exercise_spread', '40000'],
      ['emp-3', 'premium_over_fmv_company_buyer', '48000'],
      ['emp-3', 'premium_over_fmv_third_party_buyer', '112000'],
    ])
    expect(Object.fromEntries(r.checks.map(c => [c.check, c.status]))).toEqual({
      rule_13e4_scope: 'pass', rule_14e1_period: 'pass', proration: 'pass', dgcl_160_surplus: 'pass',
    })
  })

  it('disregards fractions and reports the unallocated share', () => {
    // 70,001 × 25,000 / 85,000 = 20,588.5; × 10,000 → 8,235.4; × 50,000 → 41,177.1.
    const r = modelTenderOffer(tender({ maxShares: '70001' }))
    expect(r.sellers.map(s => s.acceptedShares)).toEqual(['20588', '8235', '41177', '0'])
    expect(r.unallocatedShares).toBe('1')
  })

  it('allocates buyers pro rata to capacity with largest remainders', () => {
    const r = modelTenderOffer(tender({
      maxShares: '10001', perHolderCap: undefined, buyerAllocation: 'pro_rata',
      buyers: [
        { buyerId: 'company', kind: 'company', maxShares: '20000' },
        { buyerId: 'fund-a', kind: 'third_party', maxShares: '10000' },
        { buyerId: 'fund-b', kind: 'third_party', maxShares: '10000' },
      ],
    }))
    // Holders take 3,333 + 1,333 + 5,333 = 9,999. Buyers 2:1:1 floor to 4,999 / 2,499 / 2,499;
    // the two spare shares go to the largest remainders (0.75, 0.75 over 0.5), in listed order.
    expect(r.acceptedShares).toBe('9999')
    expect(r.buyers.map(b => b.shares)).toEqual(['4999', '2500', '2500'])
  })

  it('accepts every eligible request when undersubscribed', () => {
    const r = modelTenderOffer(tender({ maxShares: '1000000', perHolderCap: undefined, buyers: [{ buyerId: 'company', kind: 'company' }] }))
    expect(r.oversubscribed).toBe(false)
    expect(r.prorationFactor).toBe('1')
    expect(r.acceptedShares).toBe('150000')
  })

  it('reports a rejected option without an exercise price instead of failing the offer', () => {
    const r = modelTenderOffer(tender({ optionsEligible: false, holders: [
      ...tender().holders,
      { holderId: 'emp-4', positions: [{ securityId: 'op-4', classId: 'common', kind: 'option', shares: '10' }], tenders: [{ securityId: 'op-4', shares: '10' }] },
    ] }))
    expect(r.sellers.at(-1)!.positions[0]!.ineligibleReason).toBe('options_not_eligible')
    expect(r.totals.exerciseCost).toBe('0')
  })

  it('rejects an impossible untendered position before sizing holder caps', () => {
    const holders = tender().holders
    holders[0] = { ...holders[0]!, positions: [...holders[0]!.positions, { securityId: 'cs-x', classId: 'common', kind: 'share', shares: '100', vestedShares: '1000' }] }
    expect(() => modelTenderOffer(tender({ holders }))).toThrow(/cs-x: vestedShares exceeds shares/)
  })

  it('measures the NSO spread at the offer price only when no FMV is supplied', () => {
    const r = modelTenderOffer(tender({ fairMarketValue: undefined }))
    expect(r.taxNotes.find(t => t.code === 'nso_exercise_spread')).toMatchObject({ amount: '72000' })
    expect(r.taxNotes.find(t => t.code === 'nso_exercise_spread')!.detail).toMatch(/offer price because no FMV/)
  })

  it('excludes options at or above the offer price and honors optionsEligible', () => {
    const under = tender({ holders: [{ holderId: 'emp', positions: [{ securityId: 'op', classId: 'common', kind: 'option', shares: '10', vestedShares: '10', exercisePrice: '10' }], tenders: [{ securityId: 'op', shares: '10' }] }] })
    expect(modelTenderOffer(under).sellers[0]!.positions[0]!.ineligibleReason).toBe('exercise_price_at_or_above_offer')
    expect(modelTenderOffer(tender({ optionsEligible: false })).sellers[1]!.acceptedShares).toBe('0')
  })
})

describe('modelTenderOffer: offer period and Rule 13e-4 scope', () => {
  it('counts business days both ways and needs review when only the inclusive count reaches 20', () => {
    const check = (offerPeriod: TenderOfferInput['offerPeriod']) =>
      modelTenderOffer(tender({ offerPeriod })).checks.find(c => c.check === 'rule_14e1_period')!
    expect(check({ commencement: '2026-03-02', expiration: '2026-03-27', holidays: [] }).status).toBe('needs_review')
    expect(check({ commencement: '2026-03-02', expiration: '2026-03-30', holidays: [] }).status).toBe('pass')
    expect(check({ commencement: '2026-03-02', expiration: '2026-03-30' }).status).toBe('needs_review')
    expect(check({ commencement: '2026-03-02', expiration: '2026-03-30', holidays: ['2026-03-16', '2026-03-17'] }).status).toBe('blocked')
    expect(check(undefined).status).toBe('needs_review')
    expect(check({ commencement: '2026-03-02', expiration: '2026-03-10', holidays: [], minimumBusinessDays: 5 }).status).toBe('needs_review')
  })

  it('checks ten business days after a change in price', () => {
    const r = modelTenderOffer(tender({ offerPeriod: { commencement: '2026-03-02', expiration: '2026-03-30', holidays: [], lastTermsChange: '2026-03-23' } }))
    expect(r.checks.find(c => c.check === 'rule_14e1_change_period')?.status).toBe('blocked')
  })

  it('blocks holder lists and per-holder caps for a reporting issuer', () => {
    const r = modelTenderOffer(tender({ issuerReporting: true }))
    expect(r.checks.find(c => c.check === 'rule_13e4_all_holders')?.status).toBe('blocked')
  })

  it('rejects inconsistent input', () => {
    expect(() => modelTenderOffer(tender({ maxShares: undefined, buyers: [{ buyerId: 'company', kind: 'company' }] }))).toThrow(/maxShares, maxAmount/)
    expect(() => modelTenderOffer(tender({ buyerAllocation: 'pro_rata', buyers: [{ buyerId: 'company', kind: 'company' }] }))).toThrow(/pro_rata/)
    expect(() => modelTenderOffer({ ...tender(), pricePerShare: '-1' })).toThrow(/modelTenderOffer: input.pricePerShare/)
  })
})

describe('modelSecondaryLiquidity', () => {
  it('dispatches by mode', () => {
    expect(modelSecondaryLiquidity({ mode: 'secondary_transfer', ...cooley() }).mode).toBe('secondary_transfer')
    expect(modelSecondaryLiquidity({ mode: 'tender_offer', ...tender() }).mode).toBe('tender_offer')
    expect(() => modelSecondaryLiquidity({ mode: 'other' } as never)).toThrow(/modelSecondaryLiquidity/)
  })

  it('conserves shares across random tenders', () => {
    let seed = 7
    const next = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648 }
    for (let i = 0; i < 200; i++) {
      const holders = Array.from({ length: 1 + Math.floor(next() * 6) }, (_, k) => {
        const shares = 1 + Math.floor(next() * 100000)
        return { holderId: `h${k}`, positions: [{ securityId: `s${k}`, classId: 'common', kind: 'share' as const, shares: String(shares) }],
          tenders: [{ securityId: `s${k}`, shares: String(Math.floor(next() * shares)) }] }
      })
      const r = modelTenderOffer({
        pricePerShare: '1.37', maxShares: String(Math.floor(next() * 200000)), eligibleClassIds: ['common'],
        buyers: [{ buyerId: 'company', kind: 'company', maxShares: String(Math.floor(next() * 100000)) }, { buyerId: 'fund', kind: 'third_party' }],
        buyerAllocation: 'priority', holders,
      })
      const accepted = r.sellers.reduce((n, s) => n + Number(s.acceptedShares), 0)
      expect(accepted).toBe(Number(r.acceptedShares))
      expect(accepted).toBeLessThanOrEqual(Number(r.capacityShares))
      expect(r.buyers.reduce((n, b) => n + Number(b.shares), 0)).toBe(accepted)
      expect(Number(r.proForma.outstandingBefore) - Number(r.proForma.outstandingAfter)).toBe(Number(r.proForma.repurchasedShares))
    }
  })
})

describe('rule references', () => {
  it('every rule id resolves to a committed open-law card in its jurisdiction', () => {
    for (const { ruleId, jurisdiction } of Object.values(SECONDARY_LIQUIDITY_RULE_IDS)) {
      const file = path.join(process.cwd(), 'open-law', jurisdiction, `${ruleId.replace('.', '-')}.json`)
      const card = JSON.parse(fs.readFileSync(file, 'utf8'))
      expect([card.id, card.jurisdiction]).toEqual([ruleId, jurisdiction])
    }
  })
})
