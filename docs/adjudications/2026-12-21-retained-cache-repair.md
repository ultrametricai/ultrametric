# Decision record: retained judgment cache settlement (2026-12-21)

## Problem

In every arena with a refresh-retention ledger, the raw judge caches of retained cells
still carried the re-roll proposals that refresh reconciliation rejected, so they
differed from the published `verdicts.json` rows. The judge stage fails such arenas
closed: every scoped `--product` publication is blocked because an untouched sibling's
raw cache differs from the published matrix.

A read-only scan on 2026-12-21, re-run for this repair, found 663 mismatched retained
cells across all 20 retention-ledger arenas, of which 19 are hash-stale (evidence
changed since the judgment: authy 4, shopify-pos 6, signoz 9), plus 6 mismatched cells
outside any retention decision, all on `equity-management/ultrametric-cap-table`.

## Review record this repair answers

PR [#871](https://github.com/ultrametricai/ultrametric/pull/871) proposed copying the
published rows into the raw caches and clearing the retention ledgers. The maintainer
review rejected it twice and the PR merged as its withdrawal
(`reports/evidence-parity/2026-12-09-retained-cache-rewrite-withdrawal.md`). The
withdrawal record states the requirement for a future repair: it must preserve raw
responses and authenticate retained origins. Each review objection maps to a design
decision here:

1. **"It replaced saved judge responses."** No raw response is overwritten or deleted.
   Where the published row becomes the live cache entry, the displaced response is
   archived verbatim in the same file under `superseded`, with the `hash` and
   `keyVersion` the judge wrote and the published state that displaced it. The judge
   stage's cache writer now preserves this archive across future re-judges.
2. **"It cleared the origin ledger."** No ledger is cleared. Each settled cell's entry
   moves from `retained` to `settled`, keeping its model `origin` and
   `decisionBaseline` and adding the published state it was aligned to, SHA-256
   digests of the retained row and of the archived raw response, and the verification
   method. The 19 stale-hash entries and the 2 founder-affiliated retained entries
   stay in `retained` byte-for-byte.
3. **"It removed the distinction between raw proposals and accepted retained
   results."** A reader of a settled cache file sees both: `verdict` is the accepted
   published row, `superseded[].verdict` is what the judge originally proposed, with
   the supersession reason on the record.
4. **"Future reconciliation loses the retained baseline origin" (stale cells).** The
   stale entries keep their origins in `retained` and their cells stay fail-closed
   pending the keyed re-judge. For settled cells, the aligned cache itself proves the
   retained row at future baselines, so `reconcileRefresh` resolves their origin from
   the baseline without the ledger; it also carries `settled` entries forward while
   they still describe the live outcome.
5. **Plan-before-write (Greptile finding on the withdrawn script).** Every write
   across every requested arena is planned and validated before any file changes; a
   failure on a later cell or arena leaves every file untouched, and a second run
   plans nothing.

## Authentication

Settlement is per cell and fail-closed. Before a cell is touched, the engine's own
`verifyRetainedDecision` proves the ledger entry against trusted ancestry: the origin
and decision-baseline commits are ancestors of the published state, both historical
snapshots carry the retained row, the raw cache matches the current evidence pack, the
cited support is intact, and the raw proposal is an unsupported flip. All 642 eligible
cells passed; zero were unverifiable. The scheduled repair gate
(`prepareRetainedRepair`) now verifies every `settled` entry the same way on each run:
a tampered entry, row, or archive fails the arena closed.

## Scope and counts

Applied by `rankings-engine/scripts/repair-retained-judgment-caches-2026-12-21.ts`
against published state `91643dae9eb8a1c2bba42b1b65a2951955cd3c76`. Settled cells per
arena:

| Arena | Settled | Held |
| --- | --- | --- |
| accounting | 4 | 0 |
| agentic-commerce | 5 | 0 |
| ai-research-agents | 8 | 0 |
| ai-video | 17 | 0 |
| authenticator-apps | 71 | 4 stale (authy) |
| business-phone | 5 | 0 |
| card-issuing | 6 | 0 |
| code-hosting | 13 | 0 |
| compliance-automation | 60 | 0 |
| compliance-screening | 7 | 0 |
| customer-data-platforms | 31 | 0 |
| edge-platforms | 39 | 0 |
| email | 66 | 0 |
| equity-management | 0 | 2 founder-affiliated |
| feature-flags | 83 | 0 |
| gpu-clouds | 44 | 0 |
| meeting-ai | 50 | 0 |
| mobile-payments | 42 | 6 stale (shopify-pos) |
| observability | 51 | 9 stale (signoz) |
| screen-sharing | 40 | 0 |
| **Total** | **642** | **21** |

## Exclusions

- **19 stale-hash cells** (authy, shopify-pos, signoz): evidence changed after the
  judgment, so the retained decision cannot be re-proven mechanically. They keep their
  `retained` entries, stay fail-closed, and are pending their keyed re-judge under the
  appended evidence.
- **8 `ultrametric-cap-table` cells** (2 retained, 6 outside any retention decision):
  the product is founder-affiliated, so its cells are excluded from mechanical
  settlement and left to the founder's own review under the owner-product bias-audit
  policy. The `equity-management` ledger is unchanged.
- **Mismatched cells outside retention decisions** in any arena are reported and never
  touched; the script carries no authority over them.

## Zero score movement

`verdicts.json` files are read, never written. After the repair, `git diff` against
accepted main under `open-rankings/` is empty, and `pnpm recompute-check` reports ALL
DETERMINISTIC across every arena and step-rankings, so `rankings.json`,
`step-rankings.json` and every derived output are byte-identical to accepted main. The
only verdict content written is verbatim copies of already-published rows; no grade,
quality, rank or score was set by hand.

## Actions not taken

- No model calls and no paid re-judge; the keyed re-judge for the 19 stale cells runs
  under its own scoped approval.
- No publication unblocking beyond the cache alignment itself; existing holds and
  reviewed-corrections gates stay in place.
- No edits to evidence, probes, proofs or any published surface.
