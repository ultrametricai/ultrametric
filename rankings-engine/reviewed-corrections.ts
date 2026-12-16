// Reviewed corrections for products introduced in the same change.
//
// The refresh reconciliation retains an accepted baseline row, and the reviewed
// withdrawal planner restores one from main. Neither applies to a product with no
// accepted row on main yet, so a reviewer who finds an unsupported credit in a new
// product's first judgment had no recorded path to remove it. This module is that
// path. A ledger at rankings-engine/reviewed-corrections/<arena>.json lists reviewer
// decisions; each one lowers a single cell of a product that had no verdict rows in
// the arena at the recorded main commit.
//
// Every decision is bound to the exact raw judge proposal it corrects (the cache file
// digest and its verdict fields), and that proposal must still be the current-input
// judgment. The raw cache is never modified. A correction can only lower credit: the
// verdict rank and quality may not rise, kept evidence must already support the
// proposal, and the published row must pass the judge's verdict rules. Any evidence,
// story, rubric or cache change invalidates the decision and fails verification, so a
// re-judge needs a new review.
import fs from 'node:fs'
import path from 'node:path'
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { isDeepStrictEqual as equal } from 'node:util'
import { z } from 'zod'
import { EvidenceSchema, ProductSchema, StorySchema, VerdictSchema, type Evidence, type Story, type Verdict } from '../lib/schemas'
import { CELL_HASH_VERSION, PROMPT_VERSION, cellHash, validateVerdictRules } from './stages/judge'

const identifier = /^[a-z0-9][a-z0-9_-]*$/
const Grade = z.enum(['full', 'partial', 'none'])
const Confidence = z.enum(['high', 'medium', 'low'])

export const ReviewedDecisionSchema = z.object({
  cell: z.string().regex(/^[a-z0-9][a-z0-9_-]*:[a-z0-9][a-z0-9_-]*$/),
  // The raw judge proposal being corrected. It stays in the judge cache unchanged.
  proposal: z.object({
    cacheSha256: z.string().regex(/^[a-f0-9]{64}$/),
    verdict: z.enum(['full', 'partial']),
    quality: z.number().int().min(0).max(10),
    confidence: Confidence,
    rationale: z.string().min(1),
    evidenceIds: z.array(z.string().min(1)),
  }).strict(),
  corrected: z.object({ verdict: Grade, quality: z.number().int().min(0).max(10), confidence: Confidence }).strict(),
  // Evidence the corrected row keeps as support: a subset of the proposal's citations.
  evidenceIds: z.array(z.string().min(1)),
  // The proposal's cited items the reviewer found do not support the removed credit.
  reviewedEvidenceIds: z.array(z.string().min(1)).min(1),
  reason: z.string().min(20),
  reviewer: z.string().min(1),
  decidedOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  // Main commit at which the product had no verdict rows in this arena.
  introducedAfter: z.string().regex(/^[a-f0-9]{40}$/),
}).strict()

export const ReviewedLedgerSchema = z.object({
  version: z.literal(1),
  arena: z.string().regex(identifier),
  decisions: z.array(ReviewedDecisionSchema).min(1),
}).strict()

export type ReviewedDecision = z.infer<typeof ReviewedDecisionSchema>
export type ReviewedLedger = z.infer<typeof ReviewedLedgerSchema>

const CacheSchema = z.object({ hash: z.string(), keyVersion: z.string(), verdict: VerdictSchema })
const rank = { none: 0, partial: 1, full: 2 } as const

export const ledgerPath = (arena: string) => `rankings-engine/reviewed-corrections/${arena}.json`
const retentionPath = (arena: string) => `rankings-engine/cache/refresh-retention/${arena}/decisions.json`
const cachePath = (arena: string, productId: string, storyId: string) =>
  `rankings-engine/cache/judge/${arena}/${productId}/${storyId}.json`

export class ReviewedCorrectionError extends Error {}

function context(arena: string, root: string) {
  if (!identifier.test(arena)) throw new ReviewedCorrectionError(`Invalid arena id: ${arena}`)
  const file = (rel: string) => path.join(root, rel)
  const readJson = (rel: string) => JSON.parse(fs.readFileSync(file(rel), 'utf8'))
  const git = (...args: string[]) => execFileSync('git', args, { cwd: root, encoding: 'utf8', stdio: 'pipe', maxBuffer: 128 * 1024 * 1024 }).trim()
  const dir = `open-rankings/${arena}`
  // Pin main once, independently of any commit named in the proposed ledger.
  // Only a missing tree entry means absence. Read and parse errors must propagate.
  const historical = (ref: string, rel: string) => {
    const entry = git('ls-tree', ref, '--', rel)
    if (!entry) return undefined
    if (!entry.startsWith('100644 blob ')) throw new ReviewedCorrectionError(`Expected a regular file at ${ref}:${rel}`)
    return JSON.parse(git('show', `${ref}:${rel}`))
  }
  let pinnedMain: string | undefined
  const mainCommit = () => pinnedMain ??= git('rev-parse', '--verify', 'refs/remotes/origin/main^{commit}')
  const historicalRows = (ref: string) => {
    const data = historical(ref, `${dir}/verdicts.json`)
    return data === undefined ? [] : VerdictSchema.array().parse(data)
  }
  const products = ProductSchema.array().parse(readJson(`${dir}/products.json`))
  const stories = StorySchema.array().parse(readJson(`${dir}/stories.json`))
  const rows = VerdictSchema.array().parse(readJson(`${dir}/verdicts.json`))
  const packs = new Map<string, Evidence[]>()
  const pack = (productId: string) => {
    if (!packs.has(productId)) packs.set(productId, EvidenceSchema.array().parse(readJson(`${dir}/evidence/${productId}.json`)))
    return packs.get(productId)!
  }
  return { file, readJson, git, dir, products, stories, rows, pack, mainCommit, historical, historicalRows }
}

type Context = ReturnType<typeof context>

/** The published row a decision produces from its raw proposal. */
export function correctedRow(decision: ReviewedDecision, raw: Verdict, story: Story): Verdict {
  const { verdict, quality, confidence } = decision.corrected
  const rationale = `Reviewed correction (${decision.decidedOn}, ${decision.reviewer}): ${decision.reason}`
  if (verdict === 'none') {
    return {
      productId: raw.productId, storyId: raw.storyId, verdict, quality, confidence, rationale, evidenceIds: [],
      support: { subject: story.title, relation: 'absent', coverage: 'none', citations: [] },
    }
  }
  const kept = new Set(decision.evidenceIds)
  return {
    productId: raw.productId, storyId: raw.storyId, verdict, quality, confidence, rationale,
    evidenceIds: raw.evidenceIds.filter(id => kept.has(id)),
    support: {
      subject: story.title, relation: 'direct', coverage: verdict === 'full' ? 'complete' : 'partial',
      citations: (raw.support?.citations ?? []).filter(citation => kept.has(citation.evidenceId)),
    },
  }
}

function checkDecision(ctx: Context, arena: string, decision: ReviewedDecision): { raw: Verdict; row: Verdict } {
  const fail = (message: string): never => { throw new ReviewedCorrectionError(`${arena}/${decision.cell}: ${message}`) }
  const [productId, storyId] = decision.cell.split(':')
  const story = ctx.stories.find(item => item.id === storyId)
  if (!ctx.products.some(item => item.id === productId) || !story) fail('cell is not in the arena catalog')
  // The retention digest includes every row, even for disjoint products.
  if (fs.existsSync(ctx.file(retentionPath(arena))) || ctx.historical(ctx.mainCommit(), retentionPath(arena)) !== undefined) {
    fail('arena has a retained reconciliation ledger covering the entire verdict matrix')
  }
  const cacheFile = ctx.file(cachePath(arena, productId, storyId))
  if (!fs.existsSync(cacheFile)) fail('raw judge proposal is missing')
  const bytes = fs.readFileSync(cacheFile)
  if (createHash('sha256').update(bytes).digest('hex') !== decision.proposal.cacheSha256) fail('raw judge proposal changed since review')
  const cache = CacheSchema.safeParse(JSON.parse(bytes.toString('utf8')))
  if (!cache.success) fail('raw judge proposal is malformed')
  const pack = ctx.pack(productId)
  const raw = cache.data!.verdict
  if (cache.data!.keyVersion !== CELL_HASH_VERSION || cache.data!.hash !== cellHash(story!, pack, PROMPT_VERSION)) {
    fail('raw judge proposal is not the current-input judgment')
  }
  if (raw.productId !== productId || raw.storyId !== storyId) fail('raw judge proposal names another cell')
  const { cacheSha256: _digest, ...recorded } = decision.proposal
  if (!equal(recorded, { verdict: raw.verdict, quality: raw.quality, confidence: raw.confidence, rationale: raw.rationale, evidenceIds: raw.evidenceIds })) {
    fail('recorded proposal does not match the raw judge proposal')
  }
  if (raw.verdict !== 'full' && raw.verdict !== 'partial') fail('only full or partial proposals can be corrected')
  const { corrected } = decision
  if (rank[corrected.verdict] > rank[raw.verdict as 'full' | 'partial'] || corrected.quality > raw.quality
      || (corrected.verdict === raw.verdict && corrected.quality === raw.quality)) {
    fail('a correction must lower the verdict or quality and never raise either')
  }
  if (corrected.verdict === 'none' ? decision.evidenceIds.length > 0 : decision.evidenceIds.length === 0) {
    fail('none keeps no evidence; full or partial keeps at least one supporting item')
  }
  const cited = new Set((raw.support?.citations ?? []).map(citation => citation.evidenceId))
  if (new Set(decision.evidenceIds).size !== decision.evidenceIds.length
      || decision.evidenceIds.some(id => !raw.evidenceIds.includes(id) || !cited.has(id))) {
    fail('kept evidence must be cited support in the raw proposal')
  }
  if (decision.reviewedEvidenceIds.some(id => !raw.evidenceIds.includes(id))) {
    fail('reviewed evidence must be cited in the raw proposal')
  }
  const insufficient = new Set(decision.reviewedEvidenceIds)
  if (insufficient.size !== decision.reviewedEvidenceIds.length || decision.evidenceIds.some(id => insufficient.has(id))
      || raw.evidenceIds.some(id => !insufficient.has(id) && !decision.evidenceIds.includes(id))) {
    fail('each original citation must be either kept or marked insufficient exactly once')
  }
  const row = correctedRow(decision, raw, story!)
  const violation = validateVerdictRules(row, pack, story)
  if (violation) fail(`corrected row breaks the verdict rules: ${violation}`)
  return { raw, row }
}

function checkIntroduction(ctx: Context, arena: string, decision: ReviewedDecision) {
  const fail = (message: string): never => { throw new ReviewedCorrectionError(`${arena}/${decision.cell}: ${message}`) }
  const productId = decision.cell.split(':')[0]
  const main = ctx.mainCommit()
  if (ctx.git('rev-parse', '--is-shallow-repository') === 'true') fail('shallow checkout: fetch the full history of main')
  try {
    ctx.git('merge-base', '--is-ancestor', decision.introducedAfter, 'HEAD')
    ctx.git('merge-base', '--is-ancestor', decision.introducedAfter, main)
  } catch {
    fail(`introducedAfter ${decision.introducedAfter} is not an ancestor of both HEAD and main`)
  }
  const hasProduct = (row: Verdict) => row.productId === productId
  if (ctx.historicalRows(decision.introducedAfter).some(hasProduct)) {
    fail(`product already had accepted rows at ${decision.introducedAfter}; use the reconciliation or withdrawal path`)
  }
  // After publication, only the exact decision already accepted on main can be
  // replayed. A new or modified decision must concern a product absent on main.
  const prior = ctx.historical(main, ledgerPath(arena))
  if (prior !== undefined) {
    const ledger = ReviewedLedgerSchema.parse(prior)
    if (ledger.arena !== arena) fail('main ledger names another arena')
    if (ledger.decisions.some(entry => equal(entry, decision))) return
  }
  if (ctx.historicalRows(main).some(hasProduct)) fail('product already had accepted rows on main')
  const bases = ctx.git('merge-base', '--all', main, 'HEAD').split('\n')
  if (bases.length !== 1 || ctx.historicalRows(bases[0]).some(hasProduct)) {
    fail('expected one merge base without accepted rows for this product')
  }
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

/**
 * Checks a committed ledger against the current inputs and published verdicts without
 * writing. Returns the corrected cells, or an empty list when the arena has no ledger.
 */
export function verifyReviewedCorrections({ arena, root = process.cwd() }: { arena: string; root?: string }): string[] {
  const ctx = context(arena, root)
  const ledger = readLedger(ctx, arena)
  if (!ledger) return []
  for (const decision of ledger.decisions) {
    checkIntroduction(ctx, arena, decision)
    const { row } = checkDecision(ctx, arena, decision)
    const published = ctx.rows.find(item => `${item.productId}:${item.storyId}` === decision.cell)
    if (!equal(published, row)) {
      throw new ReviewedCorrectionError(`${arena}/${decision.cell}: published verdict does not match the reviewed correction; run apply-reviewed-corrections`)
    }
  }
  return ledger.decisions.map(item => item.cell)
}

/**
 * Writes each decision's corrected row into verdicts.json. A target row must currently
 * equal its raw proposal or its corrected row; every other row is left as it is.
 */
export function applyReviewedCorrections({ arena, root = process.cwd() }: { arena: string; root?: string }): string[] {
  const ctx = context(arena, root)
  const ledger = readLedger(ctx, arena)
  if (!ledger) throw new ReviewedCorrectionError(`No reviewed corrections ledger at ${ledgerPath(arena)}`)
  const replacements = new Map<string, Verdict>()
  for (const decision of ledger.decisions) {
    checkIntroduction(ctx, arena, decision)
    const { raw, row } = checkDecision(ctx, arena, decision)
    const published = ctx.rows.find(item => `${item.productId}:${item.storyId}` === decision.cell)
    if (!equal(published, raw) && !equal(published, row)) {
      throw new ReviewedCorrectionError(`${arena}/${decision.cell}: published verdict is neither the raw proposal nor its correction`)
    }
    replacements.set(decision.cell, row)
  }
  const next = ctx.rows.map(item => replacements.get(`${item.productId}:${item.storyId}`) ?? item)
  const target = ctx.file(`${ctx.dir}/verdicts.json`)
  fs.writeFileSync(`${target}.tmp`, JSON.stringify(next, null, 2) + '\n', { flag: 'wx' })
  fs.renameSync(`${target}.tmp`, target)
  return [...replacements.keys()]
}

/** Arenas with a committed reviewed corrections ledger. */
export function ledgerArenas(root = process.cwd()): string[] {
  const dir = path.join(root, 'rankings-engine/reviewed-corrections')
  if (!fs.existsSync(dir)) return []
  return fs.readdirSync(dir).filter(name => name.endsWith('.json')).map(name => name.replace(/\.json$/, '')).sort()
}
