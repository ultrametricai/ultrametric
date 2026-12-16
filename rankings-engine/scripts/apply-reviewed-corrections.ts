// Applies or checks the reviewed corrections ledger for one arena
// (rankings-engine/reviewed-corrections/<arena>.json; see rankings-engine/reviewed-corrections.ts).
// Writes only open-rankings/<arena>/verdicts.json. Run derive and the generators afterwards.
//
// Usage: pnpm exec tsx rankings-engine/scripts/apply-reviewed-corrections.ts --category ARENA [--check]
import { applyReviewedCorrections, verifyReviewedCorrections } from '../reviewed-corrections'

const args = process.argv.slice(2)
const index = args.indexOf('--category')
const arena = index === -1 ? undefined : args[index + 1]
const known = new Set(['--category', '--check', arena])
if (!arena || args.some(arg => !known.has(arg))) {
  console.error('Usage: apply-reviewed-corrections.ts --category ARENA [--check]')
  process.exit(2)
}
try {
  const cells = args.includes('--check')
    ? verifyReviewedCorrections({ arena })
    : applyReviewedCorrections({ arena })
  console.log(`${args.includes('--check') ? 'verified' : 'applied'} ${cells.length} reviewed correction(s) for ${arena}${cells.length ? `: ${cells.join(', ')}` : ''}`)
} catch (error) {
  console.error(error instanceof Error ? error.message : error)
  process.exitCode = 1
}
