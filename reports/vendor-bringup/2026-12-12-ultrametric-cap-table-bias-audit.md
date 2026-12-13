# Ultrametric Cap Table bias audit: launch evidence refresh

Ultrametric Cap Table is built by Ultrametric Inc, which operates this site. This record
audits the refresh that followed the product's launch. It supplements the
[2026-12-11 audit](2026-12-11-ultrametric-cap-table-bias-audit.md) and, like it, assigns
no replacement verdict, quality, score or rank.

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

## Result

Publication stays held for human review under `policies/REVIEW_POLICY.md`. The refresh
resolves the 2026-12-11 finding on `agentic-nl-commands` and part of the OpenAPI finding.
The `law-firm-collaboration` finding is unchanged. The checks below found no new cell
that exceeds its cited evidence, though several new positives rest on a single
landing-page sentence.

As computed, the product leads the arena on the AI-era index (25.2, was 15.6) and on
coverage score (20.7, was 16.2). Carta is second at 14.1. On the set-up-cap-table step
"Choose cap table tool" it moves from fifth to fourth of nine.

## Verdict changes

Seventeen Ultrametric cells changed; no other product's cells changed.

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
| `api-sandbox` | partial 3 | partial 4 | none |
| `agentic-mcp-client` | none 0 | na | none |
| `agentic-webhooks`, `api-versioning-policy`, `partner-scoped-equity-access`, `board-consents-esign` | | confidence only | |

`docs-26` is the landing-page sentence "The same operations as HTTP endpoints under
`/cap-table` and `/signing`, described in the [OpenAPI document](https://api.ultrametric.ai/openapi.json)."

## Findings

**OpenAPI document, partly resolved.** The judged pack now cites the specification through
the landing page (`docs-26`), and `api-machine-spec`, `agentic-public-api` and
`equity-api-read` no longer state that none exists. The document itself still yields no
evidence item: it is about 720,000 characters, extraction gives each of the 22 sources an
equal window of about 2,700 characters, and the window covers the process-API description
and the first analytics path. The keyless probe checks OpenAPI paths on the docs origin
only, so no probe row records the document either. A hands-on fetch on 2026-12-12 returned
HTTP 200 with OpenAPI 3.1.0, 48 paths, 11 under `/cap-table/` and 15 under `/signing/`
(sha256 `69910a5c…9047`). The `api-machine-spec` and `agentic-public-api` rationales list
reachability as unconfirmed by the pack. Across the fleet, a full 8 for `api-machine-spec`
on one claimed-docs item with no probe has eight precedents (for example Polar and
Pipedrive), so the grade is within calibration.

**`/signing` endpoints are staff-only preview.** `docs-26` says the HTTP API exposes the same
operations under `/signing`. The documents page states that signing in Ultrametric is in
preview for Ultrametric staff organizations only and that other organizations sign outside
Ultrametric. `board-consents-esign` cites `docs-26` but stays partial 4 at low confidence and
credits no e-signature routing, so no cell scores signing. A later extraction that lifts the
preview limit into the pack would let the judge see it directly.

**`law-firm-collaboration` partial 5, unchanged.** The same two items support it, and the
overview page still states that advisers have read-only access. In-memory recomputation
with this cell at none moves the coverage score from 20.7 to 20.2; order unchanged.

**`agentic-nl-commands`, resolved.** The judge moved it from full 7 to partial 6, the
arena-peer level the 2026-12-11 audit identified.

## Cells checked and left as computed

- `agentic-headless` full 7: the rationale lists documented non-interactive CI
  authentication as missing. Peers Carta and Ledgy are partial 5. Full 7 is the lowest full
  grade in the fleet distribution (60 cells). At partial 6, AI-era 24.1, still first.
- `agentic-mcp-server` full 9 (high): docs plus a probe-confirmed docs page. Carta and Cake
  Equity are full 7. The fleet has 103 full 9 cells. At full 7, AI-era 24.2, still first.
- `agentic-mcp-client` na: four peers (Cake Equity, Eqvista, Qapita, Vestd) are na and five
  are none, so the arena is split. At none, AI-era 23.1, still first.
- `rule-701-form-3921` partial 6: `docs-24` states the compliance collection returns Rule 701
  headroom, Form 3921 data, QSBS per holder, 83(b) status and 409A checks. The rationale
  credits tracking only. Peers with credit are partial 3 or 4.
- `agentic-ai-insights` partial 4 (low): the rationale notes the reasoning comes from the
  user's agent. Carta is partial 4, AngelList partial 5.

## Sensitivity

Recomputed in memory with `lib/scoring` (no files written): with `api-machine-spec` at none,
AI-era 20.7; with it and `agentic-public-api` at none, 18.9. With all six cells above at
their earlier or peer values (`agentic-mcp-server` full 7, `agentic-headless` partial 6,
`api-machine-spec` none, `agentic-public-api` none, `law-firm-collaboration` none,
`agentic-mcp-client` none), AI-era 15.2 against Carta's 14.1. First place holds in every
scenario tested.

## Coverage notes

- No community sources; the pack has no community tier.
- The landing page no longer names Carta, and no evidence item compares the product with
  another vendor.
- The JSON record beside this file lists the evidence and cache digests for the cells above.
