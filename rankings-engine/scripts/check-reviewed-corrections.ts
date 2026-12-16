// Pull-request gate for reviewed corrections (rankings-engine/reviewed-corrections.ts):
// every decision added or changed since the merge base with main must name a product
// that has no verdict rows in its arena at that merge base, and every committed ledger
// must match the current inputs and published verdicts.
//
// Usage: pnpm exec tsx rankings-engine/scripts/check-reviewed-corrections.ts [BASE_REF]
//   BASE_REF defaults to origin/main.
import { execFileSync } from 'node:child_process'
import { checkEligibility, ledgerArenas, verifyReviewedCorrections } from '../reviewed-corrections'

try {
  const base = execFileSync('git', ['merge-base', 'HEAD', process.argv[2] ?? 'origin/main'], { encoding: 'utf8' }).trim()
  for (const arena of ledgerArenas()) {
    const added = checkEligibility({ arena, base })
    const cells = verifyReviewedCorrections({ arena })
    console.log(`${arena}: ${cells.length} reviewed correction(s), ${added.length} new since ${base.slice(0, 10)}`)
  }
  console.log('Reviewed corrections passed')
} catch (error) {
  console.error(error instanceof Error ? error.message : error)
  process.exitCode = 1
}
