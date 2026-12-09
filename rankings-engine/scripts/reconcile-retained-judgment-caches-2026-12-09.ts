// Align raw judge caches with retained published judgments.
//
// Plan: docs/adjudications/2026-12-09-retained-judgment-reconciliation.md.
// Refresh reconciliation (rankings-engine/refresh-reconciliation.ts) retains baseline
// grades when a re-roll flips a cell without new source support, but it leaves the
// rejected raw proposal in rankings-engine/cache/judge/<arena>/<product>/<story>.json.
// The judge stage then blocks every scoped `--product` publication in that arena,
// because an untouched sibling's raw cache differs from the published matrix.
//
// This script applies the settle-script pattern (rankings-engine/scripts/revert-churn.ts,
// settle-business-phone-ringcentral-churn.ts): for every cell named by a retention
// decision whose raw cache verdict differs from the published verdicts.json row, it
// replaces the cache's verdict object with the published row verbatim, keeping the
// cache's hash and keyVersion, so the judge recognizes the cell as settled. It then
// rewrites the arena's retention sidecar with no retained entries and a recomputed
// snapshot identity (the same digest refresh-reconciliation.ts computes), because a
// retained entry whose raw cache matches the published row is an orphan to
// prepareRetainedRepair. Cells outside the retention decisions are reported and left
// untouched: this script carries no authority over them.
//
// Scores cannot move: verdicts.json is read, never written, and derive consumes only
// verdicts.json. A second run finds every retained cell settled and writes nothing.
//
// Usage:
//   pnpm exec tsx rankings-engine/scripts/reconcile-retained-judgment-caches-2026-12-09.ts \
//     --category <arena> [--category <arena> ...] [--write]
//   (no --write: dry run, prints the plan only)

import { createHash } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { isDeepStrictEqual as equal } from 'node:util'
import { z } from 'zod'
import { EvidenceSchema, ProductSchema, StorySchema, VerdictSchema, type Verdict } from '../../lib/schemas'
import { CELL_HASH_VERSION, PROMPT_VERSION, cellHash, validateVerdictRules } from '../stages/judge'

const sha = /^[a-f0-9]{40}$/
const LedgerSchema = z.object({
  version: z.literal(2), arena: z.string(), identity: z.string(),
  retained: z.array(z.object({ cell: z.string(), origin: z.string().regex(sha), decisionBaseline: z.string().regex(sha) }).strict()),
}).strict()

const key = (row: Verdict) => `${row.productId}:${row.storyId}`
const digest = (value: unknown) => createHash('sha256').update(JSON.stringify(value)).digest('hex')

export type ArenaReport = {
  arena: string
  /** Retained cells whose cache verdict was replaced with the published row. */
  patched: string[]
  /** Retained cells whose cache already matched the published row. */
  settled: string[]
  /** Patched cells whose cache hash matches the current evidence pack (settled for the judge). */
  hashValid: string[]
  /** Patched cells whose cache hash is stale against the current pack (the pending re-judge re-rolls them regardless). */
  hashStale: string[]
  /** Cells not named by any retention decision whose cache differs from the published row; never touched. */
  outsideRetention: string[]
  ledgerRewritten: boolean
}

export function reconcileRetainedJudgmentCaches({ arena, root = process.cwd(), write = false }: {
  arena: string; root?: string; write?: boolean;
}): ArenaReport {
  if (!/^[a-z0-9][a-z0-9_-]*$/.test(arena)) throw new Error(`Unsafe arena identifier: ${arena}`)
  const dir = path.join(root, 'open-rankings', arena)
  const ledgerPath = path.join(root, 'rankings-engine', 'cache', 'refresh-retention', arena, 'decisions.json')
  const readJson = (file: string) => JSON.parse(fs.readFileSync(file, 'utf8'))
  const writeJson = (file: string, value: unknown) => fs.writeFileSync(file, JSON.stringify(value, null, 2) + '\n')

  if (!fs.existsSync(ledgerPath)) throw new Error(`No retention decisions for ${arena}; nothing authorizes a cache patch`)
  const ledger = LedgerSchema.parse(readJson(ledgerPath))
  if (ledger.arena !== arena) throw new Error(`Retention ledger names a different arena: ${ledger.arena}`)
  const retainedCells = new Set(ledger.retained.map(entry => entry.cell))
  if (retainedCells.size !== ledger.retained.length) throw new Error('Duplicate retained cells in the retention ledger')
  // The stored identity is not required to match: evidence appended since the refresh
  // wave already shifted it. The ledger bounds which cells retention covered; the
  // published verdicts.json supplies the authoritative values.

  const products = ProductSchema.array().parse(readJson(path.join(dir, 'products.json')))
  const stories = StorySchema.array().parse(readJson(path.join(dir, 'stories.json')))
  const rawRows = readJson(path.join(dir, 'verdicts.json')) as Record<string, unknown>[]
  const rows = VerdictSchema.array().parse(rawRows)
  if (new Set(rows.map(key)).size !== rows.length || rows.length !== products.length * stories.length) {
    throw new Error('Verdict matrix must contain every catalog cell exactly once')
  }
  const packs: Record<string, z.infer<typeof EvidenceSchema>[]> = {}
  for (const product of products) {
    packs[product.id] = EvidenceSchema.array().parse(readJson(path.join(dir, 'evidence', `${product.id}.json`)))
  }
  for (const cell of retainedCells) {
    if (!rows.some(row => key(row) === cell)) throw new Error(`Retained cell is outside the current matrix: ${cell}`)
  }

  const report: ArenaReport = { arena, patched: [], settled: [], hashValid: [], hashStale: [], outsideRetention: [], ledgerRewritten: false }
  const cacheFile = (row: Verdict) => path.join(root, 'rankings-engine', 'cache', 'judge', arena, row.productId, `${row.storyId}.json`)

  // Every cell is validated and planned before any file is written, the same order
  // reconcileRefresh uses, so a failure on a later cell leaves every file untouched.
  const plannedWrites: Array<{ file: string; cache: Record<string, unknown> }> = []
  const planPatch = (row: Verdict, rawRow: Record<string, unknown>) => {
    const cell = key(row)
    if (!retainedCells.has(cell)) throw new Error(`Refusing to patch a cell without a retention decision: ${cell}`)
    const file = cacheFile(row)
    const cache = readJson(file) as Record<string, unknown>
    // The published row is copied verbatim; hash, keyVersion and any other cache
    // fields stay as the judge wrote them.
    cache.verdict = rawRow
    plannedWrites.push({ file, cache })
  }

  for (const [index, row] of rows.entries()) {
    const cell = key(row)
    const file = cacheFile(row)
    const story = stories.find(item => item.id === row.storyId)!
    if (!retainedCells.has(cell)) {
      if (fs.existsSync(file)) {
        const cache = readJson(file) as { verdict?: unknown }
        if (!equal(cache.verdict, row)) report.outsideRetention.push(cell)
      }
      continue
    }
    if (!fs.existsSync(file)) throw new Error(`Retained cell has no raw judge cache: ${cell}`)
    const cache = readJson(file) as { hash?: unknown; keyVersion?: unknown; verdict?: unknown }
    if (typeof cache.hash !== 'string' || typeof cache.keyVersion !== 'string') {
      throw new Error(`Retained cell cache is missing its key fields: ${cell}`)
    }
    if (equal(cache.verdict, row)) { report.settled.push(cell); continue }
    const violation = validateVerdictRules(row, packs[row.productId], story)
    if (violation) throw new Error(`Published retained row fails verdict rules, refusing to copy it: ${cell}: ${violation}`)
    planPatch(row, rawRows[index])
    report.patched.push(cell)
    const current = cache.keyVersion === CELL_HASH_VERSION && cache.hash === cellHash(story, packs[row.productId], PROMPT_VERSION)
    ;(current ? report.hashValid : report.hashStale).push(cell)
  }

  // The whole plan validated; apply the cache writes now.
  if (write) for (const { file, cache } of plannedWrites) writeJson(file, cache)

  // Rewrite the retention sidecar so its identity matches the aligned snapshot and no
  // retained entry claims a divergence that no longer exists. The snapshot and digest
  // mirror refresh-reconciliation.ts exactly: zod-parsed catalog and matrix, evidence
  // packs in roster order, raw cache JSON in matrix order.
  const planned = new Map(plannedWrites.map(({ file, cache }) => [file, cache]))
  const caches: Record<string, unknown> = {}
  for (const row of rows) {
    const file = cacheFile(row)
    // On a dry run the planned patches were not written, so they are applied here to
    // report the ledger identity the write run will produce.
    if (!write && planned.has(file)) { caches[key(row)] = planned.get(file); continue }
    caches[key(row)] = fs.existsSync(file) ? readJson(file) : null
  }
  const nextLedger = { version: 2 as const, arena, identity: digest({ products, stories, rows, packs, caches }), retained: [] }
  if (ledger.retained.length || ledger.identity !== nextLedger.identity) {
    report.ledgerRewritten = true
    if (write) writeJson(ledgerPath, nextLedger)
  }
  return report
}

function main() {
  const args = process.argv.slice(2)
  const write = args.includes('--write')
  const arenas: string[] = []
  for (let i = 0; i < args.length; i++) if (args[i] === '--category') arenas.push(args[++i])
  if (!arenas.length || arenas.some(arena => !arena)) {
    throw new Error('Usage: reconcile-retained-judgment-caches-2026-12-09.ts --category <arena> [--category <arena> ...] [--write]')
  }
  let patched = 0
  for (const arena of arenas) {
    const report = reconcileRetainedJudgmentCaches({ arena, write })
    patched += report.patched.length
    console.log(`${arena}: ${report.patched.length} patched (${report.hashValid.length} hash-valid, ${report.hashStale.length} stale pending re-judge), ${report.settled.length} already settled, ${report.outsideRetention.length} outside retention left untouched, ledger ${report.ledgerRewritten ? 'rewritten' : 'unchanged'}`)
    for (const cell of report.patched) console.log(`  PATCH ${cell}`)
    for (const cell of report.outsideRetention) console.log(`  SKIP  ${cell} (no retention decision)`)
  }
  console.log(`${write ? 'Applied' : 'Dry run (pass --write to apply)'}: ${patched} cache cell(s) aligned with published verdicts across ${arenas.length} arena(s).`)
}

if (require.main === module) main()
