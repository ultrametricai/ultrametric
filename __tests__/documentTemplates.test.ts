import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { loadDocumentRegistry } from '@/lib/documents'
import {
  loadTemplateBody,
  loadTemplateRegistry,
  TEMPLATE_FOOTER,
  validateDocumentTemplates,
  validateTemplateRegistry,
  type TemplateRegistry,
} from '@/lib/documentTemplates'
import { renderTemplate } from '@/lib/documentTemplate'

// The fillable templates: every body parses, every merge field is declared and used, the
// fictional example renders, licence and source are recorded, and citations resolve.

const EQUITY_SET = [
  'us-de-rsu-award',
  'us-de-board-consent',
  'us-de-stockholder-consent',
  'us-de-stock-certificate',
  'us-de-uncertificated-share-notice',
]

const UK_SET = [
  'uk-emi-option-agreement',
  'uk-unapproved-option-agreement',
  'uk-share-subscription-letter',
  'uk-board-allotment-resolution',
]

describe('document templates', () => {
  it('the committed templates pass every invariant', () => {
    expect(validateDocumentTemplates()).toEqual([])
  })

  it('covers the US/Delaware equity document set', () => {
    const ids = loadTemplateRegistry().templates.map((t) => t.id)
    for (const id of EQUITY_SET) expect(ids, id).toContain(id)
  })

  it('covers the UK (England and Wales) equity document set as original text', () => {
    const registry = loadTemplateRegistry()
    for (const id of UK_SET) {
      const t = registry.templates.find((x) => x.id === id)
      expect(t, id).toBeDefined()
      expect(t!.jurisdiction).toBe('UK')
      expect(t!.source.kind).toBe('original')
      expect(t!.license).toBe('cc-by-4.0')
      expect(loadTemplateBody(t!)).toContain('has not been reviewed by a lawyer qualified in England and Wales')
      expect(t!.authorities.every((a) => a.url.startsWith('https://www.legislation.gov.uk/') || a.url.startsWith('https://www.gov.uk/')), id).toBe(true)
      expect(t!.fields.some((f) => f.type === 'money'), `${id} prints pounds, not money`).toBe(false)
    }
  })

  it('states every ITEPA 2003 Sch 5 para 37 item in the EMI option agreement', () => {
    const t = loadTemplateRegistry().templates.find((x) => x.id === 'uk-emi-option-agreement')!
    const out = renderTemplate(loadTemplateBody(t), t.fields, { ...t.example, performanceConditions: 'annual revenue of £1,000,000' })
    expect(out).toContain('Date of grant: May 4, 2026')
    expect(out).toContain('granted under the provisions of Schedule 5')
    expect(out).toContain('Number of shares that may be acquired: 12,000')
    expect(out).toContain('Exercise price per Option Share: £0.50')
    expect(out).toContain('When the option may be exercised:')
    expect(out).toContain('Performance conditions: annual revenue of £1,000,000')
    expect(out).toContain('the day before the 15th anniversary of the date of grant')
    expect(out).toContain('on or before 6 July following the end of the tax year')
  })

  it('requires an allotment or grant in the UK board resolution', () => {
    const board = loadTemplateRegistry().templates.find((x) => x.id === 'uk-board-allotment-resolution')!
    const { allotments: _a, optionGrants: _o, ...noAction } = board.example
    expect(() => renderTemplate(loadTemplateBody(board), board.fields, noAction, board.requires_any)).toThrow(/one of .* is required/)
    const { allotments: _only, ...grantsOnly } = board.example
    const grants = renderTemplate(loadTemplateBody(board), board.fields, grantsOnly, board.requires_any)
    expect(grants).toContain('as an Enterprise Management Incentives option')
    expect(grants).toContain('vesting: 25% on the first anniversary')
    expect(grants).not.toContain('SH01')
    const out = renderTemplate(loadTemplateBody(board), board.fields, board.example, board.requires_any)
    expect(out).toContain('return of allotment on form SH01, with a statement of capital, within one month after the allotment (section 555)')
  })

  it('links free forms for the UK documents it does not publish', () => {
    const ids = loadTemplateRegistry().templates.map((t) => t.id)
    for (const id of ['uk-shareholder-written-resolution', 'uk-share-certificate']) expect(ids).not.toContain(id)
    const documents = loadDocumentRegistry().documents.map((d) => d.id)
    for (const id of ['seedlegals-allotment-resolutions-example', 'companies-house-resolution-template', 'uniwide-share-certificate']) expect(documents).toContain(id)
  })

  it('publishes no template where a standard form is in use, and catalogues that form', () => {
    for (const { id } of loadTemplateRegistry().templates) expect(id).not.toMatch(/safe|83b|incentive-plan|stock-option|stock-purchase/)
    const documents = loadDocumentRegistry().documents.map((d) => d.id)
    for (const id of [
      'yc-postmoney-safe-cap',
      'yc-postmoney-safe-discount',
      'yc-postmoney-safe-mfn',
      'irs-form-15620',
      'orrick-stock-plan-toolkit',
      'orrick-incorporation-toolkit',
      'cooley-incorporation-package-de',
    ]) {
      expect(documents, id).toContain(id)
    }
  })

  it('closes every template with the licence and disclaimer footer, licensed CC BY 4.0', () => {
    for (const t of loadTemplateRegistry().templates) {
      const body = loadTemplateBody(t)
      expect(body.startsWith('# '), t.id).toBe(true)
      expect(body.endsWith(`\n\n${TEMPLATE_FOOTER}\n`), t.id).toBe(true)
      expect(body, t.id).not.toContain('Template notice')
      const rendered = renderTemplate(body, t.fields, t.example, t.requires_any)
      expect(rendered.trimEnd().endsWith(TEMPLATE_FOOTER), t.id).toBe(true)
      expect(t.license, t.id).toBe('cc-by-4.0')
    }
    expect(TEMPLATE_FOOTER).toContain('© 2026 Ultrametric Inc.')
    expect(TEMPLATE_FOOTER).toContain('open-documents/templates/DISCLAIMER.md')
    const dir = path.join(process.cwd(), 'open-documents/templates')
    const disclaimer = fs.readFileSync(path.join(dir, 'DISCLAIMER.md'), 'utf8')
    for (const term of ['as is', 'legal, tax or accounting advice', 'attorney-client', 'at your own risk', 'not liable', 'not a party']) {
      expect(disclaimer.toLowerCase(), term).toContain(term)
    }
    expect(fs.readFileSync(path.join(dir, 'LICENSE'), 'utf8')).toContain('creativecommons.org/licenses/by/4.0/')
  })

  it('defines the RSU award terms a plan may leave undefined', () => {
    const t = loadTemplateRegistry().templates.find((x) => x.id === 'us-de-rsu-award')!
    const out = renderTemplate(loadTemplateBody(t), t.fields, { ...t.example, planName: 'Another Publisher 2026 Stock Plan' }, t.requires_any)
    expect(out).toContain('under the Another Publisher 2026 Stock Plan')
    for (const term of ['Continuous Service', 'Corporate Transaction']) expect(out).toContain(`If the Plan does not define "${term}"`)
  })

  it('keeps taxpayer identification numbers out of generated documents', () => {
    for (const t of loadTemplateRegistry().templates) {
      for (const f of t.fields) expect(f.name, t.id).not.toMatch(/^(ssn|tin)$|taxpayerId|socialSecurity|identificationNumber/i)
    }
  })

  it('requires an action in consents', () => {
    const registry = loadTemplateRegistry()
    for (const id of ['us-de-stockholder-consent', 'us-de-board-consent']) {
      const t = registry.templates.find((x) => x.id === id)!
      const actions = Object.fromEntries(Object.entries(t.example).filter(([key]) => !t.requires_any!.includes(key)))
      expect(() => renderTemplate(loadTemplateBody(t), t.fields, actions, t.requires_any)).toThrow(/one of .* is required/)
    }
  })

  it('rejects unclear licences for adapted text and non-text signer fields', () => {
    const good = loadTemplateRegistry()
    const known = { documentIds: new Set(loadDocumentRegistry().documents.map((d) => d.id)), ruleIds: new Set<string>() }
    const notice = good.templates.find((t) => t.id === 'us-de-uncertificated-share-notice')!
    const consent = good.templates.find((t) => t.id === 'us-de-stockholder-consent')!
    const errors = validateTemplateRegistry(
      {
        updated_on: good.updated_on,
        templates: [
          { ...notice, license: 'free-download', source: { kind: 'open-licensed', note: 'Adapted', url: 'https://example.com/form' } },
          { ...consent, signers: [{ role: 'Stockholder', name_field: 'shares' }] },
        ],
      },
      (t) => loadTemplateBody(t),
      known,
    )
    expect(errors).toEqual(
      expect.arrayContaining([
        'template us-de-uncertificated-share-notice: open-licensed text needs a licence in public-domain, cc0, cc-by-4.0, ogl',
        'template us-de-stockholder-consent: signer Stockholder name_field shares is not a text field',
      ]),
    )
  })

  it('rejects broken registries', () => {
    const good = loadTemplateRegistry()
    const known = { documentIds: new Set(loadDocumentRegistry().documents.map((d) => d.id)), ruleIds: new Set<string>() }
    const t = good.templates[0]
    const broken: TemplateRegistry = {
      updated_on: good.updated_on,
      templates: [{ ...t, license: 'proprietary-link-only', third_party_forms: ['no-such-doc'], law_rule_ids: ['no.rule'], signers: [] }],
    }
    const errors = validateTemplateRegistry(broken, () => 'no footer {{companyName}}', known)
    expect(errors).toEqual(
      expect.arrayContaining([
        `template ${t.id}: original text needs a licence in cc-by-4.0`,
        `template ${t.id}: third_party_forms cites unknown document no-such-doc`,
        `template ${t.id}: law_rule_ids cites unknown rule no.rule`,
        `template ${t.id}: needs at least one signer`,
        `template ${t.id}: body must close with the template footer verbatim`,
        `template ${t.id}: body must open with the document heading`,
      ]),
    )
  })
})
