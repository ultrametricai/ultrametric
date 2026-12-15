# Ultrametric Cap Table bias audit: launch evidence refresh

Ultrametric Cap Table is built by Ultrametric Inc, which operates this site. This record
audits the refresh that followed the product's launch. It supplements the
[2026-12-11 audit](2026-12-11-ultrametric-cap-table-bias-audit.md) and, like it, assigns
no replacement verdict, quality, score or rank. It was revised on 2026-12-15 after review
of PR #891.

## What ran

`products.json` changed in two places: `urls.site` moved from
`https://ultrametric.ai/get-started` to `https://ultrametric.ai/cap-table`, which returned
HTTP 200 on 2026-12-12 after returning 404 on 2026-12-11, and `/get-started` moved to
`urls.extra`. The OpenAPI document and the eight cap table docs pages were already listed
and were crawled again at their current content.

Stages: `crawl`, `extract` and `judge --product ultrametric-cap-table`, then
`derive --category equity-management` and the step-ranking, story-graph, vendor-review and
score-interval generators. `normalize` refused to run because real verdicts exist in the
arena; forcing it would replace the taxonomy and require re-judging every product, so the
taxonomy is unchanged. `probe` and `collect-community` were not re-run. No peer verdict
changed.

Extraction added nine claimed-docs items (`ultrametric-cap-table-docs-21` to `-29`) and
kept every earlier item. Four come from the landing page, two from the history page, and
one each from the tools page and the CLI configuration and install pages.

## Reconciliation

The raw judge proposals were reconciled with
`rankings-engine/scripts/reconcile-refresh.ts --category equity-management --baseline 24bed81f27`.
The baseline commit carries the launch product record on the 2026-12-11 judged state, so
roster and taxonomy match. The reconciliation retained the baseline row for two cells whose
grade changed without new cited support:

- `api-sandbox`: the proposal raised quality 3 to 4 citing only the unchanged `docs-17`.
  Published value: partial 3.
- `agentic-mcp-client`: the proposal moved none to na with no new evidence. Published
  value: none 0.

The raw proposals stay in the judge cache. The retention ledger is
`rankings-engine/cache/refresh-retention/equity-management/decisions.json`.

## Result

Publication stays held under `policies/REVIEW_POLICY.md`. Review of PR #891 found three
cells whose credit their cited evidence does not support. The reconciliation path accepts
them, because each cites a new source or is unchanged from the baseline, and the reviewed
withdrawal planner cannot replace cells for a product with no accepted row on main. No
reviewed path in the repository can represent these corrections, so they are recorded here
unchanged.

As computed after reconciliation, the product leads the arena on the AI-era index (23.0,
was 15.6 on 2026-12-11) and on coverage score (20.2, was 16.2). Carta is second at 14.1. On
the set-up-cap-table step "Choose cap table tool" it moves from fifth to fourth of nine.

## Verdict changes as published

Fifteen Ultrametric cells changed from the 2026-12-11 state; no other product's cells changed.

| Cell | Before | After | Cited new evidence |
| --- | --- | --- | --- |
| `api-machine-spec` | none 0 | full 8 | docs-26 |
| `agentic-public-api` | none 0 | partial 6 | docs-26 |
| `rule-701-form-3921` | none 0 | partial 6 | docs-24 |
| `agentic-ai-insights` | none 0 | partial 4 (low) | docs-21, docs-24 |
| `agentic-headless` | partial 6 | full 7 | docs-26, docs-28 |
| `agentic-mcp-server` | full 8 | full 9 | docs-27 |
| `agentic-nl-commands` | full 7 | partial 6 | docs-27, docs-29 |
| `cap-table-single-source` | partial 5 | partial 6 | docs-22, docs-25 |
| `equity-api-read` | partial 4 | partial 5 | docs-22, docs-26 |
| `automation-bulk-operations` | partial 4 | partial 5 | docs-21 |
| `safe-convertible-issuance` | partial 3 | partial 4 | docs-26 |
| `agentic-webhooks`, `api-versioning-policy`, `partner-scoped-equity-access`, `board-consents-esign` | | confidence only | |

`docs-26` is the landing-page sentence "The same operations as HTTP endpoints under
`/cap-table` and `/signing`, described in the [OpenAPI document](https://api.ultrametric.ai/openapi.json)."

## Open findings: corrections the reviewed paths cannot represent

**`safe-convertible-issuance` partial 4.** The rationale and support credit `docs-26`'s
`/signing` endpoints as showing that signing exists. The documents page states that signing
in Ultrametric is a preview for Ultrametric staff organizations only and that other
organizations sign outside Ultrametric. The 2026-12-12 version of this audit said no cell
credits signing; that was wrong. At the baseline partial 3, coverage score 20.0; order
unchanged.

**`agentic-ai-insights` partial 4 (low).** The story asks for AI-generated insights inside
the product. The cited import, reconcile and compliance excerpts (`docs-1`, `docs-21`,
`docs-24`) describe deterministic checks and proposed corrections, and the rationale itself
attributes the AI reasoning to the user's external agent. At none, AI-era 22.2 and coverage
score 19.8; order unchanged.

**`diligence-data-room` partial 3 (low), unchanged grade.** The rationale says counsel can
access the underlying documents. `docs-12` establishes the Adviser role and `docs-11`
protected PDF storage; no cited item shows that an adviser can open a stored PDF or that a
user can share it with counsel. The overview page says equity documents return `FORBIDDEN`
for advisers. The 2026-12-11 judgment made the same claim at the same grade. At none,
coverage score 19.9; order unchanged.

With all three at those values together: AI-era 22.2, coverage score 19.3, still first.

## Other findings

**OpenAPI document, partly resolved.** The judged pack cites the specification through the
landing page (`docs-26`), and `api-machine-spec`, `agentic-public-api` and `equity-api-read`
no longer state that none exists. The document itself still yields no evidence item: it is
about 720,000 characters, extraction gives each of the 22 sources an equal window of about
2,700 characters, and the window covers the process-API description and the first analytics
path. The keyless probe checks OpenAPI paths on the docs origin only. A hands-on fetch on
2026-12-12 returned HTTP 200 with OpenAPI 3.1.0, 48 paths, 11 under `/cap-table/` and 15
under `/signing/` (sha256 `69910a5c…9047`). Across the fleet, a full 8 for
`api-machine-spec` on one claimed-docs item with no probe has eight precedents (for example
Polar and Pipedrive).

**`board-consents-esign` partial 4 (low).** It cites `docs-26` but credits no e-signature
routing.

**`law-firm-collaboration` partial 5, unchanged.** The overview page still states that
advisers have read-only access. At none, coverage score 19.7; order unchanged.

**`agentic-nl-commands`, resolved.** The judge moved it from full 7 to partial 6, the
arena-peer level the 2026-12-11 audit identified.

## Cells checked and left as computed

- `agentic-headless` full 7: the rationale lists documented non-interactive CI
  authentication as missing. Peers Carta and Ledgy are partial 5. At partial 6, AI-era 22.0.
- `agentic-mcp-server` full 9 (high): docs plus a probe-confirmed docs page. Carta and Cake
  Equity are full 7. At full 7, AI-era 22.1.
- `rule-701-form-3921` partial 6: `docs-24` states the compliance collection returns Rule 701
  headroom, Form 3921 data, QSBS per holder, 83(b) status and 409A checks. The rationale
  credits tracking only. Peers with credit are partial 3 or 4.

## Sensitivity

Recomputed in memory with `lib/scoring` (no files written) on the reconciled verdicts: with
`api-machine-spec` at none, AI-era 18.4; with it and `agentic-public-api` at none, 16.9.
With `agentic-mcp-server` full 7, `agentic-headless` partial 6, `api-machine-spec` none,
`agentic-public-api` none and `law-firm-collaboration` none together, AI-era 15.0 against
Carta's 14.1. First place holds in every scenario tested.

## Coverage notes

- No community sources; the pack has no community tier.
- The landing page no longer names Carta, and no evidence item compares the product with
  another vendor.
- The JSON record beside this file lists the evidence and cache digests for the cells above.
