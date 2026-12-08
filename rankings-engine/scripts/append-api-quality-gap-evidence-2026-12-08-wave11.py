#!/usr/bin/env python3
# API-quality research wave 11, 2026-12-08: the withheld-cells queue from the
# api-gap-repair run of 2026-12-03 (issue #825). These are the rows the scheduled
# workflow marked "no mechanically verifiable surface"; each was researched by hand
# and either gained cited evidence or a recorded probe of absence. Roster: authy,
# colorado-sos, cra, gst-india, tx-comptroller, shopify-pos, trello, bentolabs,
# signoz, convertio, libreoffice, cfo-ai, mastra-code, mastra-knowledge, quo, alloy.
#
# Quo and Alloy re-enter here with fresh 2026-12-08 verification. Their wave-10
# proposals were withdrawn to accepted main (reports/evidence-parity/
# 2026-11-09-api-quality-wave10.json, publication block); the original inputs remain
# in commit 27fdb08b304215f867c90461a19a35630cd34cf7 and every URL below was
# re-fetched and re-verified live for this wave.
#
# bentolabs api-machine-spec is NOT touched: the 2026-12-03 run ruled the
# docs.bentolabs.ai starter-sample openapi.json "withheld-verification-failed; keep
# the gap unresolved", and this wave honors that ruling.
#
# Same fail-closed toolkit as waves 6-10. Excerpts carry scope caveats verbatim.
# No judge or derive runs in this lane: the keyed CI re-judge is dispatched by the
# coordinator after merge (see the wave ledger's rejudgeQueue).
#
# Verified-honest counterparts (NO items appended for the story). Per-cell detail
# with every checked URL lives in reports/evidence-parity/2026-12-08-api-quality-wave11.json:
#   - authy: machine-spec/interactive/sandbox all absent - the Authy API is closed to
#     new customers with an EOL notice (context row); Twilio's official OpenAPI set
#     (github twilio/twilio-oai spec/json, 60 specs) carries twilio_verify_v2.json and
#     no authy spec; help.twilio.com serves a JS shell.
#   - colorado-sos: interactive docs absent (the per-dataset "API Documentation"
#     target at dev.socrata.com/foundry serves a client-rendered shell with zero
#     dataset content, recorded); sandbox absent (data.colorado.gov/sandbox 404).
#   - cra: all four absent - the Digital services hub carries zero API/developer
#     text (counter row), EFILE is certified-software-only (context row), and
#     api.canada.ca does not resolve (curl exit 6, recorded in the ledger).
#   - gst-india: all four unverifiable - the GST Developer Portal's server-rendered
#     shell lists API doc sections and "Releases Notes" (preserved wall row), but all
#     section content is client-rendered AngularJS with no spec artifact, console
#     markup, sandbox host, or versioning text in the served HTML or fetched bundles;
#     einv-apisandbox.nic.in times out from this vantage (curl exit 28, recorded).
#   - tx-comptroller: interactive docs and sandbox absent (same Socrata shell
#     pattern as colorado-sos).
#   - trello: interactive docs absent (the REST reference serves a 1.1 MB
#     server-rendered page with zero try-it markup); sandbox absent
#     (/cloud/trello/sandbox answers 404, replayed; zero sandbox text in the
#     reference and rate-limits pages).
#   - bentolabs: interactive docs absent (/api-reference answers 404, replayed; the
#     docs llms.txt lists no reference pages); sandbox absent (the only sandbox
#     string in the docs corpus is the Mintlify starter sample's
#     sandbox.mintlify.com server).
#   - signoz: sandbox absent (llms.txt carries zero sandbox/demo/trial text;
#     signoz.io/sandbox answers 404, replayed).
#   - convertio: all four absent (openapi.json 404 on both hosts, /changelog 404,
#     all replayed; zero try-it markup; unversioned endpoint; prepaid-only pricing).
#   - libreoffice: all four absent as hosted-API surfaces - the UNO SDK context row
#     carries the cross-version compatibility statement for the judge.
#   - cfo-ai: all four absent - MCP-only surface ("cfo.ai has no API keys.");
#     /api-reference answers 404, replayed. The /mcp/v2 path note is carried.
#   - mastra-code: all four absent - embeddable local library/CLI; openapi.json and
#     /changelog answer 404, replayed.
#   - mastra-knowledge: all four absent - alpha framework component with an explicit
#     anti-stability statement (preserved counter row).
#   - quo api-sandbox: zero sandbox/test-mode/staging occurrences in the 2 MB
#     2026-03-30 OpenAPI document (recorded); production-only server list; the
#     webhook test-event endpoint is the closest facility (preserved counter row).
#
# Reachability notes: www.canada.ca resets connections for the wave probe UA
# (curl exit 92 over HTTP/2, exit 28 over HTTP/1.1) but serves normally to curl's
# default UA; developer.gst.gov.in serves a JS/captcha wall (support-ID interstitial)
# to browser-like bot UAs while answering curl's default UA with the server-rendered
# portal shell. Both hosts therefore fetch with the default curl UA here, recorded
# below in HOST_UA_DEFAULT. einv-apisandbox.nic.in and api.canada.ca are unreachable
# from this vantage (timeouts / NXDOMAIN) and nothing is claimed from them.
#
# Run from the repo root. Do NOT run judge or derive here; after merge the
# coordinator dispatches, per touched (arena, product):
#   pnpm engine judge --batch --category <arena> --product <id>
#   (government-services judges category-wide: four products are touched)
#   pnpm engine derive --category <arena>
import datetime
import json
import os
import re
import subprocess
from urllib.parse import urlparse

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
NOW = datetime.datetime.now(datetime.timezone.utc).strftime('%Y-%m-%dT%H:%M:%S.000Z')
UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 productarena-probe'

# Hosts that wall or reset the wave probe UA but serve curl's default UA
# (verified 2026-12-08; see the reachability notes above).
HOST_UA_DEFAULT = {'www.canada.ca', 'developer.gst.gov.in'}

ITEMS = {
    ('authenticator-apps', 'authy'): [
        ('authy-api-eol-20261208', 'claimed-docs',
         'https://www.twilio.com/docs/authy',
         ['The Authy API is now closed to new customers and will be fully deprecated in the future.',
          'Existing customers will not be impacted at this time until Authy API has reached End of Life.'],
         'Twilio (Authy\'s vendor) marks the Authy API end-of-lifecycle on its reference landing page: "The Authy API is now closed to new customers and will be fully deprecated in the future. For new development, we encourage you to use the Verify v2 API." and "Existing customers will not be impacted at this time until Authy API has reached End of Life." The reference is static vendor docs: no spec download, no request console, and no sandbox or test credentials are documented for the Authy API; Twilio\'s official OpenAPI collection (github.com/twilio/twilio-oai, spec/json, 60 specs) carries twilio_verify_v2.json and no Authy document. The EOL notice is the only published lifecycle commitment.'),
        ('authy-api-live-20261208', 'probe',
         'https://api.authy.com/',
         ['Welcome to the production authy API'],
         'Recorded probe (2026-12-08): GET https://api.authy.com/ answers 200 with the body "Welcome to the production authy API perhaps you meant www.authy.com ?" - the production API host remains live while the API is closed to new customers, and no sandbox or test host is documented anywhere in the vendor docs.'),
    ],
    ('government-services', 'colorado-sos'): [
        ('colorado-sos-soda-20261208', 'probe',
         'https://data.colorado.gov/resource/4ykn-tg5h.json?$limit=1',
         ['"entityid"', '"entityname"'],
         'Recorded probe (2026-12-08): the Colorado Department of State\'s "Business Entities in Colorado" dataset answers live JSON over the state Socrata portal\'s SODA API (GET data.colorado.gov/resource/4ykn-tg5h.json returns entity rows with entityid/entityname/entitystatus fields), and the dataset\'s machine-readable metadata document (data.colorado.gov/api/views/4ykn-tg5h.json) attributes it to "CDOS" with attributionLink https://www.sos.state.co.us/. Caveats: the API is the Socrata (Tyler Technologies) platform\'s, hosted on the state portal rather than coloradosos.gov; no OpenAPI or WSDL artifact is published; and the per-dataset "API Documentation" target (dev.socrata.com/foundry/data.colorado.gov/4ykn-tg5h) serves a client-rendered shell with zero dataset content in the served HTML (recorded).'),
        ('colorado-sos-soda-versioning-20261208', 'claimed-docs',
         'https://dev.socrata.com/docs/endpoints.html',
         ['We can extend SODA APIs without needing all developers to migrate their code to a new version.',
          'we differentiate between versions of a dataset’s API'],
         'The Socrata developer docs publish an endpoint-versioning scheme for the SODA API that serves the CDOS business-entity data: "We can extend SODA APIs without needing all developers to migrate their code to a new version." and "which is why we differentiate between versions of a dataset’s API. Functions made available on a newer version might not be available on an API endpoint of an older version." Caveats: this is platform documentation by Socrata (Tyler Technologies), not a policy the Colorado Department of State publishes; CDOS itself publishes no API versioning or deprecation policy (checked).'),
    ],
    ('government-services', 'cra'): [
        ('cra-no-public-api-20261208', 'claimed-docs',
         'https://www.canada.ca/en/revenue-agency/services/e-services.html',
         ['Use the links below to get information on the digital services we offer.'],
         'Counter-check: the CRA\'s Digital services hub ("Use the links below to get information on the digital services we offer.") enumerates portal services for individuals, businesses, tax preparers, charities, and plan administrators - file or change a return, My Account, payments, document submission - and contains zero occurrences of "API", "developer", or "web service" (recorded 2026-12-08). The CRA publishes no public developer portal, API console, machine-readable spec, sandbox, or API versioning policy; api.canada.ca, the former Government of Canada API Store host, no longer resolves (curl exit 6, recorded).'),
        ('cra-efile-certified-20261208', 'claimed-docs',
         'https://www.canada.ca/en/revenue-agency/services/e-services/digital-services-businesses/efile-electronic-filers.html',
         # The quoted word is HTML-escaped at source (&quot;certified&quot;), so the
         # marker is the entity-free remainder of the sentence.
         ['tax preparation software means that the developer of the tax preparation software has gone through a process with the Canada Revenue Agency'],
         'The CRA\'s only documented software channel is EFILE, restricted to certified commercial tax software rather than offered as a public API: \'EFILE "certified" tax preparation software means that the developer of the tax preparation software\' has passed CRA certification, and returns are transmitted "directly from their EFILE-certified tax preparation software". Transmission windows are scheduled by the CRA (the T1 EFILE service "open for transmission from Monday, February 23, 2026"). No self-serve developer registration, spec, console, or test environment is published.'),
    ],
    ('government-services', 'gst-india'): [
        ('gst-india-devportal-20261208', 'claimed-docs',
         'https://developer.gst.gov.in/apiportal/',
         ['GST Developer Portal', 'Taxpayer API Overview', 'Releases Notes', 'Developed by GSTN'],
         'GSTN runs a dedicated GST Developer Portal whose server-rendered shell lists API documentation sections - Taxpayer API Overview, Taxpayer API Authentication, Registration, FO, Payment, Returns, Ledger, E-Invoice, SRM Forms, Public API Overview, Public APIs, eComm operators, IRP API Authentication, IRP Data Pull APIs, IRP APIs - and a "Releases Notes" section ("Developed by GSTN"). Caveats recorded 2026-12-08: all section content is client-rendered by the portal\'s AngularJS app, and the served HTML plus the fetched bundles (common1.2.js, uiscriptsupgrd.js) carry no spec artifact, console markup, sandbox host, or versioning text, so none of those surfaces is mechanically verifiable; the portal serves a JS/captcha wall (support-ID interstitial) to browser-like bot user agents while answering a plain curl UA; and the NIC e-invoice API sandbox host einv-apisandbox.nic.in times out from this vantage (curl exit 28, twice), so its sandbox is documented as unreachable rather than claimed.'),
    ],
    ('government-services', 'tx-comptroller'): [
        ('tx-comptroller-soda-20261208', 'probe',
         'https://data.texas.gov/resource/9cir-efmm.json?$limit=1',
         ['"taxpayer_number"', '"taxpayer_name"'],
         'Recorded probe (2026-12-08): the Comptroller\'s "Active Franchise Taxpayers" dataset answers live JSON over the Texas open-data portal\'s SODA API (GET data.texas.gov/resource/9cir-efmm.json returns taxpayer rows with taxpayer_number/taxpayer_name fields), its machine-readable metadata document attributes it to "Texas Comptroller of Public Accounts", and the Comptroller\'s own open-data page states the Data Center "presents data from a variety of sources and provides it to the public in machine-readable, platform-independent raw datasets". Caveats: the API is the Socrata (Tyler Technologies) platform\'s on data.texas.gov; no OpenAPI or WSDL artifact is published; and the per-dataset "API Documentation" target (dev.socrata.com/foundry/data.texas.gov/9cir-efmm) serves a client-rendered shell with zero dataset content in the served HTML (recorded).'),
        ('tx-comptroller-soda-versioning-20261208', 'claimed-docs',
         'https://dev.socrata.com/docs/endpoints.html',
         ['We can extend SODA APIs without needing all developers to migrate their code to a new version.',
          'we differentiate between versions of a dataset’s API'],
         'The Socrata developer docs publish an endpoint-versioning scheme for the SODA API that serves the Comptroller\'s open data: "We can extend SODA APIs without needing all developers to migrate their code to a new version." and "which is why we differentiate between versions of a dataset’s API." Caveats: this is platform documentation by Socrata (Tyler Technologies), not a policy the Texas Comptroller publishes; the Comptroller publishes no API versioning or deprecation policy of its own (checked).'),
    ],
    ('mobile-payments', 'shopify-pos'): [
        ('shopify-pos-admin-graphql-schema-20261208', 'probe',
         'https://shopify.dev/admin-graphql-direct-proxy/2026-10',
         [],
         'Recorded probe (2026-12-08): POST {"query":"{ __schema { queryType { name } } }"} to Shopify\'s version-pinned Admin GraphQL proxy at shopify.dev/admin-graphql-direct-proxy/2026-10 answers 200 with {"data":{"__schema":{"queryType":{"name":"QueryRoot"}}}} plus cost extensions - the full GraphQL Admin API schema is machine-readable by keyless introspection, version by version. POS scope: Shopify documents that POS UI extensions "can also query the GraphQL Admin API directly" using standard fetch() calls (shopify.dev/docs/apps/build/pos.md). Caveat: the schema is the platform Admin API that POS extensions call; there is no separate POS-only REST spec artifact.'),
        ('shopify-pos-graphiql-20261208', 'claimed-docs',
         'https://shopify.dev/docs/apps/build/apis/graphql-admin/api-exploration/admin-graphiql-explorer.md',
         ['GraphiQL is an in-browser tool for writing, validating, and testing GraphQL queries',
          "install Shopify's GraphiQL app"],
         'Shopify ships an interactive explorer for the Admin API that POS extensions call: "GraphiQL is an in-browser tool for writing, validating, and testing GraphQL queries", used for "Executing specific queries and mutations to extract information or accomplish tasks"; "To build queries and mutations on your development store, install Shopify\'s GraphiQL app" (shopify-graphiql-app.shopifycloud.com), with a local GraphiQL instance available through Shopify CLI\'s dev. Caveats: the explorer runs against the Admin API (the API surface POS extensions query); some scopes are not available within the GraphiQL app.'),
        ('shopify-pos-dev-stores-20261208', 'claimed-docs',
         'https://shopify.dev/docs/apps/build/stores/development-stores.md',
         ['Dev stores are testing environments that you own and control.',
          'without affecting any live store'],
         'Shopify documents dedicated test environments: "Dev stores are testing environments that you own and control. They let you build and test your apps in a realistic Shopify environment without affecting any live store.", connected from Shopify CLI via shopify app dev, "which previews your changes without deploying a new version to production". Caveats: dev stores require a Partner account or developer permissions, and they are the platform\'s app-testing environment (the environment in which POS extensions and Admin API calls are tested) rather than a POS-specific sandbox mode.'),
        ('shopify-pos-versioning-20261208', 'claimed-docs',
         'https://shopify.dev/docs/api/usage/versioning.md',
         ['Shopify releases new API versions on a predictable quarterly schedule',
          'Each stable version is supported for a minimum of 12 months, with at least nine months of overlap between consecutive versions.',
          'POS UI extensions'],
         'Shopify publishes a dated API versioning policy that explicitly covers the POS surface: "Shopify releases new API versions on a predictable quarterly schedule", version names are date-based (2026-04), and "Each stable version is supported for a minimum of 12 months, with at least nine months of overlap between consecutive versions." POS UI extensions are listed among the versioned APIs ("Only the last four stable versions have published docs on Shopify.dev. Older versions continue to work"), release notes list changes per version, and Shopify CLI "prevents deploys targeting versions older than 12 months".'),
    ],
    ('project-management', 'trello'): [
        ('trello-openapi-20261208', 'claimed-docs',
         'https://developer.atlassian.com/cloud/trello/swagger.v3.json',
         ['"openapi":"3.0.0"', '"title":"Trello REST API"'],
         'Trello publishes a downloadable OpenAPI 3.0.0 document for the REST API ("Trello REST API", servers https://api.trello.com/1; 191 paths at fetch, with API-key/token and OAuth2 security schemes declared). Caveat: the document\'s info.version reads "0.0.1" and no spec changelog accompanies the file.'),
        ('trello-changelog-20261208', 'claimed-docs',
         'https://developer.atlassian.com/cloud/trello/changelog/',
         ['This changelog is the source of truth for all changes to the Trello developer platform'],
         'Atlassian publishes a dated developer changelog for Trello: "This changelog is the source of truth for all changes to the Trello developer platform.", with typed entries including dated Deprecation Notices ("Trello SCIM API endpoints will be deprecated in favor of REST API endpoints") over the URL-versioned /1 API base. Caveats: deprecations are announced per entry; no standalone versioning or deprecation-window policy page is published for the Trello REST API (checked).'),
        ('trello-rate-limits-20261208', 'claimed-docs',
         'https://developer.atlassian.com/cloud/trello/guides/rest-api/rate-limits/',
         ['There is a limit of 300 requests per 10 seconds for each API key',
          '100 requests per 10 second interval for each token'],
         'Trello discloses numeric API rate limits: "There is a limit of 300 requests per 10 seconds for each API key and 100 requests per 10 second interval for each token", a per-route limit for /1/members/ "of 100 requests per 900 seconds", 429 responses naming the exceeded limit, and an escalation rule ("If the amount of 429 errors per API key exceeds 200, Trello will return 429 for the remainder of the API key requests for the remainder of the 10s window.").'),
    ],
    ('llm-evals-observability', 'bentolabs'): [
        ('bentolabs-sdk-changelog-20261208', 'claimed-docs',
         'https://docs.bentolabs.ai/changelog.md',
         ['Release notes for the Bento SDKs.', 'Versions follow [SemVer](https://semver.org/).'],
         'Bento publishes a changelog of versioned SDK release notes: "Release notes for the Bento SDKs." with "Versions follow SemVer." and dated-by-version entries (v0.1.0 initial OpenTelemetry layer, v0.2.0 analytics layer) including a Changed section for behavior changes. Caveats: these are SDK release notes - no API versioning or deprecation policy is published; the docs serve no API reference pages (/api-reference answers 404, replayed fail-closed) and the docs llms.txt lists only an openapi.json that the 2026-12-03 gap-repair run ruled a starter sample, not product API evidence.'),
    ],
    ('observability', 'signoz'): [
        ('signoz-openapi-20261208', 'claimed-docs',
         'https://signoz.io/api/api-reference-openapi/latest/',
         ['openapi: 3.0.3', 'title: SigNoz'],
         'SigNoz serves a complete OpenAPI 3.0.3 document for its HTTP API at a stable vendor URL, advertised in the site llms.txt as "Machine-readable OpenAPI document for the SigNoz HTTP API, including security schemes." ("The SigNoz HTTP API authenticates with a SigNoz-Api-Key header; the OpenAPI document below declares the security schemes and every operation."). The document carries /api/v1 and later operation paths with per-operation deprecated flags.'),
        ('signoz-api-reference-20261208', 'claimed-docs',
         'https://signoz.io/api-reference/',
         ['Select a version to view the API documentation.'],
         'SigNoz publishes a per-release API reference ("Select a version to view the API documentation.", versions v0.105.1 through v0.153.0 with release dates), described in the vendor llms.txt as "Interactive reference for the SigNoz HTTP API." and rendered with the Scalar reference client over the embedded OpenAPI document. Caveat: the request runner is client-rendered (the server-rendered HTML carries the spec and Scalar assets but no static try-it markup), and execution uses the caller\'s own SigNoz-Api-Key.'),
        ('signoz-versioned-apiref-20261208', 'claimed-docs',
         'https://signoz.io/api-reference/',
         ['Select a version to view the API documentation.'],
         'API versioning practice: the API reference is pinned per product release ("Select a version to view the API documentation.", a dated version list from v0.105.1 to v0.153.0), the dated changelog ties entries to tagged GitHub releases, and the OpenAPI document carries per-operation deprecated flags. Caveats: no standalone API versioning or deprecation-policy page and no committed notice window are published; version coverage follows product releases.'),
    ],
    ('file-converters', 'convertio'): [
        ('convertio-api-docs-20261208', 'claimed-docs',
         'https://developers.convertio.co/api/docs/',
         ['POST https://api.convertio.co/convert', 'apikey'],
         'Convertio\'s API documentation is a static reference ("In order to start a new conversion you need to do a following POST request: POST https://api.convertio.co/convert", apikey authentication, curl samples, parameter and response tables with the account\'s remaining "API conversion minutes available on the balance"). Caveats recorded 2026-12-08: no try-it or console markup anywhere in the docs (zero Try/Run strings); no machine-readable spec (api.convertio.co/openapi.json and developers.convertio.co/openapi.json answer 404, replayed fail-closed); unversioned endpoint paths with no changelog (developers.convertio.co/changelog answers 404, replayed) and no versioning or deprecation policy; and no sandbox or test mode - API pricing is prepaid conversion minutes ("10 cents per minute").'),
    ],
    ('file-converters', 'libreoffice'): [
        ('libreoffice-sdk-api-20261208', 'claimed-docs',
         'https://api.libreoffice.org/',
         ['It is compatible over several versions because the API remains unaffected and will only be extended with new functions.',
          'IDL files which have final API'],
         'LibreOffice\'s developer surface is the desktop UNO SDK documented at api.libreoffice.org: "The SDK is a development kit ... It provides a set of libraries, binaries, header, and IDL files which have final API\'s", with language bindings for Basic, Java, Python, and C++, and a cross-version compatibility statement: "It is compatible over several versions because the API remains unaffected and will only be extended with new functions." Caveats: this is a desktop programming SDK, not a hosted web API - there is no HTTP endpoint, no interactive request console, no hosted sandbox environment, and no OpenAPI/WSDL artifact; the compatibility statement is a UNO-API guarantee, not a dated deprecation policy.'),
    ],
    ('fp-a', 'cfo-ai'): [
        ('cfo-ai-mcp-only-20261208', 'claimed-docs',
         'https://docs.cfo.ai/guides/connect-an-ai-client.md',
         ['cfo.ai has no API keys.', 'https://api.cfo.ai/mcp'],
         'Counter-check: cfo.ai\'s programmatic surface is its MCP server, not a REST API: "The tool connects to the cfo.ai MCP server at https://api.cfo.ai/mcp, and you approve it once in your browser" and "cfo.ai has no API keys." The MCP tools reference documents 41 published tools over OAuth and a versioned server path ("https://api.cfo.ai/mcp/v2 serves the same tools; use /mcp for new connections."). Recorded 2026-12-08: docs.cfo.ai/api-reference answers 404 (replayed fail-closed); no OpenAPI document for cfo.ai\'s own surface, no request console, and no sandbox or test workspace are documented.'),
    ],
    ('ai-coding', 'mastra-code'): [
        ('mastra-code-embed-api-20261208', 'claimed-docs',
         'https://code.mastra.ai/reference',
         ['createMastraCode() factory function bootstraps Mastra Code'],
         'Counter-check: Mastra Code\'s programmatic surface is an embeddable local TypeScript API, not a hosted service: "The createMastraCode() factory function bootstraps Mastra Code and returns a configured controller, MCP manager, and other components. Use it to embed Mastra Code in custom applications", and headless mode\'s runMC "never writes to global streams, so it\'s safe to embed in CI scripts and servers." Recorded 2026-12-08: code.mastra.ai/openapi.json and code.mastra.ai/changelog answer 404 (replayed fail-closed); the reference pages are static, and no HTTP API, spec artifact, request console, sandbox environment, or versioning/deprecation policy is published for the product.'),
    ],
    ('ai-memory', 'mastra-knowledge'): [
        ('mastra-knowledge-alpha-20261208', 'claimed-docs',
         'https://mastra.ai/docs/knowledge/overview',
         ['Knowledge is in alpha. Its API may change between releases.'],
         'Counter-check: Mastra Knowledge is an alpha framework component ("Added in: @mastra/core@1.82.0") whose stability statement is explicitly anti-commitment: "Knowledge is in alpha. Its API may change between releases." Agents use it through framework tools ("Agents search, read and write it with tools."); the docs publish no hosted API, no machine-readable spec artifact, no interactive request console, and no sandbox environment for it, and the alpha notice is the only published versioning statement.'),
    ],
    ('business-phone', 'quo'): [
        ('quo-openapi-20261208', 'claimed-docs',
         'https://www.quo.com/docs/2026-03-30/openapi.md',
         ['"openapi": "3.1.0"', '"title": "Quo Public API"'],
         'Quo (formerly OpenPhone) serves the raw OpenAPI 3.1.0 document for its Public API from the docs host, per dated API version ("Quo Public API", "API for connecting with Quo.", production server https://api.quo.com): the docs llms.txt links "View the raw OpenAPI specification for API version 2026-03-30." and a v1 document at /docs/mdx/api-reference/openapi.md.'),
        ('quo-tryit-20261208', 'claimed-docs',
         'https://www.quo.com/docs/2026-03-30/calls/list-calls',
         ['data-testid="try-it-button"', 'aria-label="Try it"'],
         'The Mintlify-hosted API reference runs the "Try it" playground per endpoint, with llms.txt and .md mirrors of every page; the runner executes against the production API with a real key.'),
        ('quo-no-sandbox-20261208', 'claimed-docs',
         'https://www.quo.com/docs/llms.txt',
         ['Dispatches a canonical sample payload of the specified event type to the webhook URL so you can validate your endpoint before going live.'],
         'Counter-check: no sandbox or test mode exists - the 2 MB OpenAPI document for API version 2026-03-30 contains zero occurrences of sandbox, test mode, or staging (recorded 2026-12-08) and its server list is production-only (https://api.quo.com). The closest documented testing facility is the webhook test-event endpoint: "Dispatches a canonical sample payload of the specified event type to the webhook URL so you can validate your endpoint before going live."'),
        ('quo-versioning-20261208', 'claimed-docs',
         'https://www.quo.com/docs/2026-03-30/versioning.md',
         ['Every version is a date. Every request declares which date it was built for:',
          'The header is **required on every request**, and there is no default version.',
          'No version disappears quietly.'],
         'Quo publishes an explicit date-based versioning policy: "Every version is a date. Every request declares which date it was built for" (Quo-Api-Version header, "required on every request, and there is no default version"), "A version is frozen the day it ships." with an enumerated breaking-change list, and a retirement commitment: "No version disappears quietly. If a version is ever scheduled for retirement, we\'ll announce it in the changelog with a migration window and a precise list of what changed." The dated changelog carries current entries (December 7, 2026 at fetch).'),
    ],
    ('compliance-screening', 'alloy'): [
        ('alloy-openapi-20261208', 'claimed-docs',
         'https://developer.alloy.com/public/openapi/alloy.yaml',
         ['{"openapi":"3.0.0","info":{"title":"Alloy API"',
          '"servers":[{"url":"https://sandbox.alloy.co/v1","description":"Sandbox endpoint"'],
         'Alloy serves its complete OpenAPI 3.0.0 document at the docs origin (servers sandbox.alloy.co/v1 and api.alloy.co/v1). Caveats: the file is publicly served but not UI-linked; the advertised machine-readable surface is the docs llms.txt ("For AI agents: the docs index is at https://developer.alloy.com/public/llms.txt") plus per-page .md mirrors carrying per-endpoint OpenAPI fragments.'),
        ('alloy-tryit-20261208', 'claimed-docs',
         'https://developer.alloy.com/public/reference/get_entities-entity-token-2',
         ['Try It!'],
         'The ReadMe-hosted API reference (publicly browsable endpoint pages with .md mirrors) runs the "Try It!" request panel with SDK snippets enabled; execution uses the caller\'s own keys against the live sandbox/production bases.'),
        ('alloy-sandbox-mode-20261208', 'claimed-docs',
         'https://developer.alloy.com/public/docs/sandbox-vs-production.md',
         ["Alloy's API offers two modes", 'alloy-sandbox: true', 'not enforce a data boundary'],
         'Vendor isolation caveat first, verbatim: "It\'s important to understand that Alloy\'s Sandbox and Production API modes are *not* two separate environments. They are per-request processing modes only - Alloy does not enforce a data boundary. Most records in Alloy, including Entities, live in a single shared data store for your account, regardless of the mode used to create or update them." Within that scope, Alloy documents a Sandbox mode: "Alloy\'s API offers two modes: **Production (Live)** and **Sandbox**... Sandbox makes no vendor calls, so you can test your integration without incurring additional charges", selected by base URL (https://sandbox.alloy.co) or the alloy-sandbox: true header, with the same keys in both modes. Access is customer-gated (an Alloy account and keys).'),
        ('alloy-deprecations-20261208', 'claimed-docs',
         'https://developer.alloy.com/public/reference/llms.txt',
         ['This endpoint is deprecated in favor of the [Events API](/public/reference/post_events) using an event of type `bank_account_created`.'],
         'Versioning is practiced: the servers pin /v1 and deprecated endpoints carry inline warning callouts with migration targets ("This endpoint is deprecated in favor of the Events API using an event of type bank_account_created."; "This endpoint is deprecated in favor of using Investigations."; "deprecated in favor of Journeys"). Caveats: no standalone versioning or deprecation-policy page and no API changelog (/public/changelog answers 404, replayed fail-closed; the only changelog is the Web SDK\'s).'),
    ],
}

# Rows removed this wave (none).
REMOVALS: dict = {}

# Excerpt updates (none).
UPDATES: dict = {}

# Hand-recorded counter-checks, walls, and probes a scheduled refresh must not clobber.
PRESERVE_IDS = {
    'authy-api-live-20261208',
    'colorado-sos-soda-20261208',
    'tx-comptroller-soda-20261208',
    'shopify-pos-admin-graphql-schema-20261208',
    'gst-india-devportal-20261208',
    'cra-no-public-api-20261208',
    'cfo-ai-mcp-only-20261208',
    'mastra-code-embed-api-20261208',
    'mastra-knowledge-alpha-20261208',
    'quo-no-sandbox-20261208',
}

# Fail-closed absence replays: every URL must answer one of the expected statuses
# or nothing is written.
NEGATIVE_CHECKS = {
    'trello-openapi-20261208': [
        'https://developer.atlassian.com/cloud/trello/sandbox',
    ],
    'bentolabs-sdk-changelog-20261208': [
        'https://docs.bentolabs.ai/api-reference',
    ],
    'signoz-api-reference-20261208': [
        'https://signoz.io/sandbox',
    ],
    'convertio-api-docs-20261208': [
        'https://api.convertio.co/openapi.json',
        'https://developers.convertio.co/openapi.json',
        'https://developers.convertio.co/changelog',
    ],
    'cfo-ai-mcp-only-20261208': [
        'https://docs.cfo.ai/api-reference',
    ],
    'mastra-code-embed-api-20261208': [
        'https://code.mastra.ai/openapi.json',
        'https://code.mastra.ai/changelog',
    ],
    'alloy-deprecations-20261208': [
        'https://developer.alloy.com/public/changelog',
    ],
}

# Secondary live-marker checks that ground cross-page claims in an excerpt.
EXTRA_CHECKS = {
    'authy-api-eol-20261208': [
        ('https://www.twilio.com/docs/authy',
         ['we encourage you to use the']),
    ],
    'colorado-sos-soda-20261208': [
        ('https://data.colorado.gov/api/views/4ykn-tg5h.json',
         ['"attribution" : "CDOS"', 'https://www.sos.state.co.us/']),
    ],
    'tx-comptroller-soda-20261208': [
        ('https://data.texas.gov/api/views/9cir-efmm.json',
         ['"attribution" : "Texas Comptroller of Public Accounts"']),
        ('https://comptroller.texas.gov/transparency/open-data/',
         ['presents data from a variety of sources and provides it to the public in machine-readable, platform-independent raw datasets']),
    ],
    'shopify-pos-admin-graphql-schema-20261208': [
        ('https://shopify.dev/docs/apps/build/pos.md',
         ['query the GraphQL Admin API directly']),
    ],
    'signoz-openapi-20261208': [
        ('https://signoz.io/llms.txt',
         ['Machine-readable OpenAPI document for the SigNoz HTTP API, including security schemes.']),
    ],
    'signoz-api-reference-20261208': [
        ('https://signoz.io/llms.txt',
         ['Interactive reference for the SigNoz HTTP API.']),
    ],
    'convertio-api-docs-20261208': [
        ('https://convertio.co/api/pricing/',
         ['10 cents per minute']),
    ],
    'cfo-ai-mcp-only-20261208': [
        ('https://docs.cfo.ai/agents/mcp-tools.md',
         ['serves the same tools; use `/mcp` for new connections.']),
    ],
    'mastra-code-embed-api-20261208': [
        ('https://code.mastra.ai/headless',
         ['safe to embed in CI scripts and servers']),
    ],
    'quo-openapi-20261208': [
        ('https://www.quo.com/docs/llms.txt',
         ['View the raw OpenAPI specification for API version 2026-03-30.']),
    ],
    'quo-versioning-20261208': [
        ('https://www.quo.com/docs/changelog.md',
         ['# Changelog']),
    ],
    'cra-efile-certified-20261208': [
        ('https://www.canada.ca/en/revenue-agency/services/e-services/digital-services-businesses/efile-electronic-filers.html',
         ['open for transmission from Monday, February 23, 2026']),
    ],
}

# Fail-closed recorded POST probes.
POST_CHECKS = {
    'shopify-pos-admin-graphql-schema-20261208': (
        'https://shopify.dev/admin-graphql-direct-proxy/2026-10',
        '{"query":"{ __schema { queryType { name } } }"}',
        200,
        ['"queryType":{"name":"QueryRoot"}'],
    ),
}

_fetch_cache: dict = {}


def fetch(url):
    if url in _fetch_cache:
        return _fetch_cache[url]
    host = urlparse(url).netloc
    cmd = ['curl', '-sL', '--max-time', '60']
    if host not in HOST_UA_DEFAULT:
        cmd += ['--http1.1', '-A', UA]
    # else: these hosts wall or reset the wave probe UA; curl's default UA and
    # protocol negotiation are served normally (verified 2026-12-08, see the
    # reachability notes).
    cmd += ['-w', '\n---META %{http_code}', url]
    r = subprocess.run(cmd, capture_output=True, text=True, timeout=120)
    body, _, meta = r.stdout.rpartition('\n---META ')
    status = int(meta.strip() or 0)
    # Non-zero curl exits (partial transfer, timeout) must not pass as clean reads.
    if r.returncode != 0:
        status = 0
    _fetch_cache[url] = (status, body)
    return _fetch_cache[url]


def verify(url, markers):
    status, body = fetch(url)
    if status != 200:
        raise SystemExit(f'{url} returned {status}; refusing to append unverified evidence')
    text = re.sub(r'\s+', ' ', re.sub(r'<[^>]+>', ' ', body))
    for marker in markers:
        if marker not in text and marker not in body:
            raise SystemExit(f'{url} no longer contains {marker!r}; the page changed - re-derive the excerpt')


def verify_absent(checks):
    for entry in checks:
        url, expected = (entry, {404}) if isinstance(entry, str) else (entry[0], set(entry[1]))
        status, _ = fetch(url)
        if status not in expected:
            raise SystemExit(
                f'{url} answered {status}, expected one of {sorted(expected)}; inconclusive, nothing written.')


def verify_post(url, payload, expected_status, markers):
    r = subprocess.run(
        ['curl', '-s', '--http1.1', '--max-time', '45', '-A', UA, '-X', 'POST',
         '-H', 'Content-Type: application/json', '-d', payload,
         '-w', '\n---META %{http_code}', url],
        capture_output=True, text=True, timeout=90)
    body, _, meta = r.stdout.rpartition('\n---META ')
    status = int(meta.strip() or 0)
    if r.returncode != 0:
        raise SystemExit(f'POST {url}: curl exit {r.returncode} (incomplete transfer) - inconclusive.')
    if status != expected_status:
        raise SystemExit(f'POST {url} answered {status}, expected {expected_status} - inconclusive.')
    for marker in markers:
        if marker not in body:
            raise SystemExit(f'POST {url} response no longer contains {marker!r}; re-derive the probe.')


def main() -> None:
    for (arena, pid) in sorted(set(ITEMS) | set(REMOVALS) | set(UPDATES)):
        items = ITEMS.get((arena, pid), [])
        ef = os.path.join(ROOT, 'open-rankings', arena, 'evidence', f'{pid}.json')
        with open(ef) as f:
            ev = json.load(f)
        removals = set(REMOVALS.get((arena, pid), []))
        removed = len([e for e in ev if e['id'] in removals])
        ev = [e for e in ev if e['id'] not in removals]
        have = {e['id'] for e in ev}
        added = 0
        for iid, tier, url, markers, excerpt in items:
            if iid in NEGATIVE_CHECKS:
                verify_absent(NEGATIVE_CHECKS[iid])
            if iid in POST_CHECKS:
                verify_post(*POST_CHECKS[iid])
            for extra_url, extra_markers in EXTRA_CHECKS.get(iid, []):
                verify(extra_url, extra_markers)
            # Markers replay on every run, including for rows already appended, so a
            # rerun re-verifies saved sources and fails closed on drift rather than
            # skipping silently (the wave-10 hardening).
            if markers:
                verify(url, markers)
            if iid in have:
                print(f'{iid}: already present, markers re-verified')
                continue
            row = {'id': iid, 'tier': tier, 'url': url, 'excerpt': excerpt, 'fetchedAt': NOW}
            if iid in PRESERVE_IDS:
                row['preserve'] = True
            ev.append(row)
            added += 1
        if added or removed:
            with open(ef, 'w') as f:
                f.write(json.dumps(ev, indent=2, ensure_ascii=False) + '\n')
        print(f'{arena}/{pid}: +{added} / -{removed} evidence items ({len(ev)} total)')


if __name__ == '__main__':
    main()
