import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Evidence, Story, Verdict } from '../../lib/schemas'
import { CELL_HASH_VERSION, PROMPT_VERSION, cellHash } from '../stages/judge'
import { retentionIdentityWith } from '../refresh-reconciliation'
import {
  applyReviewedCorrections, checkEligibility, correctionCachePath, ledgerArenas, verifyReviewedCorrections,
  decisionDigest, type CellJudge, type ReviewedDecision,
} from '../reviewed-corrections'

const story: Story = { id: 'story', title: 'Export the ledger', persona: 'developer', theme: 'core', group: 'core', weight: 2 }
const docs: Evidence = { id: 'docs-1', tier: 'claimed-docs', url: 'https://example.invalid/export', excerpt: 'Export the ledger as CSV.', fetchedAt: '2026-12-01T00:00:00Z' }
const site: Evidence = { id: 'docs-2', tier: 'claimed-docs', url: 'https://example.invalid/', excerpt: 'Endpoints under /export and /signing.', fetchedAt: '2026-12-01T00:00:00Z' }
const pack = [docs, site]
const citation = (item: Evidence) => ({ evidenceId: item.id, quote: item.excerpt })
const proposal: Verdict = {
  productId: 'newcomer', storyId: 'story', verdict: 'partial', quality: 5, confidence: 'medium',
  rationale: 'Exports and signing exist. missing for 10: scheduled exports', evidenceIds: ['docs-1', 'docs-2'],
  support: { subject: story.title, relation: 'direct', coverage: 'partial', citations: [citation(docs), citation(site)] },
}
const rejudged: Verdict = {
  ...proposal, quality: 3, rationale: 'Exports exist. missing for 10: signing and scheduled exports',
  evidenceIds: ['docs-1'], support: { ...proposal.support!, citations: [citation(docs)] },
}
const peer = (productId: string): Verdict => ({ ...rejudged, productId })
const product = (id: string) => ({ id, name: id, vendor: id, type: 'commercial', urls: { site: 'https://example.invalid' } })

const roots: string[] = []
afterEach(() => { for (const root of roots.splice(0)) fs.rmSync(root, { recursive: true, force: true, maxRetries: 3 }) })

function fixture() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'reviewed-corrections-')); roots.push(root)
  const git = (...args: string[]) => execFileSync('git', args, { cwd: root, encoding: 'utf8', stdio: 'pipe' }).trim()
  const write = (file: string, value: unknown) => {
    const target = path.join(root, file); fs.mkdirSync(path.dirname(target), { recursive: true })
    fs.writeFileSync(target, JSON.stringify(value, null, 2) + '\n')
  }
  const read = (file: string) => JSON.parse(fs.readFileSync(path.join(root, file), 'utf8'))
  const exists = (file: string) => fs.existsSync(path.join(root, file))
  const dir = 'open-rankings/test'
  const cache = (id: string) => `rankings-engine/cache/judge/test/${id}/story.json`
  const saveCache = (id: string, row: Verdict, evidence = pack) =>
    write(cache(id), { hash: cellHash(story, evidence, PROMPT_VERSION), keyVersion: CELL_HASH_VERSION, verdict: row })
  const digest = (id: string) => createHash('sha256').update(fs.readFileSync(path.join(root, cache(id)))).digest('hex')
  git('init', '-q'); git('config', 'user.email', 'fixture@example.invalid'); git('config', 'user.name', 'Fixture')
  write(`${dir}/products.json`, [product('existing')]); write(`${dir}/stories.json`, [story])
  write(`${dir}/evidence/existing.json`, pack); write(`${dir}/verdicts.json`, [peer('existing')]); saveCache('existing', peer('existing'))
  git('add', '.'); git('commit', '-qm', 'main'); const main = git('rev-parse', 'HEAD')
  // The change under review introduces "newcomer".
  write(`${dir}/products.json`, [product('existing'), product('newcomer')])
  write(`${dir}/evidence/newcomer.json`, pack); saveCache('newcomer', proposal)
  write(`${dir}/verdicts.json`, [peer('existing'), proposal])
  const recorded = (id = 'newcomer', row = proposal) => ({
    cacheSha256: digest(id), verdict: row.verdict as 'partial', quality: row.quality, confidence: row.confidence,
    rationale: row.rationale, evidenceIds: row.evidenceIds,
  })
  const base = { reason: 'The endpoint list does not show customer signing.', reviewer: 'maintainer', decidedOn: '2026-12-16' }
  const withdraw = (overrides: object = {}): ReviewedDecision =>
    ({ kind: 'withdraw', cell: 'newcomer:story', proposal: recorded(), reviewedEvidenceIds: ['docs-1', 'docs-2'], ...base, ...overrides }) as ReviewedDecision
  const exclude = (overrides: object = {}): ReviewedDecision =>
    ({ kind: 'exclude', cell: 'newcomer:story', proposal: recorded(), excludedEvidenceIds: ['docs-2'], ...base, ...overrides }) as ReviewedDecision
  const ledger = (...decisions: ReviewedDecision[]) => write('rankings-engine/reviewed-corrections/test.json', { version: 1, arena: 'test', decisions })
  const judge = vi.fn<CellJudge>(async () => rejudged)
  const apply = (judgeCell: CellJudge = judge) => applyReviewedCorrections({ arena: 'test', base: main, judgeCell, root })
  const verify = () => verifyReviewedCorrections({ arena: 'test', root })
  return { root, git, write, read, exists, dir, cache, saveCache, digest, main, recorded, withdraw, exclude, ledger, judge, apply, verify }
}

describe('reviewed corrections for newly introduced products', { timeout: 60000 }, () => {
  it('withdraws credit to none, keeps the raw proposal and leaves other rows untouched', async () => {
    const f = fixture(); f.ledger(f.withdraw())
    const raw = fs.readFileSync(path.join(f.root, f.cache('newcomer')), 'utf8')
    expect(await f.apply()).toEqual(['newcomer:story'])
    const rows = f.read(`${f.dir}/verdicts.json`) as Verdict[]
    expect(rows[0]).toEqual(peer('existing'))
    expect(rows[1]).toEqual({
      productId: 'newcomer', storyId: 'story', verdict: 'none', quality: 0, confidence: 'medium',
      rationale: 'Reviewed withdrawal (2026-12-16, maintainer): The endpoint list does not show customer signing.',
      evidenceIds: [], support: { subject: story.title, relation: 'absent', coverage: 'none', citations: [] },
    })
    expect(fs.readFileSync(path.join(f.root, f.cache('newcomer')), 'utf8')).toBe(raw)
    expect(f.verify()).toEqual(['newcomer:story'])
    expect(await f.apply()).toEqual(['newcomer:story'])
    expect(f.judge).not.toHaveBeenCalled()
    // Verification needs no Git history, so shallow and history-free checkouts pass.
    fs.rmSync(path.join(f.root, '.git'), { recursive: true, force: true })
    expect(f.verify()).toEqual(['newcomer:story'])
  })

  it('requires a withdrawal to review every supporting citation', async () => {
    const f = fixture(); f.ledger(f.withdraw({ reviewedEvidenceIds: ['docs-2'] }))
    await expect(f.apply()).rejects.toThrow(/every supporting citation/)
  })

  it('publishes the judge model output for the pack without the excluded evidence', async () => {
    const f = fixture(); f.ledger(f.exclude())
    expect(await f.apply()).toEqual(['newcomer:story'])
    expect(f.judge).toHaveBeenCalledTimes(1)
    expect(f.judge.mock.calls[0][0]).toMatchObject({ arena: 'test', productId: 'newcomer', evidence: [docs] })
    expect(f.read(`${f.dir}/verdicts.json`)[1]).toEqual(rejudged)
    expect(f.read(correctionCachePath('test', 'newcomer', 'story'))).toEqual({
      hash: cellHash(story, [docs], PROMPT_VERSION), keyVersion: CELL_HASH_VERSION, verdict: rejudged,
    })
    expect(f.read(f.cache('newcomer')).verdict).toEqual(proposal)
    expect(f.verify()).toEqual(['newcomer:story'])
    await f.apply()
    expect(f.judge).toHaveBeenCalledTimes(1)
  })

  it.each([
    ['raises quality', { ...rejudged, quality: 6 }, /may not raise/],
    ['raises the verdict', { ...rejudged, verdict: 'full' as const, support: { ...rejudged.support!, coverage: 'complete' as const } }, /may not raise/],
    ['cites excluded evidence', { ...rejudged, evidenceIds: ['docs-2'], support: { ...rejudged.support!, citations: [citation(site)] } }, /verdict rules/],
  ])('rejects a re-judged cell that %s before writing', async (_label, output, error) => {
    const f = fixture(); f.ledger(f.exclude())
    const before = fs.readFileSync(path.join(f.root, `${f.dir}/verdicts.json`), 'utf8')
    await expect(f.apply(async () => output)).rejects.toThrow(error)
    expect(fs.readFileSync(path.join(f.root, `${f.dir}/verdicts.json`), 'utf8')).toBe(before)
    expect(f.exists(correctionCachePath('test', 'newcomer', 'story'))).toBe(false)
  })

  it('requires named evidence to be supporting citations of the proposal', async () => {
    const f = fixture(); f.ledger(f.exclude({ excludedEvidenceIds: ['docs-9'] }))
    await expect(f.apply()).rejects.toThrow(/supporting citations/)
  })

  it('returns no cells when an arena has no ledger', () => {
    expect(fixture().verify()).toEqual([])
  })

  it('refuses a product that has rows at the merge base, but keeps decisions merged before it', async () => {
    const f = fixture()
    f.ledger(f.withdraw({ cell: 'existing:story', proposal: f.recorded('existing', peer('existing')), reviewedEvidenceIds: ['docs-1'] }))
    await expect(f.apply()).rejects.toThrow(/already has accepted rows on main/)
    const g = fixture(); g.ledger(g.withdraw()); await g.apply()
    g.git('add', '.'); g.git('commit', '-qm', 'merge newcomer and its decision'); const merged = g.git('rev-parse', 'HEAD')
    expect(checkEligibility({ arena: 'test', base: merged, root: g.root })).toEqual([])
    expect(checkEligibility({ arena: 'test', base: g.main, root: g.root })).toEqual(['newcomer:story'])
    // Once merged, the product is on main and a rewritten decision is rejected.
    g.ledger(g.withdraw({ reviewer: 'changed' }))
    expect(() => checkEligibility({ arena: 'test', base: merged, root: g.root })).toThrow(/already has accepted rows on main/)
  })

  it('renews only the previous decision for the same cell after its inputs change', async () => {
    const f = fixture()
    const first = f.withdraw()
    f.ledger(first); await f.apply()
    f.git('add', '.'); f.git('commit', '-qm', 'accept withdrawal')
    const base = f.git('rev-parse', 'HEAD')
    const apply = () => applyReviewedCorrections({ root: f.root, arena: 'test', base, judgeCell: f.judge })
    const renewed = { previousDecisionSha256: decisionDigest(first), reason: 'The new excerpt still does not demonstrate customer signing.' }
    f.ledger(f.withdraw(renewed))
    await expect(apply()).rejects.toThrow(/changed proposal/)
    const updated = [...pack, { ...docs, id: 'docs-3', excerpt: 'New documentation.' }]
    f.write(`${f.dir}/evidence/newcomer.json`, updated)
    f.saveCache('newcomer', proposal, updated)
    f.ledger(f.withdraw({ ...renewed, previousDecisionSha256: 'a'.repeat(64) }))
    await expect(apply()).rejects.toThrow(/previous decision/)
    f.ledger(f.exclude(renewed))
    await expect(f.apply()).rejects.toThrow(/previous decision/)
    await expect(apply()).rejects.toThrow(/cannot raise/)
    f.judge.mockClear()
    f.ledger(f.withdraw(renewed))
    expect(await apply()).toEqual(['newcomer:story'])
    expect(f.verify()).toEqual(['newcomer:story'])
    expect(checkEligibility({ arena: 'test', root: f.root, base })).toEqual(['newcomer:story'])
    expect(f.judge).not.toHaveBeenCalled()
    fs.unlinkSync(path.join(f.root, 'rankings-engine/reviewed-corrections/test.json'))
    expect(ledgerArenas(f.root, base)).toEqual(['test'])
    expect(() => checkEligibility({ arena: 'test', root: f.root, base })).toThrow(/missing accepted decision/)
  })

  it('rejects a missing base instead of treating the entire arena as new', async () => {
    const f = fixture(); f.ledger(f.withdraw())
    expect(() => checkEligibility({ arena: 'test', root: f.root, base: 'a'.repeat(40) })).toThrow()
  })

  it('rejects changes to a published exclusion under an unchanged decision', async () => {
    const f = fixture(); f.ledger(f.exclude()); await f.apply()
    f.git('add', '.'); f.git('commit', '-qm', 'accept exclusion')
    const base = f.git('rev-parse', 'HEAD')
    const altered = { ...rejudged, quality: 4 }
    f.write(`${f.dir}/verdicts.json`, [peer('existing'), altered])
    const cache = correctionCachePath('test', 'newcomer', 'story')
    f.write(cache, { ...f.read(cache), verdict: altered })
    expect(() => checkEligibility({ arena: 'test', root: f.root, base })).toThrow(/changed without review/)
  })

  it('rejects reduced judgments without structured support', async () => {
    const f = fixture(); f.ledger(f.exclude())
    await expect(f.apply(async () => ({ ...rejudged, support: undefined }))).rejects.toThrow(/structured support/)
    expect(f.exists(correctionCachePath('test', 'newcomer', 'story'))).toBe(false)
  })

  it('refuses a decision once the raw proposal or its inputs change', async () => {
    const f = fixture(); f.ledger(f.withdraw())
    f.saveCache('newcomer', { ...proposal, rationale: `${proposal.rationale}, webhooks` })
    await expect(f.apply()).rejects.toThrow(/changed since review/)
    const g = fixture(); g.ledger(g.withdraw()); await g.apply()
    g.write(`${g.dir}/evidence/newcomer.json`, [docs, { ...site, excerpt: 'Endpoints under /export.' }])
    expect(() => g.verify()).toThrow(/current-input judgment/)
  })

  it('fails verification when the published row is not the reviewed correction', async () => {
    const f = fixture(); f.ledger(f.withdraw())
    expect(() => f.verify()).toThrow(/does not match the reviewed correction/)
    f.write(`${f.dir}/verdicts.json`, [peer('existing'), { ...proposal, quality: 4 }])
    await expect(f.apply()).rejects.toThrow(/neither the raw proposal nor its correction/)
    const g = fixture(); g.ledger(g.exclude()); await g.apply()
    fs.rmSync(path.join(g.root, correctionCachePath('test', 'newcomer', 'story')))
    expect(() => g.verify()).toThrow(/missing or stale/)
  })

  it('accepts a retention ledger on disjoint cells only while it still authenticates the snapshot beneath', async () => {
    const retention = (f: ReturnType<typeof fixture>, cell: string) => {
      f.write('rankings-engine/cache/refresh-retention/test/decisions.json', { version: 2, arena: 'test', identity: 'pending', retained: [{ cell, origin: f.main, decisionBaseline: f.main }] })
      const { identity } = retentionIdentityWith({ arena: 'test', root: f.root, substitute: rows => rows })!
      f.write('rankings-engine/cache/refresh-retention/test/decisions.json', { version: 2, arena: 'test', identity, retained: [{ cell, origin: f.main, decisionBaseline: f.main }] })
    }
    const f = fixture(); retention(f, 'existing:story'); f.ledger(f.withdraw())
    await f.apply()
    expect(f.verify()).toEqual(['newcomer:story'])
    f.write(`${f.dir}/evidence/existing.json`, [docs])
    expect(() => f.verify()).toThrow(/does not authenticate/)
    const g = fixture(); retention(g, 'newcomer:story'); g.ledger(g.withdraw())
    await expect(g.apply()).rejects.toThrow(/retained reconciliation decision/)
  })

  it('rejects duplicate cells and ledgers naming another arena', async () => {
    const f = fixture(); f.ledger(f.withdraw(), f.exclude())
    await expect(f.apply()).rejects.toThrow(/more than once/)
    f.write('rankings-engine/reviewed-corrections/test.json', { version: 1, arena: 'other', decisions: [f.withdraw()] })
    await expect(f.apply()).rejects.toThrow(/names arena other/)
  })
})

describe('committed reviewed corrections ledgers', { timeout: 120000 }, () => {
  it('match their published verdicts and current inputs', () => {
    for (const arena of ledgerArenas()) {
      expect(arena).toMatch(/^[a-z0-9][a-z0-9_-]*$/)
      expect(verifyReviewedCorrections({ arena }).length).toBeGreaterThan(0)
    }
  })
})
