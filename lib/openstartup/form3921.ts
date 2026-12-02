// Form 3921 data from recorded ISO exercises.
//
// Pure, client-safe, deterministic; UTC ISO-date arithmetic only. One row per exercise
// carries Boxes 1 to 5 as the IRS Instructions for Forms 3921 and 3922 (Rev. April 2025)
// title them (rule `us-fed.form-3921-boxes`), plus a Box 6 flag: Box 6 holds the name,
// address, and TIN of the corporation whose stock is transferred when that corporation is
// not the transferor. Names, addresses, and TINs are outside this module; the caller fills
// them in when preparing the return.
//
// Due dates come from the General Instructions for Certain Information Returns (rule
// `us-fed.form-3921-due-dates`): furnish to the employee by January 31 of the year after
// the exercise, file on paper by February 28 or electronically by March 31, each moved to
// the next business day when it falls on a Saturday or Sunday. Legal holidays are not
// modeled (a state legal holiday where a paper return is filed can move the date), so
// every result is needsReview. The vitest gate replays the 2025 edition's published dates
// (February 2, March 2, and March 31, 2026).
//
// Data output only: the module prepares rows and a CSV; it never files a return.
// ---------------------------------------------------------------------------

import { z } from 'zod'
import { parseIso } from './calendar'
import { entrySpec } from './entryValidation'

/** The rule cards this module cites. The vitest gate asserts each resolves to a committed
 * card with the matching jurisdiction. */
export const FORM_3921_RULE_IDS = {
  boxes: { ruleId: 'us-fed.form-3921-boxes', jurisdiction: 'US-FED' },
  dueDates: { ruleId: 'us-fed.form-3921-due-dates', jurisdiction: 'US-FED' },
} as const

/** Information returns a filer must file in a year before e-filing is required. */
export const FORM_3921_EFILE_THRESHOLD = 10

const NOTE =
  'Form 3921 data for preparation, not a filed return and not tax advice. Transferor and employee names, addresses, and TINs are added by the preparer. Saturday and Sunday due dates roll to Monday; legal holidays are not modeled.'

export interface IsoExerciseRecord {
  /** Caller reference for the exercise (a ledger event id). */
  exerciseId: string
  /** Caller reference for the employee (a holder id, never a TIN). */
  employeeRef: string
  /** Form 3921 covers incentive stock options only; anything else is rejected. */
  optionType: string
  grantDate: string
  exerciseDate: string
  exercisePricePerShare: number
  fmvPerShareOnExerciseDate: number
  sharesTransferred: number
  /** False when the stock transferred is not the transferor corporation's own stock;
   * Box 6 must then be completed. Defaults to true. */
  transferorIsIssuer?: boolean
}

export const IsoExerciseRecordSchema = z.object({
  exerciseId: z.string(),
  employeeRef: z.string(),
  optionType: z.string(),
  grantDate: z.string(),
  exerciseDate: z.string(),
  exercisePricePerShare: z.number(),
  fmvPerShareOnExerciseDate: z.number(),
  sharesTransferred: z.number(),
  transferorIsIssuer: z.boolean().optional(),
})

export const Form3921OptionsSchema = z.object({
  taxYear: z.number().optional(),
  otherInformationReturnCount: z.number().optional(),
})

export interface Form3921Options {
  /** Limit the output to exercises in this calendar year. */
  taxYear?: number
  /** Other information returns the filer must file in the filing year for `taxYear`
   * (required with it); with the Forms 3921 it decides the e-file requirement. Unknown
   * leaves a year under the threshold as needs_review. */
  otherInformationReturnCount?: number
}

/** Registered entrypoint arguments (open-modules/registry.json). */
export const form3921ReturnsEntry = entrySpec('form3921Returns', [
  { name: 'exercises', schema: z.array(IsoExerciseRecordSchema) },
  { name: 'options', schema: Form3921OptionsSchema, optional: true },
])

export interface Form3921Row {
  exerciseId: string
  employeeRef: string
  taxYear: number
  box1DateOptionGranted: string
  box2DateOptionExercised: string
  box3ExercisePricePerShare: number
  box4FmvPerShareOnExerciseDate: number
  box5SharesTransferred: number
  /** True when Box 6 (the other corporation's name, address, and TIN) must be completed. */
  box6Required: boolean
}

export interface Form3921DueDates {
  taxYear: number
  /** Copy B to the employee. */
  furnishRecipientBy: string
  filePaperBy: string
  fileElectronicBy: string
  ruleId: string
  jurisdiction: 'US-FED'
  needsReview: true
  note: string
}

export interface Form3921Year {
  taxYear: number
  rows: Form3921Row[]
  returnCount: number
  dueDates: Form3921DueDates
  /** True at 10 or more information returns in the filing year; needs_review when the
   * Forms 3921 alone are under 10 and the other return count is unknown. */
  eFileRequired: boolean | 'needs_review'
}

export interface Form3921Returns {
  years: Form3921Year[]
  csv: string
  ruleIds: string[]
  jurisdiction: 'US-FED'
  needsReview: true
  note: string
}

function nextWeekday(iso: string): string {
  const d = parseIso(iso, 'date')
  const day = d.getUTCDay()
  const shift = day === 6 ? 2 : day === 0 ? 1 : 0
  d.setUTCDate(d.getUTCDate() + shift)
  return d.toISOString().slice(0, 10)
}

/** Due dates for Forms 3921 covering exercises in `taxYear` — rule
 * `us-fed.form-3921-due-dates`. Weekend dates roll to Monday; legal holidays are not modeled. */
export function form3921DueDates(taxYear: number): Form3921DueDates {
  if (!Number.isInteger(taxYear) || taxYear < 1900 || taxYear > 9998) {
    throw new RangeError('taxYear must be an integer calendar year')
  }
  const next = String(taxYear + 1).padStart(4, '0')
  return {
    taxYear,
    furnishRecipientBy: nextWeekday(`${next}-01-31`),
    filePaperBy: nextWeekday(`${next}-02-28`),
    fileElectronicBy: nextWeekday(`${next}-03-31`),
    ...FORM_3921_RULE_IDS.dueDates,
    needsReview: true,
    note: `Regular dates January 31, February 28, and March 31, ${next}, moved past a Saturday or Sunday. A legal holiday in the District of Columbia or where the return is filed also moves a date; confirm before relying on it.`,
  }
}

/** One Form 3921 row from one recorded ISO exercise — rule `us-fed.form-3921-boxes`. */
export function form3921Row(exercise: IsoExerciseRecord): Form3921Row {
  const ref = exercise.exerciseId
  if (exercise.optionType !== 'ISO') {
    throw new RangeError(`exercise ${ref}: Form 3921 reports incentive stock option exercises only (got ${exercise.optionType})`)
  }
  const granted = parseIso(exercise.grantDate, `exercise ${ref}: grantDate`)
  const exercised = parseIso(exercise.exerciseDate, `exercise ${ref}: exerciseDate`)
  if (exercised.getTime() < granted.getTime()) throw new RangeError(`exercise ${ref}: exerciseDate is before grantDate`)
  if (!Number.isFinite(exercise.exercisePricePerShare) || exercise.exercisePricePerShare < 0) {
    throw new RangeError(`exercise ${ref}: exercisePricePerShare must be a finite number >= 0`)
  }
  if (!Number.isFinite(exercise.fmvPerShareOnExerciseDate) || exercise.fmvPerShareOnExerciseDate <= 0) {
    throw new RangeError(`exercise ${ref}: fmvPerShareOnExerciseDate must be a finite number > 0`)
  }
  if (!Number.isFinite(exercise.sharesTransferred) || exercise.sharesTransferred <= 0) {
    throw new RangeError(`exercise ${ref}: sharesTransferred must be a finite number > 0`)
  }
  return {
    exerciseId: exercise.exerciseId,
    employeeRef: exercise.employeeRef,
    taxYear: exercised.getUTCFullYear(),
    box1DateOptionGranted: exercise.grantDate,
    box2DateOptionExercised: exercise.exerciseDate,
    box3ExercisePricePerShare: exercise.exercisePricePerShare,
    box4FmvPerShareOnExerciseDate: exercise.fmvPerShareOnExerciseDate,
    box5SharesTransferred: exercise.sharesTransferred,
    box6Required: exercise.transferorIsIssuer === false,
  }
}

export const FORM_3921_CSV_COLUMNS = [
  'exercise_id',
  'employee_ref',
  'tax_year',
  'box1_date_option_granted',
  'box2_date_option_exercised',
  'box3_exercise_price_per_share',
  'box4_fmv_per_share_on_exercise_date',
  'box5_shares_transferred',
  'box6_required',
] as const

function csvCell(value: string | number | boolean): string {
  const text = String(value)
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text
}

/** CSV with a header row of the box columns, one line per row, CRLF line endings. */
export function form3921Csv(rows: readonly Form3921Row[]): string {
  const lines = [FORM_3921_CSV_COLUMNS.join(',')]
  for (const r of rows) {
    lines.push(
      [
        r.exerciseId,
        r.employeeRef,
        r.taxYear,
        r.box1DateOptionGranted,
        r.box2DateOptionExercised,
        r.box3ExercisePricePerShare,
        r.box4FmvPerShareOnExerciseDate,
        r.box5SharesTransferred,
        r.box6Required,
      ]
        .map(csvCell)
        .join(','),
    )
  }
  return `${lines.join('\r\n')}\r\n`
}

/**
 * Form 3921 rows grouped by calendar year of exercise, each year with its due dates and
 * e-file requirement, plus one CSV of every row. Rows sort by exercise date, then
 * exerciseId. Rejects any non-ISO exercise.
 */
export function form3921Returns(exercises: readonly IsoExerciseRecord[], options?: Form3921Options): Form3921Returns {
  form3921ReturnsEntry.validate(exercises, options)
  const taxYear = options?.taxYear
  if (taxYear !== undefined) form3921DueDates(taxYear)
  const other = options?.otherInformationReturnCount
  if (other !== undefined && (!Number.isInteger(other) || other < 0)) {
    throw new RangeError('otherInformationReturnCount must be a non-negative integer')
  }
  if (other !== undefined && taxYear === undefined) {
    throw new RangeError('otherInformationReturnCount counts one filing year: pass taxYear with it')
  }
  const ids = new Set<string>()
  for (const e of exercises) {
    if (ids.has(e.exerciseId)) throw new RangeError(`duplicate exerciseId ${e.exerciseId}`)
    ids.add(e.exerciseId)
  }
  const rows = exercises
    .map(form3921Row)
    .filter((r) => taxYear === undefined || r.taxYear === taxYear)
    .sort(
      (a, b) =>
        a.box2DateOptionExercised.localeCompare(b.box2DateOptionExercised) || a.exerciseId.localeCompare(b.exerciseId),
    )
  const byYear = new Map<number, Form3921Row[]>()
  for (const r of rows) byYear.set(r.taxYear, [...(byYear.get(r.taxYear) ?? []), r])
  const years: Form3921Year[] = [...byYear.entries()].map(([taxYear, yearRows]) => {
    const count = yearRows.length
    const eFileRequired: boolean | 'needs_review' =
      count >= FORM_3921_EFILE_THRESHOLD
        ? true
        : other === undefined
          ? 'needs_review'
          : count + other >= FORM_3921_EFILE_THRESHOLD
    return { taxYear, rows: yearRows, returnCount: count, dueDates: form3921DueDates(taxYear), eFileRequired }
  })
  return {
    years,
    csv: form3921Csv(rows),
    ruleIds: [FORM_3921_RULE_IDS.boxes.ruleId, FORM_3921_RULE_IDS.dueDates.ruleId],
    jurisdiction: 'US-FED',
    needsReview: true,
    note: NOTE,
  }
}
