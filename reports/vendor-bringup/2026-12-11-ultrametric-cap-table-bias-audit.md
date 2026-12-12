# Ultrametric Cap Table bias audit

Ultrametric Cap Table is built by Ultrametric Inc, which operates this site. This
record is the owner-product bias audit of its first engine pass in the Cap Table &
Equity arena. The pass ran crawl, extract, collect-community, probe, `judge --product`
and `derive` with no edited evidence, verdicts or cache records. The audit assigns no
replacement verdict, quality or score.

## Result

Publication is held for human review. Two positive cells exceed what their cited
evidence supports, and a listed API specification is missing from the judged pack.
For a product with no accepted baseline, the reviewed withdrawal path cannot replace
individual cells, so under `policies/REVIEW_POLICY.md` the ranking addition stays
unpublished until a maintainer decides how to proceed.

As computed, the product leads the arena leaderboard on the AI-era index (15.6 against
Carta's 14.1) and on coverage score (16.2). On the set-up-cap-table step "Choose cap
table tool" it places fifth of nine.

## Findings

**`law-firm-collaboration`, partial, quality 5.** The judge combined the Adviser role
(`ultrametric-cap-table-docs-12`) with template filling (`ultrametric-cap-table-docs-11`)
toward counsel preparing documents in the platform. The cited overview page states that
an adviser has read-only access and that saves and equity documents return `FORBIDDEN`
for advisers. A read-only lawyer role is established; preparing documents and updating
records are not. With this cell at none, the coverage score falls from 16.2 to 15.7 and
the leaderboard order is unchanged.

**`agentic-nl-commands`, full, quality 7.** The cited pack contains one natural-language
example (listing your own equity, `ultrametric-cap-table-docs-13`) plus MCP, CLI and
skills artifacts. Across the fleet, packs of that shape (Qdrant, Chroma, Moss in
vector-databases) are judged partial at quality 5, while full cells (Mollie, PayPal,
Cal.com, Quo) cite explicit natural-language operation across many resources. Arena
peers Carta and Cake Equity hold partial 6 and partial 5. The judge's own rationale
lists broader examples as missing. Recomputed with this cell at partial 6, the AI-era
index is 14.4 (still first); at none, 13.2 (second, behind Carta).

**Listed OpenAPI specification omitted.** `urls.extra` lists
`https://api.ultrametric.ai/openapi.json`, which returned HTTP 200 with an OpenAPI 3.1
document of 48 paths, 13 of them under `/cap-table/`. The extraction produced no item
from it, and the keyless probe checks only the docs origin. The `api-machine-spec`,
`agentic-public-api` and `api-interactive-docs` verdicts (none) and the `equity-api-read`
and `openness-api-parity` rationales state that no specification exists. Following the
Dover precedent (`2026-11-19-dover-withdrawal.json`), this incomplete assessment is not
published as a capability absence. Adding evidence for an affiliated product routes to
human review.

## Cells checked and left as computed

- `api-versioning-policy` partial 3 rests on a versioned JSON result envelope with no
  deprecation policy. Fleet calibration grants partial 3 for a versioned interface
  without a deprecation policy (for example Ardent and Cal.com). All nine arena peers
  are none.
- `api-sandbox` partial 3 rests on the `staging` environment option. The source page
  adds "Use staging only when working with a staging account and test data."
- Recomputed with both of these at none, Carta leads the AI-era index 14.1 to 14.0.
  First place therefore depends on two quality-3 cells that are each consistent with
  fleet calibration.
- `board-consents-esign` partial 4 cites a correction that references a board consent
  document (`ultrametric-cap-table-docs-7`) and draft generation. It credits no
  e-signature routing.
- `bulk-security-issuance` full 7 rests on import of a whole Carta, Pulley or
  spreadsheet export, which matches the story's batch of historical transactions.
- `agentic-mcp-server`, `agentic-official-cli` and `agentic-agent-docs` are full on
  probe-confirmed documentation pages.

## Coverage notes

- No community sources were found, so the pack has no community tier.
- The extraction captured 20 items from 19 pages. The source pages also state limits
  that are not in the pack, including "There is no separate web portal" and "Signing
  within Ultrametric is not available" (documents page).
- `urls.site` is `https://ultrametric.ai/get-started` because `https://ultrametric.ai/cap-table`
  returned HTTP 404 on 2026-12-11.

The JSON record beside this file lists the evidence and cache digests for the cells
above.
