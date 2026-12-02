// Merge-field engine for the open document templates (open-documents/templates/).
//
// Pure, dependency-free, clean under noUncheckedIndexedAccess and exactOptionalPropertyTypes, and
// runnable with Node's type stripping, so a consumer can pin this file by content hash and render the same
// bytes from the same template and values. The template body is a small Markdown subset
// (headings, paragraphs, "- " lists, **bold**, "[[page-break]]") with merge tags:
//
//   {{field}}                         insert a formatted value
//   {{#if field}} … {{else}} … {{/if}}   section when the value is present / true / non-empty
//   {{#if field == "X"}} / != "X"     section on an enum or text value
//   {{#each list as item}} … {{/each}}   repeat per list item; inside, {{item.field}}
//
// Every referenced field must be declared, every declared field must be referenced, required
// fields must be supplied, and undeclared values are rejected. Values are escaped so a value
// cannot introduce markup. Output is deterministic: no clock, locale, or random input.

export const TEMPLATE_FIELD_TYPES = [
  'text',
  'date',
  'integer',
  'decimal',
  'money',
  'percent',
  'year',
  'boolean',
  'enum',
  'list',
] as const
export type TemplateFieldType = (typeof TEMPLATE_FIELD_TYPES)[number]

export interface TemplateField {
  name: string
  type: TemplateFieldType
  required: boolean
  label: string
  /** enum only: the allowed values. */
  options?: string[]
  /** list only: the fields of each item (no nested lists). */
  item_fields?: TemplateField[]
  /** list only: the maximum number of items. */
  max_items?: number
}

export type TemplateScalar = string | number | boolean
export type TemplateItem = Record<string, TemplateScalar>
export type TemplateValue = TemplateScalar | TemplateItem[]
export type TemplateValues = Record<string, TemplateValue>

type Condition = { path: string; op: 'truthy' | '==' | '!='; value?: string }
type IfNode = { kind: 'if'; condition: Condition; then: Node[]; else: Node[] }
type EachNode = { kind: 'each'; list: string; alias: string; body: Node[] }
type Node = { kind: 'text'; text: string } | { kind: 'field'; path: string } | IfNode | EachNode

export class TemplateError extends Error {
  readonly errors: string[]
  constructor(errors: string[]) {
    super(errors.join('; '))
    this.name = 'TemplateError'
    this.errors = errors
  }
}

const NAME = '[a-z][A-Za-z0-9]*'
const PATH = `${NAME}(?:\\.${NAME})?`
const TAG_RE = /\{\{([^{}]*)\}\}/g
const FIELD_RE = new RegExp(`^(${PATH})$`)
const IF_RE = new RegExp(`^#if (${PATH})(?: (==|!=) "([^"]*)")?$`)
const EACH_RE = new RegExp(`^#each (${NAME}) as (${NAME})$`)
const NAME_RE = new RegExp(`^${NAME}$`)
const MAX_TEXT = 8000
const MAX_ITEMS = 100

/** Parse a template body into a tree. Throws TemplateError on malformed or unbalanced tags. */
export function parseTemplate(body: string): Node[] {
  const root: Node[] = []
  const stack: Array<{ tag: 'if' | 'each'; node: Node; target: Node[] }> = []
  let target = root
  let last = 0
  for (const match of body.matchAll(TAG_RE)) {
    if (match.index > last) target.push({ kind: 'text', text: body.slice(last, match.index) })
    last = match.index + match[0].length
    const tag = (match[1] ?? '').trim()
    let m: RegExpExecArray | null
    if (tag === 'else') {
      const top = stack.at(-1)
      if (top?.tag !== 'if' || top.node.kind !== 'if' || target !== top.node.then) throw new TemplateError([`{{else}} outside an {{#if}} at offset ${match.index}`])
      target = top.node.else
    } else if ((m = FIELD_RE.exec(tag))) {
      target.push({ kind: 'field', path: m[1]! })
    } else if ((m = IF_RE.exec(tag))) {
      const node: IfNode = {
        kind: 'if',
        condition: m[2] ? { path: m[1]!, op: m[2] as '==' | '!=', value: m[3] ?? '' } : { path: m[1]!, op: 'truthy' },
        then: [],
        else: [],
      }
      target.push(node)
      stack.push({ tag: 'if', node, target })
      target = node.then
    } else if (tag === '/if' || tag === '/each') {
      const top = stack.pop()
      if (!top || `/${top.tag}` !== tag) throw new TemplateError([`unbalanced {{${tag}}} at offset ${match.index}`])
      target = top.target
    } else if ((m = EACH_RE.exec(tag))) {
      if (stack.some((s) => s.tag === 'each')) throw new TemplateError([`nested {{#each}} at offset ${match.index}`])
      const node: EachNode = { kind: 'each', list: m[1]!, alias: m[2]!, body: [] }
      target.push(node)
      stack.push({ tag: 'each', node, target })
      target = node.body
    } else {
      throw new TemplateError([`unknown tag {{${tag}}} at offset ${match.index}`])
    }
  }
  if (stack.length > 0) throw new TemplateError([`unclosed {{#${stack.at(-1)!.tag}}}`])
  if (last < body.length) target.push({ kind: 'text', text: body.slice(last) })
  return root
}

/** Check a field list: names, types, enum options, list item fields. */
export function validateTemplateFields(fields: TemplateField[]): string[] {
  const errors: string[] = []
  const check = (list: TemplateField[], where: string, nested: boolean) => {
    const seen = new Set<string>()
    for (const f of list) {
      const at = `${where}${f.name}`
      if (typeof f.name !== 'string' || !NAME_RE.test(f.name) || f.name === 'else') errors.push(`${at}: invalid field name`)
      else if (seen.has(f.name)) errors.push(`${at}: duplicate field`)
      seen.add(f.name)
      if (!TEMPLATE_FIELD_TYPES.includes(f.type)) errors.push(`${at}: unknown type ${JSON.stringify(f.type)}`)
      if (typeof f.required !== 'boolean') errors.push(`${at}: required must be boolean`)
      if (typeof f.label !== 'string' || f.label.trim() === '') errors.push(`${at}: missing label`)
      if (f.type === 'enum' && (!Array.isArray(f.options) || f.options.length < 2 || new Set(f.options).size !== f.options.length))
        errors.push(`${at}: enum needs at least two distinct options`)
      if (f.type !== 'enum' && f.options !== undefined) errors.push(`${at}: options only apply to enum`)
      if (f.type === 'list') {
        if (nested) errors.push(`${at}: lists cannot nest`)
        else if (!Array.isArray(f.item_fields) || f.item_fields.length === 0) errors.push(`${at}: list needs item_fields`)
        else check(f.item_fields, `${at}.`, true)
        if (f.max_items !== undefined && (!Number.isInteger(f.max_items) || f.max_items < 1 || f.max_items > MAX_ITEMS))
          errors.push(`${at}: max_items must be 1..${MAX_ITEMS}`)
      } else if (f.item_fields !== undefined || f.max_items !== undefined) {
        errors.push(`${at}: item_fields and max_items only apply to list`)
      }
    }
  }
  check(fields, '', false)
  return errors
}

/** Cross-check a parsed body against its fields: every tag resolves, every field is used. */
export function validateTemplateBody(body: string, fields: TemplateField[]): string[] {
  let nodes: Node[]
  try {
    nodes = parseTemplate(body)
  } catch (e) {
    return e instanceof TemplateError ? e.errors : [String(e)]
  }
  const errors: string[] = []
  const top = new Map(fields.map((f) => [f.name, f]))
  const used = new Set<string>()
  const resolve = (path: string, scope?: { alias: string; list: TemplateField }): TemplateField | undefined => {
    const [head = '', tail] = path.split('.')
    if (scope && head === scope.alias) {
      if (!tail) return undefined
      used.add(`${scope.list.name}.${tail}`)
      return scope.list.item_fields?.find((f) => f.name === tail)
    }
    if (tail) return undefined
    used.add(head)
    return top.get(head)
  }
  const walk = (list: Node[], scope?: { alias: string; list: TemplateField }) => {
    for (const n of list) {
      if (n.kind === 'field') {
        const f = resolve(n.path, scope)
        if (!f) errors.push(`unknown field {{${n.path}}}`)
        else if (f.type === 'list') errors.push(`list ${n.path} must be used with {{#each}}`)
      } else if (n.kind === 'if') {
        const f = resolve(n.condition.path, scope)
        if (!f) errors.push(`unknown field in {{#if ${n.condition.path}}}`)
        else if (n.condition.op !== 'truthy') {
          if (f.type === 'enum' && !f.options?.includes(n.condition.value!))
            errors.push(`{{#if ${n.condition.path}}} compares with ${JSON.stringify(n.condition.value)}, not an option`)
          if (f.type !== 'enum' && f.type !== 'text') errors.push(`{{#if ${n.condition.path}}} compares a ${f.type}`)
        }
        walk(n.then, scope)
        walk(n.else, scope)
      } else if (n.kind === 'each') {
        const f = top.get(n.list)
        used.add(n.list)
        if (!f || f.type !== 'list') errors.push(`{{#each ${n.list}}} needs a list field`)
        else if (top.has(n.alias)) errors.push(`{{#each}} alias ${n.alias} shadows a field`)
        else walk(n.body, { alias: n.alias, list: f })
      }
    }
  }
  walk(nodes)
  for (const f of fields) {
    if (!used.has(f.name)) errors.push(`field ${f.name} is declared but not used`)
    for (const item of f.item_fields ?? []) {
      if (!used.has(`${f.name}.${item.name}`)) errors.push(`field ${f.name}.${item.name} is declared but not used`)
    }
  }
  return errors
}

const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/
const INT_RE = /^(0|[1-9]\d{0,14})$/
const DEC_RE = /^-?(0|[1-9]\d{0,19})(\.\d{1,18})?$/
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']

function checkScalar(f: TemplateField, v: unknown, at: string): string | null {
  switch (f.type) {
    case 'text':
      if (typeof v !== 'string' || v.trim() === '' || v.length > MAX_TEXT) return `${at}: text of 1..${MAX_TEXT} characters`
      if (/[\u0000-\u001f\u007f]/.test(v)) return `${at}: text must be one line without control characters`
      return null
    case 'date': {
      const m = typeof v === 'string' ? DATE_RE.exec(v) : null
      const d = m ? new Date(`${v}T00:00:00Z`) : null
      if (!m || !d || Number.isNaN(d.getTime()) || d.getUTCDate() !== Number(m[3])) return `${at}: ISO date YYYY-MM-DD`
      return null
    }
    case 'integer':
      return typeof v === 'string' && INT_RE.test(v) ? null : `${at}: non-negative integer string`
    case 'year':
      return typeof v === 'string' && /^\d{4}$/.test(v) ? null : `${at}: four-digit year`
    case 'decimal':
    case 'money':
    case 'percent':
      return typeof v === 'string' && DEC_RE.test(v) ? null : `${at}: decimal string`
    case 'boolean':
      return typeof v === 'boolean' ? null : `${at}: boolean`
    case 'enum':
      return typeof v === 'string' && f.options!.includes(v) ? null : `${at}: one of ${f.options!.join(', ')}`
    default:
      return `${at}: unsupported type`
  }
}

function present(value: TemplateValue | undefined): boolean {
  return Array.isArray(value) ? value.length > 0 : value !== undefined && value !== false
}

/** Validate supplied values against the fields. `requiresAny` names fields of which at least one
 * must be present, true, or a non-empty list (a consent with no action is invalid). Empty array =
 * valid. */
export function validateTemplateValues(fields: TemplateField[], values: TemplateValues, requiresAny: string[] = []): string[] {
  const errors: string[] = []
  if (values === null || typeof values !== 'object' || Array.isArray(values)) return ['values must be an object']
  if (requiresAny.length > 0 && !requiresAny.some((name) => present(Object.hasOwn(values, name) ? values[name] : undefined)))
    errors.push(`one of ${requiresAny.join(', ')} is required`)
  const byName = new Map(fields.map((f) => [f.name, f]))
  for (const key of Object.keys(values)) if (!byName.has(key)) errors.push(`${key}: not a template field`)
  for (const f of fields) {
    const v = Object.hasOwn(values, f.name) ? values[f.name] : undefined
    if (v === undefined) {
      if (f.required) errors.push(`${f.name}: required`)
      continue
    }
    if (f.type !== 'list') {
      const e = checkScalar(f, v, f.name)
      if (e) errors.push(e)
      continue
    }
    const max = f.max_items ?? MAX_ITEMS
    if (!Array.isArray(v) || v.length > max || (f.required && v.length === 0)) {
      errors.push(`${f.name}: list of ${f.required ? 1 : 0}..${max} items`)
      continue
    }
    const items = new Map((f.item_fields ?? []).map((i) => [i.name, i]))
    v.forEach((item, index) => {
      const at = `${f.name}[${index}]`
      if (item === null || typeof item !== 'object' || Array.isArray(item)) {
        errors.push(`${at}: item must be an object`)
        return
      }
      for (const key of Object.keys(item)) if (!items.has(key)) errors.push(`${at}.${key}: not an item field`)
      for (const i of items.values()) {
        const iv = Object.hasOwn(item, i.name) ? item[i.name] : undefined
        if (iv === undefined) {
          if (i.required) errors.push(`${at}.${i.name}: required`)
        } else {
          const e = checkScalar(i, iv, `${at}.${i.name}`)
          if (e) errors.push(e)
        }
      }
    })
  }
  return errors
}

function group(digits: string): string {
  return digits.replace(/\B(?=(\d{3})+(?!\d))/g, ',')
}

function formatDecimal(value: string, minFraction: number): string {
  const negative = value.startsWith('-')
  const [whole = '', fraction = ''] = (negative ? value.slice(1) : value).split('.')
  const padded = fraction.length >= minFraction ? fraction : fraction.padEnd(minFraction, '0')
  return `${negative ? '-' : ''}${group(whole)}${padded ? `.${padded}` : ''}`
}

/** Escape a value so it renders as literal text in the Markdown subset and in general Markdown:
 * inline markup, HTML angle brackets and character references, table pipes, and heading or list
 * markers at the start of the value, after any leading spaces. */
export function escapeTemplateText(text: string): string {
  return text
    .replace(/[\\`*_[\]<>|&]/g, (c) => `\\${c}`)
    .replace(/^(\s*)([#+-])/, '$1\\$2')
    .replace(/^(\s*\d+)\./, '$1\\.')
}

/** Format one validated scalar the way the templates print it. */
export function formatTemplateValue(type: TemplateFieldType, value: TemplateScalar): string {
  switch (type) {
    case 'date': {
      const [y, m, d] = String(value).split('-')
      return `${MONTHS[Number(m) - 1]} ${Number(d)}, ${y}`
    }
    case 'integer':
      return group(String(value))
    case 'decimal':
      return formatDecimal(String(value), 0)
    case 'money': {
      const s = String(value)
      return s.startsWith('-') ? `-$${formatDecimal(s.slice(1), 2)}` : `$${formatDecimal(s, 2)}`
    }
    case 'percent':
      return `${formatDecimal(String(value), 0)}%`
    case 'boolean':
      return value ? 'Yes' : 'No'
    default:
      return escapeTemplateText(String(value))
  }
}

/** Render a template body with validated values. Throws TemplateError listing every problem. */
export function renderTemplate(body: string, fields: TemplateField[], values: TemplateValues, requiresAny: string[] = []): string {
  const errors = [
    ...validateTemplateFields(fields),
    ...validateTemplateBody(body, fields),
    ...validateTemplateValues(fields, values, requiresAny),
  ]
  if (errors.length > 0) throw new TemplateError(errors)
  const top = new Map(fields.map((f) => [f.name, f]))
  type Scope = { alias: string; list: TemplateField; item: TemplateItem }
  const lookup = (path: string, scope?: Scope): { field: TemplateField; value: TemplateValue | undefined } => {
    const [head = '', tail = ''] = path.split('.')
    if (scope && head === scope.alias) {
      const field = scope.list.item_fields!.find((f) => f.name === tail)!
      return { field, value: Object.hasOwn(scope.item, tail) ? scope.item[tail] : undefined }
    }
    return { field: top.get(head)!, value: Object.hasOwn(values, head) ? values[head] : undefined }
  }
  const test = (c: Condition, scope?: Scope): boolean => {
    const { value } = lookup(c.path, scope)
    if (c.op === 'truthy') return present(value)
    return c.op === '==' ? value === c.value : value !== c.value
  }
  const emit = (list: Node[], scope?: Scope): string =>
    list
      .map((n) => {
        if (n.kind === 'text') return n.text
        if (n.kind === 'field') {
          const { field, value } = lookup(n.path, scope)
          if (value === undefined) throw new TemplateError([`{{${n.path}}} has no value; wrap optional fields in {{#if}}`])
          return formatTemplateValue(field.type, value as TemplateScalar)
        }
        if (n.kind === 'if') return emit(test(n.condition, scope) ? n.then : n.else, scope)
        const listField = top.get(n.list)!
        const items = (values[n.list] as TemplateItem[] | undefined) ?? []
        return items.map((item) => emit(n.body, { alias: n.alias, list: listField, item })).join('')
      })
      .join('')
  return emit(parseTemplate(body))
    .replace(/[ \t]+$/gm, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
    .concat('\n')
}
