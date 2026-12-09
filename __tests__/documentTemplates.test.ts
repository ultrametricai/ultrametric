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
import { renderTemplate } from '@/lib/documentTemplate'
import { waterfallAnalysis } from '@/lib/openstartup/waterfall'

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

const UK_SET = [
  'uk-emi-option-agreement',
  'uk-unapproved-option-agreement',
  'uk-share-subscription-letter',
  'uk-board-allotment-resolution',
  'uk-shareholder-written-resolution',
  'uk-share-certificate',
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
      expect(t!.license).toBe('apache-2.0')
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

  it('requires an allotment or grant in the board resolution and a resolution in the members\' resolution', () => {
    const registry = loadTemplateRegistry()
    for (const id of ['uk-board-allotment-resolution', 'uk-shareholder-written-resolution']) {
      const t = registry.templates.find((x) => x.id === id)!
      const actions = Object.fromEntries(Object.entries(t.example).filter(([key]) => !t.requires_any!.includes(key)))
      expect(() => renderTemplate(loadTemplateBody(t), t.fields, actions, t.requires_any)).toThrow(/one of .* is required/)
    }
    const board = registry.templates.find((x) => x.id === 'uk-board-allotment-resolution')!
    const out = renderTemplate(loadTemplateBody(board), board.fields, board.example, board.requires_any)
    expect(out).toContain('return of allotment on form SH01, with a statement of capital, within one month after the allotment (section 555)')
  })

  it('circulates the directors\' statement with a section 571 disapplication', () => {
    const t = loadTemplateRegistry().templates.find((x) => x.id === 'uk-shareholder-written-resolution')!
    const body = loadTemplateBody(t)
    const general = renderTemplate(body, t.fields, t.example, t.requires_any)
    expect(general).not.toContain('section 571(6)')
    const specific = renderTemplate(body, t.fields, { ...t.example, disapplication: 'specified allotment (section 571)' }, t.requires_any)
    expect(specific).toContain("Directors' statement under section 571(6)")
    expect(specific).toContain('as section 571(7) requires')
  })

  it('renders the share certificate for each Companies Act 2006 s 44 execution method', () => {
    const t = loadTemplateRegistry().templates.find((x) => x.id === 'uk-share-certificate')!
    const body = loadTemplateBody(t)
    for (const executionMethod of ['two authorised signatories', 'director and witness', 'common seal']) {
      const out = renderTemplate(body, t.fields, { ...t.example, executionMethod })
      expect(out.includes('Witness name: Riley Placeholder')).toBe(executionMethod === 'director and witness')
      expect(out.includes('common seal of the Company was affixed')).toBe(executionMethod === 'common seal')
    }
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
        expect(out.includes('"Liquidity Price"')).toBe(variant !== 'mfn')
        expect(out.includes('the greater of (i) a cash payment equal to the Purchase Amount')).toBe(variant !== 'mfn')
        expect(out.includes('"Liquidity Capitalization"')).toBe(variant === 'cap' || variant === 'cap-and-discount')
        expect(out.includes('excludes shares issuable on conversion of this SAFE')).toBe(valuationBasis === 'pre-money')
      }
    }
  })

  it('keeps taxpayer identification numbers out of generated elections', () => {
    for (const t of loadTemplateRegistry().templates) {
      for (const f of t.fields) expect(f.name, t.id).not.toMatch(/^(ssn|tin)$|taxpayerId|socialSecurity|identificationNumber/i)
    }
  })

  it('prints tax years ungrouped and requires an action in consents', () => {
    const registry = loadTemplateRegistry()
    for (const id of ['us-fed-83b-election', 'us-de-restricted-stock-purchase']) {
      const t = registry.templates.find((x) => x.id === id)!
      expect(renderTemplate(loadTemplateBody(t), t.fields, t.example, t.requires_any)).toContain('calendar year 2026')
    }
    for (const id of ['us-de-stockholder-consent', 'us-de-board-consent']) {
      const t = registry.templates.find((x) => x.id === id)!
      const actions = Object.fromEntries(Object.entries(t.example).filter(([key]) => !t.requires_any!.includes(key)))
      expect(() => renderTemplate(loadTemplateBody(t), t.fields, actions, t.requires_any)).toThrow(/one of .* is required/)
    }
  })

  it('states discount-only liquidity terms that reproduce waterfallAnalysis ($1M, 20% off, $11.25M sale)', () => {
    const safe = loadTemplateRegistry().templates.find((t) => t.id === 'us-de-safe')!
    const out = renderTemplate(loadTemplateBody(safe), safe.fields, {
      ...safe.example,
      variant: 'discount',
      purchaseAmount: '1000000',
      discountRate: '20',
    })
    expect(out).toContain(
      '"Liquidity Price" means the per-share consideration payable to holders of Common Stock in the Liquidity Event multiplied by the difference between 100% and the Discount Rate.',
    )
    // The template's terms: Conversion Amount = (Purchase Amount / Liquidity Price) x common price,
    // paid if greater than the Cash-Out Amount (the Purchase Amount).
    const purchase = 1_000_000
    const discount = 0.2
    const result = waterfallAnalysis(
      { common: [{ name: 'Founders', shares: 10_000_000 }], safes: [{ name: 'Discount', amount: purchase, discountPct: 20, form: 'custom', saleTreatment: { cashOutMultiple: 1, conversion: 'discount' } }] },
      11_250_000,
    )
    const price = result.commonValuePerShare
    const conversionAmount = (purchase / (price * (1 - discount))) * price
    expect(Math.max(purchase, conversionAmount)).toBe(result.rows.find((r) => r.kind === 'safe')?.total)
    expect(conversionAmount).toBe(1_250_000)
  })

  it('prices a capped SAFE in a sale from the cap alone, as waterfallAnalysis does', () => {
    const safe = loadTemplateRegistry().templates.find((t) => t.id === 'us-de-safe')!
    const out = renderTemplate(loadTemplateBody(safe), safe.fields, { ...safe.example, variant: 'cap-and-discount' })
    expect(out).toContain('"Liquidity Price" means the Valuation Cap divided by the Liquidity Capitalization (the Discount Rate does not apply to a Liquidity Event).')
    // $1M pre-money SAFE, $10M cap, 20% discount, 10M common, $11M sale: the cap-only terms pay $1M.
    // The template is not a YC form, so the waterfall takes its stated sale treatment.
    const capped = { name: 'Capped', amount: 1_000_000, preMoneyCap: 10_000_000, discountPct: 20, form: 'custom' as const }
    const result = waterfallAnalysis(
      { common: [{ name: 'Founders', shares: 10_000_000 }], safes: [{ ...capped, saleTreatment: { cashOutMultiple: 1, conversion: 'cap' } }] },
      11_000_000,
    )
    expect(result.rows.find((r) => r.kind === 'safe')?.total).toBe(1_000_000)
  })

  it('values the SAFE liquidity payout in dollars', () => {
    const safe = loadTemplateRegistry().templates.find((t) => t.id === 'us-de-safe')!
    const out = renderTemplate(loadTemplateBody(safe), safe.fields, safe.example)
    expect(out).toContain('measured at the per-share consideration payable to holders of Common Stock')
  })

  it('rejects unclear licences for adapted text and non-text signer fields', () => {
    const good = loadTemplateRegistry()
    const known = { documentIds: new Set(loadDocumentRegistry().documents.map((d) => d.id)), ruleIds: new Set<string>() }
    const election = good.templates.find((t) => t.id === 'us-fed-83b-election')!
    const consent = good.templates.find((t) => t.id === 'us-de-stockholder-consent')!
    const errors = validateTemplateRegistry(
      {
        updated_on: good.updated_on,
        templates: [
          { ...election, license: 'free-download' },
          { ...consent, signers: [{ role: 'Stockholder', name_field: 'shares' }] },
        ],
      },
      (t) => loadTemplateBody(t),
      known,
    )
    expect(errors).toEqual(
      expect.arrayContaining([
        'template us-fed-83b-election: open-licensed text needs a licence in public-domain, cc0, cc-by-4.0, ogl',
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
    const errors = validateTemplateRegistry(broken, () => 'no notice {{companyName}}', known)
    expect(errors).toEqual(
      expect.arrayContaining([
        `template ${t.id}: original text needs a licence in apache-2.0`,
        `template ${t.id}: third_party_forms cites unknown document no-such-doc`,
        `template ${t.id}: law_rule_ids cites unknown rule no.rule`,
        `template ${t.id}: needs at least one signer`,
        `template ${t.id}: body must carry the template notice verbatim`,
      ]),
    )
  })
})
