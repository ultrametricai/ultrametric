import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { afterEach, describe, expect, it } from 'vitest'
import type { Evidence, Story, Verdict } from '../../lib/schemas'
import { CELL_HASH_VERSION, PROMPT_VERSION, cellHash } from '../stages/judge'
import {
  applyReviewedCorrections, ledgerArenas, verifyReviewedCorrections, type ReviewedDecision,
} from '../reviewed-corrections'

const story: Story = { id: 'story', title: 'Export the ledger', persona: 'developer', theme: 'core', group: 'core', weight: 2 }
const docs: Evidence = { id: 'docs-1', tier: 'claimed-docs', url: 'https://example.invalid/export', excerpt: 'Export the ledger as CSV.', fetchedAt: '2026-12-01T00:00:00Z' }
const site: Evidence = { id: 'docs-2', tier: 'claimed-docs', url: 'https://example.invalid/', excerpt: 'Endpoints under /export and /signing.', fetchedAt: '2026-12-01T00:00:00Z' }
const pack = [docs, site]
const proposal: Verdict = {
  productId: 'newcomer', storyId: 'story', verdict: 'partial', quality: 5, confidence: 'medium',
  rationale: 'Exports and signing exist. missing for 10: scheduled exports', evidenceIds: ['docs-1', 'docs-2'],
  support: { subject: story.title, relation: 'direct', coverage: 'partial', citations: [
    { evidenceId: 'docs-1', quote: docs.excerpt }, { evidenceId: 'docs-2', quote: site.excerpt },
  ] },
}
const peer = (productId: string): Verdict => ({ ...proposal, productId, evidenceIds: ['docs-1'], support: { ...proposal.support!, citations: [{ evidenceId: 'docs-1', quote: docs.excerpt }] } })
const product = (id: string) => ({ id, name: id, vendor: id, type: 'commercial', urls: { site: 'https://example.invalid' } })

const roots: string[] = []
afterEach(() => { for (const root of roots.splice(0)) fs.rmSync(root, { recursive: true, force: true, maxRetries: 3 }) })

function fixture() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'reviewed-corrections-')); roots.push(root)
  const git = (...args: string[]) => execFileSync('git', args, { cwd: root, encoding: 'utf8', stdio: 'pipe' }).trim()
  const write = (file: string, value: unknown) => {
    const target = path.join(root, file); fs.mkdirSync(path.dirname(target), { recursive: true })
    fs.writeFileSync(target, typeof value === 'string' ? value : JSON.stringify(value, null, 2) + '\n')
  }
  const read = (file: string) => JSON.parse(fs.readFileSync(path.join(root, file), 'utf8'))
  const dir = 'open-rankings/test'
  const cache = (id: string) => `rankings-engine/cache/judge/test/${id}/story.json`
  const saveCache = (id: string, row: Verdict, evidence = pack) =>
    write(cache(id), { hash: cellHash(story, evidence, PROMPT_VERSION), keyVersion: CELL_HASH_VERSION, verdict: row })
  const digest = (id: string) => createHash('sha256').update(fs.readFileSync(path.join(root, cache(id)))).digest('hex')
  git('init', '-q'); git('config', 'user.email', 'fixture@example.invalid'); git('config', 'user.name', 'Fixture')
  write(`${dir}/products.json`, [product('existing')]); write(`${dir}/stories.json`, [story])
  write(`${dir}/evidence/existing.json`, pack); write(`${dir}/verdicts.json`, [peer('existing')]); saveCache('existing', peer('existing'))
  git('add', '.'); git('commit', '-qm', 'main'); const main = git('rev-parse', 'HEAD')
  git('update-ref', 'refs/remotes/origin/main', main)
  // The change under review introduces "newcomer".
  write(`${dir}/products.json`, [product('existing'), product('newcomer')])
  write(`${dir}/evidence/newcomer.json`, pack); saveCache('newcomer', proposal)
  write(`${dir}/verdicts.json`, [peer('existing'), proposal])
  git('add', '.'); git('commit', '-qm', 'introduce newcomer')
  const decision = (overrides: Partial<ReviewedDecision> = {}): ReviewedDecision => ({
    cell: 'newcomer:story',
    proposal: { cacheSha256: digest('newcomer'), verdict: 'partial', quality: 5, confidence: 'medium', rationale: proposal.rationale, evidenceIds: proposal.evidenceIds },
    corrected: { verdict: 'partial', quality: 3, confidence: 'medium' },
    evidenceIds: ['docs-1'], reviewedEvidenceIds: ['docs-2'],
    reason: 'The endpoint list does not show signing for customers. missing for 10: scheduled exports and signing',
    reviewer: 'maintainer', decidedOn: '2026-12-16', introducedAfter: main, ...overrides,
  })
  const ledger = (...decisions: ReviewedDecision[]) => write('rankings-engine/reviewed-corrections/test.json', { version: 1, arena: 'test', decisions })
  const apply = () => applyReviewedCorrections({ arena: 'test', root })
  const verify = () => verifyReviewedCorrections({ arena: 'test', root })
  return { root, git, write, read, dir, cache, saveCache, digest, main, decision, ledger, apply, verify }
}

describe('reviewed corrections for newly introduced products', { timeout: 60000 }, () => {
  it('lowers a partial proposal, keeps the raw proposal and leaves other rows untouched', () => {
    const f = fixture(); f.ledger(f.decision())
    const raw = fs.readFileSync(path.join(f.root, f.cache('newcomer')), 'utf8')
    expect(f.apply()).toEqual(['newcomer:story'])
    const rows = f.read(`${f.dir}/verdicts.json`) as Verdict[]
    expect(rows[0]).toEqual(peer('existing'))
    expect(rows[1]).toEqual({
      productId: 'newcomer', storyId: 'story', verdict: 'partial', quality: 3, confidence: 'medium',
      rationale: 'Reviewed correction (2026-12-16, maintainer): The endpoint list does not show signing for customers. missing for 10: scheduled exports and signing',
      evidenceIds: ['docs-1'],
      support: { subject: story.title, relation: 'direct', coverage: 'partial', citations: [{ evidenceId: 'docs-1', quote: docs.excerpt }] },
    })
    expect(fs.readFileSync(path.join(f.root, f.cache('newcomer')), 'utf8')).toBe(raw)
    expect(f.verify()).toEqual(['newcomer:story'])
    expect(f.apply()).toEqual(['newcomer:story'])
    expect(f.read(`${f.dir}/verdicts.json`)[1]).toEqual(rows[1])
  })

  it('withdraws credit to none with absent support', () => {
    const f = fixture()
    f.ledger(f.decision({ corrected: { verdict: 'none', quality: 0, confidence: 'medium' }, evidenceIds: [], reviewedEvidenceIds: ['docs-1', 'docs-2'], reason: 'Neither cited item shows the product itself delivering the story.' }))
    f.apply()
    expect(f.read(`${f.dir}/verdicts.json`)[1]).toMatchObject({ verdict: 'none', quality: 0, evidenceIds: [], support: { relation: 'absent', coverage: 'none', citations: [] } })
    expect(f.verify()).toEqual(['newcomer:story'])
  })

  it('rejects an older ancestor when main already contains the product', () => {
    const f = fixture(); f.ledger(f.decision())
    const raw = f.read(`${f.dir}/verdicts.json`)
    f.git('update-ref', 'refs/remotes/origin/main', 'HEAD')
    expect(() => f.apply()).toThrow(/already had accepted rows/)
    expect(f.read(`${f.dir}/verdicts.json`)).toEqual(raw)
    expect(() => f.verify()).toThrow(/already had accepted rows/)
  })

  it('verifies the original decision after landing and rejects a later rewrite', () => {
    const f = fixture(); f.ledger(f.decision()); f.apply()
    f.git('add', '.'); f.git('commit', '-qm', 'accept correction')
    f.git('update-ref', 'refs/remotes/origin/main', 'HEAD')
    expect(f.verify()).toEqual(['newcomer:story'])
    f.ledger(f.decision({ reviewer: 'changed' }))
    expect(() => f.verify()).toThrow(/already had accepted rows/)
  })

  it('fails closed in a shallow checkout and verifies after fetching history', () => {
    const f = fixture(); f.ledger(f.decision()); f.apply()
    f.git('add', '.'); f.git('commit', '-qm', 'accept correction')
    f.git('branch', '-M', 'main')
    const shallow = path.join(f.root, 'shallow')
    f.git('clone', '-q', '--depth=1', '--no-local', f.root, shallow)
    const verify = () => verifyReviewedCorrections({ arena: 'test', root: shallow })
    expect(() => verify()).toThrow(/shallow|not an ancestor/)
    f.git('-C', shallow, 'fetch', '--unshallow', 'origin')
    expect(verify()).toEqual(['newcomer:story'])
  })

  it('returns no cells when an arena has no ledger', () => {
    expect(fixture().verify()).toEqual([])
  })

  it('refuses a product that already had accepted rows at the recorded main commit', () => {
    const f = fixture()
    f.ledger(f.decision({ cell: 'existing:story', proposal: { ...f.decision().proposal, cacheSha256: f.digest('existing'), rationale: peer('existing').rationale, evidenceIds: ['docs-1'] }, evidenceIds: ['docs-1'], reviewedEvidenceIds: ['docs-1'] }))
    expect(() => f.apply()).toThrow(/already had accepted rows/)
  })

  it('refuses an introducedAfter commit outside the checkout history', () => {
    const f = fixture(); f.ledger(f.decision({ introducedAfter: 'f'.repeat(40) }))
    expect(() => f.apply()).toThrow(/not an ancestor/)
  })

  it.each([
    ['an upgrade', { corrected: { verdict: 'full' as const, quality: 5, confidence: 'medium' as const } }],
    ['a quality increase', { corrected: { verdict: 'partial' as const, quality: 6, confidence: 'medium' as const } }],
    ['no change', { corrected: { verdict: 'partial' as const, quality: 5, confidence: 'low' as const } }],
  ])('refuses %s', (_label, overrides) => {
    const f = fixture(); f.ledger(f.decision(overrides))
    expect(() => f.apply()).toThrow(/must lower/)
  })

  it('refuses kept evidence that the proposal did not cite as support', () => {
    const f = fixture(); f.ledger(f.decision({ evidenceIds: ['docs-9'] }))
    expect(() => f.apply()).toThrow(/kept evidence/)
  })

  it('refuses a corrected row that breaks the verdict rules', () => {
    const f = fixture(); f.ledger(f.decision({ reason: 'The endpoint list does not show customer signing.' }))
    expect(() => f.apply()).toThrow(/verdict rules/)
  })

  it('refuses a decision once the raw proposal or its inputs change', () => {
    const f = fixture(); f.ledger(f.decision())
    f.saveCache('newcomer', { ...proposal, rationale: `${proposal.rationale}, webhooks` })
    expect(() => f.apply()).toThrow(/changed since review/)
    const g = fixture(); g.ledger(g.decision()); g.apply()
    g.write(`${g.dir}/evidence/newcomer.json`, [docs, { ...site, excerpt: 'Endpoints under /export.' }])
    expect(() => g.verify()).toThrow(/current-input judgment/)
  })

  it('fails verification when the published row is not the reviewed correction', () => {
    const f = fixture(); f.ledger(f.decision())
    expect(() => f.verify()).toThrow(/does not match the reviewed correction/)
    f.write(`${f.dir}/verdicts.json`, [peer('existing'), { ...proposal, quality: 4 }])
    expect(() => f.apply()).toThrow(/neither the raw proposal nor its correction/)
  })

  it('refuses a cell that already has a retained reconciliation decision', () => {
    const f = fixture(); f.ledger(f.decision())
    f.write('rankings-engine/cache/refresh-retention/test/decisions.json', { version: 2, arena: 'test', identity: 'x', retained: [{ cell: 'newcomer:story' }] })
    expect(() => f.apply()).toThrow(/retained reconciliation/)
  })

  it('rejects duplicate cells and ledgers naming another arena', () => {
    const f = fixture(); f.ledger(f.decision(), f.decision())
    expect(() => f.apply()).toThrow(/more than once/)
    f.write('rankings-engine/reviewed-corrections/test.json', { version: 1, arena: 'other', decisions: [f.decision()] })
    expect(() => f.apply()).toThrow(/names arena other/)
  })

  it('refuses a separate retained cell before changing the arena identity', () => {
    const f = fixture(); f.ledger(f.decision())
    const before = f.read(`${f.dir}/verdicts.json`)
    f.write('rankings-engine/cache/refresh-retention/test/decisions.json', {
      version: 2, arena: 'test', identity: 'a'.repeat(64),
      retained: [{ cell: 'existing:story', origin: f.main, decisionBaseline: f.main }],
    })
    expect(() => f.apply()).toThrow(/retained reconciliation/)
    expect(f.read(`${f.dir}/verdicts.json`)).toEqual(before)
  })

  it('rejects a lower quality that keeps the very citation marked insufficient', () => {
    const f = fixture()
    f.ledger(f.decision({ evidenceIds: ['docs-1', 'docs-2'] }))
    expect(() => f.apply()).toThrow(/insufficient/)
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
