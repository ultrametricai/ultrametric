// Applies or checks the reviewed corrections ledger for one arena
// (rankings-engine/reviewed-corrections/<arena>.json; see rankings-engine/reviewed-corrections.ts).
// Apply writes open-rankings/<arena>/verdicts.json and, for exclusions, the reduced-pack
// judge caches under rankings-engine/cache/reviewed-corrections/<arena>/. An exclusion
// without a current cache calls the judge model, so it needs ANTHROPIC_API_KEY. Run derive
// and the generators afterwards.
//
// Usage: pnpm exec tsx rankings-engine/scripts/apply-reviewed-corrections.ts --category ARENA [--base REF] [--check]
//   --base defaults to origin/main; eligibility is checked against its merge base with HEAD.
import { execFileSync } from 'node:child_process'
import { PROMPT_VERSION, cellHash, resolveCellVerdict } from '../stages/judge'
import { applyReviewedCorrections, verifyReviewedCorrections, type CellJudge } from '../reviewed-corrections'

const args = process.argv.slice(2)
const option = (name: string) => (args.includes(name) ? args[args.indexOf(name) + 1] : undefined)
const arena = option('--category')
const baseRef = option('--base') ?? 'origin/main'
const known = new Set(['--category', '--base', '--check', arena, option('--base')])
if (!arena || args.some(arg => !known.has(arg))) {
  console.error('Usage: apply-reviewed-corrections.ts --category ARENA [--base REF] [--check]')
  process.exit(2)
}

const judgeCell: CellJudge = ({ arena, productId, productName, story, evidence }) => resolveCellVerdict({
  catId: arena, productId, productName, story, evidence,
  hash: cellHash(story, evidence, PROMPT_VERSION), cacheFile: '',
})

async function main() {
  if (args.includes('--check')) {
    const cells = verifyReviewedCorrections({ arena: arena! })
    console.log(`verified ${cells.length} reviewed correction(s) for ${arena}${cells.length ? `: ${cells.join(', ')}` : ''}`)
    return
  }
  const base = execFileSync('git', ['merge-base', 'HEAD', baseRef], { encoding: 'utf8' }).trim()
  const cells = await applyReviewedCorrections({ arena: arena!, base, judgeCell })
  console.log(`applied ${cells.length} reviewed correction(s) for ${arena}: ${cells.join(', ')}`)
}

main().catch(error => {
  console.error(error instanceof Error ? error.message : error)
  process.exitCode = 1
})
