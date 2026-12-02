// Tests for the Form 3921 module. Duties: (1) every ruleId resolves to a committed,
// jurisdiction-matched card with primary sources; (2) the 2025 General Instructions'
// published dates (furnish by February 2, 2026; paper by March 2, 2026; e-file by
// March 31, 2026) replay from the regular January 31 / February 28 / March 31 dates;
// (3) rows carry Boxes 1 to 5 exactly as supplied, Box 6 as a flag, and reject non-ISO
// exercises. Fixtures are fictional.

import { describe, expect, it } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import {
  FORM_3921_CSV_COLUMNS,
  FORM_3921_RULE_IDS,
  type IsoExerciseRecord,
  form3921Csv,
  form3921DueDates,
  form3921Returns,
  form3921Row,
} from '../form3921'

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

describe('every ruleId resolves to a committed, jurisdiction-matched rule card', () => {
  const registry = JSON.parse(fs.readFileSync(path.join(process.cwd(), 'open-law', 'citations', 'registry.json'), 'utf8')) as {
    citations: { id: string; kind: string }[]
  }
  for (const [name, ref] of Object.entries(FORM_3921_RULE_IDS)) {
    it(`${name} → ${ref.ruleId}`, () => {
      const card = loadRuleCard(ref.jurisdiction, ref.ruleId)
      expect(card, `missing card ${ref.ruleId}`).not.toBeNull()
      expect(card!.jurisdiction).toBe(ref.jurisdiction)
      for (const id of card!.source_ids) {
        const source = registry.citations.find((c) => c.id === id)
        expect(source, `missing source ${id}`).toBeDefined()
        expect(source!.kind.startsWith('primary-')).toBe(true)
      }
    })
  }
})

const base: IsoExerciseRecord = {
  exerciseId: 'ex-1',
  employeeRef: 'holder-a',
  optionType: 'ISO',
  grantDate: '2023-03-15',
  exerciseDate: '2025-06-02',
  exercisePricePerShare: 0.42,
  fmvPerShareOnExerciseDate: 1.85,
  sharesTransferred: 12_000,
}

describe('form3921DueDates', () => {
  it('replays the 2025 General Instructions dates (Parts C, F, M)', () => {
    const d = form3921DueDates(2025)
    expect(d.furnishRecipientBy).toBe('2026-02-02')
    expect(d.filePaperBy).toBe('2026-03-02')
    expect(d.fileElectronicBy).toBe('2026-03-31')
    expect(d.needsReview).toBe(true)
    expect(d.ruleId).toBe('us-fed.form-3921-due-dates')
  })

  it('keeps weekday regular dates and rolls Sunday to Monday', () => {
    // 2027-01-31 is a Sunday; 2027-02-28 is a Sunday; 2027-03-31 is a Wednesday.
    expect(form3921DueDates(2026)).toMatchObject({
      furnishRecipientBy: '2027-02-01',
      filePaperBy: '2027-03-01',
      fileElectronicBy: '2027-03-31',
    })
    // 2024-01-31 Wednesday, 2024-02-28 Wednesday (leap year: still the 28th), 2024-03-31 Sunday.
    expect(form3921DueDates(2023)).toMatchObject({
      furnishRecipientBy: '2024-01-31',
      filePaperBy: '2024-02-28',
      fileElectronicBy: '2024-04-01',
    })
  })

  it('rejects a non-integer year', () => {
    expect(() => form3921DueDates(2025.5)).toThrow(RangeError)
  })
})

describe('form3921Row', () => {
  it('maps the recorded exercise to Boxes 1 to 5 unchanged', () => {
    expect(form3921Row(base)).toEqual({
      exerciseId: 'ex-1',
      employeeRef: 'holder-a',
      taxYear: 2025,
      box1DateOptionGranted: '2023-03-15',
      box2DateOptionExercised: '2025-06-02',
      box3ExercisePricePerShare: 0.42,
      box4FmvPerShareOnExerciseDate: 1.85,
      box5SharesTransferred: 12_000,
      box6Required: false,
    })
  })

  it('flags Box 6 when the transferor is not the issuing corporation', () => {
    expect(form3921Row({ ...base, transferorIsIssuer: false }).box6Required).toBe(true)
  })

  it('rejects NSO exercises and invalid facts', () => {
    expect(() => form3921Row({ ...base, optionType: 'NSO' })).toThrow(/incentive stock option/)
    expect(() => form3921Row({ ...base, exerciseDate: '2023-03-14' })).toThrow(/before grantDate/)
    expect(() => form3921Row({ ...base, fmvPerShareOnExerciseDate: 0 })).toThrow(RangeError)
    expect(() => form3921Row({ ...base, sharesTransferred: -1 })).toThrow(RangeError)
    expect(() => form3921Row({ ...base, grantDate: '2023-02-30' })).toThrow(/invalid calendar date/)
  })
})

describe('form3921Returns', () => {
  const exercises: IsoExerciseRecord[] = [
    { ...base, exerciseId: 'ex-3', exerciseDate: '2026-01-10' },
    { ...base, exerciseId: 'ex-2', employeeRef: 'holder-b', exerciseDate: '2025-11-20', sharesTransferred: 500 },
    base,
  ]

  it('groups by exercise year in date order with due dates per year', () => {
    const out = form3921Returns(exercises)
    expect(out.years.map((y) => y.taxYear)).toEqual([2025, 2026])
    expect(out.years[0]!.rows.map((r) => r.exerciseId)).toEqual(['ex-1', 'ex-2'])
    expect(out.years[0]!.dueDates.furnishRecipientBy).toBe('2026-02-02')
    expect(out.years[1]!.returnCount).toBe(1)
    expect(out.needsReview).toBe(true)
    expect(out.ruleIds).toEqual(['us-fed.form-3921-boxes', 'us-fed.form-3921-due-dates'])
  })

  it('filters to one tax year', () => {
    const out = form3921Returns(exercises, { taxYear: 2026 })
    expect(out.years).toHaveLength(1)
    expect(out.csv.trimEnd().split('\r\n')).toHaveLength(2)
  })

  it('decides e-filing at 10 information returns, aggregated', () => {
    expect(form3921Returns(exercises).years[0]!.eFileRequired).toBe('needs_review')
    expect(form3921Returns(exercises, { taxYear: 2025, otherInformationReturnCount: 8 }).years[0]!.eFileRequired).toBe(true)
    expect(form3921Returns(exercises, { taxYear: 2025, otherInformationReturnCount: 7 }).years[0]!.eFileRequired).toBe(false)
    expect(() => form3921Returns(exercises, { otherInformationReturnCount: 8 })).toThrow(/pass taxYear/)
    const ten = Array.from({ length: 10 }, (_, i) => ({ ...base, exerciseId: `t${i}` }))
    expect(form3921Returns(ten).years[0]!.eFileRequired).toBe(true)
  })

  it('rejects duplicate exercise ids and malformed input', () => {
    expect(() => form3921Returns([base, base])).toThrow(/duplicate/)
    expect(() => form3921Returns([{ ...base, sharesTransferred: '1' as unknown as number }])).toThrow(RangeError)
    expect(() => form3921Returns([base], { taxYear: 2025, otherInformationReturnCount: -1 })).toThrow(RangeError)
    expect(() => form3921Returns([base], { taxYear: 2025.5 })).toThrow(/taxYear/)
  })
})

describe('form3921Csv', () => {
  it('writes the box header and escapes cells', () => {
    const csv = form3921Csv([form3921Row({ ...base, employeeRef: 'Holder "A", Inc.' })])
    const [header, line] = csv.trimEnd().split('\r\n')
    expect(header).toBe(FORM_3921_CSV_COLUMNS.join(','))
    expect(line).toBe('ex-1,"Holder ""A"", Inc.",2025,2023-03-15,2025-06-02,0.42,1.85,12000,false')
  })
})
