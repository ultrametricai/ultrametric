// Tests for the charter mechanics around the anti-dilution formula, each section cited to the
// NVCA Model Amended and Restated Certificate of Incorporation (Article Fourth, Part B; the
// .docx at https://nvca.org/recommends/certificate-of-incorporation/, downloaded 2026-12-02):
// Exempted Securities (§4.4.1(d)), the requisite-holder waiver (§4.4.2), deemed issuance of
// Options and Convertible Securities (§4.4.3, §4.4.5(b)), multiple closing dates (§4.4.6),
// splits and stock dividends (§4.5, §4.6) and the special mandatory conversion (§5A).
//
// The model charter prints formulas, not numbers, so the worked examples start from the
// Springmeyer example the base module replays (Series A: 4,000,000 preferred at $2.00; broad
// base 12,000,000; a 5,000,000-share $1.00 down round gives $1.7059) and every derived figure
// is worked by hand in the comment beside its assertion. Holder names are fictional.

import { describe, expect, it } from 'vitest'
import {
  type AdjustableSeries,
  type Issuance,
  type PayToPlayHolding,
  NVCA_ALL_EXEMPTIONS,
  NVCA_CORE_EXEMPTIONS,
  adjustForIssuances,
  applyAntiDilution,
  applyPayToPlay,
  classifyIssuances,
  deemedIssuance,
  downRoundIntoExistingSeries,
  splitAdjustedConversionPrice,
  stockDividendAdjustedConversionPrice,
} from '../antiDilution'

const SERIES_A: AdjustableSeries = { name: 'Series A', preferredShares: 4_000_000, originalIssuePrice: 2, conversionPriceBefore: 2 }
const BROAD_BASE = 12_000_000
const SERIES_B: Issuance = { label: 'Series B', category: 'financing', commonShares: 5_000_000, considerationDollars: 5_000_000 }

describe('Exempted Securities (§4.4.1(d))', () => {
  it('the core list holds the unbracketed clauses (i), (ii), (iv), (v); the full list adds the bracketed ones', () => {
    expect(NVCA_CORE_EXEMPTIONS).toEqual(['preferred-dividend', 'common-split-or-dividend', 'service-provider-plan', 'option-exercise-or-conversion'])
    expect(NVCA_ALL_EXEMPTIONS).toHaveLength(9)
    expect(NVCA_ALL_EXEMPTIONS).not.toContain('financing')
  })

  it('a plan grant alongside the down round is exempt: the Springmeyer $1.7059 is unchanged', () => {
    const grant: Issuance = { label: 'Option grants', category: 'service-provider-plan', commonShares: 1_000_000, considerationDollars: 0 }
    const r = adjustForIssuances(SERIES_A, [SERIES_B, grant], 'broad-based', { broadBaseShares: BROAD_BASE })
    expect(r.conversionPriceAfter).toBe(1.7059)
    expect(r.asConvertedAfter).toBe(4_689_606)
    expect(r.classifications[1]).toMatchObject({ exemptShares: 1_000_000, additionalShares: 0 })
    expect(r.steps.map((s) => s.status)).toEqual(['adjusted', 'exempt'])
  })

  it('the same grant under a charter that omits clause (iv) is a second dilutive issue, issued without consideration', () => {
    // Step 1 is the Springmeyer $1.7059 (as-converted 4,689,606). Step 2: A = 12,000,000 +
    // 5,000,000 issued + 689,606 own increase = 17,689,606; B = 0; C = 1,000,000:
    // $1.7059 × 17,689,606 / 18,689,606 = $1.61462… → $1.6146; 8,000,000 / 1.6146 → 4,954,787.
    const grant: Issuance = { label: 'Option grants', category: 'service-provider-plan', commonShares: 1_000_000, considerationDollars: 0 }
    const r = adjustForIssuances(SERIES_A, [SERIES_B, grant], 'broad-based', {
      broadBaseShares: BROAD_BASE,
      exemptions: { categories: ['preferred-dividend', 'common-split-or-dividend', 'option-exercise-or-conversion'] },
    })
    expect(r.steps[1]).toMatchObject({ baseShares: 17_689_606, additionalShares: 1_000_000, considerationDollars: 0, conversionPriceAfter: 1.6146 })
    expect(r.conversionPriceAfter).toBe(1.6146)
    expect(r.asConvertedAfter).toBe(4_954_787)
  })

  it('exercising options already in the broad base leaves A unchanged for the next issue', () => {
    // 1,000,000 counted options exercised at $0.10 before the round: an exempt change of form,
    // so the round still sees A = 12,000,000 and gives $1.7059.
    const exercise: Issuance = { label: 'Exercise', category: 'option-exercise-or-conversion', commonShares: 1_000_000, considerationDollars: 100_000 }
    const r = adjustForIssuances(SERIES_A, [exercise, SERIES_B], 'broad-based', { broadBaseShares: BROAD_BASE })
    expect(r.steps[1]).toMatchObject({ baseShares: 12_000_000, conversionPriceAfter: 1.7059 })
    expect(r.broadBaseAfter).toBe(17_689_606) // 12,000,000 + 5,000,000 + the 689,606 own increase
  })

  it('a split is not an issuance here: §4.5 adjusts it', () => {
    expect(() =>
      adjustForIssuances(SERIES_A, [{ label: 'Split', category: 'common-split-or-dividend', commonShares: 12_000_000, considerationDollars: 0 }], 'narrow-based'),
    ).toThrow(/§4.5/)
  })

  it('an approval-conditioned clause is not exempt when the approval condition fails', () => {
    const [c] = classifyIssuances(
      [{ label: 'Vendor shares', category: 'supplier-or-service-provider', commonShares: 10_000, considerationDollars: 0, approvalConditionMet: false }],
      { categories: NVCA_ALL_EXEMPTIONS },
    )
    expect(c).toMatchObject({ exemptShares: 0, additionalShares: 10_000 })
    expect(c.reason).toContain('approval condition')
  })

  it('a capped clause exempts only its remaining headroom; the excess adjusts with a pro-rata share of the consideration', () => {
    // 500,000 partnership shares for $250,000 ($0.50) against 200,000 of cap headroom:
    // 300,000 Additional Shares for $150,000. CP2 = $2 × (12,000,000 + 75,000) / 12,300,000
    // = $1.96341… → $1.9634; 8,000,000 / 1.9634 → 4,074,564.
    const r = adjustForIssuances(
      SERIES_A,
      [{ label: 'Partnership', category: 'strategic-partnership', commonShares: 500_000, considerationDollars: 250_000 }],
      'broad-based',
      { broadBaseShares: BROAD_BASE, exemptions: { categories: NVCA_ALL_EXEMPTIONS, capsRemaining: { 'strategic-partnership': 200_000 } } },
    )
    expect(r.classifications[0]).toMatchObject({ exemptShares: 200_000, additionalShares: 300_000, additionalConsideration: 150_000 })
    expect(r.conversionPriceAfter).toBe(1.9634)
    expect(r.asConvertedAfter).toBe(4_074_564)
  })

  it('rejects a list that names a non-exempt category or a cap the model does not offer', () => {
    expect(() => classifyIssuances([SERIES_B], { categories: ['financing'] })).toThrow(RangeError)
    expect(() => classifyIssuances([SERIES_B], { categories: NVCA_ALL_EXEMPTIONS, capsRemaining: { 'service-provider-plan': 5 } })).toThrow(/no aggregate cap/)
  })
})

describe('multiple closing dates (§4.4.6)', () => {
  const first: Issuance = { label: 'First closing', category: 'financing', commonShares: 3_000_000, considerationDollars: 3_000_000 }
  const second: Issuance = { label: 'Second closing', category: 'financing', commonShares: 2_000_000, considerationDollars: 2_000_000 }

  it('two closings of one round adjust once, as if both occurred at the first: the Springmeyer $1.7059', () => {
    const r = adjustForIssuances(
      SERIES_A,
      [{ ...first, closingGroup: 'Series B' }, { ...second, closingGroup: 'Series B' }],
      'broad-based',
      { broadBaseShares: BROAD_BASE },
    )
    expect(r.steps).toHaveLength(1)
    expect(r.steps[0]).toMatchObject({ additionalShares: 5_000_000, considerationDollars: 5_000_000, conversionPriceAfter: 1.7059 })
    expect(r.conversionPriceAfter).toBe(applyAntiDilution(SERIES_A, { newShares: 5_000_000, considerationDollars: 5_000_000 }, 'broad-based', BROAD_BASE).conversionPriceAfter)
  })

  it('the same closings treated as unrelated issues compound to a different price', () => {
    // First: $2 × (12,000,000 + 1,500,000) / 15,000,000 = $1.8000 (as-converted 4,444,444).
    // Second: A = 12,000,000 + 3,000,000 + 444,444 = 15,444,444; B = 2,000,000 / 1.8 =
    // 1,111,111.1; $1.8 × 16,555,555.1 / 17,444,444 = $1.70828… → $1.7083 (4,683,018).
    const r = adjustForIssuances(SERIES_A, [first, second], 'broad-based', { broadBaseShares: BROAD_BASE })
    expect(r.steps.map((s) => s.conversionPriceAfter)).toEqual([1.8, 1.7083])
    expect(r.steps[1].baseShares).toBe(15_444_444)
    expect(r.asConvertedAfter).toBe(4_683_018)
  })

  it('full ratchet over a group drops to the lowest tranche price', () => {
    const r = adjustForIssuances(
      SERIES_A,
      [
        { ...first, closingGroup: 'B' },
        { label: 'Second closing', category: 'financing', commonShares: 1_000_000, considerationDollars: 800_000, closingGroup: 'B' },
      ],
      'full-ratchet',
    )
    expect(r.conversionPriceAfter).toBe(0.8)
    expect(r.asConvertedAfter).toBe(10_000_000)
  })

  it('a tranche at or above the conversion price passes through without adjusting', () => {
    const r = adjustForIssuances(
      SERIES_A,
      [{ label: 'Up round', category: 'financing', commonShares: 1_000_000, considerationDollars: 3_000_000 }],
      'narrow-based',
    )
    expect(r.adjusted).toBe(false)
    expect(r.steps[0].status).toBe('not-dilutive')
  })

  it('full ratchet on an issue without consideration uses the deemed $0.001 aggregate (§4.4.4)', () => {
    const r = adjustForIssuances(
      SERIES_A,
      [{ label: 'Free shares', category: 'other', commonShares: 1_000, considerationDollars: 0 }],
      'full-ratchet',
    )
    // $0.001 / 1,000 shares = $0.000001, kept unrounded (below the 4-decimal precision).
    expect(r.conversionPriceAfter).toBeCloseTo(0.000001, 12)
  })
})

describe('requisite-holder waiver (§4.4.2)', () => {
  it('a waived issuance makes no adjustment', () => {
    const r = adjustForIssuances(SERIES_A, [SERIES_B], 'broad-based', { broadBaseShares: BROAD_BASE, waived: ['Series B'] })
    expect(r.adjusted).toBe(false)
    expect(r.conversionPriceAfter).toBe(2)
    expect(r.steps[0].status).toBe('waived')
    expect(r.notes.join(' ')).toContain('§4.4.2')
  })

  it('waiving one closing of a group drops only that closing; naming the group waives it all', () => {
    // Only the second 2,000,000-share closing adjusts: $2 × (12,000,000 + 1,000,000) / 14,000,000
    // = $1.85714… → $1.8571; 8,000,000 / 1.8571 → 4,307,791.
    const group: Issuance[] = [
      { label: 'First closing', category: 'financing', commonShares: 3_000_000, considerationDollars: 3_000_000, closingGroup: 'Series B' },
      { label: 'Second closing', category: 'financing', commonShares: 2_000_000, considerationDollars: 2_000_000, closingGroup: 'Series B' },
    ]
    const one = adjustForIssuances(SERIES_A, group, 'broad-based', { broadBaseShares: BROAD_BASE, waived: ['First closing'] })
    expect(one.steps[0]).toMatchObject({ status: 'adjusted', additionalShares: 2_000_000, waivedIssuanceLabels: ['First closing'] })
    expect(one.conversionPriceAfter).toBe(1.8571)
    expect(one.asConvertedAfter).toBe(4_307_791)
    const all = adjustForIssuances(SERIES_A, group, 'broad-based', { broadBaseShares: BROAD_BASE, waived: ['Series B'] })
    expect(all.steps[0].status).toBe('waived')
    expect(all.adjusted).toBe(false)
  })

  it('waived: true waives every issuance; an unrelated label waives nothing', () => {
    expect(adjustForIssuances(SERIES_A, [SERIES_B], 'full-ratchet', { waived: true }).adjusted).toBe(false)
    expect(adjustForIssuances(SERIES_A, [SERIES_B], 'full-ratchet', { waived: ['Series C'] }).conversionPriceAfter).toBe(1)
  })
})

describe('deemed issuance of Options and Convertible Securities (§4.4.3, §4.4.5(b))', () => {
  it('a warrant counts its maximum common at the amount paid plus the minimum exercise price', () => {
    const d = deemedIssuance({
      label: 'Lender warrant',
      category: 'other',
      considerationReceived: 1_000,
      minimumAdditionalConsideration: 50_000,
      maximumCommonIssuable: 100_000,
    })
    expect(d.deferred).toBe(false)
    expect(d.issuance).toEqual({ label: 'Lender warrant', category: 'other', commonShares: 100_000, considerationDollars: 51_000 })
  })

  it('a valuation-capped convertible is not calculable until its terms are fixed, so the adjustment waits', () => {
    const d = deemedIssuance({
      label: 'Capped SAFE',
      category: 'other',
      considerationReceived: 500_000,
      minimumAdditionalConsideration: 0,
      maximumCommonIssuable: null,
    })
    expect(d).toMatchObject({ issuance: null, deferred: true })
    expect(d.note).toContain('§4.4.3(e)')
  })
})

describe('a down round into the existing protected series (§4.4.3, §4.4.4, §4.1.1)', () => {
  // 2,500,000 more Series A sold for $2,500,000 ($1.00 per share against the $2.00 OIP).
  it('broad-based: the new preferred is a deemed issue of 2,500,000 common at $1.00', () => {
    // CP2 = $2 × (12,000,000 + 1,250,000) / 14,500,000 = $1.82758… → $1.8276.
    const r = downRoundIntoExistingSeries(SERIES_A, 2_500_000, 2_500_000, 'broad-based', { broadBaseShares: BROAD_BASE })
    expect(r.deemedCommonShares).toBe(2_500_000)
    expect(r.adjustment.conversionPriceAfter).toBe(1.8276)
    expect(r.adjustment.asConvertedAfter).toBe(4_377_325) // 8,000,000 / 1.8276, the outstanding shares
    expect(r.seriesAfter).toEqual({ name: 'Series A', preferredShares: 6_500_000, originalIssuePrice: 2, conversionPriceBefore: 1.8276 })
    expect(r.newSharesAsConverted).toBe(2_735_828) // 5,000,000 / 1.8276
    expect(r.totalAsConvertedAfter).toBe(7_113_153) // 13,000,000 / 1.8276
    // The new shares carry the series' $2.00 OIP: $5,000,000 of 1x preference for $2,500,000.
    expect(r.preferenceOnNewShares).toBe(5_000_000)
    expect(r.preferenceInExcessOfConsideration).toBe(2_500_000)
  })

  it('a later issue adjusts the combined series from the returned base', () => {
    // broadBaseAfter = 12,000,000 + (7,113,153 − 4,000,000) = 15,113,153. A later 1,000,000
    // shares at $1.00: $1.8276 × (15,113,153 + 1,000,000 / 1.8276) / 16,113,153 = $1.77618… →
    // $1.7762 on all 6,500,000 preferred: 13,000,000 / 1.7762 → 7,318,995.
    const first = downRoundIntoExistingSeries(SERIES_A, 2_500_000, 2_500_000, 'broad-based', { broadBaseShares: BROAD_BASE })
    expect(first.broadBaseAfter).toBe(15_113_153)
    const later = adjustForIssuances(
      first.seriesAfter,
      [{ label: 'Bridge', category: 'financing', commonShares: 1_000_000, considerationDollars: 1_000_000 }],
      'broad-based',
      { broadBaseShares: first.broadBaseAfter as number },
    )
    expect(later.conversionPriceAfter).toBe(1.7762)
    expect(later.asConvertedAfter).toBe(7_318_995)
  })

  it('narrow-based counts only the outstanding series in the base', () => {
    // $2 × (4,000,000 + 1,250,000) / 6,500,000 = $1.61538… → $1.6154; 13,000,000 / 1.6154 → 8,047,542.
    const r = downRoundIntoExistingSeries(SERIES_A, 2_500_000, 2_500_000, 'narrow-based')
    expect(r.adjustment.conversionPriceAfter).toBe(1.6154)
    expect(r.totalAsConvertedAfter).toBe(8_047_542)
  })

  it('new shares at or above OIP adjust nothing and carry no preference excess', () => {
    const r = downRoundIntoExistingSeries(SERIES_A, 1_000_000, 2_000_000, 'full-ratchet')
    expect(r.adjustment.adjusted).toBe(false)
    expect(r.preferenceInExcessOfConsideration).toBe(0)
  })
})

describe('splits and stock dividends (§4.5, §4.6)', () => {
  it('a 2-for-1 subdivision halves the conversion price; a 1-for-2 combination doubles it', () => {
    expect(splitAdjustedConversionPrice(1.7059, 12_000_000, 24_000_000)).toBeCloseTo(0.85295, 12)
    expect(splitAdjustedConversionPrice(2, 24_000_000, 12_000_000)).toBe(4)
  })

  it('a stock dividend multiplies by outstanding ÷ (outstanding + dividend shares) unless the series shares in it', () => {
    // 10,000,000 common, 1,000,000-share dividend: $2 × 10/11 = $1.81818…
    expect(stockDividendAdjustedConversionPrice(2, 10_000_000, 1_000_000)).toBeCloseTo(20 / 11, 12)
    expect(stockDividendAdjustedConversionPrice(2, 10_000_000, 1_000_000, { seriesReceivesDividend: true })).toBe(2)
  })

  it('the split keeps each holder\'s as-converted share of the company', () => {
    // 4,000,000 preferred convert into 4,000,000 of 12,000,000 before and 8,000,000 of 24,000,000 after.
    const cp = splitAdjustedConversionPrice(2, 12_000_000, 24_000_000)
    expect(cp).toBe(1)
  })
})

describe('pay-to-play special mandatory conversion (§5A)', () => {
  // Fictional Series A holders: Fund X 3,000,000 and Fund Y 1,000,000 preferred at $2.00.
  // 2,000,000 Offered Securities: Pro Rata Amounts 1,500,000 (X) and 500,000 (Y).
  const holdings = (yBought: number, extra: Partial<PayToPlayHolding> = {}): PayToPlayHolding[] => [
    { holder: 'Fund X', seriesName: 'Series A', preferredShares: 3_000_000, originalIssuePrice: 2, conversionPriceBefore: 2, offeredSecuritiesPurchased: 1_500_000 },
    { holder: 'Fund Y', seriesName: 'Series A', preferredShares: 1_000_000, originalIssuePrice: 2, conversionPriceBefore: 2, offeredSecuritiesPurchased: yBought, ...extra },
  ]

  it('"[then each share]": a holder short of its Pro Rata Amount converts everything at the pre-financing price', () => {
    const r = applyPayToPlay(holdings(200_000), { offeredSecurities: 2_000_000, conversion: 'all', mechanism: 'convert-to-common' })
    expect(r.holdings[0]).toMatchObject({ participated: true, preferredConverted: 0, groupProRataAmount: 1_500_000 })
    expect(r.holdings[1]).toMatchObject({ participated: false, groupProRataAmount: 500_000, preferredConverted: 1_000_000, commonIssued: 1_000_000, preferredRetained: 0 })
    expect(r.series[0]).toMatchObject({ preferredRetained: 3_000_000, liquidationPreferenceBefore: 8_000_000, liquidationPreferenceAfter: 6_000_000 })
    expect(r.preferenceRemoved).toBe(2_000_000)
  })

  it('"[the Applicable Portion]": converts shares × (500,000 − 200,000) / 500,000 = 60%', () => {
    const r = applyPayToPlay(holdings(200_000), { offeredSecurities: 2_000_000, conversion: 'applicable-portion', mechanism: 'convert-to-common' })
    expect(r.holdings[1]).toMatchObject({ preferredConverted: 600_000, preferredRetained: 400_000, commonIssued: 600_000 })
    expect(r.preferenceRemoved).toBe(1_200_000)
  })

  it('converts at the conversion price in effect immediately prior, so the round\'s adjustment reaches only retained preferred', () => {
    // Fund Y's series already carries a $1.7059 conversion price: 1,000,000 × $2 / $1.7059 → 1,172,401 common.
    const r = applyPayToPlay(holdings(0, { conversionPriceBefore: 1.7059 }), { offeredSecurities: 2_000_000, conversion: 'all', mechanism: 'convert-to-common' })
    expect(r.holdings[1].commonIssued).toBe(1_172_401)
    // Then the round adjusts the retained 3,000,000 only: 6,000,000 / 1.7059 → 3,517,204.
    const retained = { ...SERIES_A, preferredShares: r.series[0].preferredRetained }
    expect(adjustForIssuances(retained, [SERIES_B], 'broad-based', { broadBaseShares: BROAD_BASE }).asConvertedAfter).toBe(3_517_204)
  })

  it('affiliates aggregate holdings and purchases (§5A.1)', () => {
    // Fund Y's 1,000,000 split across two affiliated funds; the second buys the group's whole 500,000.
    const r = applyPayToPlay(
      [
        holdings(0)[0],
        { holder: 'Fund Y I', seriesName: 'Series A', preferredShares: 500_000, originalIssuePrice: 2, conversionPriceBefore: 2, affiliateGroup: 'Fund Y', offeredSecuritiesPurchased: 0 },
        { holder: 'Fund Y II', seriesName: 'Series A', preferredShares: 500_000, originalIssuePrice: 2, conversionPriceBefore: 2, affiliateGroup: 'Fund Y', offeredSecuritiesPurchased: 500_000 },
      ],
      { offeredSecurities: 2_000_000, conversion: 'all', mechanism: 'convert-to-common' },
    )
    expect(r.holdings.every((h) => h.participated)).toBe(true)
    expect(r.preferenceRemoved).toBe(0)
  })

  it('a board cutback lowers the Pro Rata Amount to the most the holder may buy', () => {
    const r = applyPayToPlay(holdings(300_000, { maxPermitted: 300_000 }), { offeredSecurities: 2_000_000, conversion: 'all', mechanism: 'convert-to-common' })
    expect(r.holdings[1]).toMatchObject({ groupProRataAmount: 300_000, participated: true })
  })

  it('shadow preferred keeps the preference and issues no common', () => {
    const r = applyPayToPlay(holdings(0), { offeredSecurities: 2_000_000, conversion: 'all', mechanism: 'shadow-preferred' })
    expect(r.holdings[1]).toMatchObject({ shadowPreferred: 1_000_000, commonIssued: 0, preferredRetained: 0, liquidationPreferenceAfter: 2_000_000 })
    expect(r.preferenceRemoved).toBe(0)
  })

  it('no conversion when the Requisite Holders elect the round is not a Qualified Financing', () => {
    const r = applyPayToPlay(holdings(0), { offeredSecurities: 2_000_000, conversion: 'all', mechanism: 'convert-to-common', qualifiedFinancingWaived: true })
    expect(r.holdings.every((h) => h.participated && h.preferredConverted === 0)).toBe(true)
  })
})

describe('input validation', () => {
  it('rejects duplicate labels, a missing broad base and malformed structure', () => {
    expect(() => adjustForIssuances(SERIES_A, [SERIES_B, SERIES_B], 'narrow-based')).toThrow(/unique/)
    expect(() => adjustForIssuances(SERIES_A, [SERIES_B], 'broad-based')).toThrow(/broadBaseShares/)
    expect(() => adjustForIssuances(SERIES_A, [{ ...SERIES_B, category: 'bogus' as never }], 'narrow-based')).toThrow(RangeError)
    expect(() => adjustForIssuances(SERIES_A, [], 'narrow-based')).toThrow(RangeError)
  })
})
