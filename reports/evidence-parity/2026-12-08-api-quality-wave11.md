# API-quality research wave 11: the withheld cells

This wave works the withheld-cells research queue from the api-gap-repair run of
2026-12-03 (issue #825): sixty needs-research cells across sixteen products in
thirteen arenas, each marked "no mechanically verifiable surface" by the scheduled
workflow. Every cell was researched by hand with recorded fetches (exact URL, HTTP
status, date, and verbatim marker text, replayed fail-closed by the wave script).
Thirty-three evidence rows were appended across the sixteen products.

No judge or derive ran in this lane. The engine's LLM stages need
`ANTHROPIC_API_KEY`, which is local-engine-only and absent here by design; the
coordinator dispatches the keyed CI re-judge and derive per the `rejudgeQueue` in
the JSON ledger after merge. Verdicts, rankings, and step rankings are untouched.

Quo and Alloy re-enter with fresh 2026-12-08 live verification of every URL; their
wave-10 proposals were withdrawn to accepted main and remain in commit
`27fdb08b304215f867c90461a19a35630cd34cf7`. The alloy sandbox row leads with the
vendor's no-data-boundary caveat per the PR #691 reframe precedent. The bentolabs
api-machine-spec cell is untouched under the 2026-12-03 standing ruling (the
docs-host openapi.json is a starter sample; re-confirmed at fetch: "OpenAPI Plant
Store" with a sandbox.mintlify.com server).

Reachability recorded in the script and JSON ledger: www.canada.ca and
developer.gst.gov.in wall the wave probe UA and are fetched with curl's default UA;
api.canada.ca no longer resolves; einv-apisandbox.nic.in times out from this
vantage; help.twilio.com and the dev.socrata.com foundry pages serve client-rendered
shells.

| Product | Arena | Story | Disposition | Evidence / checked |
| --- | --- | --- | --- | --- |
| authy | authenticator-apps | api-machine-spec | checked-still-absent | no spec; twilio-oai carries no Authy document |
| authy | authenticator-apps | api-interactive-docs | checked-still-absent | static reference, no console |
| authy | authenticator-apps | api-sandbox | checked-still-absent | no test credentials; production host probed (authy-api-live-20261208) |
| authy | authenticator-apps | api-versioning-policy | evidence-appended | authy-api-eol-20261208 (EOL/deprecation notice; both readings carried) |
| colorado-sos | government-services | api-machine-spec | evidence-appended | colorado-sos-soda-20261208 (live SODA API probe; no OpenAPI, platform caveat) |
| colorado-sos | government-services | api-interactive-docs | checked-still-absent | foundry target is a client-rendered shell |
| colorado-sos | government-services | api-sandbox | checked-still-absent | no sandbox (data.colorado.gov/sandbox 404) |
| colorado-sos | government-services | api-versioning-policy | evidence-appended | colorado-sos-soda-versioning-20261208 (SODA endpoint versioning; platform caveat) |
| cra | government-services | api-machine-spec | checked-still-absent | no public API; api.canada.ca NXDOMAIN |
| cra | government-services | api-interactive-docs | checked-still-absent | portal services only; EFILE is certified-software-only |
| cra | government-services | api-sandbox | checked-still-absent | no public test environment |
| cra | government-services | api-versioning-policy | checked-still-absent | no public API to version (counter rows appended) |
| gst-india | government-services | api-machine-spec | checked-still-absent | portal content client-rendered; no verifiable artifact (wall row appended) |
| gst-india | government-services | api-interactive-docs | checked-still-absent | no console markup served |
| gst-india | government-services | api-sandbox | checked-still-absent | einv-apisandbox.nic.in unreachable; nothing verifiable on the portal |
| gst-india | government-services | api-versioning-policy | checked-still-absent | Releases Notes nav section exists; content unverifiable |
| tx-comptroller | government-services | api-machine-spec | evidence-appended | tx-comptroller-soda-20261208 (live SODA API probe; no OpenAPI, platform caveat) |
| tx-comptroller | government-services | api-interactive-docs | checked-still-absent | foundry target is a client-rendered shell |
| tx-comptroller | government-services | api-sandbox | checked-still-absent | no sandbox |
| tx-comptroller | government-services | api-versioning-policy | evidence-appended | tx-comptroller-soda-versioning-20261208 (platform caveat) |
| shopify-pos | mobile-payments | api-machine-spec | evidence-appended | shopify-pos-admin-graphql-schema-20261208 (recorded keyless introspection POST) |
| shopify-pos | mobile-payments | api-interactive-docs | evidence-appended | shopify-pos-graphiql-20261208 (GraphiQL explorer) |
| shopify-pos | mobile-payments | api-sandbox | evidence-appended | shopify-pos-dev-stores-20261208 (dev stores) |
| shopify-pos | mobile-payments | api-versioning-policy | evidence-appended | shopify-pos-versioning-20261208 (quarterly versions, 12-month support, POS listed) |
| trello | project-management | api-machine-spec | evidence-appended | trello-openapi-20261208 (OpenAPI 3.0.0, 191 paths) |
| trello | project-management | api-interactive-docs | checked-still-absent | 1.1 MB static reference, zero try-it markup |
| trello | project-management | api-sandbox | checked-still-absent | no sandbox (/cloud/trello/sandbox 404, replayed) |
| trello | project-management | api-versioning-policy | evidence-appended | trello-changelog-20261208 (source-of-truth changelog with deprecation notices) |
| trello | project-management | interface-rate-limit-disclosure | evidence-appended | trello-rate-limits-20261208 (numeric limits and 429 semantics) |
| bentolabs | llm-evals-observability | api-interactive-docs | checked-still-absent | /api-reference 404, replayed |
| bentolabs | llm-evals-observability | api-sandbox | checked-still-absent | zero sandbox text outside the starter sample |
| bentolabs | llm-evals-observability | api-versioning-policy | evidence-appended | bentolabs-sdk-changelog-20261208 (SemVer SDK notes; both readings carried) |
| signoz | observability | api-machine-spec | evidence-appended | signoz-openapi-20261208 (OpenAPI 3.0.3 at a stable vendor URL) |
| signoz | observability | api-interactive-docs | evidence-appended | signoz-api-reference-20261208 (per-release Scalar reference; caveat carried) |
| signoz | observability | api-sandbox | checked-still-absent | no sandbox (signoz.io/sandbox 404, replayed) |
| signoz | observability | api-versioning-policy | evidence-appended | signoz-versioned-apiref-20261208 (version-pinned references; caveats carried) |
| convertio | file-converters | api-machine-spec | checked-still-absent | openapi.json 404 on both hosts, replayed |
| convertio | file-converters | api-interactive-docs | checked-still-absent | static docs, zero try-it strings |
| convertio | file-converters | api-sandbox | checked-still-absent | prepaid minutes only |
| convertio | file-converters | api-versioning-policy | checked-still-absent | unversioned endpoint, /changelog 404, replayed |
| libreoffice | file-converters | api-machine-spec | checked-still-absent | desktop UNO SDK, no hosted API (both readings carried) |
| libreoffice | file-converters | api-interactive-docs | checked-still-absent | static SDK docs |
| libreoffice | file-converters | api-sandbox | checked-still-absent | no hosted sandbox |
| libreoffice | file-converters | api-versioning-policy | checked-still-absent | UNO compatibility statement quoted (both readings carried) |
| cfo-ai | fp-a | api-machine-spec | checked-still-absent | MCP-only; /api-reference 404, replayed |
| cfo-ai | fp-a | api-interactive-docs | checked-still-absent | static MCP tools reference |
| cfo-ai | fp-a | api-sandbox | checked-still-absent | no sandbox or test workspace |
| cfo-ai | fp-a | api-versioning-policy | checked-still-absent | /mcp/v2 path note carried (both readings carried) |
| mastra-code | ai-coding | api-machine-spec | checked-still-absent | local library/CLI; openapi.json 404, replayed |
| mastra-code | ai-coding | api-interactive-docs | checked-still-absent | static reference pages |
| mastra-code | ai-coding | api-sandbox | checked-still-absent | no sandbox environment |
| mastra-code | ai-coding | api-versioning-policy | checked-still-absent | /changelog 404, replayed |
| mastra-knowledge | ai-memory | api-machine-spec | checked-still-absent | alpha framework component, no hosted API |
| mastra-knowledge | ai-memory | api-interactive-docs | checked-still-absent | static docs |
| mastra-knowledge | ai-memory | api-sandbox | checked-still-absent | no sandbox for Knowledge |
| mastra-knowledge | ai-memory | api-versioning-policy | checked-still-absent | explicit alpha anti-commitment quoted (counter row) |
| quo | business-phone | api-machine-spec | evidence-appended | quo-openapi-20261208 (vendor-domain OpenAPI 3.1.0 per dated version) |
| quo | business-phone | api-interactive-docs | evidence-appended | quo-tryit-20261208 (per-endpoint Try it) |
| quo | business-phone | api-sandbox | checked-still-absent | zero sandbox text in the 2 MB spec (counter row quo-no-sandbox-20261208) |
| quo | business-phone | api-versioning-policy | evidence-appended | quo-versioning-20261208 (date-based policy with retirement commitment) |
| alloy | compliance-screening | api-machine-spec | evidence-appended | alloy-openapi-20261208 (OpenAPI 3.0.0 at the docs origin) |
| alloy | compliance-screening | api-interactive-docs | evidence-appended | alloy-tryit-20261208 (Try It! panel) |
| alloy | compliance-screening | api-sandbox | evidence-appended | alloy-sandbox-mode-20261208 (isolation caveat first) |
| alloy | compliance-screening | api-versioning-policy | evidence-appended | alloy-deprecations-20261208 (practiced deprecations; caveats carried) |
