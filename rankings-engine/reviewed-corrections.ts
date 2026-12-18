// Reviewed corrections for products introduced in the same change.
//
// The refresh reconciliation retains an accepted baseline row, and the reviewed
// withdrawal planner restores one from main. Neither applies to a product with no
// accepted row on main yet, so a reviewer who finds an unsupported credit in a new
// product's first judgment had no recorded path to remove it. A ledger at
// rankings-engine/reviewed-corrections/<arena>.json records those decisions.
//
// A decision never sets a grade by hand. It takes one of two forms:
//
// - withdraw: the cited support does not establish the capability, so the credit is
//   removed. The published row is none, quality 0, with absent support.
// - exclude: named evidence items do not support this story. The engine's judge
//   re-judges the cell on the evidence pack without those items, and that model
//   judgment is published. Its cache lives under
//   rankings-engine/cache/reviewed-corrections/<arena>/ keyed on the reduced pack.
//
// Every decision is bound to the exact raw judge proposal it corrects (the cache file
// digest and its verdict fields), and that proposal must still be the current-input
// judgment. Raw judge caches are never modified. Neither form can raise the verdict
// rank or quality. Any evidence, story, rubric or cache change invalidates the decision.
//
// Eligibility (the product had no verdict rows on main) is checked against the merge
// base with main by check-reviewed-corrections.ts in pull-request CI and by the apply
// command. Verification of committed ledgers needs no Git history.
import fs from 'node:fs'
import path from 'node:path'
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { isDeepStrictEqual as equal } from 'node:util'
import { z } from 'zod'
import { EvidenceSchema, ProductSchema, StorySchema, VerdictSchema, type Evidence, type Story, type Verdict } from '../lib/schemas'
import { CELL_HASH_VERSION, PROMPT_VERSION, cellHash, validateVerdictRules } from './stages/judge'
import { retentionIdentityWith } from './refresh-reconciliation'

const identifier = /^[a-z0-9][a-z0-9_-]*$/
const ids = z.array(z.string().min(1)).min(1)

const Base = {
  cell: z.string().regex(/^[a-z0-9][a-z0-9_-]*:[a-z0-9][a-z0-9_-]*$/),
  // The raw judge proposal being corrected. It stays in the judge cache unchanged.
  proposal: z.object({
    cacheSha256: z.string().regex(/^[a-f0-9]{64}$/),
    verdict: z.enum(['full', 'partial']),
    quality: z.number().int().min(0).max(10),
    confidence: z.enum(['high', 'medium', 'low']),
    rationale: z.string().min(1),
    evidenceIds: z.array(z.string().min(1)),
  }).strict(),
  reason: z.string().min(20),
  reviewer: z.string().min(1),
  decidedOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  previousDecisionSha256: z.string().regex(/^[a-f0-9]{64}$/).optional(),
}

export const ReviewedDecisionSchema = z.discriminatedUnion('kind', [
  // reviewedEvidenceIds: every supporting citation of the proposal, each found insufficient.
  z.object({ kind: z.literal('withdraw'), ...Base, reviewedEvidenceIds: ids }).strict(),
  // excludedEvidenceIds: supporting citations removed from this cell's pack before re-judging.
  z.object({ kind: z.literal('exclude'), ...Base, excludedEvidenceIds: ids }).strict(),
])

export const ReviewedLedgerSchema = z.object({
  version: z.literal(1),
  arena: z.string().regex(identifier),
  decisions: z.array(ReviewedDecisionSchema).min(1),
}).strict()

export type ReviewedDecision = z.infer<typeof ReviewedDecisionSchema>
export type ReviewedLedger = z.infer<typeof ReviewedLedgerSchema>

const CacheSchema = z.object({ hash: z.string(), keyVersion: z.string(), verdict: VerdictSchema })
const rank: Record<string, number> = { none: 0, partial: 1, full: 2 }

export const ledgerPath = (arena: string) => `rankings-engine/reviewed-corrections/${arena}.json`
const judgeCachePath = (arena: string, productId: string, storyId: string) =>
  `rankings-engine/cache/judge/${arena}/${productId}/${storyId}.json`
export const correctionCachePath = (arena: string, productId: string, storyId: string) =>
  `rankings-engine/cache/reviewed-corrections/${arena}/${productId}/${storyId}.json`

export class ReviewedCorrectionError extends Error {}

/** Re-judges one cell on a reduced pack with the engine's judge. Injectable for tests. */
export type CellJudge = (input: { arena: string; productId: string; productName: string; story: Story; evidence: Evidence[] }) => Promise<Verdict>

function context(arena: string, root: string) {
  if (!identifier.test(arena)) throw new ReviewedCorrectionError(`Invalid arena id: ${arena}`)
  const file = (rel: string) => path.join(root, rel)
  const readJson = (rel: string) => JSON.parse(fs.readFileSync(file(rel), 'utf8'))
  const dir = `open-rankings/${arena}`
  const products = ProductSchema.array().parse(readJson(`${dir}/products.json`))
  const stories = StorySchema.array().parse(readJson(`${dir}/stories.json`))
  const rows = VerdictSchema.array().parse(readJson(`${dir}/verdicts.json`))
  const packs = new Map<string, Evidence[]>()
  const pack = (productId: string) => {
    if (!packs.has(productId)) packs.set(productId, EvidenceSchema.array().parse(readJson(`${dir}/evidence/${productId}.json`)))
    return packs.get(productId)!
  }
  return { file, readJson, dir, products, stories, rows, pack }
}

type Context = ReturnType<typeof context>
type Checked = { decision: ReviewedDecision; raw: Verdict; story: Story; productName: string; reduced: Evidence[] }

/** The published row of a withdrawal. */
export function withdrawnRow(decision: ReviewedDecision, raw: Verdict, story: Story): Verdict {
  return {
    productId: raw.productId, storyId: raw.storyId, verdict: 'none', quality: 0, confidence: raw.confidence,
    rationale: `Reviewed withdrawal (${decision.decidedOn}, ${decision.reviewer}): ${decision.reason}`,
    evidenceIds: [], support: { subject: story.title, relation: 'absent', coverage: 'none', citations: [] },
  }
}

function checkProposal(ctx: Context, arena: string, decision: ReviewedDecision): Checked {
  const fail = (message: string): never => { throw new ReviewedCorrectionError(`${arena}/${decision.cell}: ${message}`) }
  const [productId, storyId] = decision.cell.split(':')
  const product = ctx.products.find(item => item.id === productId)
  const story = ctx.stories.find(item => item.id === storyId)
  if (!product || !story) return fail('cell is not in the arena catalog')
  const cacheFile = ctx.file(judgeCachePath(arena, productId, storyId))
  if (!fs.existsSync(cacheFile)) fail('raw judge proposal is missing')
  const bytes = fs.readFileSync(cacheFile)
  if (createHash('sha256').update(bytes).digest('hex') !== decision.proposal.cacheSha256) fail('raw judge proposal changed since review')
  const cache = CacheSchema.safeParse(JSON.parse(bytes.toString('utf8')))
  if (!cache.success) return fail('raw judge proposal is malformed')
  const pack = ctx.pack(productId)
  const raw = cache.data.verdict
  if (cache.data.keyVersion !== CELL_HASH_VERSION || cache.data.hash !== cellHash(story, pack, PROMPT_VERSION)) {
    fail('raw judge proposal is not the current-input judgment')
  }
  if (raw.productId !== productId || raw.storyId !== storyId) fail('raw judge proposal names another cell')
  const { cacheSha256: _digest, ...recorded } = decision.proposal
  if (!equal(recorded, { verdict: raw.verdict, quality: raw.quality, confidence: raw.confidence, rationale: raw.rationale, evidenceIds: raw.evidenceIds })) {
    fail('recorded proposal does not match the raw judge proposal')
  }
  if (raw.verdict !== 'full' && raw.verdict !== 'partial') fail('only full or partial proposals can be corrected')
  const violation = validateVerdictRules(raw, pack, story)
  if (violation) fail(`raw proposal breaks the verdict rules: ${violation}`)
  const supporting = [...new Set((raw.support?.citations ?? []).map(citation => citation.evidenceId))].sort()
  if (!supporting.length) fail('the raw proposal has no structured support to review')
  const named = decision.kind === 'withdraw' ? decision.reviewedEvidenceIds : decision.excludedEvidenceIds
  if (new Set(named).size !== named.length || named.some(id => !supporting.includes(id))) {
    fail('named evidence must be supporting citations of the raw proposal')
  }
  if (decision.kind === 'withdraw' && !equal([...named].sort(), supporting)) {
    fail('a withdrawal reviews every supporting citation of the proposal')
  }
  const excluded = new Set(decision.kind === 'exclude' ? named : [])
  return { decision, raw, story, productName: product.name, reduced: pack.filter(item => !excluded.has(item.id)) }
}

function checkCorrected(ctx: Context, arena: string, checked: Checked, row: Verdict) {
  const fail = (message: string): never => { throw new ReviewedCorrectionError(`${arena}/${checked.decision.cell}: ${message}`) }
  if (row.productId !== checked.raw.productId || row.storyId !== checked.raw.storyId) fail('corrected row names another cell')
  if (!row.support) fail('current judgments require structured support')
  if (rank[row.verdict] === undefined || rank[row.verdict] > rank[checked.raw.verdict] || row.quality > checked.raw.quality) {
    fail('a correction may not raise the verdict or quality')
  }
  const violation = validateVerdictRules(row, checked.reduced, checked.story)
  if (violation) fail(`corrected row breaks the verdict rules: ${violation}`)
}

function cachedExclusion(ctx: Context, arena: string, checked: Checked): Verdict | null {
  const { productId, storyId } = checked.raw
  const file = ctx.file(correctionCachePath(arena, productId, storyId))
  if (!fs.existsSync(file)) return null
  const cache = CacheSchema.safeParse(ctx.readJson(correctionCachePath(arena, productId, storyId)))
  if (!cache.success || cache.data.keyVersion !== CELL_HASH_VERSION
      || cache.data.hash !== cellHash(checked.story, checked.reduced, PROMPT_VERSION)) return null
  return cache.data.verdict
}

function readLedger(ctx: Context, arena: string): ReviewedLedger | null {
  const rel = ledgerPath(arena)
  if (!fs.existsSync(ctx.file(rel))) return null
  const ledger = ReviewedLedgerSchema.parse(ctx.readJson(rel))
  if (ledger.arena !== arena) throw new ReviewedCorrectionError(`${rel} names arena ${ledger.arena}`)
  if (new Set(ledger.decisions.map(item => item.cell)).size !== ledger.decisions.length) {
    throw new ReviewedCorrectionError(`${rel} lists a cell more than once`)
  }
  return ledger
}

const cellKey = (row: Verdict) => `${row.productId}:${row.storyId}`

// A retention ledger binds the whole arena snapshot. Corrections may sit beside it only on
// disjoint cells, and only if the snapshot with corrected cells restored to their raw
// proposals is exactly the snapshot the ledger authenticated.
function checkRetention(arena: string, root: string, raws: Map<string, Verdict>) {
  const retention = retentionIdentityWith({
    arena, root, substitute: rows => rows.map(row => raws.get(cellKey(row)) ?? row),
  })
  if (!retention) return
  const overlap = retention.ledger.retained.filter(entry => raws.has(entry.cell))
  if (overlap.length) throw new ReviewedCorrectionError(`${arena}: ${overlap.map(entry => entry.cell).join(', ')} already has a retained reconciliation decision`)
  if (retention.identity !== retention.ledger.identity) {
    throw new ReviewedCorrectionError(`${arena}: the retention ledger does not authenticate the snapshot beneath the corrections`)
  }
}

/**
 * Checks a committed ledger against the current inputs and published verdicts without
 * writing or using Git. Returns the corrected cells, or an empty list without a ledger.
 */
export function verifyReviewedCorrections({ arena, root = process.cwd() }: { arena: string; root?: string }): string[] {
  const ctx = context(arena, root)
  const ledger = readLedger(ctx, arena)
  if (!ledger) return []
  const raws = new Map<string, Verdict>()
  for (const decision of ledger.decisions) {
    const checked = checkProposal(ctx, arena, decision)
    const row = decision.kind === 'withdraw' ? withdrawnRow(decision, checked.raw, checked.story) : cachedExclusion(ctx, arena, checked)
    if (!row) throw new ReviewedCorrectionError(`${arena}/${decision.cell}: the re-judged cell for the reduced pack is missing or stale; run apply-reviewed-corrections`)
    checkCorrected(ctx, arena, checked, row)
    const published = ctx.rows.find(item => cellKey(item) === decision.cell)
    if (!equal(published, row)) {
      throw new ReviewedCorrectionError(`${arena}/${decision.cell}: published verdict does not match the reviewed correction; run apply-reviewed-corrections`)
    }
    raws.set(decision.cell, checked.raw)
  }
  checkRetention(arena, root, raws)
  return ledger.decisions.map(item => item.cell)
}

// A missing tree entry means the file was absent. An unreadable tree or blob
// must stop validation, since it cannot establish a product's eligibility.
function atBase(root: string, base: string, file: string): unknown {
  if (!/^[0-9a-f]{40}$/.test(base)) throw new ReviewedCorrectionError('Expected a pinned merge base')
  const git = (...args: string[]) => execFileSync('git', args, {
    cwd: root, encoding: 'utf8', stdio: 'pipe', maxBuffer: 128 * 1024 * 1024,
  })
  const entry = git('ls-tree', base, '--', file)
  if (!entry) return undefined
  if (!entry.startsWith('100644 blob ')) throw new ReviewedCorrectionError(`Expected a regular file at ${base}:${file}`)
  return JSON.parse(git('show', `${base}:${file}`))
}

export function decisionDigest(decision: ReviewedDecision): string {
  return createHash('sha256').update(JSON.stringify(ReviewedDecisionSchema.parse(decision))).digest('hex')
}

function checkCeiling(cell: string, row: Verdict, prior?: Verdict) {
  if (prior && (rank[row.verdict] === undefined || rank[prior.verdict] === undefined
      || rank[row.verdict] > rank[prior.verdict] || row.quality > prior.quality)) {
    throw new ReviewedCorrectionError(`${cell}: a renewal cannot raise accepted credit`)
  }
}

function eligibility(ctx: Context, arena: string, base: string, root: string, ledger: ReviewedLedger | null) {
  const data = atBase(root, base, ledgerPath(arena))
  const before = data === undefined ? undefined : ReviewedLedgerSchema.parse(data)
  if (before && before.arena !== arena) throw new ReviewedCorrectionError('Mismatched base ledger')
  if (before?.decisions.some(d => !ledger?.decisions.some(item => item.cell === d.cell))) {
    throw new ReviewedCorrectionError(`${arena}: missing accepted decision`)
  }
  const checked: string[] = []
  const renewals = new Map<string, Verdict>()
  const rows = atBase(root, base, `${ctx.dir}/verdicts.json`)
  const onMain = rows === undefined ? [] : VerdictSchema.array().parse(rows)
  for (const decision of ledger?.decisions ?? []) {
    const accepted = before?.decisions.find(item => item.cell === decision.cell)
    if (accepted && equal(accepted, decision)) {
      const prior = onMain.find(row => cellKey(row) === decision.cell)
      const current = ctx.rows.find(row => cellKey(row) === decision.cell)
      if (!prior || !equal(current, prior)) throw new ReviewedCorrectionError(`${decision.cell}: accepted correction changed without review`)
      continue
    }
    const [productId, storyId] = decision.cell.split(':')
    if (accepted && decision.previousDecisionSha256) {
      if (decision.previousDecisionSha256 !== decisionDigest(accepted)) {
        throw new ReviewedCorrectionError(`${decision.cell}: does not match previous decision`)
      }
      const prior = onMain.find(row => cellKey(row) === decision.cell)
      if (!prior) throw new ReviewedCorrectionError(`${decision.cell}: missing prior verdict`)
      const cache = judgeCachePath(arena, productId, storyId)
      if (accepted.proposal.cacheSha256 === decision.proposal.cacheSha256
          || equal(CacheSchema.parse(atBase(root, base, cache)), CacheSchema.parse(ctx.readJson(cache)))) {
        throw new ReviewedCorrectionError(`${decision.cell}: renewal requires a changed proposal`)
      }
      renewals.set(decision.cell, prior)
    } else if (decision.previousDecisionSha256 || accepted || onMain.some(row => row.productId === productId)) {
      throw new ReviewedCorrectionError(`${arena}/${decision.cell}: the product already has accepted rows on main or the previous decision is missing`)
    }
    checked.push(decision.cell)
  }
  return { checked, renewals }
}

/** Check new products and renewed decisions against the independently selected merge base. */
export function checkEligibility({ arena, base, root = process.cwd() }: { arena: string; base: string; root?: string }): string[] {
  const ctx = context(arena, root)
  const { checked, renewals } = eligibility(ctx, arena, base, root, readLedger(ctx, arena))
  for (const [cell, prior] of renewals) {
    const row = ctx.rows.find(item => cellKey(item) === cell)
    if (!row) throw new ReviewedCorrectionError(`${cell}: missing renewed verdict`)
    checkCeiling(cell, row, prior)
  }
  return checked
}

/**
 * Writes each decision's corrected row into verdicts.json. Exclusions are re-judged with
 * `judgeCell` when their reduced-pack cache is missing or stale. A target row must
 * equal its raw proposal, its correction or the exact prior row for a renewal.
 */
export async function applyReviewedCorrections({ arena, base, judgeCell, root = process.cwd() }: {
  arena: string; base: string; judgeCell: CellJudge; root?: string;
}): Promise<string[]> {
  const ctx = context(arena, root)
  const ledger = readLedger(ctx, arena)
  if (!ledger) throw new ReviewedCorrectionError(`No reviewed corrections ledger at ${ledgerPath(arena)}`)
  const { renewals } = eligibility(ctx, arena, base, root, ledger)
  const plan: { checked: Checked; row: Verdict; cache?: { file: string; value: unknown } }[] = []
  for (const decision of ledger.decisions) {
    const checked = checkProposal(ctx, arena, decision)
    const published = ctx.rows.find(item => cellKey(item) === decision.cell)
    let row: Verdict
    let cache: { file: string; value: unknown } | undefined
    if (decision.kind === 'withdraw') {
      row = withdrawnRow(decision, checked.raw, checked.story)
    } else {
      const cached = cachedExclusion(ctx, arena, checked)
      if (cached) {
        row = cached
      } else {
        const judged = await judgeCell({ arena, productId: checked.raw.productId, productName: checked.productName, story: checked.story, evidence: checked.reduced })
        row = { ...judged, productId: checked.raw.productId, storyId: checked.raw.storyId }
        cache = {
          file: ctx.file(correctionCachePath(arena, row.productId, row.storyId)),
          value: { hash: cellHash(checked.story, checked.reduced, PROMPT_VERSION), keyVersion: CELL_HASH_VERSION, verdict: row },
        }
      }
    }
    checkCorrected(ctx, arena, checked, row)
    const prior = renewals.get(decision.cell)
    checkCeiling(decision.cell, row, prior)
    if (!equal(published, checked.raw) && !equal(published, row) && !(prior && equal(published, prior))) {
      throw new ReviewedCorrectionError(`${arena}/${decision.cell}: published verdict is neither the raw proposal nor its correction`)
    }
    plan.push({ checked, row, cache })
  }
  checkRetention(arena, root, new Map(plan.map(item => [cellKey(item.checked.raw), item.checked.raw])))
  // Every decision is checked before anything is written.
  const write = (file: string, value: unknown) => {
    fs.mkdirSync(path.dirname(file), { recursive: true })
    fs.writeFileSync(`${file}.tmp`, JSON.stringify(value, null, 2) + '\n', { flag: 'wx' })
    fs.renameSync(`${file}.tmp`, file)
  }
  for (const item of plan) if (item.cache) write(item.cache.file, item.cache.value)
  const replacements = new Map(plan.map(item => [cellKey(item.row), item.row]))
  write(ctx.file(`${ctx.dir}/verdicts.json`), ctx.rows.map(row => replacements.get(cellKey(row)) ?? row))
  return plan.map(item => cellKey(item.row))
}

/** Arenas with a committed reviewed corrections ledger. */
export function ledgerArenas(root = process.cwd(), base?: string): string[] {
  const rel = 'rankings-engine/reviewed-corrections'
  const dir = path.join(root, rel)
  const files = new Set(fs.existsSync(dir) ? fs.readdirSync(dir) : [])
  if (base !== undefined) {
    if (!/^[a-f0-9]{40}$/.test(base)) throw new ReviewedCorrectionError('Expected a pinned merge base')
    const paths = execFileSync('git', ['ls-tree', '-r', '--name-only', base, '--', rel], { cwd: root, encoding: 'utf8' })
    for (const file of paths.split('\n')) if (file) files.add(path.basename(file))
  }
  return [...files].filter(name => name.endsWith('.json')).map(name => name.replace(/\.json$/, '')).sort()
}
