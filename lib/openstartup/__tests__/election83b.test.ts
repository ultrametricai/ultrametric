// Textbook tests for the 83(b) money-math module. Duties: (1) every ruleId in
// ELECTION_83B_RULE_IDS resolves to a committed, jurisdiction-matched card in open-law/US-FED/
// with primary sources; (2) ALL SIX published examples of Rev. Proc. 2012-29 § 5 are
// replayed number-for-number (the IRS's own 25,000-share fact pattern); (3) the rate
// arithmetic is re-derived by hand in comments. deadlines.ts owns the 30-day clock — the
// window itself is deliberately absent here.

import { describe, expect, it } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import {
  ELECTION_83B_RULE_IDS,
  FORFEITURE_RISK_STATEMENT,
  compare83bScenario,
  earlyExercise83b,
  election83bFilingStatus,
  election83bStatement,
  forfeitureAfterElection,
  scenarioTax83b,
} from '../election83b'

function loadRuleCard(jurisdiction: string, ruleId: string) {
  const dir = path.join(process.cwd(), 'open-law', jurisdiction)
  for (const file of fs.readdirSync(dir).filter((f) => f.endsWith('.json'))) {
    const card = JSON.parse(fs.readFileSync(path.join(dir, file), 'utf8')) as {
      id: string
      kind: string
      jurisdiction: string
      source_ids: string[]
    }
    if (card.id === ruleId) return card
  }
  return null
}

describe('every computation resolves to a committed, jurisdiction-matched rule card', () => {
  for (const [name, ref] of Object.entries(ELECTION_83B_RULE_IDS)) {
    it(`${name} → ${ref.ruleId}`, () => {
      const card = loadRuleCard(ref.jurisdiction, ref.ruleId)
      expect(card, `open-law/${ref.jurisdiction} must contain a card with id ${ref.ruleId}`).not.toBeNull()
      expect(card?.jurisdiction).toBe(ref.jurisdiction)
      expect(card?.kind).toBe('legal')
      expect(card?.source_ids.length).toBeGreaterThan(0)
    })
  }
})

// Rev. Proc. 2012-29 § 5, the IRS's own fact pattern: 25,000 substantially nonvested
// shares transferred 2012-04-01, vesting 2014-04-01 when FMV is $40,000 ($1.60/share),
// sold in 2015 for $60,000 ($2.40/share).
const PAID_FACTS = { shares: 25_000, pricePaidPerShare: 1, fmvAtTransferPerShare: 1 } // Examples 1-3: E pays $25,000
const FREE_FACTS = { shares: 25_000, pricePaidPerShare: 0, fmvAtTransferPerShare: 1 } // Examples 4-6: F pays $0
const VESTING = [{ label: 'vest 2014-04-01', shares: 25_000, fmvPerShare: 1.6 }]

describe('compare83bScenario replays Rev. Proc. 2012-29 Examples 1, 2, 4, 5', () => {
  it('Example 1 (election, $25,000 paid at $25,000 FMV): $0 income now, nothing at vesting, basis $25,000', () => {
    const cmp = compare83bScenario(PAID_FACTS, VESTING)
    expect(cmp.withElection.incomeAtTransfer).toBe(0)
    expect(cmp.withElection.incomeAtVesting).toBe(0)
    expect(cmp.withElection.basis).toBe(25_000)
    expect(cmp.withElection.holdingPeriodBegins).toBe('transfer')
    expect(cmp.zeroSpreadAtTransfer).toBe(true) // the why-founders-file case
  })

  it('Example 2 (no election): $15,000 compensation at vesting ($40,000 − $25,000), basis $40,000', () => {
    const cmp = compare83bScenario(PAID_FACTS, VESTING)
    expect(cmp.withoutElection.incomeAtTransfer).toBe(0)
    expect(cmp.withoutElection.incomeAtVesting).toBe(15_000)
    expect(cmp.withoutElection.basis).toBe(40_000)
    expect(cmp.withoutElection.holdingPeriodBegins).toBe('each vesting event')
  })

  it('Example 4 (election, $0 paid): $25,000 compensation at transfer, basis $25,000', () => {
    const cmp = compare83bScenario(FREE_FACTS, VESTING)
    expect(cmp.withElection.incomeAtTransfer).toBe(25_000)
    expect(cmp.withElection.basis).toBe(25_000)
    expect(cmp.zeroSpreadAtTransfer).toBe(false)
  })

  it('Example 5 ($0 paid, no election): $40,000 compensation at vesting, basis $40,000', () => {
    const cmp = compare83bScenario(FREE_FACTS, VESTING)
    expect(cmp.withoutElection.incomeAtVesting).toBe(40_000)
    expect(cmp.withoutElection.basis).toBe(40_000)
  })

  it('carries the cited forfeiture risk statement and demands review', () => {
    const cmp = compare83bScenario(PAID_FACTS, VESTING)
    expect(cmp.riskStatement).toBe(FORFEITURE_RISK_STATEMENT)
    expect(cmp.needsReview).toBe(true)
    expect(cmp.ruleIds).toContain('us-fed.83b-scenario-arithmetic')
    expect(cmp.ruleIds).toContain('us-fed.restricted-property-holding-period')
  })

  it('an empty vesting scenario: without-election income and basis stay 0 until something vests', () => {
    const cmp = compare83bScenario(PAID_FACTS, [])
    expect(cmp.withoutElection.incomeAtVesting).toBe(0)
    expect(cmp.withoutElection.basis).toBe(0)
    expect(cmp.withElection.basis).toBe(25_000)
  })

  it('rejects a vesting scenario larger than the transfer', () => {
    expect(() => compare83bScenario(PAID_FACTS, [{ label: 'x', shares: 25_001, fmvPerShare: 1 }])).toThrow(RangeError)
  })
})

describe('scenarioTax83b replays the Examples\' sale arithmetic ($60,000 sale in 2015)', () => {
  it('Examples 1 vs 2: capital gain $35,000 with the election vs $15,000 ordinary + $20,000 gain without', () => {
    const s = scenarioTax83b({
      facts: PAID_FACTS,
      vestingScenario: VESTING,
      salePricePerShare: 2.4,
      ordinaryRate: 0.37,
      capitalGainsRate: 0.2,
    })
    expect(s.withElection.capitalGain).toBe(35_000) // $60,000 − $25,000 basis (Example 1)
    expect(s.withoutElection.capitalGain).toBe(20_000) // $60,000 − $40,000 basis (Example 2)
    // Hand-derived at the hypothetical rates: with = 0.2 x 35,000 = $7,000;
    // without = 0.37 x 15,000 + 0.2 x 20,000 = 5,550 + 4,000 = $9,550; savings $2,550.
    expect(s.withElection.totalTax).toBe(7000)
    expect(s.withoutElection.totalTax).toBe(9550)
    expect(s.electionSavings).toBe(2550)
  })

  it('Examples 4 vs 5: gain $35,000 with vs $20,000 without, after $25,000 vs $40,000 ordinary', () => {
    const s = scenarioTax83b({
      facts: FREE_FACTS,
      vestingScenario: VESTING,
      salePricePerShare: 2.4,
      ordinaryRate: 0.37,
      capitalGainsRate: 0.2,
    })
    // With: 0.37 x 25,000 + 0.2 x 35,000 = 9,250 + 7,000 = 16,250.
    // Without: 0.37 x 40,000 + 0.2 x 20,000 = 14,800 + 4,000 = 18,800.
    expect(s.withElection.capitalGain).toBe(35_000)
    expect(s.withoutElection.capitalGain).toBe(20_000)
    expect(s.withElection.totalTax).toBe(16_250)
    expect(s.withoutElection.totalTax).toBe(18_800)
    expect(s.electionSavings).toBe(2550)
  })

  it('a falling trajectory can make the election LOSE — the arithmetic is honest both ways', () => {
    // FMV falls to $0.50 at vesting, sale at $0.50: with election nothing was included
    // (zero spread) but basis stays $25,000 -> $12,500 capital LOSS (tax 0 here, losses
    // not netted); without election: income at vesting $0 (FMV < paid, floored), basis
    // $25,000... Hand-derived: without: income 0, basis = 25,000 + 0 = 25,000 -> same
    // loss. Election savings 0 in this shape.
    const s = scenarioTax83b({
      facts: PAID_FACTS,
      vestingScenario: [{ label: 'vest', shares: 25_000, fmvPerShare: 0.5 }],
      salePricePerShare: 0.5,
      ordinaryRate: 0.37,
      capitalGainsRate: 0.2,
    })
    expect(s.withElection.capitalGain).toBe(-12_500)
    expect(s.withElection.totalTax).toBe(0)
    expect(s.electionSavings).toBe(0)
  })

  it('rejects rates outside [0, 1]', () => {
    expect(() =>
      scenarioTax83b({ facts: PAID_FACTS, vestingScenario: VESTING, salePricePerShare: 1, ordinaryRate: 37, capitalGainsRate: 0.2 }),
    ).toThrow(RangeError)
  })

  it('rejects a partial vesting scenario — the two paths would sell unequal share counts', () => {
    // With only 10,000 of 25,000 shares vested, the with-election path would sell all
    // 25,000 while the without-election path can sell only the vested 10,000 — the
    // electionSavings comparison would mix sale quantities, so the scenario is rejected.
    expect(() =>
      scenarioTax83b({
        facts: PAID_FACTS,
        vestingScenario: [{ label: 'cliff', shares: 10_000, fmvPerShare: 1.6 }],
        salePricePerShare: 2.4,
        ordinaryRate: 0.37,
        capitalGainsRate: 0.2,
      }),
    ).toThrow(/vest all/)
  })
})

describe('forfeitureAfterElection replays Examples 3 and 6', () => {
  it('Example 3: repurchase at the $25,000 purchase price → $0 gain, nothing to deduct', () => {
    const f = forfeitureAfterElection({ shares: 25_000, pricePaidPerShare: 1, fmvAtTransferPerShare: 1, repurchasePricePerShare: 1 })
    expect(f.amountRealized).toBe(25_000)
    expect(f.gainOrLoss).toBe(0)
    expect(f.unrecoveredInclusion).toBe(0) // zero spread was included
    expect(f.note).toContain('no deduction')
  })

  it('Example 6: $0-paid shares forfeited for nothing → no loss, and the $25,000 inclusion is never recovered', () => {
    const f = forfeitureAfterElection({ shares: 25_000, pricePaidPerShare: 0, fmvAtTransferPerShare: 1, repurchasePricePerShare: 0 })
    expect(f.amountRealized).toBe(0)
    expect(f.gainOrLoss).toBe(0) // loss limited to amount paid (0) over amount realized (0)
    expect(f.unrecoveredInclusion).toBe(25_000)
  })

  it('a repurchase above the elected basis is a gain measured against basis, with the inclusion still unrecovered', () => {
    // Paid $1/share, FMV $2 at transfer (inclusion $25,000), repurchased at $3/share:
    // basis $50,000, realized $75,000 → gain $25,000; the $25,000 inclusion is separate.
    const f = forfeitureAfterElection({ shares: 25_000, pricePaidPerShare: 1, fmvAtTransferPerShare: 2, repurchasePricePerShare: 3 })
    expect(f.gainOrLoss).toBe(25_000)
    expect(f.unrecoveredInclusion).toBe(25_000)
  })

  it('loss is capped at amount paid minus amount realized (§ 1.83-2(a))', () => {
    // Paid $25,000, repurchased for $10,000: loss = $15,000 — not basis-based.
    const f = forfeitureAfterElection({ shares: 25_000, pricePaidPerShare: 1, fmvAtTransferPerShare: 2, repurchasePricePerShare: 0.4 })
    expect(f.gainOrLoss).toBe(-15_000)
    expect(f.unrecoveredInclusion).toBe(25_000) // the $1 spread x 25,000, never recovered
  })
})

describe('earlyExercise83b (equity-lane flag consumed as input)', () => {
  it('zero-spread early exercise: $0 locked in for both NSO income and ISO AMT inclusion', () => {
    const r = earlyExercise83b({ earlyExercised: true, shares: 10_000, strikePerShare: 0.4, fmvAtExercisePerShare: 0.4 })
    expect(r.nsoIncomeWithElection).toBe(0)
    expect(r.isoAmtInclusionWithElection).toBe(0)
    expect(r.ruleIds).toContain('us-fed.iso-amt-adjustment')
    expect(r.note).toContain('deadlines.election83bWindow')
  })

  it('a positive spread is locked at exercise, not repriced at vesting', () => {
    const r = earlyExercise83b({ earlyExercised: true, shares: 10_000, strikePerShare: 0.4, fmvAtExercisePerShare: 1 })
    expect(r.nsoIncomeWithElection).toBe(6000)
  })

  it('refuses to run without the equity lane reporting an actual early exercise', () => {
    expect(() => earlyExercise83b({ earlyExercised: false, shares: 100, strikePerShare: 1, fmvAtExercisePerShare: 1 })).toThrow(
      /earlyExercised: true/,
    )
  })
})

// Rev. Proc. 2012-29 § 6 sample election, completed with the § 5 fact pattern (Example 1:
// 25,000 shares of common stock, $25,000 paid, $25,000 FMV at the 2012-04-01 transfer).
// The issuer and restriction text are fictional fixtures.
describe('election83bStatement covers Treas. Reg. § 1.83-2(e) and the Rev. Proc. 2012-29 § 6 sample', () => {
  const base = {
    propertyKind: 'restricted-stock' as const,
    shares: 25_000,
    classDescription: 'common stock',
    issuerName: 'Example Co.',
    transferDate: '2012-04-01',
    restrictions: 'Unvested shares are subject to repurchase at cost on termination of service; all shares vest on 2014-04-01.',
  }

  it('Example 1 facts: items 5 and 6 at $25,000 each, $0 to include, due day 30', () => {
    const s = election83bStatement({ ...base, fmvAtTransferPerShare: 1, pricePaidPerShare: 1 })
    const v = Object.fromEntries(s.fields.map((f) => [f.key, f.value]))
    expect(v.fmvAtTransfer).toBe('$1.00 per share x 25,000 shares = $25,000.00')
    expect(v.amountPaid).toBe('$1.00 per share x 25,000 shares = $25,000.00')
    expect(s.amountIncluded).toBe(0)
    expect(v.amountIncluded).toBe('$0.00')
    expect(s.due).toBe('2012-05-01')
    expect(s.missing).toEqual(['taxableYear'])
    expect(s.needsReview).toBe(true)
    expect(s.ruleIds).toContain('us-fed.83b-statement-contents')
  })

  it('Example 4 facts ($0 paid): $25,000 to include', () => {
    const s = election83bStatement({ ...base, fmvAtTransferPerShare: 1, pricePaidPerShare: 0 })
    expect(s.amountIncluded).toBe(25_000)
  })

  it('emits every § 1.83-2(e) paragraph, and personal data only as placeholders', () => {
    const s = election83bStatement({ ...base, fmvAtTransferPerShare: 1, pricePaidPerShare: 1 })
    const paragraphs = new Set(s.fields.map((f) => f.regulation))
    for (const p of ['(e)(1)', '(e)(2)', '(e)(3)', '(e)(4)', '(e)(5)', '(e)(6)', '(e)(7)']) expect(paragraphs.has(p)).toBe(true)
    for (const key of ['taxpayerName', 'taxpayerAddress', 'taxpayerTin']) {
      expect(s.fields.find((f) => f.key === key)?.status).toBe('placeholder')
    }
    expect(s.text).toContain('section 83(b) of the Internal Revenue Code')
    expect(s.text).toContain('[taxpayer identification number]')
    expect(s.text).toContain('25,000 shares of common stock of Example Co.')
    expect(s.fields.find((f) => f.key === 'taxableYear')).toMatchObject({ value: '[taxable year]', status: 'missing' })
    expect(s.missing).toContain('taxableYear')
    expect(s.text).toContain('Taxable year: [taxable year].')
  })

  it('reports absent facts as missing instead of inventing them', () => {
    const s = election83bStatement({ propertyKind: 'early-exercise', shares: 10_000, classDescription: 'common stock', transferDate: '2026-03-02' })
    expect(s.missing).toEqual(['property', 'taxableYear', 'restrictions', 'fmvAtTransfer', 'amountPaid', 'amountIncluded'])
    expect(s.amountIncluded).toBeNull()
    expect(s.fields.find((f) => f.key === 'property')?.value).toContain('acquired on exercise of an option before vesting')
  })

  it('names the transferee copy when the transferee is a different person', () => {
    const s = election83bStatement({ ...base, transfereeIsServiceProvider: false })
    expect(s.fields.find((f) => f.key === 'copiesFurnished')?.value).toContain('transferee')
    expect(s.text).toContain('3. The property was transferred on 2012-04-01 to [transferee name]')
    expect(s.text).not.toContain('transferred to the undersigned')
  })

  it('rejects malformed inputs', () => {
    expect(() => election83bStatement({ ...base, shares: 0 })).toThrow(RangeError)
    expect(() => election83bStatement({ ...base, transferDate: '2026-02-30' })).toThrow(RangeError)
    expect(() => election83bStatement({ ...base, pricePaidPerShare: -1 })).toThrow(RangeError)
    expect(() => election83bStatement({ ...base, fmvAtTransferPerShare: Infinity })).toThrow(RangeError)
  })

  it('keeps placeholders for blank issuer and restrictions', () => {
    const s = election83bStatement({ ...base, issuerName: '  ', restrictions: '' })
    expect(s.missing).toContain('property')
    expect(s.missing).toContain('restrictions')
    expect(s.text).toContain('of [issuer name]')
    expect(s.text).toContain('[describe the vesting and repurchase restrictions]')
  })
})

describe('election83bFilingStatus: timely, late, pending, missing', () => {
  // Fictional transfer on 2026-03-02 (Monday): day 30 is 2026-04-01 (Wednesday).
  const transferDate = '2026-03-02'

  it('pending with days remaining while the window is open', () => {
    const s = election83bFilingStatus({ transferDate, asOf: '2026-03-20' })
    expect(s).toMatchObject({ due: '2026-04-01', lastFilingDay: '2026-04-01', status: 'pending', daysRemaining: 12, filedOn: null })
  })

  it('missing after the window closes with no filing recorded', () => {
    const s = election83bFilingStatus({ transferDate, asOf: '2026-04-02' })
    expect(s.status).toBe('missing')
    expect(s.daysRemaining).toBeNull()
  })

  it('timely with proof and copy; findings flag absent proof and copies', () => {
    const full = election83bFilingStatus({
      transferDate,
      asOf: '2026-05-01',
      record: { filedOn: '2026-03-10', proofType: 'certified-mail-receipt', serviceRecipientCopyOn: '2026-03-10' },
    })
    expect(full.status).toBe('timely')
    expect(full.findings).toEqual([])
    const bare = election83bFilingStatus({ transferDate, asOf: '2026-05-01', record: { filedOn: '2026-03-10' }, transfereeIsServiceProvider: false })
    expect(bare.status).toBe('timely')
    expect(bare.findings).toHaveLength(3)
    expect(bare.copies.transferee).toBeNull()
  })

  it('late after day 30', () => {
    const s = election83bFilingStatus({ transferDate, asOf: '2026-05-01', record: { filedOn: '2026-04-02', proofType: 'irs-stamped-copy', serviceRecipientCopyOn: '2026-04-02' } })
    expect(s.status).toBe('late')
    expect(s.findings.some((f) => f.includes('not timely'))).toBe(true)
  })

  it('a weekend day 30 moves the last filing day to Monday', () => {
    // 2026-01-03 + 30 days = 2026-02-02 (Monday); 2026-01-01 + 30 = 2026-01-31 (Saturday).
    const s = election83bFilingStatus({ transferDate: '2026-01-01', asOf: '2026-02-02', record: { filedOn: '2026-02-02' } })
    expect(s.due).toBe('2026-01-31')
    expect(s.lastFilingDay).toBe('2026-02-02')
    expect(s.status).toBe('timely')
  })

  it('accepts a filing before the transfer (Treas. Reg. § 1.83-2(b))', () => {
    expect(election83bFilingStatus({ transferDate, asOf: '2026-03-05', record: { filedOn: '2026-02-27' } }).status).toBe('timely')
  })

  it('rejects a recorded date after asOf', () => {
    expect(() => election83bFilingStatus({ transferDate, asOf: '2026-03-05', record: { filedOn: '2026-03-06' } })).toThrow(RangeError)
  })
})

describe('election83bStatement amount included', () => {
  it('rounds the spread once, matching compare83bScenario', () => {
    const statement = election83bStatement({
      propertyKind: 'restricted-stock',
      shares: 3,
      classDescription: 'Common Stock',
      transferDate: '2026-01-05',
      fmvAtTransferPerShare: 0.332,
      pricePaidPerShare: 0.111,
    })
    const scenario = compare83bScenario({ shares: 3, pricePaidPerShare: 0.111, fmvAtTransferPerShare: 0.332 }, [])
    expect(statement.amountIncluded).toBe(0.66)
    expect(statement.amountIncluded).toBe(scenario.withElection.incomeAtTransfer)
  })
})

