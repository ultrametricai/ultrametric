# Decision record: retained judgment reconciliation (2026-12-09)

## Ruling

Founder ruling, 2026-12-09, verbatim:

> "fix the retained judgement recon plan"

This is the reviewed-plan authorization that the wave-11 ledger
(`reports/evidence-parity/2026-12-08-api-quality-wave11.json`) required before the
five blocked re-judge entries could proceed: a separately reviewed plan that
reconciles retained judgments before any judge or derive runs in those arenas.

## Problem

The refresh-reconciliation retention policy
(`rankings-engine/refresh-reconciliation.ts`, invoked by
`rankings-engine/scripts/reconcile-refresh.ts` between judge and derive in the
scheduled workflows) retains the published baseline grade whenever a re-judge
re-rolls a cell without new source support. The retained grade is written back to
`open-rankings/<arena>/verdicts.json` and recorded in
`rankings-engine/cache/refresh-retention/<arena>/decisions.json`, but the rejected
raw model proposal stays in
`rankings-engine/cache/judge/<arena>/<product>/<story>.json`.

In five arenas this left the raw judge caches disagreeing with the published
verdicts on every retained cell. The judge stage (`rankings-engine/stages/judge.ts`)
fails a scoped `--product` publication in an arena with a retention sidecar when any
untouched sibling's raw cache differs from the published matrix, so every wave-11
re-judge entry for these arenas was blocked (example: business-phone
`aircall:agentic-ai-insights` publishes partial, quality 6, while the raw cache
holds the rejected full, quality 7 proposal). A category-wide judge-plus-derive
without reconciliation would republish the rejected proposals and flip the retained
cells.

## Authority

The published verdicts are the engine's accepted output: refresh reconciliation
validated each retained grade against its origin commit, its decision baseline, and
the current evidence before retaining it, and the ranked numbers derive from those
verdicts. The raw cache rows for these cells are proposals that reconciliation
rejected for lacking new source support. Aligning the caches with the published
verdicts copies already-accepted engine output; it sets no verdict and moves no
score by hand.

## Mechanism

`rankings-engine/scripts/reconcile-retained-judgment-caches-2026-12-09.ts` applies
the settle-script pattern established by `rankings-engine/scripts/revert-churn.ts`
and `settle-business-phone-ringcentral-churn.ts` (the pattern the PR #734 era
cache-retention fixes rely on): for every cell named by a retention decision whose
raw cache verdict differs from the published row, the cache's `verdict` object is
replaced with the published `verdicts.json` row verbatim, while the cache's `hash`
and `keyVersion` stay exactly as the judge wrote them, so a judge run recognizes the
cell as settled instead of republishing the rejected proposal. `verdicts.json` is
read, never written.

The script refuses to touch any cell not named by a retention decision and fails
closed on a missing cache, a malformed ledger, or a published row that no longer
satisfies the verdict rules. Every cell is validated and planned before any file
is written, the order `reconcileRefresh` uses, so a failure on a later cell
leaves every file untouched. After patching, it rewrites the arena's retention
sidecar with no retained entries and a recomputed snapshot identity (the same
digest `refresh-reconciliation.ts` computes), because a retained entry whose raw
cache matches the published row is an orphan to `prepareRetainedRepair`, and a stale
identity would fail the next scheduled repair closed. The rewritten sidecar is
validated in tests against the engine's own `prepareRetainedRepair`
authentication. A second run finds every cell settled and writes nothing.

Cells of the wave-11 target products whose evidence packs changed carry stale cache
hashes; they are patched for the recount but remain cache misses, and the pending
keyed re-judge re-rolls them under the appended evidence as intended. Until that
re-judge lands, scheduled reconciliation and retained repair fail closed on those
cells instead of accepting an unproven flip, the same outcome their stale divergent
caches produced before this alignment; a unit test pins that path. Keeping their
retained ledger entries was not an option: an entry whose stale cache cannot prove
its origin fails `verifyRetainedDecision` and would block the whole arena's
scheduled repair.

## Scope

The five arenas whose wave-11 re-judge entries were blocked, with the mismatch
counts verified against the retention decisions and raw caches on 2026-12-09:

| Arena | Retained cells patched | Stale-hash cells among them |
| --- | --- | --- |
| authenticator-apps | 75 | 4 (authy, pending re-judge) |
| mobile-payments | 48 | 6 (shopify-pos, pending re-judge) |
| observability | 60 | 9 (signoz, pending re-judge) |
| compliance-screening | 7 | 0 |
| business-phone | 5 | 0 |

The other arenas with retention sidecars have no blocked re-judge entry and are not
touched by this plan.

## Verification

- Recount after patching: zero cells in the five arenas where the raw cache verdict
  differs from the published row.
- A second script run patches zero cells and rewrites nothing.
- `pnpm engine derive` for each arena after patching changed only `generatedAt` and
  the derived `fingerprint`; every leaderboard entry and score is byte-identical,
  and the timestamp-only restamps were reverted so the derived files stay unchanged.
- `pnpm recompute-check` passes: rankings remain the deterministic product of the
  unchanged verdicts.
- Unit tests (`rankings-engine/__tests__/retained-judgment-cache-reconciliation.test.ts`)
  cover mismatch detection, verbatim patching with hash preservation, refusal of
  cells without a retention decision, idempotence, plan-before-write atomicity,
  the stale-hash fail-closed path, and `prepareRetainedRepair` acceptance of the
  rewritten sidecar.

The wave-11 ledger entries for these five arenas flip from
`blocked-retained-judgment-review` to reconciled, restoring the executable re-judge
commands. The keyed CI re-judge itself runs after merge under its own scoped
approval; this change spends no model calls.
