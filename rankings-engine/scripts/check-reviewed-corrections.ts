// Pull-request gate for reviewed corrections (rankings-engine/reviewed-corrections.ts):
// New decisions require a product absent from the merge base. Renewals bind to
// the previous decision for the same cell. Verify current inputs and verdicts too.
//
// Usage: pnpm exec tsx rankings-engine/scripts/check-reviewed-corrections.ts [BASE_REF]
//   BASE_REF defaults to origin/main.
import { execFileSync } from 'node:child_process'
import { checkEligibility, ledgerArenas, verifyReviewedCorrections } from '../reviewed-corrections'

try {
  const base = execFileSync('git', ['merge-base', 'HEAD', process.argv[2] ?? 'origin/main'], { encoding: 'utf8' }).trim()
  for (const arena of ledgerArenas(process.cwd(), base)) {
    const added = checkEligibility({ arena, base })
    const cells = verifyReviewedCorrections({ arena })
    console.log(`${arena}: ${cells.length} reviewed correction(s), ${added.length} new since ${base.slice(0, 10)}`)
  }
  console.log('Reviewed corrections passed')
} catch (error) {
  console.error(error instanceof Error ? error.message : error)
  process.exitCode = 1
}
