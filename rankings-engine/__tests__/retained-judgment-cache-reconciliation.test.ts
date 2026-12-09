import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { afterEach, describe, expect, it } from 'vitest'
import type { Evidence, Story, Verdict } from '../../lib/schemas'
import { CELL_HASH_VERSION, PROMPT_VERSION, cellHash } from '../stages/judge'
import { prepareRetainedRepair, reconcileRefresh, ReconciliationError } from '../refresh-reconciliation'
import { reconcileRetainedJudgmentCaches } from '../scripts/reconcile-retained-judgment-caches-2026-12-09'

const storyA: Story = { id: 'story-a', title: 'Install dependencies', persona: 'developer', theme: 'core', group: 'core', weight: 2 }
const storyB: Story = { id: 'story-b', title: 'Recover a lost phone', persona: 'developer', theme: 'core', group: 'core', weight: 2 }
const evidence: Evidence = { id: 'old', tier: 'claimed-docs', url: 'https://example.invalid/docs', excerpt: 'Install dependencies with the CLI.', fetchedAt: '2026-11-01T00:00:00Z' }
const rowFor = (story: Story): Verdict => ({ productId: 'vendor', storyId: story.id, verdict: 'partial', quality: 5, confidence: 'high', rationale: 'missing for 10: independent corroboration', evidenceIds: ['old'], support: { subject: story.title, relation: 'direct', coverage: 'partial', citations: [{ evidenceId: 'old', quote: evidence.excerpt }] } })
const oldA = rowFor(storyA)
const oldB = rowFor(storyB)
const proposal: Verdict = { ...oldA, quality: 7, confidence: 'low', rationale: 'New wording; missing for 10: more documentation' }
const proposalB: Verdict = { ...oldB, quality: 7, confidence: 'low', rationale: 'New wording; missing for 10: more documentation' }

const roots: string[] = []
afterEach(() => { for (const root of roots.splice(0)) fs.rmSync(root, { recursive: true, force: true, maxRetries: 3 }) })

function fixture(refreshed: Verdict[] = [proposal, oldB], expectedRetained: string[] = ['vendor:story-a']) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'retained-cache-reconciliation-')); roots.push(root)
  const git = (...args: string[]) => execFileSync('git', args, { cwd: root, encoding: 'utf8', stdio: 'pipe' }).trim()
  const write = (file: string, value: unknown) => { const target = path.join(root, file); fs.mkdirSync(path.dirname(target), { recursive: true }); fs.writeFileSync(target, JSON.stringify(value, null, 2) + '\n') }
  const read = (file: string) => JSON.parse(fs.readFileSync(path.join(root, file), 'utf8'))
  const bytes = (file: string) => fs.readFileSync(path.join(root, file), 'utf8')
  const dir = 'open-rankings/test'
  const cacheA = 'rankings-engine/cache/judge/test/vendor/story-a.json'
  const cacheB = 'rankings-engine/cache/judge/test/vendor/story-b.json'
  const ledger = 'rankings-engine/cache/refresh-retention/test/decisions.json'
  const save = (rows: Verdict[], pack = [evidence]) => {
    write(`${dir}/evidence/vendor.json`, pack)
    write(`${dir}/verdicts.json`, rows)
    write(cacheA, { hash: cellHash(storyA, pack, PROMPT_VERSION), keyVersion: CELL_HASH_VERSION, verdict: rows.find(r => r.storyId === 'story-a'), transport: 'mock' })
    write(cacheB, { hash: cellHash(storyB, pack, PROMPT_VERSION), keyVersion: CELL_HASH_VERSION, verdict: rows.find(r => r.storyId === 'story-b') })
  }
  git('init', '-q'); git('config', 'user.email', 'fixture@example.invalid'); git('config', 'user.name', 'Fixture')
  write(`${dir}/products.json`, [{ id: 'vendor', name: 'Vendor', vendor: 'Vendor', type: 'commercial', urls: { site: 'https://example.invalid' } }])
  write(`${dir}/stories.json`, [storyA, storyB])
  save([oldA, oldB])
  git('add', '.'); git('commit', '-qm', 'fixture')
  const baseline = git('rev-parse', 'HEAD')
  // A refresh re-rolls cells without new support; reconciliation retains the
  // published grades and records the divergent raw caches in the retention ledger.
  save(refreshed)
  const report = reconcileRefresh({ arena: 'test', baseline, root })
  expect(report.retained).toEqual(expectedRetained)
  const run = (write = true) => reconcileRetainedJudgmentCaches({ arena: 'test', root, write })
  const commit = () => { git('add', '.'); git('commit', '-qm', 'state'); return git('rev-parse', 'HEAD') }
  return { root, read, bytes, write, save, commit, dir, cacheA, cacheB, ledger, baseline, run }
}

describe('retained judgment cache reconciliation', { timeout: 60000 }, () => {
  it('patches the mismatched retained cell to the published row and settles the ledger', () => {
    const f = fixture()
    const verdictsBefore = f.bytes(`${f.dir}/verdicts.json`)
    const hashBefore = f.read(f.cacheA).hash
    const report = f.run()
    expect(report.patched).toEqual(['vendor:story-a'])
    expect(report.hashValid).toEqual(['vendor:story-a'])
    expect(report.settled).toEqual([])
    expect(report.ledgerRewritten).toBe(true)
    const cache = f.read(f.cacheA)
    expect(cache.verdict).toEqual(oldA)
    expect(cache.hash).toBe(hashBefore)
    expect(cache.transport).toBe('mock')
    expect(f.bytes(`${f.dir}/verdicts.json`)).toBe(verdictsBefore)
    expect(f.read(f.ledger).retained).toEqual([])
    // The rewritten ledger must satisfy the engine's own retained-repair
    // authentication: identity matches the aligned snapshot and every cell's raw
    // cache now proves its published row.
    const candidate = (file: string) => fs.existsSync(path.join(f.root, file)) ? fs.readFileSync(path.join(f.root, file), 'utf8') : null
    expect(() => prepareRetainedRepair({ arena: 'test', main: f.baseline, candidate, targets: [], root: f.root })).not.toThrow()
  })
  it('reports the plan on a dry run without writing', () => {
    const f = fixture()
    const before = [f.cacheA, f.cacheB, f.ledger, `${f.dir}/verdicts.json`].map(f.bytes)
    const report = f.run(false)
    expect(report.patched).toEqual(['vendor:story-a'])
    expect(report.ledgerRewritten).toBe(true)
    expect([f.cacheA, f.cacheB, f.ledger, `${f.dir}/verdicts.json`].map(f.bytes)).toEqual(before)
  })
  it('refuses to touch a mismatched cell that has no retention decision', () => {
    const f = fixture()
    // story-b was never retained; a tampered raw cache on it is outside this
    // script's authority and stays untouched.
    const tampered = f.read(f.cacheB)
    tampered.verdict = { ...oldB, quality: 9, rationale: 'missing for 10: one minor gap' }
    f.write(f.cacheB, tampered)
    const cacheBefore = f.bytes(f.cacheB)
    const report = f.run()
    expect(report.patched).toEqual(['vendor:story-a'])
    expect(report.outsideRetention).toEqual(['vendor:story-b'])
    expect(f.bytes(f.cacheB)).toBe(cacheBefore)
  })
  it('writes nothing when any retained cell fails validation (plan before write)', () => {
    const f = fixture([proposal, proposalB], ['vendor:story-a', 'vendor:story-b'])
    fs.rmSync(path.join(f.root, f.cacheB))
    const cacheBefore = f.bytes(f.cacheA)
    const ledgerBefore = f.bytes(f.ledger)
    expect(() => f.run()).toThrow('Retained cell has no raw judge cache: vendor:story-b')
    expect(f.bytes(f.cacheA)).toBe(cacheBefore)
    expect(f.bytes(f.ledger)).toBe(ledgerBefore)
  })
  it('fails closed, exactly as before alignment, when a stale-hash cell re-rolls unsupported later', () => {
    // A retained cell of a product whose pack changed after retention carries a stale
    // cache hash. Alignment patches its verdict for the recount but cannot settle it;
    // the pending re-judge re-rolls it. If a re-roll flips the grade without new
    // support before reconciliation can prove an origin, scheduled reconciliation
    // blocks the cell instead of accepting the flip, the same outcome the stale
    // divergent cache produced before alignment.
    const f = fixture()
    const extra: Evidence = { ...evidence, id: 'extra', url: 'https://example.invalid/extra', excerpt: 'Dependencies install offline as well.' }
    const pack = [evidence, extra]
    f.write(`${f.dir}/evidence/vendor.json`, pack)
    const report = f.run()
    expect(report.hashStale).toEqual(['vendor:story-a'])
    const aligned = f.commit()
    // The simulated re-judge writes fresh caches under the new pack: story-b keeps its
    // published row, story-a re-rolls to the old proposal citing no new support.
    f.write(f.cacheA, { hash: cellHash(storyA, pack, PROMPT_VERSION), keyVersion: CELL_HASH_VERSION, verdict: proposal })
    f.write(f.cacheB, { hash: cellHash(storyB, pack, PROMPT_VERSION), keyVersion: CELL_HASH_VERSION, verdict: oldB })
    f.write(`${f.dir}/verdicts.json`, [proposal, oldB])
    let blocked: Array<{ cell: string; reason: string }> = []
    try { reconcileRefresh({ arena: 'test', baseline: aligned, root: f.root }); throw new Error('Expected failure') } catch (error) {
      expect(error).toBeInstanceOf(ReconciliationError)
      blocked = (error as ReconciliationError).report.blocked
    }
    expect(blocked).toMatchObject([{ cell: 'vendor:story-a', reason: expect.stringContaining('Missing retained baseline origin') }])
  })
  it('is idempotent: a second run patches nothing and leaves every byte in place', () => {
    const f = fixture()
    f.run()
    const after = [f.cacheA, f.cacheB, f.ledger, `${f.dir}/verdicts.json`].map(f.bytes)
    const second = f.run()
    expect(second.patched).toEqual([])
    // The first run emptied the ledger, so no cell is retained any more.
    expect(second.settled).toEqual([])
    expect(second.ledgerRewritten).toBe(false)
    expect([f.cacheA, f.cacheB, f.ledger, `${f.dir}/verdicts.json`].map(f.bytes)).toEqual(after)
  })
})
