import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  bringupUncorroboratedCredits,
  buildIssueBody,
  categoryStagePlan,
  churnDecision,
  discoverUrlsFromLlmsTxt,
  founderBoostFor,
  medianEvidenceAgeDays,
  moveSeedToRoster,
  nextDueFrom,
  parseArgs,
  priorityScore,
  registrableDomain,
  sortQueue,
  spikeCategory,
  stalenessFromAge,
  statusFor,
  takeSeedRecord,
  SpikeQueueSchema,
  SEEDS_FILE,
  SPIKE_INTERVAL_DAYS,
  type PendingSeedsDoc,
  type SpikeEntry,
} from '../scripts/spike-engine'
import type { Verdict } from '../../lib/schemas'

const NOW = new Date('2026-09-15T12:00:00.000Z')

describe('spike-engine ranking', () => {
  it('staleness ramps 0→100 between 30 and 210 days, and missing evidence is maximally stale', () => {
    expect(stalenessFromAge(null)).toBe(100)
    expect(stalenessFromAge(0)).toBe(0)
    expect(stalenessFromAge(30)).toBe(0)
    expect(stalenessFromAge(120)).toBe(50)
    expect(stalenessFromAge(210)).toBe(100)
    expect(stalenessFromAge(9999)).toBe(100)
  })

  it('computes the median evidence age in days', () => {
    const ev = (daysAgo: number) => ({ fetchedAt: new Date(NOW.getTime() - daysAgo * 86_400_000).toISOString() })
    expect(medianEvidenceAgeDays([], NOW)).toBeNull()
    expect(medianEvidenceAgeDays([ev(10)], NOW)).toBe(10)
    expect(medianEvidenceAgeDays([ev(10), ev(20)], NOW)).toBe(15)
    expect(medianEvidenceAgeDays([ev(10), ev(20), ev(90)], NOW)).toBe(20)
  })

  it('founder boost prefers the product key over the arena key, defaulting to 1', () => {
    const p = { _comment: '', arenas: { payments: 2 }, products: { 'payments/adyen': 3 } }
    expect(founderBoostFor(p, 'payments', 'adyen')).toBe(3)
    expect(founderBoostFor(p, 'payments', 'stripe')).toBe(2)
    expect(founderBoostFor(p, 'terminals', 'kitty')).toBe(1)
  })

  it('priority = staleness × boosts with a floor of 1 on staleness', () => {
    expect(priorityScore(50, 1, 2)).toBe(100)
    expect(priorityScore(0, 1.25, 3)).toBe(3.8) // floored staleness keeps priorities ordered
    expect(priorityScore(100, 1, 1)).toBe(100)
  })

  it('boosts shorten the re-spike interval and drive due status', () => {
    const spiked = '2026-09-01T00:00:00.000Z'
    const base = nextDueFrom(spiked, 1, 1)
    expect(base).toBe(new Date(Date.parse(spiked) + SPIKE_INTERVAL_DAYS * 86_400_000).toISOString())
    const boosted = nextDueFrom(spiked, 1.25, 3)
    expect(Date.parse(boosted)).toBeLessThan(Date.parse(base))
    expect(statusFor(null, null, NOW)).toBe('due')
    expect(statusFor(spiked, '2026-09-10T00:00:00.000Z', NOW)).toBe('due')
    expect(statusFor(spiked, '2026-10-10T00:00:00.000Z', NOW)).toBe('spiked')
  })

  it('sorts by priority desc with deterministic alpha tiebreaks', () => {
    const entry = (arena: string, productId: string, priority: number, staleness = 0): SpikeEntry => ({
      arena,
      productId,
      name: productId,
      priority,
      components: { staleness, stalenessSource: 'evidence-age', popularityBoost: 1, founderBoost: 1 },
      status: 'due',
      lastSpiked: null,
      nextDue: null,
      lastRun: null,
    })
    const sorted = sortQueue([
      entry('payments', 'b', 10),
      entry('payments', 'a', 10),
      entry('email', 'z', 90),
      entry('payments', 'c', 10, 5),
    ])
    expect(sorted.map((e) => e.productId)).toEqual(['z', 'c', 'a', 'b'])
  })
})

describe('spike-engine churn policy', () => {
  const row = (verdict: Verdict['verdict'], quality: number, evidenceIds: string[]): Verdict => ({
    productId: 'adyen',
    storyId: 's1',
    verdict,
    quality,
    confidence: 'high',
    rationale: 'x',
    evidenceIds,
  })
  const oldIds = new Set(['adyen-docs-1', 'adyen-docs-2', 'adyen-probe-5'])
  const currentIds = new Set(['adyen-docs-1', 'adyen-docs-2', 'adyen-probe-1', 'adyen-spike-3'])

  it('keeps flips that cite newly-added evidence', () => {
    expect(churnDecision(row('none', 0, []), row('full', 8, ['adyen-spike-3']), oldIds, currentIds)).toBe('keep')
  })

  it('reverts flips citing only pre-existing evidence', () => {
    expect(churnDecision(row('full', 8, ['adyen-docs-1']), row('partial', 5, ['adyen-docs-2']), oldIds, currentIds)).toBe('revert')
  })

  it('treats identical verdict+quality as unchanged and new cells as keep', () => {
    expect(churnDecision(row('full', 8, ['adyen-docs-1']), row('full', 8, ['adyen-docs-2']), oldIds, currentIds)).toBe('unchanged')
    expect(churnDecision(undefined, row('full', 8, ['adyen-docs-1']), oldIds, currentIds)).toBe('keep')
  })

  it('never reverts to an old verdict whose citations no longer resolve (probe-replacement case)', () => {
    // old verdict cites adyen-probe-5, replaced by the probe stage — restoring it would leave
    // a dangling citation that lib/data.ts rejects, so the fresh judgment stands.
    expect(churnDecision(row('full', 8, ['adyen-probe-5']), row('none', 0, ['adyen-docs-2']), oldIds, currentIds)).toBe('keep')
  })
})

describe('spike-engine bring-up credit guard', () => {
  const evidence = [
    { id: 'p1-docs-1', tier: 'claimed-docs' },
    { id: 'p1-gh-1', tier: 'github' },
    { id: 'p1-probe-1', tier: 'probe' },
  ]
  const cell = (
    storyId: string,
    verdict: Verdict['verdict'],
    citationIds: string[],
    productId = 'p1',
  ): Verdict => ({
    productId,
    storyId,
    verdict,
    quality: verdict === 'none' || verdict === 'na' ? 0 : 3,
    confidence: 'low',
    rationale: 'x. missing for 10: y',
    evidenceIds: citationIds.length ? citationIds : [],
    support: {
      relation: verdict === 'none' || verdict === 'na' ? 'absent' : 'direct',
      coverage: verdict === 'none' || verdict === 'na' ? 'none' : 'partial',
      subject: storyId,
      citations: citationIds.map((evidenceId) => ({ evidenceId, quote: 'q' })),
    },
  })
  const claimFor = (...storyIds: string[]) => ({ storyIds })

  it('blocks vendor-prose-only credit with no vendor claim mapped to the story (the withdrawal case)', () => {
    // Mirrors linger:shell-file-execution (PR #867): partial credit citing one claimed-docs
    // item describing an adjacent capability, with no claim mapped to the story.
    expect(bringupUncorroboratedCredits([cell('shell-file-execution', 'partial', ['p1-docs-1'])], 'p1', evidence, []))
      .toEqual(['shell-file-execution'])
    // A claim mapped to a DIFFERENT story does not corroborate this one.
    expect(bringupUncorroboratedCredits([cell('budgets-limits', 'partial', ['p1-docs-1', 'p1-gh-1'])], 'p1', evidence, [claimFor('agentic-scoped-keys')]))
      .toEqual(['budgets-limits'])
    // Full and disputed are credit too.
    expect(bringupUncorroboratedCredits([cell('s1', 'full', ['p1-docs-1'])], 'p1', evidence, [])).toEqual(['s1'])
    expect(bringupUncorroboratedCredits([cell('s1', 'disputed', ['p1-docs-1'])], 'p1', evidence, [])).toEqual(['s1'])
  })

  it('passes credit corroborated by a vendor claim mapped to the same story', () => {
    expect(bringupUncorroboratedCredits([cell('s1', 'partial', ['p1-docs-1'])], 'p1', evidence, [claimFor('s1')])).toEqual([])
    expect(bringupUncorroboratedCredits([cell('s1', 'full', ['p1-gh-1'])], 'p1', evidence, [claimFor('other', 's1')])).toEqual([])
  })

  it('leaves non-credited cells, probe-cited credit, and peer products alone', () => {
    // none/na are not credit.
    expect(bringupUncorroboratedCredits([cell('s1', 'none', []), cell('s2', 'na', [])], 'p1', evidence, [])).toEqual([])
    // A support citation outside vendor prose (probe tier) is outside the claims stage's
    // domain; the cell is not flagged.
    expect(bringupUncorroboratedCredits([cell('s1', 'partial', ['p1-docs-1', 'p1-probe-1'])], 'p1', evidence, [])).toEqual([])
    // Peer products' rows in the reassembled matrix are not this bring-up's cells.
    expect(bringupUncorroboratedCredits([cell('s1', 'partial', ['p1-docs-1'], 'peer')], 'p1', evidence, [])).toEqual([])
  })

  it('ignores rows without support citations (owned by verdictRuleFailure, not this guard)', () => {
    const legacy: Verdict = { productId: 'p1', storyId: 's1', verdict: 'partial', quality: 5, confidence: 'low', rationale: 'x', evidenceIds: ['p1-docs-1'] }
    expect(bringupUncorroboratedCredits([legacy], 'p1', evidence, [])).toEqual([])
  })
})

describe('spike-engine discovery', () => {
  it('extracts same-domain, not-yet-crawled URLs from llms.txt, agent surfaces first, budget-capped', () => {
    const llms = [
      '# Vendor Docs',
      '- [Cards](https://docs.vendor.com/cards.md)',
      '- [MCP server](https://docs.vendor.com/mcp.md)',
      '- [Blog](https://other-domain.com/post)',
      '- [Existing](https://docs.vendor.com/existing.md)',
      '- [Webhooks](https://vendor.com/docs/webhooks.md)',
    ].join('\n')
    const existing = new Set(['https://docs.vendor.com/existing.md'])
    const urls = discoverUrlsFromLlmsTxt(llms, 'https://docs.vendor.com', existing, 10)
    expect(urls[0]).toBe('https://docs.vendor.com/mcp.md') // agent-token ranked first
    expect(urls).toContain('https://vendor.com/docs/webhooks.md') // same registrable domain
    expect(urls).not.toContain('https://other-domain.com/post')
    expect(urls).not.toContain('https://docs.vendor.com/existing.md')
    expect(discoverUrlsFromLlmsTxt(llms, 'https://docs.vendor.com', existing, 1)).toHaveLength(1)
  })

  it('registrableDomain takes the last two labels', () => {
    expect(registrableDomain('docs.vendor.com')).toBe('vendor.com')
    expect(registrableDomain('vendor.com')).toBe('vendor.com')
  })
})

describe('spike-engine cli + output', () => {
  it('parses flags and rejects malformed invocations', () => {
    expect(parseArgs([])).toMatchObject({ process: false, dryRun: false })
    expect(parseArgs(['--process', '--category', 'payments', '--product', 'adyen', '--budget-urls', '5'])).toMatchObject({
      process: true,
      category: 'payments',
      product: 'adyen',
      budgetUrls: 5,
    })
    expect(() => parseArgs(['--nope'])).toThrow()
    // Category alone is the category-wide pass; product alone has nothing to scope to.
    const categoryOnly = parseArgs(['--process', '--category', 'payments'])
    expect(categoryOnly).toMatchObject({ process: true, category: 'payments' })
    expect(categoryOnly.product).toBeUndefined()
    expect(() => parseArgs(['--product', 'adyen'])).toThrow(/--category/)
    expect(() => parseArgs(['--budget-urls', 'NaN'])).toThrow()
  })

  it.each([
    ['--product', []],
    ['--product', ['']],
    ['--product', ['--dry-run']],
    ['--category', []],
    ['--category', ['']],
    ['--category', ['--dry-run']],
  ] as const)('rejects an explicit %s without a value', (flag, suffix) => {
    const argv = flag === '--product' ? ['--process', '--category', 'payments'] : ['--process']
    expect(() => parseArgs([...argv, flag, ...suffix])).toThrow(`${flag} requires a value`)
  })

  it('builds a bounded markdown issue body and validates the queue schema', () => {
    const queue = SpikeQueueSchema.parse({
      _comment: 'test',
      generatedAt: NOW.toISOString(),
      queue: [
        {
          arena: 'payments',
          productId: 'adyen',
          name: 'Adyen',
          priority: 120,
          components: { staleness: 40, stalenessSource: 'report', popularityBoost: 1, founderBoost: 3 },
          status: 'due',
          lastSpiked: null,
          nextDue: null,
          lastRun: null,
        },
      ],
    })
    const body = buildIssueBody(queue)
    expect(body).toContain('| 1 | Adyen | payments | 120 | 40 | never | due |')
  })
})

describe('spike-engine bring-up', () => {
  const seedProduct = {
    id: 'newvendor',
    name: 'New Vendor',
    vendor: 'New Vendor Inc',
    type: 'commercial',
    urls: { site: 'https://newvendor.example/' },
    affiliation: 'disclosed vendor self-submission (test fixture)',
  }
  const seedsDoc = (): PendingSeedsDoc => ({
    description: 'staging contract text',
    checkedAt: '2026-12-08',
    decisionRecords: ['reports/submissions/2026-12-08-intake-triage.json'],
    arenas: {
      payments: [seedProduct, { ...seedProduct, id: 'othervendor', name: 'Other Vendor' }],
      terminals: [{ ...seedProduct, id: 'solo', name: 'Solo' }],
    },
  })

  describe('takeSeedRecord', () => {
    it('returns the staged record and a document without it, keeping sibling fields', () => {
      const take = takeSeedRecord(seedsDoc(), 'payments', 'newvendor')
      expect(take).not.toBeNull()
      expect(take!.record.id).toBe('newvendor')
      expect(take!.remaining.description).toBe('staging contract text')
      expect(take!.remaining.decisionRecords).toEqual(['reports/submissions/2026-12-08-intake-triage.json'])
      expect((take!.remaining.arenas!.payments as Array<{ id: string }>).map((p) => p.id)).toEqual(['othervendor'])
    })

    it('drops an arena key once its list empties, and keeps the document itself', () => {
      const take = takeSeedRecord(seedsDoc(), 'terminals', 'solo')
      expect(take!.remaining.arenas).not.toHaveProperty('terminals')
      expect(take!.remaining.arenas).toHaveProperty('payments')
    })

    it('returns null for an unstaged product or arena, and tolerates a missing arenas map', () => {
      expect(takeSeedRecord(seedsDoc(), 'payments', 'ghost')).toBeNull()
      expect(takeSeedRecord(seedsDoc(), 'ghost-arena', 'newvendor')).toBeNull()
      expect(takeSeedRecord({}, 'payments', 'newvendor')).toBeNull()
    })

    it('does not mutate its input', () => {
      const doc = seedsDoc()
      takeSeedRecord(doc, 'payments', 'newvendor')
      expect((doc.arenas!.payments as unknown[]).length).toBe(2)
    })
  })

  describe('moveSeedToRoster', () => {
    const setup = (opts: { seeds?: PendingSeedsDoc | null; roster?: unknown[] } = {}) => {
      const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'spike-bringup-'))
      const seedsFile = path.join(dir, 'approved-products-pending.json')
      const rosterFile = path.join(dir, 'products.json')
      if (opts.seeds !== null) fs.writeFileSync(seedsFile, JSON.stringify(opts.seeds ?? seedsDoc(), null, 2) + '\n')
      fs.writeFileSync(rosterFile, JSON.stringify(opts.roster ?? [], null, 2) + '\n')
      return { seedsFile, rosterFile }
    }
    const readJson = (file: string) => JSON.parse(fs.readFileSync(file, 'utf8'))

    it('appends the raw record to the roster and removes it from the seeds file, which stays in place', () => {
      const { seedsFile, rosterFile } = setup()
      const res = moveSeedToRoster('payments', 'newvendor', false, seedsFile, rosterFile)
      expect(res.resumed).toBe(false)
      const roster = readJson(rosterFile) as Array<Record<string, unknown>>
      expect(roster.map((p) => p.id)).toEqual(['newvendor'])
      expect(roster[0].affiliation).toBe(seedProduct.affiliation)
      const seeds = readJson(seedsFile) as PendingSeedsDoc
      expect((seeds.arenas!.payments as Array<{ id: string }>).map((p) => p.id)).toEqual(['othervendor'])
      expect(seeds.description).toBe('staging contract text')
      expect(fs.existsSync(seedsFile)).toBe(true)
    })

    it('rejects a schema-invalid seed record before writing anything', () => {
      const bad = seedsDoc()
      ;(bad.arenas!.payments as Array<Record<string, unknown>>)[0] = { ...seedProduct, urls: { site: 'not-a-url' } }
      const { seedsFile, rosterFile } = setup({ seeds: bad })
      expect(() => moveSeedToRoster('payments', 'newvendor', false, seedsFile, rosterFile)).toThrow()
      expect(readJson(rosterFile)).toEqual([])
      expect(readJson(seedsFile)).toEqual(bad)
    })

    it('throws when the product is neither staged nor rostered, including a missing seeds file', () => {
      const { seedsFile, rosterFile } = setup()
      expect(() => moveSeedToRoster('payments', 'ghost', false, seedsFile, rosterFile)).toThrow(/neither staged/)
      const absent = setup({ seeds: null })
      expect(() => moveSeedToRoster('payments', 'newvendor', false, absent.seedsFile, absent.rosterFile)).toThrow(
        /neither staged/,
      )
    })

    it('redirects an already-rostered, unstaged product to a plain spike pass', () => {
      const { seedsFile, rosterFile } = setup({
        seeds: { ...seedsDoc(), arenas: {} },
        roster: [seedProduct],
      })
      expect(() => moveSeedToRoster('payments', 'newvendor', false, seedsFile, rosterFile)).toThrow(
        /without --bring-up/,
      )
    })

    it('finishes an interrupted move: rostered and still staged means remove the seed only', () => {
      const { seedsFile, rosterFile } = setup({ roster: [seedProduct] })
      const res = moveSeedToRoster('payments', 'newvendor', false, seedsFile, rosterFile)
      expect(res.resumed).toBe(true)
      expect((readJson(rosterFile) as Array<{ id: string }>).map((p) => p.id)).toEqual(['newvendor'])
      expect((readJson(seedsFile) as PendingSeedsDoc).arenas!.payments as unknown[]).toHaveLength(1)
    })

    it('dry run validates without writing', () => {
      const { seedsFile, rosterFile } = setup()
      const before = { seeds: readJson(seedsFile), roster: readJson(rosterFile) }
      moveSeedToRoster('payments', 'newvendor', true, seedsFile, rosterFile)
      expect(readJson(seedsFile)).toEqual(before.seeds)
      expect(readJson(rosterFile)).toEqual(before.roster)
    })

    it('rejects ids that are not plain lowercase slugs', () => {
      const { seedsFile, rosterFile } = setup()
      expect(() => moveSeedToRoster('../etc', 'newvendor', false, seedsFile, rosterFile)).toThrow(/plain lowercase/)
      expect(() => moveSeedToRoster('payments', 'New Vendor', false, seedsFile, rosterFile)).toThrow(/plain lowercase/)
    })
  })

  it('parseArgs requires --process and an explicit target for --bring-up', () => {
    expect(parseArgs(['--process', '--bring-up', '--category', 'payments', '--product', 'newvendor'])).toMatchObject({
      process: true,
      bringUp: true,
      category: 'payments',
      product: 'newvendor',
    })
    expect(() => parseArgs(['--bring-up', '--category', 'payments', '--product', 'newvendor'])).toThrow(/--process/)
    expect(() => parseArgs(['--process', '--bring-up'])).toThrow(/--category/)
    // A category-wide bring-up does not exist: the guard and the seed move are per-product.
    expect(() => parseArgs(['--process', '--bring-up', '--category', 'payments'])).toThrow(/--product/)
  })

  it('the workflow detects new logos and stages them alongside seed and roster edits', () => {
    const workflow = fs.readFileSync(path.resolve(__dirname, '../../.github/workflows/spike-engine.yml'), 'utf8')
    expect(workflow).toContain('--process --bring-up --category "$INPUT_CATEGORY" --product "$INPUT_PRODUCT"')
    const prelude = workflow.match(/- name: Open PR if anything changed\n[\s\S]*?        run: \|\n([\s\S]*?)          pnpm stats/)?.[1]
    expect(prelude).toBeDefined()
    const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'spike-workflow-'))
    const git = (...args: string[]) => execFileSync('git', args, { cwd, encoding: 'utf8' }).trim()
    const stage = () => execFileSync('bash', ['-e', '-c', prelude!], { cwd, encoding: 'utf8' }).trim()
    const seed = 'rankings-engine/seeds/approved-products-pending.json'
    const roster = 'open-rankings/payments/products.json'
    const logo = 'public/logos/newvendor.png'
    const write = (file: string, contents: string) => {
      fs.mkdirSync(path.dirname(path.join(cwd, file)), { recursive: true })
      fs.writeFileSync(path.join(cwd, file), contents)
    }

    try {
      git('init', '-q')
      write(seed, '{"arenas":{"payments":[{"id":"newvendor"}]}}')
      write(roster, '[]')
      write('rankings-engine/cache/existing.json', '{}')
      write('public/logos/existing.png', 'existing')
      git('add', '.')
      git('-c', 'user.name=Test', '-c', 'user.email=test@example.com', '-c', 'commit.gpgsign=false', 'commit', '-qm', 'Base')
      write('unrelated.txt', 'do not stage')
      expect(stage()).toContain('No changes')
      expect(git('diff', '--cached', '--name-only')).toBe('')

      write(logo, 'new logo fixture')
      expect(stage()).not.toContain('No changes')
      expect(git('diff', '--cached', '--name-only')).toBe(logo)

      write(seed, '{"arenas":{}}')
      write(roster, '[{"id":"newvendor"}]')
      stage()
      expect(git('diff', '--cached', '--name-only').split('\n')).toEqual([roster, logo, seed])
    } finally {
      fs.rmSync(cwd, { recursive: true, force: true })
    }
  })
})

describe('spike-engine category mode', () => {
  it('plans the keyed stages category-wide: no --product scoping, no bring-up-only stages', () => {
    const plan = categoryStagePlan('file-converters')
    expect(plan.map((args) => args[2])).toEqual(['crawl', 'extract', 'probe', 'judge'])
    const flat = plan.flat()
    expect(flat).not.toContain('--product')
    expect(flat).not.toContain('collect-community')
    expect(flat).not.toContain('claims')
    expect(flat).not.toContain('logos')
    for (const args of plan) expect(args.slice(-2)).toEqual(['--category', 'file-converters'])
  })

  const ev = (id: string) => ({
    id,
    tier: 'claimed-docs',
    url: 'https://vendor.example/docs',
    excerpt: 'x',
    fetchedAt: '2026-09-01T00:00:00.000Z',
  })
  const verdict = (productId: string, storyId: string, v: Verdict['verdict'], quality: number, evidenceIds: string[]): Verdict => ({
    productId,
    storyId,
    verdict: v,
    quality,
    confidence: 'high',
    rationale: 'x',
    evidenceIds,
  })
  const readJson = (file: string) => JSON.parse(fs.readFileSync(file, 'utf8'))

  const setupArena = () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'spike-category-'))
    fs.mkdirSync(path.join(dir, 'evidence'))
    fs.writeFileSync(path.join(dir, 'products.json'), JSON.stringify([{ id: 'p1' }, { id: 'p2' }]))
    fs.writeFileSync(path.join(dir, 'evidence', 'p1.json'), JSON.stringify([ev('p1-docs-1')]))
    fs.writeFileSync(path.join(dir, 'evidence', 'p2.json'), JSON.stringify([ev('p2-docs-1')]))
    fs.writeFileSync(
      path.join(dir, 'verdicts.json'),
      JSON.stringify([verdict('p1', 's1', 'full', 8, ['p1-docs-1']), verdict('p2', 's1', 'none', 0, ['p2-docs-1'])]),
    )
    return dir
  }

  it('runs the stages without --product and settles every product against its own baseline', async () => {
    const dir = setupArena()
    const cacheDir = path.join(dir, 'cache')
    const p1Cache = path.join(cacheDir, 'fake-arena', 'p1', 's1.json')
    const p2Cache = path.join(cacheDir, 'fake-arena', 'p2', 's1.json')
    const seedsBefore = fs.readFileSync(SEEDS_FILE, 'utf8')
    const calls: string[][] = []
    const stage = (args: string[]) => {
      calls.push(args)
      if (args[2] !== 'judge') return
      // Simulate the category-wide judge: p2 gains new evidence and flips citing it (kept);
      // p1 flips citing only pre-existing evidence (reverted by the churn policy). The judge
      // also rewrites each cell's cache entry with the fresh verdict at the new cellHash.
      fs.writeFileSync(path.join(dir, 'evidence', 'p2.json'), JSON.stringify([ev('p2-docs-1'), ev('p2-docs-2')]))
      fs.writeFileSync(
        path.join(dir, 'verdicts.json'),
        JSON.stringify([verdict('p1', 's1', 'partial', 4, ['p1-docs-1']), verdict('p2', 's1', 'partial', 5, ['p2-docs-2'])]),
      )
      for (const [file, row] of [
        [p1Cache, verdict('p1', 's1', 'partial', 4, ['p1-docs-1'])],
        [p2Cache, verdict('p2', 's1', 'partial', 5, ['p2-docs-2'])],
      ] as const) {
        fs.mkdirSync(path.dirname(file), { recursive: true })
        fs.writeFileSync(file, JSON.stringify({ hash: `new-hash-${row.productId}`, keyVersion: 'v6', verdict: row }))
      }
    }

    const result = await spikeCategory('fake-arena', false, dir, stage, cacheDir)

    expect(calls.map((args) => args[2])).toEqual(['crawl', 'extract', 'probe', 'judge', 'derive', '--category'])
    expect(calls[5][1]).toContain('compute-confidence-intervals')
    for (const args of calls) {
      expect(args).not.toContain('--product')
      expect(args).toContain('--category')
      expect(args).toContain('fake-arena')
    }
    const settled = readJson(path.join(dir, 'verdicts.json')) as Verdict[]
    expect(settled.find((v) => v.productId === 'p1')).toMatchObject({ verdict: 'full', quality: 8 })
    expect(settled.find((v) => v.productId === 'p2')).toMatchObject({ verdict: 'partial', quality: 5 })
    expect(result).toMatchObject({ urlsAdded: [], evidenceAdded: 1, cellsRejudged: 2, flipsKept: 1, flipsReverted: 1 })
    // The reverted cell's cache keeps the NEW hash and keyVersion with the OLD verdict
    // restored, so the next judge run sees a fresh cache instead of resurrecting the churn.
    expect(readJson(p1Cache)).toEqual({
      hash: 'new-hash-p1',
      keyVersion: 'v6',
      verdict: verdict('p1', 's1', 'full', 8, ['p1-docs-1']),
    })
    // A kept flip's cache entry is untouched: the fresh verdict stands at the new hash.
    expect(readJson(p2Cache)).toEqual({
      hash: 'new-hash-p2',
      keyVersion: 'v6',
      verdict: verdict('p2', 's1', 'partial', 5, ['p2-docs-2']),
    })
    // No bring-up machinery in a category pass: the seeds file is untouched.
    expect(fs.readFileSync(SEEDS_FILE, 'utf8')).toBe(seedsBefore)
    fs.rmSync(dir, { recursive: true, force: true })
  })

  it('dry run reads and reports without running any stage or writing any file', async () => {
    const dir = setupArena()
    const before = { verdicts: readJson(path.join(dir, 'verdicts.json')), p2: readJson(path.join(dir, 'evidence', 'p2.json')) }
    const calls: string[][] = []
    const result = await spikeCategory('fake-arena', true, dir, (args) => calls.push(args))
    expect(calls).toEqual([])
    expect(result.note).toContain('2 product(s)')
    expect(readJson(path.join(dir, 'verdicts.json'))).toEqual(before.verdicts)
    expect(readJson(path.join(dir, 'evidence', 'p2.json'))).toEqual(before.p2)
    fs.rmSync(dir, { recursive: true, force: true })
  })

  it('throws on a missing roster instead of running stages', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'spike-category-'))
    await expect(spikeCategory('ghost-arena', false, dir, () => {})).rejects.toThrow(/no roster/)
    fs.rmSync(dir, { recursive: true, force: true })
  })

  it('the workflow dispatches category alone to a category-wide pass in the arena concurrency group', () => {
    const workflow = fs.readFileSync(path.resolve(__dirname, '../../.github/workflows/spike-engine.yml'), 'utf8')
    expect(workflow).toContain('elif [ -n "$INPUT_CATEGORY" ]; then')
    expect(workflow).toContain('--process --category "$INPUT_CATEGORY" --issue-body')
    // The group keys on the category input alone, so a category-only run (product unset)
    // serializes with scoped runs on the same arena.
    expect(workflow).toContain("group: spike-engine-${{ inputs.category || 'rotation' }}")
  })
})
