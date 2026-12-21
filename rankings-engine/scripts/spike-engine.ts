// Spike engine: the standing deep-refresh loop over the whole product fleet.
//
// "Spike" here means what it means everywhere else in this repo (spike-check-*-baseline.ts,
// revert-churn-*-wave.ts): one exhaustive evidence pass over ONE product — re-crawl its full
// documented surface, discover new agent-era docs URLs from the vendor's own llms.txt, append
// them to the product's crawl surface, re-extract, re-probe, re-judge, and settle the result
// under the re-judge stability policy (keep verdict flips that cite newly-added evidence ids,
// revert the rest — the same rule revert-churn-api-quality-wave.ts applies).
//
// The engine maintains open-rankings/spike-queue.json: every judged product in the fleet, ranked by
//   priority = staleness × popularityBoost × founderBoost
// where staleness comes from open-rankings/staleness-report.json when one stands (accuracy-engine's
// weekly keyless scan) with a local median-evidence-age fallback, popularityBoost marks the
// curated open-rankings/popular-products.json set (display-only popularity is never blended into any
// Overall score — this is a WORK-PRIORITIZATION signal only, the same editorial-but-deliberate
// carve-out staleness-scan.ts documents for its weights), and founderBoost comes from
// open-rankings/spike-priorities.json (founder-curated multipliers per arena or per product).
//
// Two modes:
//   rank     (default; keyless, never mutates open-rankings/<arena>/) — recompute the queue ranking,
//            preserving each product's lastSpiked/lastRun history.
//   process  (requires ANTHROPIC_API_KEY) — take the top due product (or an explicit
//            --category/--product target, or with --category alone the whole arena), run one
//            budget-capped exhaustive pass through the EXISTING pipeline stages
//            (crawl → extract → probe → judge), apply the churn policy, then derive +
//            refresh intervals and update the queue entry.
//
// The judge cache is respected by construction: the pass re-judges only cells whose cellHash
// moved (evidence actually changed). Without the key, `process` refuses to run rather than
// half-mutate an arena (appending evidence without a same-run re-judge would strand stale
// judge caches).
//
// Category pass (--process --category <arena>, no --product): the same keyed stage sequence
// run arena-wide, without --product scoping on the engine CLI calls. This is the pass that
// clears arena-wide judge-cache staleness ("stale cached verdict; inputs or judge version
// changed", seen across file-converters on 2026-12-21): a scoped run re-validates every
// untouched product in the arena and fails closed on the first stale one, so it structurally
// cannot clear staleness that spans the arena. The cellHash cache makes unchanged cells free,
// so a category pass re-judges only genuinely stale or changed cells. llms.txt discovery
// stays with product-scoped spikes (the category pass re-validates the existing crawl surface
// rather than growing every product's surface at once); the churn policy settles each product
// against its own pre-pass baseline; bring-up and its corroboration guard stay scoped
// (--bring-up still requires --product).
//
// Honesty rules: discovered URLs are appended only after a live 200 fetch; excerpts are
// verbatim from fetched content; nothing is ever invented; a vendor with no llms.txt simply
// contributes no discoveries (the absence is recorded in the queue entry's lastRun note).
//
// Bring-up (--bring-up, with explicit --category/--product): the target lives only in
// rankings-engine/seeds/approved-products-pending.json, staged there because lib/data.ts
// requires a verdict for every rostered cell. The pass first moves the seed record into the
// arena's products.json (schema-validated; the roster is written before the seed record is
// removed, so an interrupted move is resumable rather than lost), then runs the same stages
// plus collect-community, claims, and logos — the extra stages a product's first pass needs,
// matching the radar bring-up (radar-bringup.ts). A first pass has no prior verdicts, so
// churnDecision keeps every cell by its existing no-baseline rule; the churn gates for
// re-spiked products are untouched. Because that no-baseline rule keeps every fresh cell,
// bring-up credit resting entirely on vendor prose must be corroborated by the claims pass
// (bringupUncorroboratedCredits below) before the run may succeed and open a PR. The move and
// the judged outputs land on the run's branch together, so the PR is self-contained and main
// never holds a rostered-but-unjudged product.
//
// Invocation:
//   pnpm tsx rankings-engine/scripts/spike-engine.ts                       # rank only (keyless)
//   pnpm tsx rankings-engine/scripts/spike-engine.ts --process             # rank, then spike top due product
//   pnpm tsx rankings-engine/scripts/spike-engine.ts --process --category payments --product adyen
//   pnpm tsx rankings-engine/scripts/spike-engine.ts --process --category file-converters   # whole arena
//   pnpm tsx rankings-engine/scripts/spike-engine.ts --process --bring-up --category payments --product newvendor
//   pnpm tsx rankings-engine/scripts/spike-engine.ts --issue-body /tmp/spike-issue.md
// Flags: --budget-urls N (default 12 new URLs per pass) · --dry-run (no writes) ·
//        --offline (rank without network; skips nothing else)
//
// Founder-visible state: the UNLINKED /queue page renders open-rankings/spike-queue.json verbatim.
import fs from 'node:fs'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { z } from 'zod'
import { DATA_DIR, ROOT, readCategories, writeJson } from '../paths'
import { ClaimsArraySchema, EvidenceSchema, ProductSchema, type Verdict } from '../../lib/schemas'

export const QUEUE_FILE = path.join(DATA_DIR, 'spike-queue.json')
export const PRIORITIES_FILE = path.join(DATA_DIR, 'spike-priorities.json')
export const SEEDS_FILE = path.join(ROOT, 'rankings-engine', 'seeds', 'approved-products-pending.json')
const STALENESS_REPORT_FILE = path.join(DATA_DIR, 'staleness-report.json')
const POPULAR_FILE = path.join(DATA_DIR, 'popular-products.json')

const TIMEOUT_MS = 10_000
export const DEFAULT_URL_BUDGET = 12
export const SPIKE_INTERVAL_DAYS = 21 // base re-spike cadence; boosts shorten it
const USER_AGENT = 'Mozilla/5.0 (compatible; Ultrametric-spike-engine/1.0; +https://ultrametric.ai)'

export const SpikeRunSchema = z.object({
  at: z.string(),
  urlsAdded: z.array(z.string()),
  evidenceAdded: z.number(),
  cellsRejudged: z.number(),
  flipsKept: z.number(),
  flipsReverted: z.number(),
  note: z.string(),
})

export const SpikeEntrySchema = z.object({
  arena: z.string(),
  productId: z.string(),
  name: z.string(),
  priority: z.number(),
  components: z.object({
    staleness: z.number(),
    stalenessSource: z.enum(['report', 'evidence-age', 'none']),
    popularityBoost: z.number(),
    founderBoost: z.number(),
  }),
  status: z.enum(['due', 'queued', 'spiked', 'error']),
  lastSpiked: z.string().nullable(),
  nextDue: z.string().nullable(),
  lastRun: SpikeRunSchema.nullable(),
})

export const SpikeQueueSchema = z.object({
  _comment: z.string(),
  generatedAt: z.string(),
  queue: z.array(SpikeEntrySchema),
})

export const SpikePrioritiesSchema = z.object({
  _comment: z.string(),
  arenas: z.record(z.string(), z.number()),
  products: z.record(z.string(), z.number()),
})

export type SpikeEntry = z.infer<typeof SpikeEntrySchema>
export type SpikeQueue = z.infer<typeof SpikeQueueSchema>
export type SpikePriorities = z.infer<typeof SpikePrioritiesSchema>

const QUEUE_COMMENT =
  'Generated by rankings-engine/scripts/spike-engine.ts — the standing deep-refresh queue. ' +
  'priority = staleness × popularityBoost × founderBoost (work prioritization only; ' +
  'popularity never touches any Overall score). Rendered at the unlinked /queue page.'

// ---------------------------------------------------------------------------
// Pure ranking helpers (unit-tested in rankings-engine/__tests__/spike-engine.test.ts)
// ---------------------------------------------------------------------------

// Same shape as staleness-scan's age axis but spanning the full 0-100 range: fresh evidence
// (≤30 days median) scores 0; 210+ days scores 100; no evidence at all is maximally stale.
export function stalenessFromAge(medianAgeDays: number | null): number {
  if (medianAgeDays === null) return 100
  return Math.round(Math.min(100, Math.max(0, ((medianAgeDays - 30) / 180) * 100)) * 10) / 10
}

export function medianEvidenceAgeDays(evidence: Array<{ fetchedAt: string }>, now: Date): number | null {
  const ages = evidence
    .map((e) => (now.getTime() - Date.parse(e.fetchedAt)) / 86_400_000)
    .filter((d) => Number.isFinite(d))
    .sort((a, b) => a - b)
  if (ages.length === 0) return null
  const mid = Math.floor(ages.length / 2)
  const median = ages.length % 2 === 1 ? ages[mid] : (ages[mid - 1] + ages[mid]) / 2
  return Math.round(median * 10) / 10
}

export function founderBoostFor(priorities: SpikePriorities, arena: string, productId: string): number {
  return priorities.products[`${arena}/${productId}`] ?? priorities.arenas[arena] ?? 1
}

export function priorityScore(staleness: number, popularityBoost: number, founderBoost: number): number {
  // Floor at 1 so a just-spiked popular/founder-priority product still outranks a
  // just-spiked nobody instead of everything collapsing to 0.
  return Math.round(Math.max(1, staleness) * popularityBoost * founderBoost * 10) / 10
}

export function nextDueFrom(lastSpiked: string, popularityBoost: number, founderBoost: number): string {
  const days = SPIKE_INTERVAL_DAYS / Math.max(1, popularityBoost * founderBoost)
  return new Date(Date.parse(lastSpiked) + days * 86_400_000).toISOString()
}

export function statusFor(lastSpiked: string | null, nextDue: string | null, now: Date): 'due' | 'spiked' {
  if (lastSpiked === null || nextDue === null) return 'due'
  return Date.parse(nextDue) <= now.getTime() ? 'due' : 'spiked'
}

// The churn policy — identical rule to revert-churn-api-quality-wave.ts: a flip survives only
// when it cites at least one evidence id that did not exist before the pass. One addition the
// wave scripts never needed: a revert is only VALID when the old verdict's citations still
// resolve in the CURRENT evidence file. The probe stage wholesale-replaces tier:'probe' items
// (new ids), so an old verdict citing a replaced probe id cannot be restored without leaving a
// dangling citation (lib/data.ts throws on those) — in that case the fresh judgment stands.
export function churnDecision(
  oldRow: Verdict | undefined,
  newRow: Verdict,
  oldEvidenceIds: Set<string>,
  currentEvidenceIds: Set<string>,
): 'keep' | 'revert' | 'unchanged' {
  if (!oldRow) return 'keep' // no prior verdict — a brand-new cell, nothing to revert to
  if (oldRow.verdict === newRow.verdict && oldRow.quality === newRow.quality) return 'unchanged'
  const citesNew = newRow.evidenceIds.some((id) => !oldEvidenceIds.has(id))
  if (citesNew) return 'keep'
  const oldStillResolves = oldRow.evidenceIds.every((id) => currentEvidenceIds.has(id))
  return oldStillResolves ? 'revert' : 'keep'
}

// Bring-up credit guard. A first pass has no churn baseline (churnDecision keeps every fresh
// cell), so until 2026-12 nothing mechanical stood between a mislabeled "direct" support
// relation and the PR: the judge self-reports support.relation, and verdictRuleFailure checks
// quotes verbatim but cannot check that a quote states the story's capability (lib/schemas.ts:
// "Relation still requires semantic review"). The two 2026-12-09 withdrawals
// (reports/vendor-bringup/2026-12-09-linger-withdrawal.json, …-impact-relay-withdrawal.json)
// were exactly that: partial credit whose citations described adjacent capabilities, with the
// rationale acknowledging the gap. The claims stage is an independent pass over the same
// vendor materials with a conservative mapping contract (leave a claim unmapped rather than
// force it onto the nearest-but-wrong story), so a credited first-pass cell whose support
// citations rest ENTIRELY on vendor prose (claimed-docs/github) must be corroborated by at
// least one vendor claim mapped to the same story. Cells carrying probe or community
// citations are outside the claims stage's domain and are not flagged. Returns the story ids
// of uncorroborated credits; the bring-up throws (no PR opens) when any exist, and the cells
// go to human review instead of publication. Pure; unit-tested in
// rankings-engine/__tests__/spike-engine.test.ts.
export function bringupUncorroboratedCredits(
  verdicts: Verdict[],
  productId: string,
  evidence: Array<{ id: string; tier: string }>,
  claims: Array<{ storyIds: string[] }>,
): string[] {
  const vendorProse = new Set(
    evidence.filter((e) => e.tier === 'claimed-docs' || e.tier === 'github').map((e) => e.id),
  )
  const claimedStories = new Set(claims.flatMap((c) => c.storyIds))
  const flagged: string[] = []
  for (const v of verdicts) {
    if (v.productId !== productId) continue
    if (v.verdict !== 'full' && v.verdict !== 'partial' && v.verdict !== 'disputed') continue
    const citations = v.support?.citations ?? []
    // A credited verdict with no citations is already rejected by verdictRuleFailure's
    // direct-support rule; a missing support block is the pre-v6 legacy shape, which a fresh
    // judgment never produces. Neither is this guard's contract.
    if (citations.length === 0) continue
    if (!citations.every((c) => vendorProse.has(c.evidenceId))) continue
    if (!claimedStories.has(v.storyId)) flagged.push(v.storyId)
  }
  return flagged
}

// llms.txt discovery: pick markdown-link URLs on the vendor's own registrable domain that the
// product does not already crawl, preferring agent-era surfaces. Pure so it's testable.
export function discoverUrlsFromLlmsTxt(
  llmsTxt: string,
  docsUrl: string,
  existingUrls: Set<string>,
  budget: number,
): string[] {
  const domain = registrableDomain(new URL(docsUrl).hostname)
  const found: string[] = []
  const seen = new Set<string>()
  const re = /\((https?:\/\/[^\s)]+)\)|^(https?:\/\/\S+)$/gm
  for (const m of llmsTxt.matchAll(re)) {
    const raw = (m[1] ?? m[2] ?? '').replace(/[),.]+$/, '')
    if (!raw) continue
    let u: URL
    try {
      u = new URL(raw)
    } catch {
      continue
    }
    if (registrableDomain(u.hostname) !== domain) continue
    const url = u.toString()
    if (existingUrls.has(url) || seen.has(url)) continue
    seen.add(url)
    found.push(url)
  }
  const AGENT_TOKENS = /mcp|agent|llms|openapi|webhook|cli|sdk|api-reference|skills|ai\b/i
  const ranked = [...found.filter((u) => AGENT_TOKENS.test(u)), ...found.filter((u) => !AGENT_TOKENS.test(u))]
  return ranked.slice(0, budget)
}

export function registrableDomain(hostname: string): string {
  const parts = hostname.split('.')
  return parts.slice(-2).join('.')
}

// Deterministic queue ordering: priority desc, then staleness desc, then arena/product alpha.
export function sortQueue(entries: SpikeEntry[]): SpikeEntry[] {
  return [...entries].sort(
    (a, b) =>
      b.priority - a.priority ||
      b.components.staleness - a.components.staleness ||
      a.arena.localeCompare(b.arena) ||
      a.productId.localeCompare(b.productId),
  )
}

// ---------------------------------------------------------------------------
// IO
// ---------------------------------------------------------------------------

function readJsonIf<T>(schema: z.ZodType<T>, file: string): T | null {
  if (!fs.existsSync(file)) return null
  try {
    return schema.parse(JSON.parse(fs.readFileSync(file, 'utf8')))
  } catch {
    return null
  }
}

const StalenessReportSchema = z.object({
  generatedAt: z.string(),
  products: z.array(
    z.object({ arena: z.string(), productId: z.string(), staleness: z.number() }),
  ),
})

function loadPriorities(): SpikePriorities {
  return (
    readJsonIf(SpikePrioritiesSchema, PRIORITIES_FILE) ?? {
      _comment: 'missing open-rankings/spike-priorities.json — all boosts default to 1',
      arenas: {},
      products: {},
    }
  )
}

function loadExistingQueue(): Map<string, SpikeEntry> {
  const existing = readJsonIf(SpikeQueueSchema, QUEUE_FILE)
  const map = new Map<string, SpikeEntry>()
  for (const e of existing?.queue ?? []) map.set(`${e.arena}/${e.productId}`, e)
  return map
}

export function rebuildQueue(now: Date, dryRun: boolean): SpikeQueue {
  const priorities = loadPriorities()
  const popular = new Set<string>(readJsonIf(z.array(z.string()), POPULAR_FILE) ?? [])
  const report = readJsonIf(StalenessReportSchema, STALENESS_REPORT_FILE)
  const reportByKey = new Map<string, number>()
  for (const p of report?.products ?? []) reportByKey.set(`${p.arena}/${p.productId}`, p.staleness)
  const history = loadExistingQueue()

  const entries: SpikeEntry[] = []
  for (const cat of readCategories()) {
    const productsFile = path.join(DATA_DIR, cat.id, 'products.json')
    const verdictsFile = path.join(DATA_DIR, cat.id, 'verdicts.json')
    if (!fs.existsSync(productsFile) || !fs.existsSync(verdictsFile)) continue // page-only / unjudged arenas never queue
    const products = ProductSchema.array().parse(JSON.parse(fs.readFileSync(productsFile, 'utf8')))
    for (const p of products) {
      const key = `${cat.id}/${p.id}`
      const prior = history.get(key)
      let staleness: number
      let stalenessSource: 'report' | 'evidence-age' | 'none'
      const fromReport = reportByKey.get(key)
      if (fromReport !== undefined) {
        // The report's 0-100 combines age with dead-link/flip signals; use it as-is.
        staleness = fromReport
        stalenessSource = 'report'
      } else {
        const evFile = path.join(DATA_DIR, cat.id, 'evidence', `${p.id}.json`)
        const evidence = readJsonIf(EvidenceSchema.array(), evFile)
        if (evidence) {
          staleness = stalenessFromAge(medianEvidenceAgeDays(evidence, now))
          stalenessSource = 'evidence-age'
        } else {
          staleness = 100
          stalenessSource = 'none'
        }
      }
      const popularityBoost = popular.has(p.id) ? 1.25 : 1
      const founderBoost = founderBoostFor(priorities, cat.id, p.id)
      const lastSpiked = prior?.lastSpiked ?? null
      const nextDue = lastSpiked ? nextDueFrom(lastSpiked, popularityBoost, founderBoost) : null
      entries.push({
        arena: cat.id,
        productId: p.id,
        name: p.name,
        priority: priorityScore(staleness, popularityBoost, founderBoost),
        components: { staleness, stalenessSource, popularityBoost, founderBoost },
        status: prior?.status === 'error' ? 'error' : statusFor(lastSpiked, nextDue, now),
        lastSpiked,
        nextDue,
        lastRun: prior?.lastRun ?? null,
      })
    }
  }

  const queue: SpikeQueue = { _comment: QUEUE_COMMENT, generatedAt: now.toISOString(), queue: sortQueue(entries) }
  if (!dryRun) writeJson(QUEUE_FILE, queue)
  return queue
}

// ---------------------------------------------------------------------------
// Bring-up: move an approved product from the pending-seeds file into its roster
// ---------------------------------------------------------------------------

// The pending-seeds document is read and written raw (same rule as spikeProduct's roster
// writes): only the fields the move touches are typed, so sibling fields other lanes add
// survive a rewrite byte-for-byte.
export interface PendingSeedsDoc {
  arenas?: Record<string, unknown[]>
  [key: string]: unknown
}

// Pure: find the staged record for arena/productId, returning it with the document that
// remains after the move (the arena key is dropped once its list empties; the file itself is
// kept so its description and decision-record citations stay in place). Returns null when the
// product is not staged. Unit-tested in rankings-engine/__tests__/spike-engine.test.ts.
export function takeSeedRecord(
  seeds: PendingSeedsDoc,
  arena: string,
  productId: string,
): { record: Record<string, unknown>; remaining: PendingSeedsDoc } | null {
  const rows = seeds.arenas?.[arena]
  if (!Array.isArray(rows)) return null
  const idx = rows.findIndex(
    (r) => typeof r === 'object' && r !== null && (r as { id?: unknown }).id === productId,
  )
  if (idx === -1) return null
  const record = rows[idx] as Record<string, unknown>
  const left = rows.filter((_, i) => i !== idx)
  const arenas = { ...seeds.arenas }
  if (left.length > 0) arenas[arena] = left
  else delete arenas[arena]
  return { record, remaining: { ...seeds, arenas } }
}

// IO: validate the staged record against ProductSchema, append it to the arena roster, then
// remove it from the seeds file — in that order, so a crash between the two writes leaves a
// rostered-and-still-staged state the next invocation finishes (resumed: true) instead of a
// lost record. The validation throws before any write. `seedsFile`/`rosterFile` are
// parameters for the unit tests only; callers use the defaults.
export function moveSeedToRoster(
  arena: string,
  productId: string,
  dryRun = false,
  seedsFile = SEEDS_FILE,
  rosterFile?: string,
): { resumed: boolean } {
  const idRe = /^[a-z0-9][a-z0-9_-]*$/
  if (!idRe.test(arena) || !idRe.test(productId))
    throw new Error('spike-engine: --bring-up requires plain lowercase ids for --category and --product')
  const roster = rosterFile ?? path.join(DATA_DIR, arena, 'products.json')
  if (!fs.existsSync(roster))
    throw new Error(`spike-engine: no roster at ${roster} — --bring-up targets an existing arena only`)
  const seeds: PendingSeedsDoc = fs.existsSync(seedsFile)
    ? (JSON.parse(fs.readFileSync(seedsFile, 'utf8')) as PendingSeedsDoc)
    : { arenas: {} }
  const take = takeSeedRecord(seeds, arena, productId)
  const rosterRows = JSON.parse(fs.readFileSync(roster, 'utf8')) as Array<{ id?: unknown }>
  const rostered = rosterRows.some((p) => p.id === productId)
  if (!take && !rostered)
    throw new Error(`spike-engine: ${arena}/${productId} is neither staged in ${seedsFile} nor rostered — nothing to bring up`)
  if (!take && rostered)
    throw new Error(`spike-engine: ${arena}/${productId} is already rostered and not staged — run a plain spike pass without --bring-up`)
  ProductSchema.parse(take!.record)
  if (rostered) {
    // A prior move wrote the roster and stopped before rewriting the seeds file; finish it.
    if (!dryRun) writeJson(seedsFile, take!.remaining)
    return { resumed: true }
  }
  if (!dryRun) {
    rosterRows.push(take!.record)
    writeJson(roster, rosterRows)
    writeJson(seedsFile, take!.remaining)
  }
  return { resumed: false }
}

// ---------------------------------------------------------------------------
// The spike pass
// ---------------------------------------------------------------------------

async function fetchText(url: string): Promise<{ status: number; text: string } | null> {
  try {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), TIMEOUT_MS)
    const res = await fetch(url, {
      headers: { 'User-Agent': USER_AGENT },
      redirect: 'follow',
      signal: controller.signal,
    })
    const text = await res.text()
    clearTimeout(timer)
    return { status: res.status, text }
  } catch {
    return null
  }
}

function runStage(args: string[]): void {
  const res = spawnSync('pnpm', args, { cwd: ROOT, stdio: 'inherit' })
  if (res.status !== 0) throw new Error(`spike-engine: \`pnpm ${args.join(' ')}\` exited ${res.status}`)
}

interface PassResult {
  urlsAdded: string[]
  evidenceAdded: number
  cellsRejudged: number
  flipsKept: number
  flipsReverted: number
  note: string
}

async function spikeProduct(
  arena: string,
  productId: string,
  urlBudget: number,
  dryRun: boolean,
  bringUp = false,
): Promise<PassResult> {
  const arenaDir = path.join(DATA_DIR, arena)
  const productsFile = path.join(arenaDir, 'products.json')
  // Read raw (not schema-parsed) everywhere this function WRITES back: zod .parse() strips
  // unknown keys, and a queue engine must never silently drop fields other lanes added.
  const products = JSON.parse(fs.readFileSync(productsFile, 'utf8')) as Array<{
    id: string
    urls: { site?: string; docs?: string; extra?: string[] }
  }>
  const product = products.find((p) => p.id === productId)
  if (!product) throw new Error(`spike-engine: unknown product ${arena}/${productId}`)

  const evidenceFile = path.join(arenaDir, 'evidence', `${productId}.json`)
  const verdictsFile = path.join(arenaDir, 'verdicts.json')
  const oldEvidence = readJsonIf(EvidenceSchema.array(), evidenceFile) ?? []
  const oldEvidenceIds = new Set(oldEvidence.map((e) => e.id))
  const oldVerdicts: Verdict[] = fs.existsSync(verdictsFile)
    ? (JSON.parse(fs.readFileSync(verdictsFile, 'utf8')) as Verdict[])
    : []
  const oldByStory = new Map(oldVerdicts.filter((v) => v.productId === productId).map((v) => [v.storyId, v]))

  // 1. Discovery: the vendor's own llms.txt, on the docs origin — new same-domain URLs the
  //    product doesn't crawl yet, verified live (200) before they're appended.
  const notes: string[] = []
  const urlsAdded: string[] = []
  const docsUrl = product.urls.docs ?? product.urls.site
  if (docsUrl) {
    const origin = new URL(docsUrl).origin
    const llms = await fetchText(`${origin}/llms.txt`)
    if (llms && llms.status === 200 && /^#|\]\(http/m.test(llms.text)) {
      const existing = new Set<string>([
        ...(product.urls.extra ?? []),
        product.urls.site ?? '',
        product.urls.docs ?? '',
      ])
      const candidates = discoverUrlsFromLlmsTxt(llms.text, docsUrl, existing, urlBudget)
      for (const url of candidates) {
        const live = await fetchText(url)
        if (live && live.status === 200 && live.text.trim().length > 0) urlsAdded.push(url)
      }
      if (urlsAdded.length === 0) notes.push('llms.txt live; no new same-domain URLs beyond the crawled surface')
    } else {
      notes.push(`no llms.txt on ${origin} (recorded absence)`)
    }
  } else {
    notes.push('product has no docs/site URL — discovery skipped')
  }

  if (dryRun) {
    return {
      urlsAdded,
      evidenceAdded: 0,
      cellsRejudged: 0,
      flipsKept: 0,
      flipsReverted: 0,
      note: `dry run — would append ${urlsAdded.length} url(s); ${notes.join('; ') || 'discovery ok'}`,
    }
  }

  if (urlsAdded.length > 0) {
    product.urls.extra = [...(product.urls.extra ?? []), ...urlsAdded]
    writeJson(productsFile, products)
  }

  // 2. The existing pipeline does the actual work — crawl/extract/probe/judge all respect
  //    their own caches, so unchanged evidence costs no LLM calls.
  runStage(['tsx', 'rankings-engine/cli.ts', 'crawl', '--category', arena, '--product', productId])
  runStage(['tsx', 'rankings-engine/cli.ts', 'extract', '--category', arena, '--product', productId])
  // A first pass also collects community evidence, the stage the radar bring-up runs for new
  // products; re-spikes keep their narrower surface.
  if (bringUp) runStage(['tsx', 'rankings-engine/cli.ts', 'collect-community', '--category', arena, '--product', productId])
  runStage(['tsx', 'rankings-engine/cli.ts', 'probe', '--category', arena, '--product', productId])
  runStage(['tsx', 'rankings-engine/cli.ts', 'judge', '--category', arena, '--product', productId])
  runStage(['tsx', 'rankings-engine/cli.ts', 'judge', '--category', arena]) // reassemble verdicts.json
  // A first pass also extracts the vendor's own claims — partly for the product page, and
  // partly as the independent corroboration the bring-up credit guard below checks against.
  if (bringUp) runStage(['tsx', 'rankings-engine/cli.ts', 'claims', '--category', arena, '--product', productId])

  // 3. Churn policy over the fresh verdicts.
  const newEvidence = readJsonIf(EvidenceSchema.array(), evidenceFile) ?? []
  const currentEvidenceIds = new Set(newEvidence.map((e) => e.id))
  const evidenceAdded = newEvidence.filter((e) => !oldEvidenceIds.has(e.id)).length
  const newVerdicts: Verdict[] = fs.existsSync(verdictsFile)
    ? (JSON.parse(fs.readFileSync(verdictsFile, 'utf8')) as Verdict[])
    : []
  let flipsKept = 0
  let flipsReverted = 0
  let cellsRejudged = 0
  const settled = newVerdicts.map((v) => {
    if (v.productId !== productId) return v
    const old = oldByStory.get(v.storyId)
    const decision = churnDecision(old, v, oldEvidenceIds, currentEvidenceIds)
    if (decision === 'unchanged') return v
    cellsRejudged++
    if (decision === 'keep') {
      flipsKept++
      return v
    }
    flipsReverted++
    console.log(`REVERT ${arena}/${productId}:${v.storyId} ${v.verdict}/q${v.quality} -> ${old!.verdict}/q${old!.quality} (no new citation)`)
    // Patch the judge cache too (same mechanics as revert-churn-*-wave.ts): keep the current
    // hash, restore the old verdict, so the next judge run doesn't resurrect the churn.
    const cacheFile = path.join(ROOT, 'rankings-engine', 'cache', 'judge', arena, productId, `${v.storyId}.json`)
    if (fs.existsSync(cacheFile)) {
      // Spread the cached entry so sibling fields (hash, keyVersion) survive the rewrite.
      const cached = JSON.parse(fs.readFileSync(cacheFile, 'utf8')) as Record<string, unknown>
      writeJson(cacheFile, { ...cached, verdict: old })
    }
    return old!
  })
  writeJson(verdictsFile, settled)

  // 3b. Bring-up credit guard (see bringupUncorroboratedCredits): vendor-prose-only credit
  // without a matching vendor claim fails the run here, before derive and before any PR.
  // A missing claims file reads as zero claims, so the guard fails closed.
  if (bringUp) {
    const claims = readJsonIf(ClaimsArraySchema, path.join(arenaDir, 'claims', `${productId}.json`)) ?? []
    const uncorroborated = bringupUncorroboratedCredits(settled, productId, newEvidence, claims)
    if (uncorroborated.length > 0) {
      throw new Error(
        `spike-engine: bring-up for ${arena}/${productId} proposes vendor-prose-only credit with no matching vendor claim for: ${uncorroborated.join(', ')}. `
        + 'The judged pass is not publishable; review those cells against the partial-credit boundary, correct the evidence or verdicts, then re-dispatch.',
      )
    }
  }

  // 4. Re-derive and refresh intervals from the settled matrix. A first pass also fetches the
  //    product's logo, again matching the radar bring-up.
  runStage(['tsx', 'rankings-engine/cli.ts', 'derive', '--category', arena])
  if (bringUp) runStage(['tsx', 'rankings-engine/cli.ts', 'logos', '--category', arena, '--product', productId])
  runStage(['tsx', 'rankings-engine/scripts/compute-confidence-intervals.ts', '--category', arena])

  if (bringUp) notes.unshift('bring-up: first judge pass, every cell is new (no churn baseline)')
  return {
    urlsAdded,
    evidenceAdded,
    cellsRejudged,
    flipsKept,
    flipsReverted,
    note: notes.join('; ') || 'full pass complete',
  }
}

// ---------------------------------------------------------------------------
// The category pass
// ---------------------------------------------------------------------------

// The keyed stages a category pass runs before the churn settle, in order — the scoped
// sequence without --product scoping (a category-wide `judge` both judges and reassembles
// verdicts.json, so the scoped path's second judge call has no counterpart here). Exported
// for the unit tests.
export function categoryStagePlan(arena: string): string[][] {
  return ['crawl', 'extract', 'probe', 'judge'].map((s) => [
    'tsx',
    'rankings-engine/cli.ts',
    s,
    '--category',
    arena,
  ])
}

// One keyed pass over the whole arena (see the contract comment at the top: this is the pass
// that clears arena-wide judge-cache staleness, which a scoped run fails closed on). No
// llms.txt discovery and no bring-up stages; the churn policy and its cache patching are the
// same mechanics as spikeProduct, applied per product against each product's own pre-pass
// baseline. `arenaDir`/`stage`/`judgeCacheDir` are parameters for the unit tests only;
// callers use the defaults.
export async function spikeCategory(
  arena: string,
  dryRun: boolean,
  arenaDir = path.join(DATA_DIR, arena),
  stage: (args: string[]) => void = runStage,
  judgeCacheDir = path.join(ROOT, 'rankings-engine', 'cache', 'judge'),
): Promise<PassResult> {
  const productsFile = path.join(arenaDir, 'products.json')
  if (!fs.existsSync(productsFile)) throw new Error(`spike-engine: no roster at ${productsFile}`)
  const products = JSON.parse(fs.readFileSync(productsFile, 'utf8')) as Array<{ id: string }>
  const verdictsFile = path.join(arenaDir, 'verdicts.json')

  const oldEvidenceIds = new Map<string, Set<string>>()
  for (const p of products) {
    const ev = readJsonIf(EvidenceSchema.array(), path.join(arenaDir, 'evidence', `${p.id}.json`)) ?? []
    oldEvidenceIds.set(p.id, new Set(ev.map((e) => e.id)))
  }
  const oldVerdicts: Verdict[] = fs.existsSync(verdictsFile)
    ? (JSON.parse(fs.readFileSync(verdictsFile, 'utf8')) as Verdict[])
    : []
  const oldByCell = new Map(oldVerdicts.map((v) => [`${v.productId}/${v.storyId}`, v]))

  if (dryRun) {
    return {
      urlsAdded: [],
      evidenceAdded: 0,
      cellsRejudged: 0,
      flipsKept: 0,
      flipsReverted: 0,
      note: `dry run — would run the category-wide keyed pass over ${products.length} product(s) in ${arena}`,
    }
  }

  for (const args of categoryStagePlan(arena)) stage(args)

  // Churn policy over the fresh verdicts, per product.
  const currentEvidenceIds = new Map<string, Set<string>>()
  let evidenceAdded = 0
  for (const p of products) {
    const ev = readJsonIf(EvidenceSchema.array(), path.join(arenaDir, 'evidence', `${p.id}.json`)) ?? []
    const ids = new Set(ev.map((e) => e.id))
    currentEvidenceIds.set(p.id, ids)
    const before = oldEvidenceIds.get(p.id) ?? new Set<string>()
    for (const id of ids) if (!before.has(id)) evidenceAdded++
  }
  const rostered = new Set(products.map((p) => p.id))
  const newVerdicts: Verdict[] = fs.existsSync(verdictsFile)
    ? (JSON.parse(fs.readFileSync(verdictsFile, 'utf8')) as Verdict[])
    : []
  let flipsKept = 0
  let flipsReverted = 0
  let cellsRejudged = 0
  const settled = newVerdicts.map((v) => {
    if (!rostered.has(v.productId)) return v
    const old = oldByCell.get(`${v.productId}/${v.storyId}`)
    const decision = churnDecision(
      old,
      v,
      oldEvidenceIds.get(v.productId) ?? new Set<string>(),
      currentEvidenceIds.get(v.productId) ?? new Set<string>(),
    )
    if (decision === 'unchanged') return v
    cellsRejudged++
    if (decision === 'keep') {
      flipsKept++
      return v
    }
    flipsReverted++
    console.log(`REVERT ${arena}/${v.productId}:${v.storyId} ${v.verdict}/q${v.quality} -> ${old!.verdict}/q${old!.quality} (no new citation)`)
    // Patch the judge cache (same mechanics as spikeProduct): keep the current hash, restore
    // the old verdict, so the next judge run doesn't resurrect the churn. This is how a
    // category pass clears stale caches without moving settled verdicts.
    const cacheFile = path.join(judgeCacheDir, arena, v.productId, `${v.storyId}.json`)
    if (fs.existsSync(cacheFile)) {
      const cached = JSON.parse(fs.readFileSync(cacheFile, 'utf8')) as Record<string, unknown>
      writeJson(cacheFile, { ...cached, verdict: old })
    }
    return old!
  })
  writeJson(verdictsFile, settled)

  stage(['tsx', 'rankings-engine/cli.ts', 'derive', '--category', arena])
  stage(['tsx', 'rankings-engine/scripts/compute-confidence-intervals.ts', '--category', arena])

  return {
    urlsAdded: [],
    evidenceAdded,
    cellsRejudged,
    flipsKept,
    flipsReverted,
    note: `category-wide keyed pass over ${products.length} product(s); counts are arena totals; discovery stays with scoped spikes`,
  }
}

// ---------------------------------------------------------------------------
// Issue body (work-queue markdown, same pattern as staleness-scan/yc-coverage)
// ---------------------------------------------------------------------------

export function buildIssueBody(queue: SpikeQueue, top = 10): string {
  const lines = [
    `# Spike queue — ${queue.generatedAt}`,
    '',
    'Ranked by staleness × popularity × founder priority (work prioritization only).',
    '',
    '| # | product | arena | priority | staleness | last spiked | status |',
    '|---|---------|-------|----------|-----------|-------------|--------|',
  ]
  queue.queue.slice(0, top).forEach((e, i) => {
    lines.push(
      `| ${i + 1} | ${e.name} | ${e.arena} | ${e.priority} | ${e.components.staleness} | ${e.lastSpiked ?? 'never'} | ${e.status} |`,
    )
  })
  return lines.join('\n') + '\n'
}

// ---------------------------------------------------------------------------
// CLI
// ---------------------------------------------------------------------------

interface Args {
  process: boolean
  bringUp: boolean
  category?: string
  product?: string
  budgetUrls: number
  dryRun: boolean
  issueBody?: string
}

export function parseArgs(argv: string[]): Args {
  const args: Args = { process: false, bringUp: false, budgetUrls: DEFAULT_URL_BUDGET, dryRun: false }
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]
    if (a === '--process') args.process = true
    else if (a === '--bring-up') args.bringUp = true
    else if (a === '--dry-run') args.dryRun = true
    else if (a === '--category' || a === '--product') {
      const value = argv[++i]
      if (!value?.trim() || value.startsWith('--')) {
        throw new Error(`spike-engine: ${a} requires a value`)
      }
      if (a === '--category') args.category = value
      else args.product = value
    } else if (a === '--budget-urls') args.budgetUrls = Number(argv[++i])
    else if (a === '--issue-body') args.issueBody = argv[++i]
    else throw new Error(`spike-engine: unknown arg ${a}`)
  }
  if (!Number.isFinite(args.budgetUrls) || args.budgetUrls < 0) throw new Error('spike-engine: bad --budget-urls')
  if (args.product && !args.category)
    throw new Error('spike-engine: --product requires --category (--category alone runs the whole arena)')
  if (args.bringUp && !args.process) throw new Error('spike-engine: --bring-up requires --process')
  if (args.bringUp && (!args.category || !args.product))
    throw new Error('spike-engine: --bring-up requires an explicit --category and --product')
  return args
}

async function run(): Promise<void> {
  const args = parseArgs(process.argv.slice(2))
  const now = new Date()

  if (args.bringUp) {
    if (!process.env.ANTHROPIC_API_KEY && !args.dryRun) {
      // Checked before the move: a keyless run must not leave a rostered-but-unjudged product.
      throw new Error('spike-engine: --bring-up needs ANTHROPIC_API_KEY (the moved product must be judged in the same run)')
    }
    // The target lives only in the seeds file, so move it into the roster before the queue
    // rebuild: a fresh roster row with no evidence ranks maximally stale and due.
    const moved = moveSeedToRoster(args.category!, args.product!, args.dryRun)
    if (args.dryRun) {
      console.log(`spike-engine: dry run — ${args.category}/${args.product} is staged and schema-valid; no writes`)
      return
    }
    console.log(
      `spike-engine: bring-up — moved ${args.category}/${args.product} from ${path.relative(ROOT, SEEDS_FILE)} into the roster` +
        (moved.resumed ? ' (finished a previously interrupted move)' : ''),
    )
  }

  let queue = rebuildQueue(now, args.dryRun)
  console.log(`spike-engine: queue ranked — ${queue.queue.length} products, top: ${queue.queue[0]?.arena}/${queue.queue[0]?.productId} @ ${queue.queue[0]?.priority}`)

  if (args.process) {
    if (!process.env.ANTHROPIC_API_KEY && !args.dryRun) {
      throw new Error('spike-engine: --process needs ANTHROPIC_API_KEY (a pass appends evidence and must re-judge in the same run)')
    }
    if (args.category && !args.product) {
      // Category pass: the whole arena in one keyed run (see the contract comment at the top).
      const entries = queue.queue.filter((e) => e.arena === args.category)
      if (entries.length === 0)
        throw new Error(`spike-engine: no queue entries for arena ${args.category} — unknown or unjudged arena`)
      console.log(`spike-engine: category pass over ${args.category} (${entries.length} products)`)
      let result: PassResult
      try {
        result = await spikeCategory(args.category, args.dryRun)
      } catch (err) {
        if (!args.dryRun) {
          for (const e of entries) {
            e.status = 'error'
            e.lastRun = {
              at: now.toISOString(),
              urlsAdded: [],
              evidenceAdded: 0,
              cellsRejudged: 0,
              flipsKept: 0,
              flipsReverted: 0,
              note: `category pass failed: ${err instanceof Error ? err.message : String(err)}`,
            }
          }
          writeJson(QUEUE_FILE, queue)
        }
        throw err
      }
      if (!args.dryRun) {
        for (const e of entries) {
          e.lastSpiked = now.toISOString()
          e.status = 'spiked'
          e.lastRun = { at: now.toISOString(), ...result }
        }
        writeJson(QUEUE_FILE, queue)
        queue = rebuildQueue(new Date(), false)
      }
      console.log(
        `spike-engine: ${args.category} category pass — +${result.evidenceAdded} evidence, ${result.cellsRejudged} cells moved (${result.flipsKept} kept, ${result.flipsReverted} reverted)`,
      )
    } else {
      const target = args.category
        ? queue.queue.find((e) => e.arena === args.category && e.productId === args.product)
        : queue.queue.find((e) => e.status === 'due')
      if (!target) {
        console.log('spike-engine: nothing due — done.')
        return
      }
      console.log(`spike-engine: spiking ${target.arena}/${target.productId} (priority ${target.priority})`)
      let result: PassResult
      try {
        result = await spikeProduct(target.arena, target.productId, args.budgetUrls, args.dryRun, args.bringUp)
      } catch (err) {
        if (!args.dryRun) {
          target.status = 'error'
          target.lastRun = {
            at: now.toISOString(),
            urlsAdded: [],
            evidenceAdded: 0,
            cellsRejudged: 0,
            flipsKept: 0,
            flipsReverted: 0,
            note: `pass failed: ${err instanceof Error ? err.message : String(err)}`,
          }
          writeJson(QUEUE_FILE, queue)
        }
        throw err
      }
      if (!args.dryRun) {
        // Re-rank with the pass recorded: staleness signals moved, so rebuild from disk.
        target.lastSpiked = now.toISOString()
        target.status = 'spiked'
        target.lastRun = { at: now.toISOString(), ...result }
        writeJson(QUEUE_FILE, queue)
        queue = rebuildQueue(new Date(), false)
      }
      console.log(
        `spike-engine: ${target.arena}/${target.productId} — +${result.urlsAdded.length} urls, +${result.evidenceAdded} evidence, ${result.cellsRejudged} cells moved (${result.flipsKept} kept, ${result.flipsReverted} reverted)`,
      )
    }
  }

  if (args.issueBody) {
    fs.writeFileSync(args.issueBody, buildIssueBody(queue))
    console.log(`spike-engine: issue body written to ${args.issueBody}`)
  }
}

if (require.main === module) {
  run()
    .then(() => {
      // Same force-exit as rankings-engine/cli.ts: kept-alive HTTP sessions from the discovery
      // fetches (seen live on docs.mem0.ai, 2026-09-15) hold the event loop open after all
      // work is written; all writes above are synchronous.
      setImmediate(() => process.exit(0))
    })
    .catch((err) => {
      console.error(err)
      process.exit(1)
    })
}
