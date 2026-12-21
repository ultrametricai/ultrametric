import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { afterEach, describe, expect, it } from 'vitest'
import { VerdictSchema, type Evidence, type Story, type Verdict } from '../../lib/schemas'
import { CELL_HASH_VERSION, PROMPT_VERSION, cellHash } from '../stages/judge'
import { judgeResponseDigest, prepareRetainedRepair, reconcileRefresh, rowDigest } from '../refresh-reconciliation'
import { settleRetainedJudgmentCaches } from '../scripts/repair-retained-judgment-caches-2026-12-21'

const story: Story = { id: 'story', title: 'Install dependencies', persona: 'developer', theme: 'core', group: 'core', weight: 2 }
const evidence: Evidence = { id: 'old', tier: 'claimed-docs', url: 'https://example.invalid/docs', excerpt: 'Install dependencies with the CLI.', fetchedAt: '2026-11-01T00:00:00Z' }
const rowFor = (productId: string): Verdict => ({ productId, storyId: 'story', verdict: 'partial', quality: 5, confidence: 'high', rationale: 'missing for 10: independent corroboration', evidenceIds: ['old'], support: { subject: story.title, relation: 'direct', coverage: 'partial', citations: [{ evidenceId: 'old', quote: evidence.excerpt }] } })
const reroll = (row: Verdict, rationale = 'New wording; missing for 10: more documentation'): Verdict => ({ ...row, quality: 7, confidence: 'low', rationale })

const roots: string[] = []
afterEach(() => { for (const root of roots.splice(0)) fs.rmSync(root, { recursive: true, force: true, maxRetries: 3 }) })

function fixture({ products = ['vendor', 'rival'], flips = ['vendor'], affiliated = [] as string[] } = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'retained-cache-repair-')); roots.push(root)
  const git = (...args: string[]) => execFileSync('git', args, { cwd: root, encoding: 'utf8', stdio: 'pipe' }).trim()
  const write = (file: string, value: unknown) => { const target = path.join(root, file); fs.mkdirSync(path.dirname(target), { recursive: true }); fs.writeFileSync(target, JSON.stringify(value, null, 2) + '\n') }
  const read = (file: string) => JSON.parse(fs.readFileSync(path.join(root, file), 'utf8'))
  const bytes = (file: string) => fs.readFileSync(path.join(root, file), 'utf8')
  const dir = 'open-rankings/test'
  const ledger = 'rankings-engine/cache/refresh-retention/test/decisions.json'
  const cachePath = (productId: string) => `rankings-engine/cache/judge/test/${productId}/story.json`
  const saveCell = (row: Verdict, pack: Evidence[] = [evidence], extra: Record<string, unknown> = {}) =>
    write(cachePath(row.productId), { hash: cellHash(story, pack, PROMPT_VERSION), keyVersion: CELL_HASH_VERSION, verdict: row, ...extra })
  git('init', '-qb', 'main'); git('config', 'user.email', 'fixture@example.invalid'); git('config', 'user.name', 'Fixture')
  write(`${dir}/products.json`, products.map(id => ({
    id, name: id, vendor: id, type: 'commercial', urls: { site: 'https://example.invalid' },
    ...(affiliated.includes(id) ? { affiliation: 'Built by the maintainers of this site.' } : {}),
  })))
  write(`${dir}/stories.json`, [story])
  for (const id of products) write(`${dir}/evidence/${id}.json`, [evidence])
  write(`${dir}/verdicts.json`, products.map(rowFor))
  for (const id of products) saveCell(rowFor(id), [evidence], id === 'vendor' ? { transport: 'mock' } : {})
  git('add', '.'); git('commit', '-qm', 'baseline')
  const baseline = git('rev-parse', 'HEAD')
  // A refresh re-rolls the flipped cells without new support; reconciliation retains
  // the published grades and records the divergent raw caches in the retention ledger.
  const refreshed = products.map(id => flips.includes(id) ? reroll(rowFor(id)) : rowFor(id))
  write(`${dir}/verdicts.json`, refreshed)
  for (const row of refreshed) saveCell(row, [evidence], row.productId === 'vendor' ? { transport: 'mock' } : {})
  const report = reconcileRefresh({ arena: 'test', baseline, root })
  expect(report.retained).toEqual(flips.map(id => `${id}:story`))
  const commit = (message = 'state') => { git('add', '.'); git('commit', '-qm', message); return git('rev-parse', 'HEAD') }
  const run = (main: string, writeFiles = true) => settleRetainedJudgmentCaches({ arenas: ['test'], root, main, write: writeFiles })[0]
  const candidate = (file: string) => fs.existsSync(path.join(root, file)) ? fs.readFileSync(path.join(root, file), 'utf8') : null
  return { root, git, read, bytes, write, saveCell, commit, run, candidate, dir, ledger, cachePath, baseline }
}

describe('retained judgment cache settlement', { timeout: 60000 }, () => {
  it('settles a verified retained cell: published row live, raw response archived, ledger corrected', () => {
    const f = fixture()
    const head = f.commit('retention')
    const verdictsBefore = f.bytes(`${f.dir}/verdicts.json`)
    const original = f.read(f.cachePath('vendor'))
    const report = f.run(head)
    expect(report.settled).toEqual(['vendor:story'])
    expect(report.pendingStale).toEqual([])
    expect(report.unverifiable).toEqual([])
    expect(report.ledgerRewritten).toBe(true)
    const cache = f.read(f.cachePath('vendor'))
    expect(cache.verdict).toEqual(rowFor('vendor'))
    expect(cache.hash).toBe(original.hash)
    expect(cache.keyVersion).toBe(original.keyVersion)
    expect(cache.transport).toBe('mock')
    expect(cache.superseded).toEqual([{
      hash: original.hash, keyVersion: original.keyVersion, verdict: reroll(rowFor('vendor')),
      supersededOn: '2026-12-21', supersededBy: 'repair-retained-judgment-caches-2026-12-21',
      reason: 'refresh-retention: rejected re-roll proposal displaced by the retained published row',
      publishedState: head,
    }])
    expect(f.bytes(`${f.dir}/verdicts.json`)).toBe(verdictsBefore)
    const ledger = f.read(f.ledger)
    expect(ledger.retained).toEqual([])
    expect(ledger.settled).toEqual([{
      cell: 'vendor:story', origin: f.baseline, decisionBaseline: f.baseline, publishedState: head,
      // The digest pins the parsed row (schema key order), matching the engine's own reads.
      rowSha256: rowDigest(VerdictSchema.parse(rowFor('vendor'))), rawSha256: judgeResponseDigest(original),
      verification: `verifyRetainedDecision@${head} repair-retained-judgment-caches-2026-12-21`,
    }])
    // The corrected ledger satisfies the engine's own repair authentication, including
    // the new settled-entry verification.
    const plan = prepareRetainedRepair({ arena: 'test', main: head, candidate: f.candidate, targets: [], root: f.root })!
    expect(plan.cells.size).toBe(0)
  })

  it('reports the plan on a dry run without writing', () => {
    const f = fixture()
    const head = f.commit('retention')
    const files = [f.cachePath('vendor'), f.cachePath('rival'), f.ledger, `${f.dir}/verdicts.json`]
    const before = files.map(f.bytes)
    const report = f.run(head, false)
    expect(report.settled).toEqual(['vendor:story'])
    expect(report.ledgerRewritten).toBe(true)
    expect(files.map(f.bytes)).toEqual(before)
  })

  it('is idempotent: a second run settles nothing and leaves every byte in place', () => {
    const f = fixture()
    const head = f.commit('retention')
    f.run(head)
    const files = [f.cachePath('vendor'), f.cachePath('rival'), f.ledger, `${f.dir}/verdicts.json`]
    const after = files.map(f.bytes)
    const second = f.run(head)
    expect(second.settled).toEqual([])
    expect(second.ledgerRewritten).toBe(false)
    expect(files.map(f.bytes)).toEqual(after)
  })

  it('leaves a stale-hash retained cell fail-closed, pending its keyed re-judge', () => {
    const f = fixture({ flips: ['vendor', 'rival'] })
    // Evidence appended after retention makes rival's cache hash stale.
    const extra: Evidence = { ...evidence, id: 'extra', url: 'https://example.invalid/extra', excerpt: 'Dependencies install offline as well.' }
    f.write(`${f.dir}/evidence/rival.json`, [evidence, extra])
    const head = f.commit('retention')
    const rivalBefore = f.bytes(f.cachePath('rival'))
    const report = f.run(head)
    expect(report.settled).toEqual(['vendor:story'])
    expect(report.pendingStale).toEqual(['rival:story'])
    expect(f.bytes(f.cachePath('rival'))).toBe(rivalBefore)
    const ledger = f.read(f.ledger)
    expect(ledger.retained).toEqual([{ cell: 'rival:story', origin: f.baseline, decisionBaseline: f.baseline }])
    expect(ledger.settled.map((entry: { cell: string }) => entry.cell)).toEqual(['vendor:story'])
  })

  it('leaves retained cells of founder-affiliated products to the founder', () => {
    const f = fixture({ products: ['vendor', 'affil'], flips: ['vendor', 'affil'], affiliated: ['affil'] })
    const head = f.commit('retention')
    const affilBefore = f.bytes(f.cachePath('affil'))
    const report = f.run(head)
    expect(report.settled).toEqual(['vendor:story'])
    expect(report.founderOnly).toEqual(['affil:story'])
    expect(f.bytes(f.cachePath('affil'))).toBe(affilBefore)
    expect(f.read(f.ledger).retained).toEqual([{ cell: 'affil:story', origin: f.baseline, decisionBaseline: f.baseline }])
  })

  it('reports a mismatched cell without a retention decision and leaves it untouched', () => {
    const f = fixture()
    // rival was never retained; a tampered raw cache on it is outside this script's authority.
    const tampered = f.read(f.cachePath('rival'))
    tampered.verdict = { ...rowFor('rival'), quality: 9, rationale: 'missing for 10: one minor gap' }
    f.write(f.cachePath('rival'), tampered)
    const head = f.commit('retention')
    const rivalBefore = f.bytes(f.cachePath('rival'))
    const report = f.run(head)
    expect(report.settled).toEqual(['vendor:story'])
    expect(report.outsideRetention).toEqual(['rival:story'])
    expect(f.bytes(f.cachePath('rival'))).toBe(rivalBefore)
  })

  it('keeps an unprovable retained entry fail-closed instead of settling it', () => {
    const f = fixture()
    const forged = f.read(f.ledger)
    forged.retained[0].origin = '0'.repeat(40)
    f.write(f.ledger, forged)
    const head = f.commit('retention')
    const before = [f.cachePath('vendor'), f.ledger].map(f.bytes)
    const report = f.run(head)
    expect(report.settled).toEqual([])
    expect(report.unverifiable).toMatchObject([{ cell: 'vendor:story' }])
    expect([f.cachePath('vendor'), f.ledger].map(f.bytes)).toEqual(before)
  })

  it('writes nothing when any retained cell fails validation (plan before write)', () => {
    const f = fixture({ flips: ['vendor', 'rival'] })
    f.commit('retention')
    const head = f.git('rev-parse', 'HEAD')
    fs.rmSync(path.join(f.root, f.cachePath('rival')))
    const cacheBefore = f.bytes(f.cachePath('vendor'))
    const ledgerBefore = f.bytes(f.ledger)
    expect(() => f.run(head)).toThrow('Retained cell has no raw judge cache: rival:story')
    expect(f.bytes(f.cachePath('vendor'))).toBe(cacheBefore)
    expect(f.bytes(f.ledger)).toBe(ledgerBefore)
  })

  it('checks the ledger temporary path before replacing any caches', () => {
    const f = fixture()
    const head = f.commit('retention')
    fs.mkdirSync(path.join(f.root, `${f.ledger}.tmp`))
    const files = [f.cachePath('vendor'), f.ledger]
    const before = files.map(f.bytes)
    expect(() => f.run(head)).toThrow('Expected regular file and directory parents')
    expect(files.map(f.bytes)).toEqual(before)
  })

  it('preserves earlier archives across a repeat divergence and settlement', () => {
    const f = fixture()
    const head = f.commit('retention')
    f.run(head)
    const settledState = f.commit('settled')
    // A later refresh re-rolls the same cell again. The judge's cache writer preserves
    // the archive; the fixture mirrors that.
    const second = reroll(rowFor('vendor'), 'Different wording; missing for 10: broader documentation')
    const prior = f.read(f.cachePath('vendor'))
    f.write(f.cachePath('vendor'), { hash: prior.hash, keyVersion: prior.keyVersion, verdict: second, superseded: prior.superseded })
    f.write(`${f.dir}/verdicts.json`, [second, rowFor('rival')])
    const wave = reconcileRefresh({ arena: 'test', baseline: settledState, root: f.root })
    expect(wave.retained).toEqual(['vendor:story'])
    // The settled record rides along through reconciliation instead of being cleared.
    const carried = f.read(f.ledger)
    expect(carried.retained).toEqual([{ cell: 'vendor:story', origin: settledState, decisionBaseline: settledState }])
    expect(carried.settled.map((entry: { cell: string }) => entry.cell)).toEqual(['vendor:story'])
    const nextHead = f.commit('second retention')
    const pending = prepareRetainedRepair({ arena: 'test', main: nextHead, candidate: f.candidate, targets: ['rival:story'], root: f.root })
    expect(pending?.cells.has('vendor:story')).toBe(true)
    const report = f.run(nextHead)
    expect(report.settled).toEqual(['vendor:story'])
    const cache = f.read(f.cachePath('vendor'))
    expect(cache.verdict).toEqual(rowFor('vendor'))
    expect(cache.superseded.map((record: { verdict: Verdict }) => record.verdict)).toEqual([reroll(rowFor('vendor')), second])
    const ledger = f.read(f.ledger)
    expect(ledger.retained).toEqual([])
    expect(ledger.settled).toHaveLength(1)
    expect(ledger.settled[0].rawSha256).toBe(judgeResponseDigest({ hash: prior.hash, keyVersion: prior.keyVersion, verdict: second }))
    expect(() => prepareRetainedRepair({ arena: 'test', main: nextHead, candidate: f.candidate, targets: [], root: f.root })).not.toThrow()
  })

  it('fails the scheduled repair closed when a settled entry or its archive is tampered with', () => {
    const f = fixture()
    const head = f.commit('retention')
    f.run(head)
    const intact = f.bytes(f.ledger)
    const tamperedRaw = f.read(f.ledger)
    tamperedRaw.settled[0].rawSha256 = 'f'.repeat(64)
    f.write(f.ledger, tamperedRaw)
    expect(() => prepareRetainedRepair({ arena: 'test', main: head, candidate: f.candidate, targets: [], root: f.root }))
      .toThrow('lost its archived raw response')
    const tamperedRow = JSON.parse(intact)
    tamperedRow.settled[0].rowSha256 = 'f'.repeat(64)
    f.write(f.ledger, tamperedRow)
    expect(() => prepareRetainedRepair({ arena: 'test', main: head, candidate: f.candidate, targets: [], root: f.root }))
      .toThrow('does not match the current snapshot')
    const wrongDecision = JSON.parse(intact)
    wrongDecision.settled[0].decisionBaseline = head
    f.write(f.ledger, wrongDecision)
    expect(() => prepareRetainedRepair({ arena: 'test', main: head, candidate: f.candidate, targets: [], root: f.root }))
      .toThrow('does not match its historical decision')
    fs.writeFileSync(path.join(f.root, f.ledger), intact)
    expect(() => prepareRetainedRepair({ arena: 'test', main: head, candidate: f.candidate, targets: [], root: f.root })).not.toThrow()
  })
})
