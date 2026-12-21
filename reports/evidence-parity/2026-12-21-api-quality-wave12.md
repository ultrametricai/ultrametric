# API-quality research wave 12: the withheld cells

This report records the source checks for issue #912, scoped to authy,
colorado-sos, cra, gst-india, shopify-pos, trello, bentolabs and signoz. The JSON
ledger retains exact URLs, HTTP responses, source observations and reachability
limits.

The issue carries the full 2026-12-03 queue forward, so twelve of its in-scope
rows already hold wave-11 evidence rows on main; they are listed below as
already-cited and nothing is appended for them. Eighteen cells were re-researched
with fresh fetches. Two gained evidence: a full-introspection probe retrieved the
complete Shopify Admin GraphQL type inventory (the capability the wave-11 probe
could not demonstrate), and the GST Developer Portal's Taxpayer API overview
fragment, served directly over HTTPS, publishes an explicit X.Y API versioning
scheme. Missing paths, keyword absence and client-rendered pages leave the
remaining capabilities unverified; they do not establish product-wide absence.
The ledger keeps inconclusive and withheld entries in `unresolvedCells`, outside
the scheduler's completed `cells` coverage, so this wave does not remove them
from the research queue. The issue rows for convertio, libreoffice, cfo-ai,
tx-comptroller, mastra-code, mastra-knowledge and quo are outside this lane's
brief and stay in the queue untouched.

The replay script checks its explicit markers, HTTP statuses, negative statuses
and POST response. It does not revalidate every excerpt clause or every
historical observation. No judge or derive ran. The rejudge queue requires
separate scoped approval and review of retained judgments before publication.

| Product | Arena | Story | Disposition | Recorded evidence or checks |
| --- | --- | --- | --- | --- |
| authy | authenticator-apps | api-machine-spec | needs-research | https://api.github.com/repos/twilio/twilio-oai/contents/spec/json (200 on 2026-12-21: 60 specs, no authy document); https://www.twilio.com/docs/authy (200, static reference, no spec download); https://api.authy.com/ (200, production greeting) |
| authy | authenticator-apps | api-interactive-docs | needs-research | https://www.twilio.com/docs/authy (200, static docs, no request console; the recorded EOL statements still present) |
| authy | authenticator-apps | api-sandbox | needs-research | https://www.twilio.com/docs/authy (200, zero sandbox/test-credential text); https://api.authy.com/ (200, production host, no test host documented) |
| authy | authenticator-apps | api-versioning-policy | already-cited | authy-api-eol-20261208 (wave 11, on main) |
| colorado-sos | government-services | api-machine-spec | withheld-insufficient-evidence | colorado-sos-soda-20261208 (wave-11 ruling stands; no new specification surface found) |
| colorado-sos | government-services | api-interactive-docs | needs-research | https://dev.socrata.com/foundry/data.colorado.gov/4ykn-tg5h (200, 34 KB client-rendered shell, zero dataset fields and zero try/console strings) |
| colorado-sos | government-services | api-sandbox | needs-research | https://data.colorado.gov/sandbox (404); https://dev.socrata.com/docs/endpoints.html (200, zero sandbox text) |
| colorado-sos | government-services | api-versioning-policy | already-cited | colorado-sos-soda-versioning-20261208 (wave 11, on main) |
| cra | government-services | api-machine-spec | needs-research | https://www.canada.ca/en/revenue-agency/services/e-services.html (200, zero API/developer/web-service text; counter row cra-no-public-api-20261208); api.canada.ca (NXDOMAIN, curl exit 6) |
| cra | government-services | api-interactive-docs | needs-research | e-services hub (200, portal services only); the EFILE page now 301s to the digital-services-individuals path, which answers 200 with the certified-software channel text (row cra-efile-certified-20261208 reachable through the redirect) |
| cra | government-services | api-sandbox | needs-research | e-services hub (200, zero sandbox/test text); relocated EFILE page (200 via redirect, zero sandbox text) |
| cra | government-services | api-versioning-policy | needs-research | e-services hub (200); relocated EFILE page (200 via redirect, zero API versioning text) |
| gst-india | government-services | api-machine-spec | needs-research | https://developer.gst.gov.in/pages/apiportal/tpversionapidetails.html (200: 'Download schema' buttons wired to /pages/apiportal/data/ request/response schema paths); https://developer.gst.gov.in/apiportal/apiportaldetls (404 anonymously: the catalog that supplies those path values is not served, so no schema artifact was retrievable) |
| gst-india | government-services | api-interactive-docs | needs-research | portal content fragments tpoverview.html, tpapilist.html, tpauthentication.html, tpversionapidetails.html (200, static fragments with Angular placeholders, no console markup) |
| gst-india | government-services | api-sandbox | needs-research | https://einv-apisandbox.nic.in/ (curl exit 28 again: unreachable from this vantage); https://devapi.gst.gov.in/ (resolves, bare 404); portal home shell (200: 'will also host sample code, public keys and sandbox information' is forward-looking, not a reachable sandbox) |
| gst-india | government-services | api-versioning-policy | evidence-appended | gst-india-api-versioning-20261221 |
| shopify-pos | mobile-payments | api-machine-spec | evidence-appended | shopify-pos-admin-graphql-introspection-20261221 |
| shopify-pos | mobile-payments | api-interactive-docs | already-cited | shopify-pos-graphiql-20261208 (wave 11, on main) |
| shopify-pos | mobile-payments | api-sandbox | already-cited | shopify-pos-dev-stores-20261208 (wave 11, on main) |
| shopify-pos | mobile-payments | api-versioning-policy | already-cited | shopify-pos-versioning-20261208 (wave 11, on main) |
| trello | project-management | api-machine-spec | already-cited | trello-openapi-20261208 (wave 11, on main) |
| trello | project-management | api-interactive-docs | needs-research | https://developer.atlassian.com/cloud/trello/rest/api-group-actions/ (200, 1.16 MB server-rendered reference, zero try-it strings) |
| trello | project-management | api-sandbox | needs-research | https://developer.atlassian.com/cloud/trello/sandbox (301 to /sandbox/ which answers 404); the reference page's 27 'sandbox' strings are docs-site asset filenames, not Trello sandbox content |
| trello | project-management | api-versioning-policy | already-cited | trello-changelog-20261208 (wave 11, on main) |
| trello | project-management | interface-rate-limit-disclosure | already-cited | trello-rate-limits-20261208 (wave 11, on main) |
| bentolabs | llm-evals-observability | api-machine-spec | withheld-verification-failed | standing ruling: the docs openapi.json is a starter sample; the llms.txt still lists it as the only OpenAPI entry (re-confirmed 2026-12-21) |
| bentolabs | llm-evals-observability | api-interactive-docs | needs-research | https://docs.bentolabs.ai/api-reference (404); https://docs.bentolabs.ai/llms.txt (200, lists no API reference pages) |
| bentolabs | llm-evals-observability | api-sandbox | needs-research | https://docs.bentolabs.ai/llms.txt (200, zero sandbox text) |
| bentolabs | llm-evals-observability | api-versioning-policy | already-cited | bentolabs-sdk-changelog-20261208 (wave 11, on main) |
| signoz | observability | api-machine-spec | already-cited | signoz-openapi-20261208 (wave 11, on main) |
| signoz | observability | api-interactive-docs | already-cited | signoz-api-reference-20261208 (wave 11, on main) |
| signoz | observability | api-sandbox | needs-research | https://signoz.io/sandbox (308 to /sandbox/ which answers 404); https://signoz.io/llms.txt (200, zero sandbox text) |
| signoz | observability | api-versioning-policy | already-cited | signoz-versioned-apiref-20261208 (wave 11, on main) |
