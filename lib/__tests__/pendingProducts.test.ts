import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { CategorySchema, ProductSchema } from '@/lib/schemas'

const ROOT = path.resolve(__dirname, '../..')
const DATA_DIR = path.join(ROOT, 'open-rankings')

// Products staged for roster bring-up (2026-12-08 approvals): lib/data.ts needs a verdict for
// every cell, so approved-but-unjudged products wait in a seed file until the keyed engine
// session judges them and moves them into their arena's products.json (same contract as the
// 2026-10-27 government-services state-agency staging). The staged records must already be
// valid roster entries for their live arenas.
describe('staged approved products', () => {
  const file = path.join(ROOT, 'rankings-engine/seeds/approved-products-pending.json')
  const staged = JSON.parse(fs.readFileSync(file, 'utf8')) as {
    decisionRecords: string[]
    arenas: Record<string, unknown[]>
  }
  const arenaIds = new Set(
    CategorySchema.array()
      .parse(JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'categories.json'), 'utf8')))
      .map((c) => c.id),
  )

  it('cites decision records that exist in the repo', () => {
    expect(staged.decisionRecords.length).toBeGreaterThan(0)
    for (const rec of staged.decisionRecords) {
      expect(fs.existsSync(path.join(ROOT, rec)), `${rec} must exist`).toBe(true)
    }
  })

  it('each staged record is a valid roster entry for a live arena, not yet rostered', () => {
    const seenIds = new Set<string>()
    for (const [arena, rows] of Object.entries(staged.arenas)) {
      expect(arenaIds.has(arena), `arena ${arena} must exist in categories.json`).toBe(true)
      const products = ProductSchema.array().parse(rows)
      expect(products.length).toBeGreaterThan(0)
      const roster = ProductSchema.array().parse(
        JSON.parse(fs.readFileSync(path.join(DATA_DIR, arena, 'products.json'), 'utf8')),
      )
      const rosteredIds = new Set(roster.map((p) => p.id))
      const rosteredSites = new Set(roster.map((p) => new URL(p.urls.site).hostname.replace(/^www\./, '')))
      for (const p of products) {
        expect(rosteredIds.has(p.id), `${arena}/${p.id} is rostered: delete it from the seed file`).toBe(false)
        expect(seenIds.has(p.id), `${p.id} staged twice`).toBe(false)
        seenIds.add(p.id)
        expect(p.urls.site).toMatch(/^https:\/\//)
        const site = new URL(p.urls.site).hostname.replace(/^www\./, '')
        expect(
          rosteredSites.has(site),
          `${arena}/${p.id} site domain ${site} already tracked in this arena`,
        ).toBe(false)
      }
    }
  })
})
