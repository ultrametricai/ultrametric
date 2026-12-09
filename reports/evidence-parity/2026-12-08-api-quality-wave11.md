# API-quality research wave 11: the withheld cells

This report records the source checks for issue #825. The JSON ledger retains
exact URLs, HTTP responses, source observations and reachability limits.

Review removed unsupported incoming claims: QueryRoot alone does not establish a
full Shopify schema, and JSON data responses do not establish API specifications
for the Colorado and Texas datasets. Those observations remain in the evidence
packs. Missing paths, keyword absence and client-rendered pages leave capabilities
unverified; they do not establish product-wide absence. Existing published
judgments and negative results are preserved. The ledger keeps inconclusive and
withheld entries in `unresolvedCells`, outside the scheduler's completed `cells`
coverage, so this wave does not remove them from the research queue.

The replay script checks its explicit markers, HTTP statuses and POST response.
It does not revalidate every excerpt clause or every historical observation.
No judge or derive ran. The rejudge queue requires separate scoped approval
before publication. The five entries for arenas with retained judgments
(authenticator-apps, mobile-payments, observability, compliance-screening,
business-phone) were blocked while every retained cell in those arenas published
a value that differed from the raw judge cache, which makes a scoped run reject
an untouched sibling before the target product is judged. The reviewed
reconciliation plan
`docs/adjudications/2026-12-09-retained-judgment-reconciliation.md` (PR #871)
aligned those raw caches with the published grades on 2026-12-09, so the five
entries carry executable commands again.

Original wave inputs remain in commit `e66e59c5beed3f4e6f8621c3f460c95e5c49735a`.
Quo and Alloy wave-10 inputs remain in commit
`27fdb08b304215f867c90461a19a35630cd34cf7`. The Alloy no-data-boundary caveat and
the bentolabs starter-spec exclusion remain in force.

| Product | Arena | Story | Disposition | Recorded evidence or checks |
| --- | --- | --- | --- | --- |
| authy | authenticator-apps | api-machine-spec | needs-research | https://www.twilio.com/docs/authy (200, static reference, no spec download); https://api.github.com/repos/twilio/twilio-oai/contents/spec/json (200: 60 specs, twilio_verify_v2.json present, no authy document); https://api.authy.com/ (200, bare greeting body; recorded in authy-api-live-20261208) |
| authy | authenticator-apps | api-interactive-docs | needs-research | https://www.twilio.com/docs/authy (200, static docs, no request console); https://help.twilio.com/articles/22771146070299-End-user-guide-End-of-Life-EOL-for-Twilio-Authy-Desktop-app (200 but client-rendered JS shell) |
| authy | authenticator-apps | api-sandbox | needs-research | https://www.twilio.com/docs/authy (200, zero sandbox/test-credential text for the Authy API); https://api.authy.com/ (200, production host; no test host documented) |
| authy | authenticator-apps | api-versioning-policy | evidence-appended | authy-api-eol-20261208 |
| colorado-sos | government-services | api-machine-spec | withheld-insufficient-evidence | colorado-sos-soda-20261208 |
| colorado-sos | government-services | api-interactive-docs | needs-research | https://dev.socrata.com/foundry/data.colorado.gov/4ykn-tg5h (200 but client-rendered shell, zero dataset content served); https://www.coloradosos.gov/ (no developer console) |
| colorado-sos | government-services | api-sandbox | needs-research | https://data.colorado.gov/sandbox (404); https://dev.socrata.com/docs/endpoints.html (200, no sandbox/test environment for consumers) |
| colorado-sos | government-services | api-versioning-policy | evidence-appended | colorado-sos-soda-versioning-20261208 |
| cra | government-services | api-machine-spec | needs-research | https://www.canada.ca/en/revenue-agency/services/e-services.html (200, zero API/developer/web-service text; counter row cra-no-public-api-20261208); api.canada.ca (NXDOMAIN, curl exit 6) |
| cra | government-services | api-interactive-docs | needs-research | https://www.canada.ca/en/revenue-agency/services/e-services.html (200, portal services only); https://www.canada.ca/en/revenue-agency/services/e-services/digital-services-businesses/efile-electronic-filers.html (200, certified-software channel; row cra-efile-certified-20261208) |
| cra | government-services | api-sandbox | needs-research | https://www.canada.ca/en/revenue-agency/services/e-services.html (200, zero sandbox/test text); https://www.canada.ca/en/revenue-agency/services/e-services/digital-services-businesses/efile-electronic-filers.html (200, scheduled transmission windows, no public test environment) |
| cra | government-services | api-versioning-policy | needs-research | https://www.canada.ca/en/revenue-agency/services/e-services.html (200); https://www.canada.ca/en/revenue-agency/services/e-services/digital-services-businesses/efile-electronic-filers.html (200, yearly program dates, no API versioning text) |
| gst-india | government-services | api-machine-spec | needs-research | https://developer.gst.gov.in/apiportal/ (200 to plain curl UA: server-rendered shell with API doc sections; JS/captcha wall to browser-like bot UAs; preserved row gst-india-devportal-20261208); https://developer.gst.gov.in/uiassets/js/common/common1.2.js and /uiassets/javascripts/fwk/uiscriptsupgrd.js (200, no spec artifact or template routes) |
| gst-india | government-services | api-interactive-docs | needs-research | https://developer.gst.gov.in/apiportal/ and section routes /apiportal/howToStart, /apiportal/taxpayer, /apiportal/newrelease (200, identical shell, no console markup) |
| gst-india | government-services | api-sandbox | needs-research | https://einv-apisandbox.nic.in/ (curl exit 28, twice: unreachable from this vantage); https://developer.gst.gov.in/apiportal/ (200, no sandbox host in served HTML or fetched bundles) |
| gst-india | government-services | api-versioning-policy | needs-research | https://developer.gst.gov.in/apiportal/newrelease (200, shell titled 'Release Notes', content client-rendered) |
| tx-comptroller | government-services | api-machine-spec | withheld-insufficient-evidence | tx-comptroller-soda-20261208 |
| tx-comptroller | government-services | api-interactive-docs | needs-research | https://dev.socrata.com/foundry/data.texas.gov/9cir-efmm (200 but client-rendered shell, zero dataset content served); https://comptroller.texas.gov/transparency/open-data/ (200, no developer console) |
| tx-comptroller | government-services | api-sandbox | needs-research | https://comptroller.texas.gov/transparency/open-data/ (200, zero sandbox text); https://dev.socrata.com/docs/endpoints.html (200, no consumer test environment) |
| tx-comptroller | government-services | api-versioning-policy | evidence-appended | tx-comptroller-soda-versioning-20261208 |
| shopify-pos | mobile-payments | api-machine-spec | withheld-insufficient-evidence | shopify-pos-admin-graphql-schema-20261208 |
| shopify-pos | mobile-payments | api-interactive-docs | evidence-appended | shopify-pos-graphiql-20261208 |
| shopify-pos | mobile-payments | api-sandbox | evidence-appended | shopify-pos-dev-stores-20261208 |
| shopify-pos | mobile-payments | api-versioning-policy | evidence-appended | shopify-pos-versioning-20261208 |
| trello | project-management | api-machine-spec | evidence-appended | trello-openapi-20261208 |
| trello | project-management | api-interactive-docs | needs-research | https://developer.atlassian.com/cloud/trello/rest/api-group-actions/ (200, 1.1 MB server-rendered reference, zero try-it markup) |
| trello | project-management | api-sandbox | needs-research | https://developer.atlassian.com/cloud/trello/sandbox (404, replayed by the wave script); https://developer.atlassian.com/cloud/trello/rest/api-group-actions/ and /guides/rest-api/rate-limits/ (200, zero sandbox text) |
| trello | project-management | api-versioning-policy | evidence-appended | trello-changelog-20261208 |
| trello | project-management | interface-rate-limit-disclosure | evidence-appended | trello-rate-limits-20261208 |
| bentolabs | llm-evals-observability | api-interactive-docs | needs-research | https://docs.bentolabs.ai/api-reference (404, replayed by the wave script); https://docs.bentolabs.ai/llms.txt (200, lists no API reference pages; the only OpenAPI entry is the ruled starter sample) |
| bentolabs | llm-evals-observability | api-sandbox | needs-research | https://docs.bentolabs.ai/llms.txt (200, zero sandbox text); https://docs.bentolabs.ai/api-reference/openapi.json (200, the only 'sandbox' string in the docs corpus is the Mintlify starter sample's sandbox.mintlify.com server) |
| bentolabs | llm-evals-observability | api-versioning-policy | evidence-appended | bentolabs-sdk-changelog-20261208 |
| signoz | observability | api-machine-spec | evidence-appended | signoz-openapi-20261208 |
| signoz | observability | api-interactive-docs | evidence-appended | signoz-api-reference-20261208 |
| signoz | observability | api-sandbox | needs-research | https://signoz.io/sandbox (404, replayed by the wave script); https://signoz.io/llms.txt (200, zero sandbox/demo/trial text) |
| signoz | observability | api-versioning-policy | evidence-appended | signoz-versioned-apiref-20261208 |
| convertio | file-converters | api-machine-spec | needs-research | https://api.convertio.co/openapi.json (404, replayed by the wave script); https://developers.convertio.co/openapi.json (404, replayed) |
| convertio | file-converters | api-interactive-docs | needs-research | https://developers.convertio.co/api/docs/ (200, static reference, zero Try/Run strings, curl samples only) |
| convertio | file-converters | api-sandbox | needs-research | https://convertio.co/api/pricing/ (200, prepaid minutes only, '10 cents per minute'); https://developers.convertio.co/api/docs/ (200, zero sandbox/test-mode text) |
| convertio | file-converters | api-versioning-policy | needs-research | https://developers.convertio.co/changelog (404, replayed by the wave script); https://developers.convertio.co/api/docs/ (200, unversioned endpoint paths, zero versioning/deprecation text) |
| libreoffice | file-converters | api-machine-spec | needs-research | https://api.libreoffice.org/ (200, desktop UNO SDK docs; context row libreoffice-sdk-api-20261208) |
| libreoffice | file-converters | api-interactive-docs | needs-research | https://api.libreoffice.org/ (200, static Doxygen-style SDK documentation, no console) |
| libreoffice | file-converters | api-sandbox | needs-research | https://api.libreoffice.org/ (200, zero sandbox text) |
| libreoffice | file-converters | api-versioning-policy | needs-research | https://api.libreoffice.org/ (200, UNO cross-version compatibility statement quoted in the context row) |
| cfo-ai | fp-a | api-machine-spec | needs-research | https://docs.cfo.ai/api-reference (404, replayed by the wave script); https://docs.cfo.ai/guides/connect-an-ai-client.md (200: 'cfo.ai has no API keys.'; counter row cfo-ai-mcp-only-20261208) |
| cfo-ai | fp-a | api-interactive-docs | needs-research | https://docs.cfo.ai/agents/mcp-tools.md (200, static MCP tools reference, no console) |
| cfo-ai | fp-a | api-sandbox | needs-research | https://docs.cfo.ai/agents/mcp-tools.md and /guides/connect-an-ai-client.md (200, zero sandbox/test-workspace text) |
| cfo-ai | fp-a | api-versioning-policy | needs-research | https://docs.cfo.ai/agents/mcp-tools.md (200: '/mcp/v2 serves the same tools; use /mcp for new connections.', carried in the counter row) |
| mastra-code | ai-coding | api-machine-spec | needs-research | https://code.mastra.ai/openapi.json (404, replayed by the wave script); https://code.mastra.ai/reference (200, embeddable TypeScript API; counter row mastra-code-embed-api-20261208) |
| mastra-code | ai-coding | api-interactive-docs | needs-research | https://code.mastra.ai/reference (200, static reference pages, no console) |
| mastra-code | ai-coding | api-sandbox | needs-research | https://code.mastra.ai/headless (200, zero sandbox-environment text; headless mode is a local embedding surface) |
| mastra-code | ai-coding | api-versioning-policy | needs-research | https://code.mastra.ai/changelog (404, replayed by the wave script) |
| mastra-knowledge | ai-memory | api-machine-spec | needs-research | https://mastra.ai/docs/knowledge/overview (200, alpha framework component; counter row mastra-knowledge-alpha-20261208) |
| mastra-knowledge | ai-memory | api-interactive-docs | needs-research | https://mastra.ai/docs/knowledge/overview (200, static docs, no console) |
| mastra-knowledge | ai-memory | api-sandbox | needs-research | https://mastra.ai/docs/knowledge/overview (200, zero sandbox-environment text for Knowledge; the docs' 'Sandboxes' nav item is the framework's code-execution feature, not a test environment for Knowledge) |
| mastra-knowledge | ai-memory | api-versioning-policy | needs-research | https://mastra.ai/docs/knowledge/overview (200: 'Knowledge is in alpha. Its API may change between releases.', preserved counter row) |
| quo | business-phone | api-machine-spec | evidence-appended | quo-openapi-20261208 |
| quo | business-phone | api-interactive-docs | evidence-appended | quo-tryit-20261208 |
| quo | business-phone | api-sandbox | needs-research | https://www.quo.com/docs/2026-03-30/openapi.md (200, 2 MB spec: zero sandbox/test-mode/staging occurrences, production-only server list); https://www.quo.com/docs/llms.txt (200, the webhook test-event endpoint is the closest facility; preserved counter row quo-no-sandbox-20261208) |
| quo | business-phone | api-versioning-policy | evidence-appended | quo-versioning-20261208 |
| alloy | compliance-screening | api-machine-spec | evidence-appended | alloy-openapi-20261208 |
| alloy | compliance-screening | api-interactive-docs | evidence-appended | alloy-tryit-20261208 |
| alloy | compliance-screening | api-sandbox | evidence-appended | alloy-sandbox-mode-20261208 |
| alloy | compliance-screening | api-versioning-policy | evidence-appended | alloy-deprecations-20261208 |
