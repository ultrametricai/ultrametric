import fs from 'node:fs'
import { stripTypeScriptTypes } from 'node:module'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  escapeTemplateText,
  formatTemplateValue,
  parseTemplate,
  renderTemplate,
  TemplateError,
  validateTemplateBody,
  validateTemplateFields,
  validateTemplateValues,
  type TemplateField,
} from '../documentTemplate'

const fields: TemplateField[] = [
  { name: 'companyName', type: 'text', required: true, label: 'Company' },
  { name: 'grantDate', type: 'date', required: true, label: 'Grant date' },
  { name: 'shares', type: 'integer', required: true, label: 'Shares' },
  { name: 'price', type: 'money', required: true, label: 'Price' },
  { name: 'optionType', type: 'enum', required: true, label: 'Type', options: ['ISO', 'NSO'] },
  { name: 'earlyExercise', type: 'boolean', required: false, label: 'Early exercise' },
  {
    name: 'grants',
    type: 'list',
    required: false,
    label: 'Grants',
    max_items: 3,
    item_fields: [
      { name: 'holder', type: 'text', required: true, label: 'Holder' },
      { name: 'pct', type: 'percent', required: false, label: 'Percent' },
    ],
  },
]
const body = [
  '# Grant to {{companyName}}',
  '',
  'On {{grantDate}}, {{shares}} shares at {{price}}.',
  '{{#if optionType == "ISO"}}Incentive stock option.{{else}}Nonstatutory option.{{/if}}',
  '{{#if earlyExercise}}Early exercise permitted.{{/if}}',
  '{{#each grants as g}}- {{g.holder}}{{#if g.pct}} ({{g.pct}}){{/if}}',
  '{{/each}}',
].join('\n')

describe('document template engine', () => {
  it('renders formatted values, conditionals, and lists deterministically', () => {
    const out = renderTemplate(body, fields, {
      companyName: 'Example Robotics, Inc.',
      grantDate: '2026-03-01',
      shares: '1250000',
      price: '0.0125',
      optionType: 'ISO',
      earlyExercise: true,
      grants: [{ holder: 'Avery Example', pct: '2.5' }, { holder: 'Sam Sample' }],
    })
    expect(out).toBe(
      [
        '# Grant to Example Robotics, Inc.',
        '',
        'On March 1, 2026, 1,250,000 shares at $0.0125.',
        'Incentive stock option.',
        'Early exercise permitted.',
        '- Avery Example (2.5%)',
        '- Sam Sample',
        '',
      ].join('\n'),
    )
  })

  it('takes the else branch and omits absent optional sections', () => {
    const out = renderTemplate(body, fields, {
      companyName: 'Example Robotics, Inc.',
      grantDate: '2026-12-31',
      shares: '0',
      price: '1',
      optionType: 'NSO',
    })
    expect(out).toContain('Nonstatutory option.')
    expect(out).toContain('$1.00')
    expect(out).not.toContain('Early exercise')
  })

  it('escapes values so they cannot add markup', () => {
    expect(escapeTemplateText('# *bold* [link]')).toBe('\\# \\*bold\\* \\[link\\]')
    expect(formatTemplateValue('text', '- item')).toBe('\\- item')
    expect(formatTemplateValue('text', '1. item')).toBe('1\\. item')
    expect(formatTemplateValue('text', '  # Example')).toBe('  \\# Example')
    expect(formatTemplateValue('text', ' 2. item')).toBe(' 2\\. item')
    expect(formatTemplateValue('text', 'A &copy; B')).toBe('A \\&copy; B')
    expect(formatTemplateValue('text', '> `code` <b>|')).toBe('\\> \\`code\\` \\<b\\>\\|')
  })

  it('formats each scalar type', () => {
    expect(formatTemplateValue('date', '2026-01-09')).toBe('January 9, 2026')
    expect(formatTemplateValue('integer', '1000')).toBe('1,000')
    expect(formatTemplateValue('decimal', '1234567.891')).toBe('1,234,567.891')
    expect(formatTemplateValue('money', '-2500.5')).toBe('-$2,500.50')
    expect(formatTemplateValue('percent', '20')).toBe('20%')
    expect(formatTemplateValue('boolean', false)).toBe('No')
    expect(formatTemplateValue('year', '2026')).toBe('2026')
  })

  it('rejects malformed templates', () => {
    expect(() => parseTemplate('{{#if a}}x')).toThrow(TemplateError)
    expect(() => parseTemplate('{{/if}}')).toThrow(TemplateError)
    expect(() => parseTemplate('{{#each a as b}}{{#each c as d}}{{/each}}{{/each}}')).toThrow(/nested/)
    expect(() => parseTemplate('{{ unknown tag }}')).toThrow(/unknown tag/)
    expect(() => parseTemplate('{{else}}')).toThrow(/outside/)
  })

  it('cross-checks tags against fields in both directions', () => {
    expect(validateTemplateBody('{{companyName}} {{missing}}', fields)).toEqual(
      expect.arrayContaining(['unknown field {{missing}}', 'field shares is declared but not used']),
    )
    expect(validateTemplateBody('{{#if optionType == "RSU"}}x{{/if}}', fields)).toContain(
      '{{#if optionType}} compares with "RSU", not an option',
    )
    expect(validateTemplateBody('{{grants}}', fields)).toContain('list grants must be used with {{#each}}')
  })

  it('validates field declarations', () => {
    expect(validateTemplateFields([{ name: 'Bad', type: 'text', required: true, label: 'x' }])).toEqual(['Bad: invalid field name'])
    expect(validateTemplateFields([{ name: 'a', type: 'enum', required: true, label: 'x', options: ['one'] }])).toEqual([
      'a: enum needs at least two distinct options',
    ])
  })

  it('validates values: required, types, unknown keys, list bounds', () => {
    const errors = validateTemplateValues(fields, {
      grantDate: '2026-02-30',
      shares: '1.5',
      price: 'ten',
      optionType: 'RSU',
      extra: 'x',
      grants: [{ holder: '' }, { holder: 'a' }, { holder: 'b' }, { holder: 'c' }],
    })
    expect(errors).toEqual(
      expect.arrayContaining([
        'extra: not a template field',
        'companyName: required',
        'grantDate: ISO date YYYY-MM-DD',
        'shares: non-negative integer string',
        'price: decimal string',
        'optionType: one of ISO, NSO',
        'grants: list of 0..3 items',
      ]),
    )
    expect(validateTemplateValues(fields, { companyName: 'a\nb' } as never)).toContain(
      'companyName: text must be one line without control characters',
    )
  })

  it('runs under Node type stripping, as the API loads it', () => {
    const source = fs.readFileSync(path.join(process.cwd(), 'lib/documentTemplate.ts'), 'utf8')
    expect(() => stripTypeScriptTypes(source, { mode: 'strip' })).not.toThrow()
  })

  it('throws every problem at render time', () => {
    expect(() => renderTemplate(body, fields, {})).toThrow(/companyName: required/)
  })
})
