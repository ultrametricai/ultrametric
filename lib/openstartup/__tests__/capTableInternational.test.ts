// Gates for capTableInternational.ts: cited rule cards resolve; stated-rate conversion is
// exact to 18 places and refuses missing, reversed or later rates; the EMI and CSOP limits
// replay HMRC's ETASSUM41230 example (a £60,000 CSOP option leaves £190,000 of EMI
// headroom); the EMI notification deadline follows FA 2024 s 13; BSPCE conditions follow
// BOI-RSA-ES-20-40-10 and -20 (28 May 2026), including the § 170 holding-ratio example;
// VSOP payout treatment follows EStG §§ 19, 19a,
// 38 and 38a and SGB IV §§ 14 and 23a; the EMI independence test follows ITEPA 2003 Sch 5
// para 9 with CTA 2010 s 1154 and ITA 2007 s 989. All fixtures are fictional.
import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  INTERNATIONAL_RULE_IDS,
  PLAN_TYPES,
  bspceNaturalPersonHolding,
  checkBspceGrant,
  checkEmiIndependence,
  checkUkPlanLimits,
  checkVsopAward,
  convertAmount,
  csopIndividualLimitGbp,
  emiCompanyLimitGbp,
  emiIndividualLimitGbp,
  emiNotificationDeadline,
} from '../capTableInternational'

function loadRuleCard(jurisdiction: string, ruleId: string) {
  const dir = path.join(process.cwd(), 'open-law', jurisdiction)
  for (const file of fs.readdirSync(dir).filter((f) => f.endsWith('.json'))) {
    const card = JSON.parse(fs.readFileSync(path.join(dir, file), 'utf8')) as {
      id: string
      jurisdiction: string
      source_ids: string[]
    }
    if (card.id === ruleId) return card
  }
  return null
}

const rate = { base: 'USD', quote: 'GBP', rate: '0.7912', date: '2026-03-31', source: 'Fictional board-approved rate' }

describe('cited rules', () => {
  it('every rule id resolves to a card in its jurisdiction', () => {
    const ids = new Set([
      ...Object.values(INTERNATIONAL_RULE_IDS).map((r) => `${r.jurisdiction}:${r.ruleId}`),
      ...Object.values(PLAN_TYPES).flatMap((p) => p.ruleIds.map((id) => `${id.startsWith('fr.') ? 'FR' : id.startsWith('de.') ? 'DE' : 'UK'}:${id}`)),
    ])
    for (const entry of ids) {
      const [jurisdiction, ruleId] = entry.split(':') as [string, string]
      const card = loadRuleCard(jurisdiction, ruleId)
      expect(card, `${ruleId} must exist in open-law/${jurisdiction}`).not.toBeNull()
      expect(card?.jurisdiction).toBe(jurisdiction)
      expect(card?.source_ids.length).toBeGreaterThan(0)
    }
  })
})

describe('convertAmount', () => {
  it('multiplies by the stated rate exactly', () => {
    expect(convertAmount({ amount: '250000', from: 'USD', to: 'GBP', rate })).toEqual({
      status: 'converted', amount: '197800', currency: 'GBP', rate,
    })
    const fine = convertAmount({ amount: '0.123456789012345678', from: 'USD', to: 'GBP', rate: { ...rate, rate: '1.5' } })
    expect(fine).toMatchObject({ amount: '0.185185183518518517' })
  })
  it('returns the amount unchanged for the same currency', () => {
    expect(convertAmount({ amount: '10.5', from: 'EUR', to: 'EUR' })).toEqual({
      status: 'converted', amount: '10.5', currency: 'EUR', rate: null,
    })
  })
  it('needs review for a missing, reversed or later rate', () => {
    expect(convertAmount({ amount: '1', from: 'USD', to: 'GBP' }).status).toBe('needs_review')
    expect(convertAmount({ amount: '1', from: 'GBP', to: 'USD', rate }).status).toBe('needs_review')
    expect(convertAmount({ amount: '1', from: 'USD', to: 'GBP', rate, asOf: '2026-03-30' }).status).toBe('needs_review')
    expect(convertAmount({ amount: '1', from: 'USD', to: 'GBP', rate, asOf: '2026-03-31' }).status).toBe('converted')
  })
  it('rejects malformed rates', () => {
    expect(() => convertAmount({ amount: '1', from: 'USD', to: 'GBP', rate: { ...rate, rate: '0' } })).toThrow(RangeError)
    expect(() => convertAmount({ amount: '1', from: 'USD', to: 'GBP', rate: { ...rate, source: ' ' } })).toThrow(RangeError)
    expect(() => convertAmount({ amount: '1', from: 'usd', to: 'GBP', rate })).toThrow(RangeError)
  })
})

describe('UK limits by date', () => {
  it('states the limits in force at each grant date', () => {
    expect(emiIndividualLimitGbp('2012-06-15')).toBeNull()
    expect(emiIndividualLimitGbp('2012-06-16')).toBe('250000')
    expect(emiCompanyLimitGbp('2026-04-05')).toBe('3000000')
    expect(emiCompanyLimitGbp('2026-04-06')).toBe('6000000')
    expect(emiCompanyLimitGbp('2026-04-06', true)).toBe('3000000')
    expect(csopIndividualLimitGbp('2023-04-05')).toBe('30000')
    expect(csopIndividualLimitGbp('2023-04-06')).toBe('60000')
    expect(csopIndividualLimitGbp('2027-04-06')).toBeNull()
  })
  it('computes the EMI notification deadline under FA 2024 s 13', () => {
    // ETASSUM56010: grants from 6 April 2024 notify by 6 July after the tax year of grant.
    expect(emiNotificationDeadline('2025-04-06').deadline).toBe('2026-07-06')
    expect(emiNotificationDeadline('2026-04-05').deadline).toBe('2026-07-06')
    expect(emiNotificationDeadline('2024-04-06').deadline).toBe('2025-07-06')
    // Earlier grants: within 92 days after the grant.
    expect(emiNotificationDeadline('2024-04-05')).toMatchObject({ deadline: '2024-07-06', basis: '92_days' })
  })
})

describe('checkUkPlanLimits', () => {
  it('replays ETASSUM41230: a £60,000 CSOP option leaves £190,000 of EMI headroom', () => {
    const result = checkUkPlanLimits([
      { id: 'csop-1', holderId: 'h1', plan: 'csop', grantDate: '2024-01-10', shares: '60000', marketValueGbp: '1' },
      { id: 'emi-1', holderId: 'h1', plan: 'emi', grantDate: '2024-06-01', shares: '250000', marketValueGbp: '1' },
    ])
    expect(result.grants[0]).toMatchObject({ status: 'within_limits', qualifyingShares: '60000' })
    expect(result.grants[1]).toMatchObject({ status: 'over_limit', qualifyingShares: '190000', notificationDeadline: '2025-07-06' })
    expect(result.grants[1]?.findings[0]).toMatchObject({
      code: 'EMI_INDIVIDUAL_LIMIT', limitGbp: '250000', valueGbp: '310000', excessGbp: '60000',
    })
  })
  it('stops counting exercised shares and counts only the qualifying part of earlier EMI options', () => {
    const result = checkUkPlanLimits([
      { id: 'a', holderId: 'h1', plan: 'emi', grantDate: '2024-05-01', shares: '300000', marketValueGbp: '1' },
      { id: 'b', holderId: 'h1', plan: 'emi', grantDate: '2025-05-01', shares: '10000', marketValueGbp: '2' },
      { id: 'c', holderId: 'h2', plan: 'emi', grantDate: '2025-06-01', shares: '1000', marketValueGbp: '2', reductions: [{ date: '2025-07-01', shares: '1000' }] },
    ])
    expect(result.grants[0]).toMatchObject({ qualifyingShares: '250000', status: 'over_limit' })
    expect(result.grants[1]).toMatchObject({ qualifyingShares: '0', status: 'over_limit' })
    const exercised = checkUkPlanLimits([
      { id: 'a', holderId: 'h1', plan: 'emi', grantDate: '2024-05-01', shares: '250000', marketValueGbp: '1', reductions: [{ date: '2025-01-01', shares: '100000' }] },
      { id: 'b', holderId: 'h1', plan: 'emi', grantDate: '2025-05-01', shares: '50000', marketValueGbp: '2' },
    ])
    expect(exercised.grants[1]).toMatchObject({ status: 'within_limits', qualifyingShares: '50000' })
  })
  it('applies the £6 million company limit from 6 April 2026 and £3 million before', () => {
    const team = (date: string) => Array.from({ length: 13 }, (_, i) => ({
      id: `${date}-${i}`, holderId: `h${i}`, plan: 'emi' as const, grantDate: date, shares: '250000', marketValueGbp: '1',
    }))
    const before = checkUkPlanLimits(team('2026-01-15'))
    expect(before.grants[11]).toMatchObject({ status: 'within_limits', qualifyingShares: '250000' })
    expect(before.grants[12]?.findings[0]).toMatchObject({ code: 'EMI_COMPANY_LIMIT', limitGbp: '3000000', excessGbp: '250000' })
    expect(before.grants[12]?.qualifyingShares).toBe('0')
    const after = checkUkPlanLimits(team('2026-05-01'))
    expect(after.grants.every((g) => g.status === 'within_limits')).toBe(true)
    const ni = checkUkPlanLimits(team('2026-05-01'), { specifiedNorthernIrelandCompany: true })
    expect(ni.grants[12]?.status).toBe('over_limit')
  })
  it('applies the CSOP limit', () => {
    const result = checkUkPlanLimits([
      { id: 'a', holderId: 'h1', plan: 'csop', grantDate: '2025-01-01', shares: '40000', marketValueGbp: '1' },
      { id: 'b', holderId: 'h1', plan: 'csop', grantDate: '2025-02-01', shares: '30000', marketValueGbp: '1' },
    ])
    expect(result.grants[1]).toMatchObject({ status: 'over_limit', qualifyingShares: '0' })
    expect(result.grants[1]?.findings[0]?.message).toContain('at most 20000 shares would fit')
    expect(result.grants[1]?.findings[0]).toMatchObject({ code: 'CSOP_INDIVIDUAL_LIMIT', limitGbp: '60000', excessGbp: '10000' })
  })
  it('keeps qualifying shares counted when nonqualifying shares are cancelled', () => {
    const result = checkUkPlanLimits([
      { id: 'a', holderId: 'h1', plan: 'emi', grantDate: '2025-01-01', shares: '300000', marketValueGbp: '1', reductions: [{ date: '2025-02-01', shares: '50000' }] },
      { id: 'b', holderId: 'h1', plan: 'emi', grantDate: '2025-03-01', shares: '1000', marketValueGbp: '1' },
    ])
    expect(result.grants[1]).toMatchObject({ status: 'over_limit', qualifyingShares: '0' })
  })
  it('floors qualifying shares at full precision', () => {
    // £250,000 / £250.000000000000000001 leaves room for 999 whole shares, not 1,000.
    const result = checkUkPlanLimits([
      { id: 'a', holderId: 'h1', plan: 'emi', grantDate: '2025-01-01', shares: '1001', marketValueGbp: '250.000000000000000001' },
    ])
    expect(result.grants[0]?.qualifyingShares).toBe('999')
  })
  it('ignores an earlier option without a value once it has no unexercised shares', () => {
    const result = checkUkPlanLimits([
      { id: 'a', holderId: 'h1', plan: 'emi', grantDate: '2025-01-01', shares: '1000', reductions: [{ date: '2025-02-01', shares: '1000' }] },
      { id: 'b', holderId: 'h1', plan: 'emi', grantDate: '2025-03-01', shares: '1000', marketValueGbp: '1' },
    ])
    expect(result.grants[1]?.status).toBe('within_limits')
  })
  it('needs review when a value is missing', () => {
    const result = checkUkPlanLimits([
      { id: 'a', holderId: 'h1', plan: 'emi', grantDate: '2025-01-01', shares: '1000' },
      { id: 'b', holderId: 'h1', plan: 'emi', grantDate: '2025-02-01', shares: '1000', marketValueGbp: '1' },
      { id: 'c', holderId: 'h1', plan: 'emi', grantDate: '2011-02-01', shares: '1000', marketValueGbp: '1' },
    ])
    expect(result.grants.map((g) => g.status)).toEqual(['needs_review', 'needs_review', 'needs_review'])
    expect(result.grants[0]?.findings[0]?.code).toBe('VALUE_MISSING')
  })
  it('rejects malformed grants', () => {
    expect(() => checkUkPlanLimits(undefined as never)).toThrow(/checkUkPlanLimits: grants/)
    expect(() => checkUkPlanLimits([
      { id: 'a', holderId: 'h1', plan: 'emi', grantDate: '2025-01-01', shares: '10', reductions: [{ date: '2025-02-01', shares: '11' }] },
    ])).toThrow(RangeError)
  })
})

describe('checkEmiIndependence', () => {
  const stated = { subsidiaryOfCompany: false, controlledByCompany: false, arrangements: false }
  const single = (companyShares: string, founderShares: string) => ({
    date: '2026-09-01',
    holdings: [
      { holderId: 'parent-co', classId: 'ordinary', shares: companyShares },
      { holderId: 'founder', classId: 'ordinary', shares: founderShares },
    ],
    classes: [{ id: 'ordinary', fixedRateDividendOnly: false }],
    holders: [{ id: 'parent-co', kind: 'company' as const }, { id: 'founder', kind: 'individual' as const }],
    ...stated,
  })
  const codes = (r: { findings: { code: string }[] }) => r.findings.map((f) => f.code)

  it('fails a company holding more than 50% of the ordinary share capital and passes exactly 50%', () => {
    const over = checkEmiIndependence(single('500001', '499999'))
    expect(over).toMatchObject({ status: 'conditions_not_met', holdings: [{ holderId: 'parent-co', kind: 'company', pct: '50.0001' }] })
    expect(codes(over)).toEqual(['SUBSIDIARY_51'])
    // With no dividend terms recorded, the class decides the result, so it is reviewed.
    expect(codes(checkEmiIndependence({ ...single('500001', '499999'), classes: [{ id: 'ordinary' }] }))).toEqual(['FIXED_RATE_UNKNOWN'])
    expect(checkEmiIndependence({ ...single('400000', '600000'), classes: [{ id: 'ordinary' }] }).status).toBe('conditions_met')
    expect(checkEmiIndependence(single('500000', '500000'))).toMatchObject({ status: 'conditions_met', findings: [] })
  })
  it('measures several classes by nominal value', () => {
    const facts = {
      date: '2026-09-01',
      holdings: [
        { holderId: 'founder', classId: 'ordinary', shares: '600000' },
        { holderId: 'investor-co', classId: 'a-ordinary', shares: '400000' },
      ],
      classes: [{ id: 'ordinary', nominalValue: '0.001', fixedRateDividendOnly: false }, { id: 'a-ordinary', nominalValue: '0.01', fixedRateDividendOnly: false }],
      holders: [{ id: 'founder', kind: 'individual' as const }, { id: 'investor-co', kind: 'company' as const }],
      ...stated,
    }
    // 4,000 of 4,600 nominal (86.96%), although 40% by count.
    const result = checkEmiIndependence(facts)
    expect(codes(result)).toEqual(['SUBSIDIARY_51'])
    expect(result.holdings[0]?.pct).toBe('86.956522')
    const unknown = checkEmiIndependence({ ...facts, classes: [{ id: 'ordinary' }, { id: 'a-ordinary', nominalValue: '0.01' }] })
    expect(unknown).toMatchObject({ status: 'needs_review', holdings: [{ holderId: 'investor-co', pct: null }] })
    expect(codes(unknown)).toEqual(['NOMINAL_VALUE_UNKNOWN'])
    // A nominal value of zero gives no measure, so it cannot decide the test either way.
    const zero = checkEmiIndependence({ ...facts, classes: [{ ...facts.classes[0]!, nominalValue: '0' }, facts.classes[1]!] })
    expect(codes(zero)).toEqual(['NOMINAL_VALUE_UNKNOWN'])
  })
  it('excludes fixed-rate preference capital and reviews an unknown class only when it decides', () => {
    const facts = (fixedRateDividendOnly?: boolean) => ({
      date: '2026-09-01',
      holdings: [
        { holderId: 'investor-co', classId: 'ordinary', shares: '450' },
        { holderId: 'founder', classId: 'ordinary', shares: '550' },
        { holderId: 'investor-co', classId: 'preference', shares: '500' },
      ],
      classes: [
        { id: 'ordinary', nominalValue: '1', fixedRateDividendOnly: false },
        { id: 'preference', nominalValue: '1', ...(fixedRateDividendOnly === undefined ? {} : { fixedRateDividendOnly }) },
      ],
      holders: [{ id: 'investor-co', kind: 'company' as const }, { id: 'founder', kind: 'individual' as const }],
      ...stated,
    })
    expect(checkEmiIndependence(facts(true))).toMatchObject({ status: 'conditions_met', holdings: [{ pct: '45' }] })
    expect(codes(checkEmiIndependence(facts(false)))).toEqual(['SUBSIDIARY_51'])
    expect(codes(checkEmiIndependence(facts()))).toEqual(['FIXED_RATE_UNKNOWN'])
    // A known fixed-rate class drops out before nominal values are needed.
    const mixed = facts(true)
    expect(codes(checkEmiIndependence({ ...mixed, holdings: [...mixed.holdings.slice(0, 2), { holderId: 'investor-co', classId: 'ordinary', shares: '200' }, mixed.holdings[2]!], classes: [{ id: 'ordinary', fixedRateDividendOnly: false }, { id: 'preference', fixedRateDividendOnly: true }] }))).toEqual(['SUBSIDIARY_51'])
  })
  it('reviews a majority holder of unknown kind or an LLP and any non-individual rights', () => {
    const base = single('700', '300')
    expect(codes(checkEmiIndependence({ ...base, holders: [{ id: 'parent-co' }, { id: 'founder', kind: 'individual' }] }))).toEqual(['HOLDER_KIND_UNKNOWN'])
    expect(codes(checkEmiIndependence({ ...base, holders: [{ id: 'parent-co', kind: 'llp' }, { id: 'founder', kind: 'individual' }] }))).toEqual(['LLP_HOLDER'])
    expect(codes(checkEmiIndependence({ ...base, holders: [{ id: 'parent-co', kind: 'other' }, { id: 'founder', kind: 'individual' }] }))).toEqual(['OTHER_HOLDER'])
    const rights = checkEmiIndependence({ ...single('100', '900'), rights: [{ holderId: 'parent-co', shares: '2000' }, { holderId: 'founder', shares: '50' }] })
    expect(codes(rights)).toEqual(['RIGHTS_TO_SHARES'])
    expect(codes(checkEmiIndependence({ ...single('100', '900'), rights: [{ holderId: 'parent-co' }] }))).toEqual(['RIGHTS_TO_SHARES'])
  })
  it('applies the stated facts and the employee-ownership trust rule', () => {
    const { subsidiaryOfCompany: _s, controlledByCompany: _c, arrangements: _a, ...bare } = single('100', '900')
    expect(codes(checkEmiIndependence(bare))).toEqual(['SUBSIDIARY_UNKNOWN', 'CONTROL_UNKNOWN', 'ARRANGEMENTS_UNKNOWN'])
    expect(codes(checkEmiIndependence({ ...bare, ...stated, controlledByCompany: true }))).toEqual(['CONTROLLED_BY_COMPANY'])
    expect(codes(checkEmiIndependence({ ...bare, ...stated, arrangements: true }))).toEqual(['ARRANGEMENTS'])
    expect(codes(checkEmiIndependence({ ...bare, ...stated, subsidiaryOfCompany: true }))).toEqual(['SUBSIDIARY_OF_COMPANY'])
    expect(checkEmiIndependence({ ...single('900', '100'), employeeOwnershipTrust: true })).toMatchObject({ status: 'conditions_met', findings: [] })
    // Para 9(5) applies from 1 October 2014.
    expect(codes(checkEmiIndependence({ ...single('900', '100'), date: '2014-09-30', employeeOwnershipTrust: true }))).toEqual(['SUBSIDIARY_51'])
  })
  it('rejects unknown classes and holders', () => {
    expect(() => checkEmiIndependence({ ...single('1', '1'), classes: [] })).toThrow(RangeError)
    expect(() => checkEmiIndependence({ ...single('1', '1'), holders: [] })).toThrow(RangeError)
    expect(() => checkEmiIndependence({ ...single('1', '1'), date: '2026-02-30' })).toThrow(RangeError)
  })
})

describe('checkBspceGrant', () => {
  const eligible = {
    grantDate: '2026-06-01',
    companyForm: 'sas' as const,
    registeredOn: '2020-03-01',
    listed: false,
    naturalPersonHoldingPct: 15,
    subjectToCorporateTax: true,
    createdByRestructuring: false,
    beneficiary: 'employee' as const,
    exercisePrice: '4.00',
    equivalentIssues: [],
  }
  it('meets the stated conditions', () => {
    expect(checkBspceGrant(eligible)).toMatchObject({ status: 'conditions_met', findings: [] })
  })
  it('applies the 15% holding floor from 2026 and 25% before', () => {
    expect(checkBspceGrant({ ...eligible, grantDate: '2025-12-31' }).status).toBe('conditions_not_met')
  })
  it('replays the BOFiP fifteen-year example (registered 15 July N-15)', () => {
    const late = checkBspceGrant({ ...eligible, registeredOn: '2011-07-15', grantDate: '2026-07-15' })
    expect(late.findings.map((f) => f.code)).toContain('REGISTERED_15_YEARS')
    expect(checkBspceGrant({ ...eligible, registeredOn: '2011-07-16', grantDate: '2026-07-15' }).status).toBe('conditions_met')
  })
  it('flags an exercise price below an equivalent issue in the prior six months', () => {
    const result = checkBspceGrant({ ...eligible, equivalentIssues: [{ date: '2026-01-15', price: '5.00' }] })
    expect(result).toMatchObject({ status: 'needs_review' })
    expect(result.findings[0]?.code).toBe('PRICE_BELOW_RECENT_ISSUE')
    expect(checkBspceGrant({ ...eligible, equivalentIssues: [{ date: '2025-11-30', price: '5.00' }] }).status).toBe('conditions_met')
  })
  it('replays the BOFiP § 170 holding example: 9 / (100 - 40) = 15%', () => {
    const facts = {
      holdings: [
        { holderId: 'founders', classId: 'ordinary', shares: '9' },
        { holderId: 'holding-co', classId: 'ordinary', shares: '51' },
        { holderId: 'scr', classId: 'ordinary', shares: '40' },
      ],
      classes: [{ id: 'ordinary' }],
      holders: [
        { id: 'founders', kind: 'individual' as const },
        { id: 'holding-co', kind: 'other' as const },
        { id: 'scr', kind: 'excluded_investor' as const },
      ],
    }
    expect(bspceNaturalPersonHolding(facts)).toMatchObject({ low: '15', high: '15', unclassified: [] })
    const { naturalPersonHoldingPct: _pct, ...rest } = eligible
    expect(checkBspceGrant({ ...rest, holdings: facts, holdingContinuous: true })).toMatchObject({ status: 'conditions_met', findings: [] })
    expect(checkBspceGrant({ ...rest, holdings: facts }).findings.map((f) => f.code)).toEqual(['HOLDING_CONTINUITY_UNKNOWN'])
    expect(checkBspceGrant({ ...rest, holdings: facts, holdingContinuous: false }).status).toBe('conditions_not_met')
    // JavaScript callers can supply values outside the TypeScript type.
    for (const value of [null, 'false', 'true', 0, 1, {}, []]) {
      const result = checkBspceGrant({ ...rest, holdings: facts, holdingContinuous: value as unknown as boolean })
      expect(result.status).toBe('needs_review')
      expect(result.findings.map((f) => f.code)).toEqual(['HOLDING_CONTINUITY_UNKNOWN'])
    }
    // Before 2026 the floor was 25%.
    expect(checkBspceGrant({ ...rest, grantDate: '2025-12-31', holdings: facts }).findings.map((f) => f.code)).toEqual(['NATURAL_PERSON_HOLDING'])
  })
  it('computes the holding by nominal value and reviews unclassified holders', () => {
    const facts = {
      holdings: [
        { holderId: 'founder', classId: 'ordinary', shares: '1000000' },
        { holderId: 'fund', classId: 'preferred', shares: '1000000' },
      ],
      classes: [{ id: 'ordinary', nominalValue: '0.01' }, { id: 'preferred', nominalValue: '0.09' }],
      holders: [{ id: 'founder', kind: 'individual' as const }, { id: 'fund' }],
    }
    expect(bspceNaturalPersonHolding(facts)).toEqual({
      low: '10',
      high: '100',
      byShares: { low: '50', high: '100' },
      byNominalValue: { low: '10', high: '100' },
      unclassified: ['fund'],
    })
    const { naturalPersonHoldingPct: _pct, ...rest } = eligible
    expect(checkBspceGrant({ ...rest, holdings: facts, holdingContinuous: true }).findings.map((f) => f.code)).toEqual(['HOLDING_UNCLASSIFIED'])
    const other = { ...facts, holders: [{ id: 'founder', kind: 'individual' as const }, { id: 'fund', kind: 'other' as const }] }
    // 50% by share count and 10% by nominal value fall on either side of the 15% floor.
    const split = checkBspceGrant({ ...rest, holdings: other, holdingContinuous: true })
    expect(split).toMatchObject({ status: 'needs_review', findings: [{ code: 'HOLDING_MEASURE' }] })
    expect(split.findings[0]?.message).toContain('50% of the capital by share count and 10% by nominal value')
    // Both measures below the floor fail; both at or above it meet the condition.
    const shares = (founder: string) => ({ ...other, holdings: [{ ...other.holdings[0]!, shares: founder }, other.holdings[1]!] })
    expect(checkBspceGrant({ ...rest, holdings: shares('100000'), holdingContinuous: true }).findings.map((f) => f.code)).toEqual(['NATURAL_PERSON_HOLDING'])
    expect(checkBspceGrant({ ...rest, holdings: shares('2000000'), holdingContinuous: true }).status).toBe('conditions_met')
    const noNominal = { ...facts, classes: [{ id: 'ordinary' }, { id: 'preferred' }] }
    expect(bspceNaturalPersonHolding(noNominal)).toMatchObject({ low: null, high: null, byNominalValue: null, unclassified: ['fund'] })
    const zeroNominal = { ...facts, classes: [{ id: 'ordinary', nominalValue: '0' }, { id: 'preferred', nominalValue: '1' }] }
    expect(bspceNaturalPersonHolding(zeroNominal)).toMatchObject({ low: null, high: null })
    expect(checkBspceGrant({ ...rest, holdings: noNominal }).findings.map((f) => f.code)).toEqual(['HOLDING_UNKNOWN'])
    expect(checkBspceGrant({ ...rest, holdings: noNominal, holdingContinuous: false }).status).toBe('conditions_not_met')
    expect(() => bspceNaturalPersonHolding({ ...facts, classes: [] })).toThrow(RangeError)
  })
  it('needs review for missing facts and fails an SARL or other beneficiary', () => {
    expect(checkBspceGrant({ grantDate: '2026-06-01' }).status).toBe('needs_review')
    const { equivalentIssues: _issues, ...noHistory } = eligible
    expect(checkBspceGrant(noHistory).findings.map((f) => f.code)).toEqual(['ISSUES_UNKNOWN'])
    expect(() => checkBspceGrant({ ...eligible, naturalPersonHoldingPct: Number.NaN })).toThrow(RangeError)
    expect(() => checkBspceGrant({ ...eligible, naturalPersonHoldingPct: 101 })).toThrow(RangeError)
    expect(() => checkBspceGrant({ ...eligible, listed: true, marketCapEur: '-1' })).toThrow(RangeError)
    expect(() => checkBspceGrant({ ...eligible, registeredOn: '2026-07-01' })).toThrow(RangeError)
    expect(checkBspceGrant({ ...eligible, companyForm: 'sarl' }).status).toBe('conditions_not_met')
    expect(checkBspceGrant({ ...eligible, beneficiary: 'other' }).status).toBe('conditions_not_met')
  })
})

describe('checkVsopAward', () => {
  const full = {
    grantDate: '2024-03-01',
    settlement: 'cash' as const,
    recipientEmployee: true,
    domesticEmployer: true,
    sociallyInsured: true,
    payoutDate: '2027-02-15',
  }
  it('states the payout treatment for a cash award to an insured employee', () => {
    const r = checkVsopAward(full)
    expect(r.status).toBe('treatment_stated')
    expect(r.taxYear).toBe('2027')
    expect(r.needsReview).toBe(true)
    const by = Object.fromEntries(r.findings.map((f) => [f.code, f]))
    expect(by.NO_19A_DEFERRAL?.outcome).toBe('does_not_apply')
    expect(by.EMPLOYMENT_INCOME).toMatchObject({ outcome: 'applies', ruleId: 'de.employment-income-benefits' })
    expect(by.INFLOW_YEAR?.message).toContain('calendar year 2027')
    expect(by.WAGE_TAX_WITHHOLDING?.ruleId).toBe('de.wage-tax-withholding')
    expect(by.SOCIAL_INSURANCE_EARNINGS?.ruleId).toBe('de.social-security-earnings')
    expect(by.ONE_OFF_PAYMENT?.outcome).toBe('needs_review')
    expect(r.reviewItems.length).toBeGreaterThan(0)
  })
  it('needs review for each unknown fact', () => {
    const r = checkVsopAward({ grantDate: '2024-03-01' })
    expect(r.status).toBe('needs_review')
    expect(r.taxYear).toBeNull()
    expect(r.findings.map((f) => f.code)).toEqual(['SETTLEMENT_UNKNOWN', 'RECIPIENT_UNKNOWN'])
    const partial = checkVsopAward({ grantDate: '2024-03-01', settlement: 'cash', recipientEmployee: true })
    expect(partial.findings.map((f) => f.code)).toEqual([
      'NO_19A_DEFERRAL', 'EMPLOYMENT_INCOME', 'INFLOW_YEAR', 'EMPLOYER_UNKNOWN', 'SOCIAL_INSURANCE_UNKNOWN',
    ])
    expect(partial.status).toBe('needs_review')
  })
  it('needs review until the payout date is known', () => {
    const { payoutDate: _payoutDate, ...unpaid } = full
    const r = checkVsopAward(unpaid)
    expect(r.status).toBe('needs_review')
    expect(r.findings.find((f) => f.code === 'INFLOW_YEAR')?.outcome).toBe('needs_review')
  })
  it('places stock settlement and non-employees outside the stated rules', () => {
    expect(checkVsopAward({ ...full, settlement: 'stock' }).status).toBe('outside_rules')
    const r = checkVsopAward({ ...full, recipientEmployee: false })
    expect(r.status).toBe('outside_rules')
    expect(r.findings.some((f) => f.code === 'EMPLOYMENT_INCOME')).toBe(false)
  })
  it('rejects a payout before the grant and malformed facts', () => {
    expect(() => checkVsopAward({ ...full, payoutDate: '2024-02-28' })).toThrow(RangeError)
    const loose = (facts: Record<string, unknown>) => checkVsopAward({ ...full, ...facts } as Parameters<typeof checkVsopAward>[0])
    expect(() => loose({ settlement: null })).toThrow(RangeError)
    expect(() => loose({ settlement: 'shares' })).toThrow(RangeError)
    expect(() => loose({ recipientEmployee: 'false' })).toThrow(RangeError)
    expect(() => loose({ sociallyInsured: 1 })).toThrow(RangeError)
  })
  it('returns arrays a caller can change without affecting later results', () => {
    const first = checkVsopAward(full)
    first.reviewItems.length = 0
    first.ruleIds.push('x')
    const second = checkVsopAward(full)
    expect(second.reviewItems.length).toBeGreaterThan(0)
    expect(second.ruleIds).not.toContain('x')
    expect(PLAN_TYPES.vsop.ruleIds).not.toContain('x')
  })
})
