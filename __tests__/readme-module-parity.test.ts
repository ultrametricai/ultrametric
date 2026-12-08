import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'

// Parity gate between the two module catalogs: every module section in
// open-modules/README.md (a "### " heading) has a row linking its anchor in the root
// README's Open modules tables, and every module-table link in the root README points
// at a heading that exists. The Serves cells themselves are gated separately
// (lib/__tests__/businessLogicServes.test.ts) for modules mapped in
// open-processes/business-logic-map.json; this gate is about rows existing at all.

const MODULES_README = 'open-modules/README.md'
const ROOT_README = 'README.md'

// "### " headings in open-modules/README.md that are not module sections and so have
// no row in the root README's tables.
const EXCLUDED_SECTIONS = [
  // An interface document, not a module: it specifies the decimal cap-table data
  // shapes the decimal modules share, and has no module row in either catalog.
  'Decimal cap-table interface',
  // The group headings of the Module index tables (structural, like the "## "-level
  // index/registry/conformance/connection sections, which the "### " filter already
  // leaves out).
  'Formation & equity',
  'Fundraising & exits',
  'Tax & compliance',
  'Finance & runway',
]

/** GitHub's heading-anchor slug: lowercase, punctuation dropped, spaces to hyphens. */
function anchorSlug(heading: string): string {
  return heading.toLowerCase().replace(/[^a-z0-9 _-]/g, '').replace(/ /g, '-')
}

const modulesReadme = readFileSync(MODULES_README, 'utf8')
const rootReadme = readFileSync(ROOT_README, 'utf8')

const sectionHeadings = modulesReadme
  .split('\n')
  .filter((line) => line.startsWith('### '))
  .map((line) => line.slice('### '.length).trim())

const allHeadingSlugs = new Set(
  modulesReadme
    .split('\n')
    .map((line) => line.match(/^#{2,3} (.+)$/))
    .filter((m): m is RegExpMatchArray => m !== null)
    .map((m) => anchorSlug(m[1].trim())),
)

// The root README's Open modules section, and the anchors its table rows link to.
const openModulesSection = rootReadme.slice(
  rootReadme.indexOf('\n## Open modules\n'),
  rootReadme.indexOf('\n## ', rootReadme.indexOf('\n## Open modules\n') + 1),
)
const tableLinkAnchors = openModulesSection
  .split('\n')
  .filter((line) => line.startsWith('| ['))
  .flatMap((line) => [...line.matchAll(/\]\(open-modules\/README\.md#([^)]+)\)/g)])
  .map((m) => m[1])

describe('root README module-table parity with open-modules/README.md', () => {
  it('finds the Open modules section and its table rows', () => {
    expect(openModulesSection.length).toBeGreaterThan(0)
    expect(tableLinkAnchors.length).toBeGreaterThan(0)
  })

  it('excludes only headings that actually exist (the list cannot rot)', () => {
    for (const excluded of EXCLUDED_SECTIONS) {
      expect(sectionHeadings, `"${excluded}" is not a heading in ${MODULES_README}`)
        .toContain(excluded)
    }
  })

  it('every module section has a root-README table row linking its anchor', () => {
    const moduleHeadings = sectionHeadings.filter((h) => !EXCLUDED_SECTIONS.includes(h))
    for (const heading of moduleHeadings) {
      const slug = anchorSlug(heading)
      expect(
        tableLinkAnchors.includes(slug),
        `${ROOT_README}: no module-table row links open-modules/README.md#${slug} ("### ${heading}")`,
      ).toBe(true)
    }
  })

  it('every root-README module-table link points at an existing heading anchor', () => {
    for (const anchor of tableLinkAnchors) {
      expect(
        allHeadingSlugs.has(anchor),
        `${ROOT_README}: a module-table row links open-modules/README.md#${anchor}, which matches no heading in ${MODULES_README}`,
      ).toBe(true)
    }
  })
})
