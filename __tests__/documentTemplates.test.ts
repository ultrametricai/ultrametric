import { describe, expect, it } from 'vitest'
import { loadDocumentRegistry } from '@/lib/documents'
import {
  loadTemplateBody,
  loadTemplateRegistry,
  TEMPLATE_NOTICE,
  validateDocumentTemplates,
  validateTemplateRegistry,
  type TemplateRegistry,
} from '@/lib/documentTemplates'
import { renderTemplate } from '@/lib/openstartup/documentTemplate'

// The fillable templates: every body parses, every merge field is declared and used, the
// fictional example renders, licence and source are recorded, and citations resolve.

const EQUITY_SET = [
  'us-de-stock-option-grant',
  'us-de-rsu-award',
  'us-de-restricted-stock-purchase',
  'us-fed-83b-election',
  'us-de-board-consent',
  'us-de-stockholder-consent',
  'us-de-safe',
  'us-de-stock-certificate',
  'us-de-uncertificated-share-notice',
  'us-de-equity-incentive-plan',
]

describe('document templates', () => {
  it('the committed templates pass every invariant', () => {
    expect(validateDocumentTemplates()).toEqual([])
  })

  it('covers the US/Delaware equity document set', () => {
    const ids = loadTemplateRegistry().templates.map((t) => t.id)
    for (const id of EQUITY_SET) expect(ids, id).toContain(id)
  })

  it('keeps YC SAFE text out: the SAFE is original and links the YC forms', () => {
    const safe = loadTemplateRegistry().templates.find((t) => t.id === 'us-de-safe')!
    expect(safe.source.kind).toBe('original')
    expect(safe.third_party_forms).toContain('yc-postmoney-safe-cap')
    expect(loadTemplateBody(safe)).not.toMatch(/Y Combinator/)
  })

  it('renders every SAFE variant on both valuation bases', () => {
    const safe = loadTemplateRegistry().templates.find((t) => t.id === 'us-de-safe')!
    const body = loadTemplateBody(safe)
    for (const valuationBasis of ['post-money', 'pre-money']) {
      for (const variant of ['cap', 'discount', 'cap-and-discount', 'mfn']) {
        const out = renderTemplate(body, safe.fields, { ...safe.example, valuationBasis, variant })
        expect(out).toContain(TEMPLATE_NOTICE)
        expect(out.includes('Most favored nation')).toBe(variant === 'mfn')
        expect(out.includes('"Liquidity Price"')).toBe(variant === 'cap' || variant === 'cap-and-discount')
        expect(out.includes('excludes shares issuable on conversion of this SAFE')).toBe(valuationBasis === 'pre-money')
      }
    }
  })

  it('keeps taxpayer identification numbers out of generated elections', () => {
    for (const t of loadTemplateRegistry().templates) {
      for (const f of t.fields) expect(f.name, t.id).not.toMatch(/^(ssn|tin)$|taxpayerId|socialSecurity|identificationNumber/i)
    }
  })

  it('rejects broken registries', () => {
    const good = loadTemplateRegistry()
    const known = { documentIds: new Set(loadDocumentRegistry().documents.map((d) => d.id)), ruleIds: new Set<string>() }
    const t = good.templates[0]
    const broken: TemplateRegistry = {
      updated_on: good.updated_on,
      templates: [{ ...t, license: 'proprietary-link-only', third_party_forms: ['no-such-doc'], law_rule_ids: ['no.rule'], signers: [] }],
    }
    const errors = validateTemplateRegistry(broken, () => 'no notice {{companyName}}', known)
    expect(errors).toEqual(
      expect.arrayContaining([
        `template ${t.id}: a link-only licence cannot carry template text`,
        `template ${t.id}: third_party_forms cites unknown document no-such-doc`,
        `template ${t.id}: law_rule_ids cites unknown rule no.rule`,
        `template ${t.id}: needs at least one signer`,
        `template ${t.id}: body must carry the template notice verbatim`,
      ]),
    )
  })
})
