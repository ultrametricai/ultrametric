import { describe, expect, it } from 'vitest'
import { YcCompanySchema, type YcCompany } from '../../lib/schemas'
import { batchCode, canonicalYcDomain, MODERN_BATCHES, normalizeDomain, withYcBatch, refreshYcCompany, ycClassificationInputKey, type YcRawCompany } from '../yc-shared'

describe('batchCode', () => {
  it('converts full YC batch names to short codes', () => {
    expect(batchCode('Winter 2023')).toBe('W23')
    expect(batchCode('Summer 2026')).toBe('S26')
    expect(batchCode('Winter 2006')).toBe('W06')
    // YC's four-batch era: Spring's official code is X, Fall's is F.
    expect(batchCode('Spring 2025')).toBe('X25')
    expect(batchCode('Fall 2025')).toBe('F25')
  })

  it('returns null for names that do not match the "<Season> <Year>" shape', () => {
    expect(batchCode('Unspecified')).toBeNull()
    expect(batchCode('')).toBeNull()
    expect(batchCode('Autumn 2023')).toBeNull()
  })
})

describe('normalizeDomain', () => {
  it('strips protocol, www, path, and lowercases', () => {
    expect(normalizeDomain('https://www.Mercury.com/pricing')).toBe('mercury.com')
    expect(normalizeDomain('http://brex.com')).toBe('brex.com')
  })

  it('adds a protocol when missing so bare domains still parse', () => {
    expect(normalizeDomain('fly.io')).toBe('fly.io')
  })

  it('returns null for missing or unparseable input', () => {
    expect(normalizeDomain(undefined)).toBeNull()
    expect(normalizeDomain(null)).toBeNull()
    expect(normalizeDomain('')).toBeNull()
  })
})

describe('canonicalYcDomain', () => {
  it('collapses a verified rebrand onto the tracked product domain (Superset -> Paradev, X26)', () => {
    expect(canonicalYcDomain('paradev.com')).toBe('superset.sh')
  })

  it('maps the verified Mastra product site without collapsing arbitrary subdomains', () => {
    expect(canonicalYcDomain('code.mastra.ai')).toBe('mastra.ai')
    expect(canonicalYcDomain('other.mastra.ai')).toBe('other.mastra.ai')
    expect(canonicalYcDomain('tenant.example.com')).toBe('tenant.example.com')
  })

  it('is the identity for every other domain', () => {
    expect(canonicalYcDomain('mercury.com')).toBe('mercury.com')
    expect(canonicalYcDomain('superset.sh')).toBe('superset.sh')
  })
})

describe('MODERN_BATCHES', () => {
  it('covers exactly W23 through F26 (including the four-batch-era Spring/Fall batches), oldest to newest', () => {
    expect(MODERN_BATCHES).toEqual([
      'Winter 2023', 'Summer 2023',
      'Winter 2024', 'Summer 2024', 'Fall 2024',
      'Winter 2025', 'Spring 2025', 'Summer 2025', 'Fall 2025',
      'Winter 2026', 'Spring 2026', 'Summer 2026', 'Fall 2026',
    ])
  })
})

describe('withYcBatch', () => {
  const product = { id: 'fixture', name: 'Fixture', vendor: 'Fixture', type: 'commercial' as const, urls: { site: 'https://fixture.example' } }

  it('retains a verified baseline affiliation when the mirror omits the company', () => {
    const prior = { ...product, ycBatch: 'W25' }
    expect(withYcBatch(prior, undefined)).toBe(prior)
    expect(withYcBatch(prior, 'Unspecified')).toBe(prior)
    expect(withYcBatch(product, undefined)).toBe(product)
  })

  it('applies a matched batch without changing the input product', () => {
    expect(withYcBatch(product, 'Winter 2025')).toEqual({ ...product, ycBatch: 'W25' })
    expect(product).not.toHaveProperty('ycBatch')
  })

  it('keeps retained-arena metadata byte-stable when a match proposes an addition or correction', () => {
    const prior = { ...product, ycBatch: 'W25' }
    expect(withYcBatch(product, 'Winter 2025', true)).toBe(product)
    expect(withYcBatch(prior, 'Spring 2026', true)).toBe(prior)
    expect(withYcBatch(prior, undefined, true)).toBe(prior)
  })
})


describe('YC classification input changes', () => {
  const raw: YcRawCompany = {
    name: 'Fixture Labs', slug: 'fixture-labs', batch: 'Winter 2025',
    website: 'https://fixture.example', url: 'https://www.ycombinator.com/companies/fixture-labs',
    one_liner: 'Customer support software', tags: ['B2B', 'Support'], industries: ['B2B'],
    status: 'Active',
  }
  const judged: YcCompany = {
    ...refreshYcCompany(raw), pending: undefined,
    mappedArena: 'ai-support-agents', proposedArena: null,
  }

  it('withdraws a prior mapping after a business pivot and preserves the input records', () => {
    const changed = { ...raw, one_liner: 'Evaluate and serve AI models', tags: ['Machine Learning'] }
    const result = YcCompanySchema.parse(refreshYcCompany(changed, judged))
    expect(result).toMatchObject({ oneLiner: changed.one_liner, mappedArena: null, proposedArena: null, pending: true })
    expect(judged.mappedArena).toBe('ai-support-agents')
    expect(raw.one_liner).toBe('Customer support software')
    // Another keyless refresh must retain pending, rather than turn null/null into a judgment.
    expect(refreshYcCompany(changed, result)).toEqual(result)
  })

  it.each(['mapped', 'proposed', 'excluded'] as const)('invalidates a %s judgment on changed inputs', (kind) => {
    const previous = { ...judged, mappedArena: kind === 'mapped' ? 'ai-support-agents' : null,
      proposedArena: kind === 'proposed' ? 'ai-customer-support' : null }
    const result = refreshYcCompany({ ...raw, one_liner: 'Healthcare operations' }, previous)
    expect(result).toMatchObject({ mappedArena: null, proposedArena: null, pending: true })
  })

  it.each([
    { name: 'Renamed Fixture' }, { website: 'https://changed.example' },
    { slug: 'changed-slug' }, { batch: 'Summer 2025' }, { tags: ['Healthcare'] },
    { industries: ['Healthcare'] },
  ])('invalidates changed identity or classification inputs: %j', (change) => {
    expect(refreshYcCompany({ ...raw, ...change }, judged)).toMatchObject({
      mappedArena: null, proposedArena: null, pending: true,
    })
  })

  it('preserves unchanged judgments, including exclusions, across reordered duplicate tags', () => {
    const reordered = { ...raw, tags: ['Support', 'B2B', 'Support'], industries: [] }
    for (const previous of [judged, { ...judged, mappedArena: null }]) {
      const result = refreshYcCompany(reordered, previous)
      expect(result.mappedArena).toBe(previous.mappedArena)
      expect(result).not.toHaveProperty('pending')
    }
  })

  it('keeps new entries pending and uses the directory page when no website is supplied', () => {
    const result = YcCompanySchema.parse(refreshYcCompany({ ...raw, website: '' }))
    expect(result).toMatchObject({ website: raw.url, mappedArena: null, proposedArena: null, pending: true })
  })

  it('distinguishes changed inputs from both matching and legacy slug-only resume records', () => {
    const done = new Set([judged.slug, ycClassificationInputKey(judged)])
    expect(done.has(ycClassificationInputKey(refreshYcCompany(raw, judged)))).toBe(true)
    const changed = refreshYcCompany({ ...raw, one_liner: 'Evaluate and serve AI models' }, judged)
    expect(done.has(ycClassificationInputKey(changed))).toBe(false)
    // Classification outputs are excluded from the key so saving a judgment preserves its checkpoint.
    expect(ycClassificationInputKey({ ...changed, pending: undefined, mappedArena: 'inference-providers' }))
      .toBe(ycClassificationInputKey(changed))
  })
})
