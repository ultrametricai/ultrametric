import type { Product, YcCompany } from '../lib/schemas'

// Shared helpers for the YC ingestion + arena-mapping lane (rankings-engine/scripts/yc-*.ts). Source of
// fresh directory input is the yc-oss/api mirror (https://yc-oss.github.io/api/companies/all.json) of YC's public
// company directory — a keyless, community-maintained static JSON export, chosen over guessing at
// YC's private Algolia app id because it's verifiably reachable without credentials and mirrors
// every batch back to Winter 2006.
export const YC_ALL_COMPANIES_URL = 'https://yc-oss.github.io/api/companies/all.json'

// "Modern" per the lane spec: W23 through the most recent batch, i.e. every 2023–2026 batch.
// YC moved to four batches a year starting with Fall 2024 (F24) and Spring 2025 (X25) — the
// official short codes are W/X/S/F for Winter/Spring/Summer/Fall. Ordered oldest → newest for
// deterministic report output.
export const MODERN_BATCHES = [
  'Winter 2023', 'Summer 2023',
  'Winter 2024', 'Summer 2024', 'Fall 2024',
  'Winter 2025', 'Spring 2025', 'Summer 2025', 'Fall 2025',
  'Winter 2026', 'Spring 2026', 'Summer 2026', 'Fall 2026',
]

const SEASON_CODE: Record<string, string> = { Winter: 'W', Spring: 'X', Summer: 'S', Fall: 'F' }

// "Winter 2023" -> "W23", "Spring 2025" -> "X25" (YC's official code for Spring is X, not S),
// "Fall 2025" -> "F25". Returns null for anything that doesn't match YC's "<Season> <Year>"
// batch naming (e.g. the raw feed's occasional "Unspecified" value).
export function batchCode(fullBatchName: string): string | null {
  const m = /^(Winter|Spring|Summer|Fall) (\d{4})$/.exec(fullBatchName)
  if (!m) return null
  const season = SEASON_CODE[m[1]]
  const year = m[2].slice(2)
  return `${season}${year}`
}

// Raw shape of one entry from the yc-oss/api companies/all.json feed — only the fields this lane
// actually reads; the upstream feed has many more (see rankings-engine/cache/yc/companies-all.json).
export interface YcRawCompany {
  name: string
  slug: string
  website: string
  one_liner: string
  tags: string[]
  industries: string[]
  batch: string
  status: string
  url: string
}

// Bind classification reuse and local resume checkpoints to the company inputs. Tag order
// and duplicates do not change meaning; identity, description and tag changes do.
export function ycClassificationInputKey(company: YcCompany): string {
  return JSON.stringify([
    company.slug, company.name, company.batch, company.website, company.oneLiner,
    [...new Set(company.tags)].sort(),
  ])
}

export function refreshYcCompany(raw: YcRawCompany, previous?: YcCompany): YcCompany {
  const current: YcCompany = {
    name: raw.name,
    slug: raw.slug,
    batch: raw.batch,
    website: raw.website || raw.url,
    oneLiner: raw.one_liner ?? '',
    tags: [...new Set([...(raw.tags ?? []), ...(raw.industries ?? [])])],
    mappedArena: null,
    proposedArena: null,
    pending: true,
  }
  if (previous && ycClassificationInputKey(previous) === ycClassificationInputKey(current)) {
    current.mappedArena = previous.mappedArena
    current.proposedArena = previous.proposedArena
    if (!previous.pending) delete current.pending
  }
  return current
}

// Verified company domain aliases, including product sites and brand renames. When a
// company rebrands, the YC feed renames its slug and website in place (Superset -> Paradev, X26:
// the directory entry is now "Paradev (formerly Superset)" at paradev.com, and
// https://superset.sh/ answers 308 -> https://paradev.com/, probed 2026-11-01), so plain domain
// matching sees the rename as "tracked product lost its batch" plus "brand-new candidate". An
// alias records the verified same-company link: the cross-reference keeps stamping the existing
// product's ycBatch, and the coverage queue treats the new domain as already tracked instead of
// re-nominating the rebrand. Add an entry only with the old domain's live redirect (or an
// equivalent citable source) as evidence.
//
// Verified NON-alias, so it is not re-added by mistake: ramp.com is NOT a YC directory match.
// The "ramp": "S15" stamp the 2026-10-30 refresh dropped came from Paribus (YC S15, acquired),
// whose feed entry once listed ramp.com as its website; as of 2026-11-01 the directory's
// Paribus page (https://www.ycombinator.com/companies/paribus) lists website: null and names
// Ramp only in the founder bio ("Karim Atiyeh, Founder — Ramp (https://Ramp.com)"). Ramp the
// product is the founders' later, non-YC company, so the stamp removal stands.
export const YC_DOMAIN_ALIASES: Record<string, string> = {
  'paradev.com': 'superset.sh',
  // YC lists Mastra at mastra.ai (W25); its official coding product uses code.mastra.ai.
  // Sources: https://www.ycombinator.com/companies/mastra and https://code.mastra.ai/
  'code.mastra.ai': 'mastra.ai',
}

// Maps a normalized directory or product domain to its verified company domain.
export function canonicalYcDomain(domain: string): string {
  return YC_DOMAIN_ALIASES[domain] ?? domain
}

// Normalizes a domain for matching: strips protocol, "www.", trailing slash, and path/query, and
// lowercases. Two products are "the same YC company" iff their normalized site domains match —
// deliberately never matched by name (see the lane spec's "verify each match by website domain,
// not name" requirement, which guards against name collisions like a non-YC "Linear" vendor).
export function normalizeDomain(url: string | undefined | null): string | null {
  if (!url) return null
  try {
    const u = new URL(url.includes('://') ? url : `https://${url}`)
    return u.hostname.replace(/^www\./, '').toLowerCase()
  } catch {
    return null
  }
}

// Missing mirror rows do not invalidate reviewed catalog affiliations. Retained arenas
// keep their complete product metadata until a supported provenance migration is available.
export function withYcBatch(product: Product, fullBatch: string | undefined, metadataFrozen = false): Product {
  const code = fullBatch ? batchCode(fullBatch) : null
  if (metadataFrozen || !code || product.ycBatch === code) return product
  return { ...product, ycBatch: code }
}
