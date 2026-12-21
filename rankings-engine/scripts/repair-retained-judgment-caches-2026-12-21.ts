// Reviewed settlement of retained judgment caches (2026-12-21).
//
// Refresh reconciliation (rankings-engine/refresh-reconciliation.ts) retains published
// grades when a re-roll flips a cell without new source support, and it leaves the
// rejected raw proposal in rankings-engine/cache/judge/<arena>/<product>/<story>.json.
// The judge stage then blocks every scoped `--product` publication in that arena,
// because an untouched sibling's raw cache differs from the published matrix.
//
// A prior repair (PR #871, withdrawn; see
// reports/evidence-parity/2026-12-09-retained-cache-rewrite-withdrawal.md) replaced the
// saved judge responses and cleared the retention ledgers. The review rejected it for
// violating the evidence-preservation requirement in policies/REVIEW_POLICY.md. This
// script settles the same divergence while keeping that requirement:
//
// - The raw judge response is never overwritten or deleted. Where the published row
//   becomes the live cache entry, the displaced response is archived verbatim in the
//   same file under `superseded`, with its original hash and keyVersion.
// - The retention ledger is corrected, not cleared. Each settled cell's entry moves
//   from `retained` to `settled`, keeping its model origin and decision baseline and
//   adding the published state it was aligned to, digests of the retained row and of
//   the archived response, and the verification method.
// - Each cell is authenticated before it is touched: the engine's own
//   verifyRetainedDecision proves the entry's origin and decision baseline against
//   trusted ancestry. A cell that cannot be proven stays retained and fail-closed.
// - Stale-hash cells (evidence changed since the judgment) stay retained and
//   fail-closed, pending their keyed re-judge. Cells of founder-affiliated products
//   stay retained for the founder's own review. Mismatched cells outside any retention
//   decision are reported and left untouched: this script carries no authority over
//   them.
//
// Scores cannot move: verdicts.json is read, never written, and derive consumes only
// verdicts.json. Every write is planned across all requested arenas before any file
// changes, and a second run plans nothing.
//
// Usage:
//   pnpm exec tsx rankings-engine/scripts/repair-retained-judgment-caches-2026-12-21.ts \
//     (--category <arena> ... | --all) [--main <sha>] [--write]
//   (no --write: dry run, prints the plan only; --main defaults to HEAD)

import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { isDeepStrictEqual as equal } from 'node:util'
import { z } from 'zod'
import {
  JudgeCacheSchema, RetentionLedgerSchema, SettledRetentionEntrySchema,
  judgeResponseDigest, retentionContext, rowDigest, snapshotIdentity, verifyRetainedDecision, verifySettledRetention,
} from '../refresh-reconciliation'
import { CELL_HASH_VERSION, PROMPT_VERSION, cellHash } from '../stages/judge'

const SCRIPT_ID = 'repair-retained-judgment-caches-2026-12-21'
const SETTLED_ON = '2026-12-21'
const REASON = 'refresh-retention: rejected re-roll proposal displaced by the retained published row'

export type ArenaReport = {
  arena: string
  /** Retained cells settled: published row live, raw response archived, entry moved. */
  settled: string[]
  /** Retained cells whose cache hash is stale against the current pack; untouched, pending their keyed re-judge. */
  pendingStale: string[]
  /** Retained cells of founder-affiliated products; untouched, founder review only. */
  founderOnly: string[]
  /** Retained cells whose origin could not be proven by verifyRetainedDecision; untouched. */
  unverifiable: Array<{ cell: string; reason: string }>
  /** Retained cells whose cache already matches the published row; untouched. */
  alreadyConsistent: string[]
  /** Mismatched cells without a retention decision; reported, never touched. */
  outsideRetention: string[]
  ledgerRewritten: boolean
}

type PlannedWrite = { file: string; value: unknown }
type ArenaPlan = { report: ArenaReport; writes: PlannedWrite[]; apply: () => void }

export function planRetainedCacheSettlement({ arena, root = process.cwd(), main }: {
  arena: string; root?: string; main: string;
}): ArenaPlan {
  if (!/^[a-z0-9][a-z0-9_-]*$/.test(arena)) throw new Error(`Unsafe arena identifier: ${arena}`)
  if (!/^[a-f0-9]{40}$/.test(main)) throw new Error('Expected a pinned 40-character published-state SHA')
  const context = retentionContext(arena, root)
  const { dir, ledgerPath, read, load, regularPath } = context
  const rawLedger = read(null, ledgerPath, true)
  if (rawLedger === null) throw new Error(`No retention decisions for ${arena}; nothing authorizes a settlement`)
  const ledger = RetentionLedgerSchema.parse(rawLedger)
  if (ledger.arena !== arena) throw new Error(`Retention ledger names a different arena: ${ledger.arena}`)
  if (new Set(ledger.retained.map(entry => entry.cell)).size !== ledger.retained.length) {
    throw new Error('Duplicate retained cells in the retention ledger')
  }
  const snapshot = load(null)
  const key = (row: { productId: string; storyId: string }) => `${row.productId}:${row.storyId}`
  // The named published state must carry exactly the rows being settled to.
  if (!equal(load(main).rows, snapshot.rows)) {
    throw new Error(`Published state does not carry the current ${arena} verdict matrix: ${main}`)
  }
  // The row written into a cache is the raw verdicts.json JSON: a verbatim copy, not a
  // re-serialization of a parsed form.
  const rawRows = read(null, `${dir}/verdicts.json`) as Array<Record<string, unknown>>
  const rawRowByCell = new Map(rawRows.map(row => [`${row.productId}:${row.storyId}`, row]))
  const affiliated = new Set(snapshot.products.filter(product => product.affiliation).map(product => product.id))
  const retainedCells = new Set(ledger.retained.map(entry => entry.cell))
  const report: ArenaReport = {
    arena, settled: [], pendingStale: [], founderOnly: [], unverifiable: [],
    alreadyConsistent: [], outsideRetention: [], ledgerRewritten: false,
  }

  // Report-only sweep: a mismatched cell without a retention decision is outside this
  // settlement's authority.
  for (const row of snapshot.rows) {
    if (retainedCells.has(key(row))) continue
    const cache = JudgeCacheSchema.safeParse(snapshot.caches[key(row)])
    if (cache.success && !equal(cache.data.verdict, row)) report.outsideRetention.push(key(row))
  }

  const keptRetained: typeof ledger.retained = []
  const newSettled: Array<z.infer<typeof SettledRetentionEntrySchema>> = []
  const patchedCaches = new Map<string, unknown>()
  const writes: PlannedWrite[] = []

  for (const entry of ledger.retained) {
    const row = snapshot.rows.find(item => key(item) === entry.cell)
    if (!row) throw new Error(`Retained cell is outside the current matrix: ${entry.cell}`)
    const rawCache = snapshot.caches[entry.cell] as Record<string, unknown> | null
    if (!rawCache) throw new Error(`Retained cell has no raw judge cache: ${entry.cell}`)
    const cache = JudgeCacheSchema.parse(rawCache)
    const keep = (classify: () => void) => { classify(); keptRetained.push(entry) }
    if (equal(cache.verdict, row)) { keep(() => report.alreadyConsistent.push(entry.cell)); continue }
    if (affiliated.has(row.productId)) { keep(() => report.founderOnly.push(entry.cell)); continue }
    const story = snapshot.stories.find(item => item.id === row.storyId)!
    const hashCurrent = cache.keyVersion === CELL_HASH_VERSION
      && cache.hash === cellHash(story, snapshot.packs[row.productId], PROMPT_VERSION)
    if (!hashCurrent) { keep(() => report.pendingStale.push(entry.cell)); continue }
    try {
      verifyRetainedDecision(snapshot, row, entry, main, context)
    } catch (error) {
      keep(() => report.unverifiable.push({ cell: entry.cell, reason: error instanceof Error ? error.message : String(error) }))
      continue
    }
    const archiveRecord = {
      hash: rawCache.hash, keyVersion: rawCache.keyVersion, verdict: rawCache.verdict,
      supersededOn: SETTLED_ON, supersededBy: SCRIPT_ID, reason: REASON, publishedState: main,
    }
    const priorArchive = Array.isArray(rawCache.superseded) ? rawCache.superseded : []
    const patched = { ...rawCache, verdict: rawRowByCell.get(entry.cell), superseded: [...priorArchive, archiveRecord] }
    patchedCaches.set(entry.cell, patched)
    writes.push({ file: `rankings-engine/cache/judge/${arena}/${row.productId}/${row.storyId}.json`, value: patched })
    newSettled.push({
      cell: entry.cell, origin: entry.origin, decisionBaseline: entry.decisionBaseline,
      publishedState: main, rowSha256: rowDigest(row), rawSha256: judgeResponseDigest(rawCache),
      verification: `verifyRetainedDecision@${main} ${SCRIPT_ID}`,
    })
    report.settled.push(entry.cell)
  }

  if (report.settled.length) {
    // One settled entry per cell: a repeat settlement replaces the cell's ledger entry;
    // the earlier archive record stays in the cache file.
    const settled = [...(ledger.settled ?? [])]
    for (const entry of newSettled) {
      const existing = settled.findIndex(item => item.cell === entry.cell)
      if (existing >= 0) settled[existing] = entry
      else settled.push(entry)
    }
    const caches: Record<string, unknown> = {}
    for (const row of snapshot.rows) caches[key(row)] = patchedCaches.get(key(row)) ?? snapshot.caches[key(row)]
    const nextSnapshot = { ...snapshot, caches }
    for (const entry of newSettled) verifySettledRetention(nextSnapshot, entry, main, context)
    const nextLedger = {
      version: 2 as const, arena, identity: snapshotIdentity(nextSnapshot),
      retained: keptRetained, ...(settled.length ? { settled } : {}),
    }
    report.ledgerRewritten = true
    writes.push({ file: ledgerPath, value: nextLedger })
  }

  for (const { file } of writes) {
    regularPath(file)
    regularPath(`${file}.tmp`)
  }
  const apply = () => {
    for (const { file, value } of writes) {
      const target = regularPath(file)
      regularPath(`${file}.tmp`)
      fs.mkdirSync(path.dirname(target), { recursive: true })
      fs.writeFileSync(`${target}.tmp`, JSON.stringify(value, null, 2) + '\n')
      fs.renameSync(`${target}.tmp`, target)
    }
  }
  return { report, writes, apply }
}

/** Plans every requested arena before writing anything; a later arena's failure leaves every file untouched. */
export function settleRetainedJudgmentCaches({ arenas, root = process.cwd(), main, write = false }: {
  arenas: string[]; root?: string; main: string; write?: boolean;
}): ArenaReport[] {
  const planned = [...new Set(arenas)].sort().map(arena => planRetainedCacheSettlement({ arena, root, main }))
  if (write) for (const plan of planned) plan.apply()
  return planned.map(plan => plan.report)
}

function main() {
  const args = process.argv.slice(2)
  const write = args.includes('--write')
  const arenas: string[] = []
  let published: string | undefined
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--category') arenas.push(args[++i])
    if (args[i] === '--main') published = args[++i]
  }
  if (args.includes('--all')) {
    const retentionRoot = path.join(process.cwd(), 'rankings-engine', 'cache', 'refresh-retention')
    for (const name of fs.readdirSync(retentionRoot).sort()) {
      if (fs.existsSync(path.join(retentionRoot, name, 'decisions.json'))) arenas.push(name)
    }
  }
  if (!arenas.length || arenas.some(arena => !arena)) {
    throw new Error('Usage: repair-retained-judgment-caches-2026-12-21.ts (--category <arena> ... | --all) [--main <sha>] [--write]')
  }
  published ??= execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim()
  const reports = settleRetainedJudgmentCaches({ arenas, main: published, write })
  let settled = 0
  for (const report of reports) {
    settled += report.settled.length
    console.log(`${report.arena}: ${report.settled.length} settled, ${report.pendingStale.length} stale pending re-judge, `
      + `${report.founderOnly.length} founder-only, ${report.unverifiable.length} unverifiable, `
      + `${report.alreadyConsistent.length} already consistent, ${report.outsideRetention.length} outside retention, `
      + `ledger ${report.ledgerRewritten ? 'corrected' : 'unchanged'}`)
    for (const cell of report.settled) console.log(`  SETTLE ${cell}`)
    for (const cell of report.pendingStale) console.log(`  STALE  ${cell} (pending keyed re-judge)`)
    for (const cell of report.founderOnly) console.log(`  HOLD   ${cell} (founder-affiliated)`)
    for (const item of report.unverifiable) console.log(`  BLOCK  ${item.cell}: ${item.reason}`)
    for (const cell of report.outsideRetention) console.log(`  SKIP   ${cell} (no retention decision)`)
  }
  console.log(`${write ? 'Applied' : 'Dry run (pass --write to apply)'}: ${settled} retained cell(s) settled across ${reports.length} arena(s).`)
}

if (require.main === module) main()
