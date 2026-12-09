import fs from 'node:fs'
import path from 'node:path'
import { DOCUMENT_LICENSES, DOCUMENT_USE_CASES, loadDocumentRegistry, type DocumentLicense, type DocumentUseCase } from './documents'
import {
  renderTemplate,
  validateTemplateBody,
  validateTemplateFields,
  validateTemplateValues,
  type TemplateField,
  type TemplateValues,
} from './documentTemplate'

// Loader + validator for the fillable templates (open-documents/templates/registry.json and
// the Markdown bodies beside it). Gate: __tests__/documentTemplates.test.ts.
//
// Licence rule: a template body is either text written for this repository ('original') or
// text whose publisher licence permits redistribution with modification ('open-licensed', with
// the licence and source recorded). Third-party forms whose terms do not permit that stay
// link-only records in open-documents/registry.json and are cited from `third_party_forms`.

/** What the API's signing flow calls the document (prepare_signing_request documentType). */
export const TEMPLATE_SIGNING_TYPES = ['safe', 'stock_purchase', 'option_grant', 'board_consent', 'other'] as const
export type TemplateSigningType = (typeof TEMPLATE_SIGNING_TYPES)[number]

export const TEMPLATE_SOURCE_KINDS = ['original', 'open-licensed'] as const

/** Licence classes that permit publishing modified text. Original text carries the
 * templates licence (open-documents/templates/LICENSE); an adapted source must carry one of the others. */
export const TEMPLATE_LICENSES = {
  original: ['cc-by-4.0'],
  'open-licensed': ['public-domain', 'cc0', 'cc-by-4.0', 'ogl'],
} as const satisfies Record<(typeof TEMPLATE_SOURCE_KINDS)[number], readonly DocumentLicense[]>

/** The notice every template body opens with, verbatim, on its own page before the document.
 * The full text is open-documents/templates/DISCLAIMER.md. */
export const TEMPLATE_NOTICE =
  'This notice is not part of the document that follows. Ultrametric provides this template as is, without warranty. Ultrametric is not a law firm and is not a party to the document. The template is not legal, tax or accounting advice. Use it at your own risk and have qualified counsel review it before anyone signs it. Full disclaimer: https://github.com/ultrametricai/ultrametric/blob/main/open-documents/templates/DISCLAIMER.md'

export interface TemplateAuthority {
  citation: string
  url: string
}

export interface DocumentTemplate {
  id: string
  name: string
  /** Body file, relative to open-documents/templates/. */
  file: string
  version: string
  jurisdiction: string
  use_case: DocumentUseCase
  signing_document_type: TemplateSigningType
  license: DocumentLicense
  source: {
    kind: (typeof TEMPLATE_SOURCE_KINDS)[number]
    /** What the text is modelled on, or the licensed source it adapts. */
    note: string
    /** open-licensed only: the licensed source text. */
    url?: string
  }
  /** Link-only third-party forms for the same need (open-documents/registry.json ids). */
  third_party_forms: string[]
  /** open-law rule ids this template implements. */
  law_rule_ids: string[]
  /** Primary-source authorities the text is modelled on. */
  authorities: TemplateAuthority[]
  /** Who signs: each role names the text field that holds the signer's name. */
  signers: Array<{ role: string; name_field: string }>
  fields: TemplateField[]
  /** Fields of which at least one must be present: a consent must take an action. */
  requires_any?: string[]
  /** Fictional example values; rendered by the gate. */
  example: TemplateValues
}

export interface TemplateRegistry {
  updated_on: string
  templates: DocumentTemplate[]
}

const ROOT = process.cwd()
const DIR = path.join(ROOT, 'open-documents/templates')
const ID_RE = /^[a-z0-9][a-z0-9-]*$/
const SEMVER_RE = /^\d+\.\d+\.\d+$/

export function loadTemplateRegistry(): TemplateRegistry {
  return JSON.parse(fs.readFileSync(path.join(DIR, 'registry.json'), 'utf8')) as TemplateRegistry
}

export function loadTemplateBody(t: DocumentTemplate): string {
  return fs.readFileSync(path.join(DIR, t.file), 'utf8')
}

/** Every rule id under open-law/<jurisdiction>/*.json. */
function lawRuleIds(): Set<string> {
  const ids = new Set<string>()
  const lawDir = path.join(ROOT, 'open-law')
  for (const entry of fs.readdirSync(lawDir, { withFileTypes: true })) {
    if (!entry.isDirectory() || entry.name === 'citations') continue
    for (const file of fs.readdirSync(path.join(lawDir, entry.name))) {
      if (!file.endsWith('.json')) continue
      const rule = JSON.parse(fs.readFileSync(path.join(lawDir, entry.name, file), 'utf8')) as { id?: unknown }
      if (typeof rule.id === 'string') ids.add(rule.id)
    }
  }
  return ids
}

export function validateTemplateRegistry(
  registry: TemplateRegistry,
  body: (t: DocumentTemplate) => string | null,
  known: { documentIds: Set<string>; ruleIds: Set<string> },
): string[] {
  const errors: string[] = []
  if (!/^\d{4}-\d{2}-\d{2}$/.test(registry.updated_on)) errors.push('registry.updated_on: invalid date')
  if (!Array.isArray(registry.templates) || registry.templates.length === 0) return [...errors, 'registry: no templates']
  const ids = new Set<string>()
  const files = new Set<string>()
  for (const t of registry.templates) {
    const where = `template ${t.id ?? '<missing id>'}`
    if (typeof t.id !== 'string' || !ID_RE.test(t.id)) errors.push(`${where}: invalid id`)
    else if (ids.has(t.id)) errors.push(`duplicate template id ${t.id}`)
    ids.add(t.id)
    if (known.documentIds.has(t.id)) errors.push(`${where}: id collides with a link-only document record`)
    for (const key of ['name', 'jurisdiction'] as const) {
      if (typeof t[key] !== 'string' || t[key].trim() === '') errors.push(`${where}: missing ${key}`)
    }
    if (typeof t.file !== 'string' || !/^[a-z0-9-]+\.md$/.test(t.file)) errors.push(`${where}: file must be a flat <slug>.md name`)
    else if (files.has(t.file)) errors.push(`${where}: file ${t.file} is shared`)
    files.add(t.file)
    if (typeof t.version !== 'string' || !SEMVER_RE.test(t.version)) errors.push(`${where}: version must be semver`)
    if (!DOCUMENT_USE_CASES.includes(t.use_case)) errors.push(`${where}: unknown use_case`)
    if (!TEMPLATE_SIGNING_TYPES.includes(t.signing_document_type)) errors.push(`${where}: unknown signing_document_type`)
    if (typeof t.license !== 'string' || !Object.hasOwn(DOCUMENT_LICENSES, t.license)) errors.push(`${where}: unknown license class`)
    if (!t.source || !TEMPLATE_SOURCE_KINDS.includes(t.source.kind)) errors.push(`${where}: unknown source kind`)
    else {
      const allowed: readonly string[] = TEMPLATE_LICENSES[t.source.kind]
      if (!allowed.includes(t.license)) errors.push(`${where}: ${t.source.kind} text needs a licence in ${allowed.join(', ')}`)
      if (typeof t.source.note !== 'string' || t.source.note.length < 30) errors.push(`${where}: source.note must state the basis`)
      if (t.source.kind === 'open-licensed' && !t.source.url?.startsWith('https://')) errors.push(`${where}: open-licensed source needs an HTTPS url`)
      if (t.source.kind === 'original' && t.source.url !== undefined) errors.push(`${where}: original text has no source url`)
    }
    for (const id of t.third_party_forms ?? []) {
      if (!known.documentIds.has(id)) errors.push(`${where}: third_party_forms cites unknown document ${id}`)
    }
    for (const id of t.law_rule_ids ?? []) {
      if (!known.ruleIds.has(id)) errors.push(`${where}: law_rule_ids cites unknown rule ${id}`)
    }
    if (!Array.isArray(t.authorities) || t.authorities.length === 0) errors.push(`${where}: needs at least one authority`)
    for (const a of t.authorities ?? []) {
      if (typeof a.citation !== 'string' || a.citation.trim() === '' || typeof a.url !== 'string' || !a.url.startsWith('https://'))
        errors.push(`${where}: authority needs a citation and an HTTPS url`)
    }
    const fieldErrors = validateTemplateFields(t.fields ?? [])
    errors.push(...fieldErrors.map((e) => `${where}: ${e}`))
    const fields = new Map((t.fields ?? []).map((f) => [f.name, f]))
    if (!Array.isArray(t.signers) || t.signers.length === 0) errors.push(`${where}: needs at least one signer`)
    for (const s of t.signers ?? []) {
      const f = fields.get(s.name_field)
      const listItem = [...fields.values()].find((x) => x.type === 'list' && x.item_fields?.some((i) => i.name === s.name_field && i.type === 'text'))
      if (typeof s.role !== 'string' || s.role.trim() === '') errors.push(`${where}: signer needs a role`)
      if (f?.type !== 'text' && !listItem) errors.push(`${where}: signer ${s.role} name_field ${s.name_field} is not a text field`)
    }
    const text = body(t)
    if (text === null) {
      errors.push(`${where}: body file ${t.file} missing`)
      continue
    }
    const firstPage = text.split('\n[[page-break]]\n')[0]
    if (!text.startsWith(`**Template notice.** ${TEMPLATE_NOTICE}\n`)) errors.push(`${where}: body must open with the template notice verbatim`)
    else if (firstPage === text || /^#/m.test(firstPage)) errors.push(`${where}: a page break must separate the template notice from the document`)
    errors.push(...validateTemplateBody(text, t.fields ?? []).map((e) => `${where}: ${e}`))
    for (const name of t.requires_any ?? []) if (!fields.has(name)) errors.push(`${where}: requires_any names unknown field ${name}`)
    errors.push(...validateTemplateValues(t.fields ?? [], t.example ?? {}, t.requires_any).map((e) => `${where}: example ${e}`))
    if (fieldErrors.length === 0) {
      try {
        renderTemplate(text, t.fields, t.example, t.requires_any)
      } catch (e) {
        errors.push(`${where}: example does not render: ${(e as Error).message}`)
      }
    }
  }
  return errors
}

/** The full gate: registry invariants against the committed bodies, documents, and law rules. */
export function validateDocumentTemplates(): string[] {
  const registry = loadTemplateRegistry()
  const documentIds = new Set(loadDocumentRegistry().documents.map((d) => d.id))
  const listed = new Set(['README.md', 'DISCLAIMER.md', ...registry.templates.map((t) => t.file)])
  const errors = validateTemplateRegistry(
    registry,
    (t) => (fs.existsSync(path.join(DIR, t.file)) ? loadTemplateBody(t) : null),
    { documentIds, ruleIds: lawRuleIds() },
  )
  for (const file of fs.readdirSync(DIR)) {
    if (file.endsWith('.md') && !listed.has(file)) errors.push(`open-documents/templates/${file} is not in registry.json`)
  }
  return errors
}
