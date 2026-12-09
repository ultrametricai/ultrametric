# Submission intake triage, 2026-12-08

Dispositions for the open product-submission issues under the published candidate-approval
policy. Products affiliated with the Ultrametric founders stay founder-only. Every candidate was probed
live and keylessly with curl and a plain browser user agent on 2026-12-08, with 2-second
pacing between same-host requests; GitHub metadata came from the keyless REST API. The
adjacent JSON carries the same rows with every fetched URL, HTTP status, byte size, and
UTC timestamp. Accepts are decision records only: no `products.json` entries are staged
here, and bring-up runs through the keyed CI spike-engine afterwards. BetterPPT
remains pending affiliation review; an unanswered disclosure is not a negative finding.

| issue | candidate | proposed arena | decision | reason |
| --- | --- | --- | --- | --- |
| #835 | Impact Relay | model-gateways | accepted | Hosted multi-model gateway (one key, one balance, OpenAI/Anthropic/Gemini formats, MCP, CLI); keyless GET of api.impact-relay.com/v1/models returned 46 models live. Disclosed vendor self-submission |
| #827 | Cloudbrowser | browser-agents | accepted | Persistent cloud Chrome for agents: CDP/WSS, pause/resume/fork, Live View grants, OpenAPI 3.1 with 40 paths, Go CLI, MCP, free tier. Disclosed vendor self-submission |
| #784 | BetterPPT | none proposed | parked | Shipped AI deck-redesign product with live pricing and llms.txt, pending the unanswered affiliation disclosure; the planned ai-presentation entry supplies the arena-creation route |
| #779 | CrossBorderHK | none live | skipped | Consumer chauffeur-booking site; no live arena ranks it, and the planned travel-apis arena ranks booking APIs, which the cited description does not document |
| #774 | Geekflare Web Scraping API | web-scraping | accepted | Hosted scraping API at api.geekflare.com with free tier, OpenAPI on the docs host, MCP page, and llms.txt on both hosts. Disclosed vendor self-submission |
| #769 | Anansi Haven | ai-memory | parked | Live MCP hub, but memory is one utility of an agent hub, not a memory layer; mcp-infrastructure is a possible scope for separate review; the small beta footprint is context, not a minimum eligibility test |
| #768 | Scrapfly | web-scraping | accepted | Scraping API with unblocker, proxies, and Crawler/Extraction/Screenshot/Cloud Browser APIs; pricing.md for agents, hosted MCP (401 keyless, auth-gated as documented), official MCP repo. Disclosed vendor self-submission |
| #607 | StaysPrivate | file-converters | accepted | Shipped suite of 19 browser-local converters with llms.txt and MIT libraries; no API by the founder's own statement, judged from that absence at bring-up (Community Phone precedent). Disclosed founder-of-product self-submission |
| #752 | Mel | terminals | accepted | Shipped cross-platform agentic terminal (v0.1.87), installers live, VS Code extension on Marketplace and Open VSX, 61 KB llms.txt; Warp establishes that AI terminals are on-axis. Disclosed vendor self-submission |

## Accepted

**Impact Relay → model-gateways (#835).** The gateway serves the same models in OpenAI
(Chat Completions, Responses), Anthropic (Messages), and Gemini formats behind one
prepaid balance, documents per-key monthly limits, MCP servers, and a CLI that starts
coding agents through the gateway. The probe set: homepage 200 (86114 B), llms.txt 200
(4818 B), /docs/api 200 (233748 B), /docs/mcp 200 (189161 B), /models 200 (76454 B),
and the keyless API probe api.impact-relay.com/v1/models 200 (31843 B) returning a JSON
data array of 46 models. The submitter discloses the absence of an OpenAPI file and a
public GitHub; the llms.txt plus documented API and MCP pages satisfy the agentic-surface
criterion.

**Cloudbrowser → browser-agents (#827).** openapi.json is a real OpenAPI 3.1.0 contract
("Cloudbrowser REST API" 0.6.0) with 40 paths including browser pause, resume, restart,
fork, and access grants; the llms.txt links an agent skill, MCP reference, CDP connection
guide, and the contract itself. The submission's own trial observations (cookie
survival across pause/resume, Live View takeover) are treated as vendor claims for the
bring-up probes to test, not as evidence here.

**Geekflare Web Scraping API → web-scraping (#774).** geekflare.com is better known as
an articles site, so the probes checked that the API product stands on its own: the
product page (200, 435471 B), docs guide on docs.geekflare.com (200, 734632 B), MCP page
(200, 248217 B), and llms.txt on both hosts, the docs one linking a machine-readable
OpenAPI spec. Base URL api.geekflare.com, x-api-key auth, one credit pool, free tier of
500 credits/month without a card. Bring-up scopes to the Web Scraping API product, not
the publication. Dual-arena note: the same key covers an agent-oriented web-search
endpoint, a credible ai-search-apis candidate for a later pass.

**Scrapfly → web-scraping (#768).** Established surface: docs, release notes, pricing
published as Markdown at /pricing.md (200, 9442 B), MCP getting-started docs (200), the
hosted MCP endpoint answering 401 keyless (present and auth-gated as documented), and the
official scrapfly/scrapfly-mcp repo (created 2025-09-08, pushed 2026-12-08). Dual-arena
note: the Cloud Browser API is a credible browser-agents secondary surface.

**StaysPrivate → file-converters (#607).** Nineteen browser-local converters; files are
processed on-device and the llms.txt states the claim is testable offline and auditable
through the MIT libraries. The founder states plainly that there is no API or CLI; the
arena's API-shaped stories judge from that absence at bring-up, the same way the
business-phone roster handled Community Phone. The companion repo is a single-day code
dump (created and last pushed 2026-08-04, 0 stars); that is recorded as context, not an
anomaly, because nothing popularity-shaped is claimed from it and the product's substance
is the live site.

**Mel → terminals (#752).** Desktop terminal at v0.1.87 from Thinkverse AI LLC, free on
the user's own provider key, installers answering 200 for Linux and macOS, Windows
installers linked from the homepage, and the openmel/Mel extension live on Open VSX
(0.1.1, published 2026-10-05). The arena already rosters Warp, so an agent-centric
terminal is on-axis and gets judged on the same axes as every peer. Dual-arena note: the
built-in agent team is ai-coding-shaped; a later pass can weigh that entry.

## Parked

**BetterPPT (#784).** Its cited homepage and llms.txt establish a shipped deck-redesign
product, pricing and an agent-readable surface. The planned ai-presentation arena already
names a coherent peer set. Missing a live arena or an API is not a disqualifier under
criteria 1 and 5. The actual pending item is the unanswered affiliation disclosure in
issue #784, so criterion 4 has not been established. Complete that review, then follow
the arena-creation path with qualifying peers. The sampled /api and /openapi.json 404s
establish only those probe outcomes. This report authorizes no paid engine run.

**Anansi Haven (#769).** The cited evidence describes a broad agent hub, including memory,
rooms, messaging and a tool catalog. It does not establish the proposed ai-memory
placement. A possible mcp-infrastructure entry needs a separate scope review of the
catalog surface. Its beta status, workers.dev address and small GitHub footprint remain
recorded context; no minimum star count or custom-domain requirement applies. The row
remains parked for arena-fit review, with the maintainer self-submission disclosed.

## Skipped

**CrossBorderHK (#779).** A real booking and information site for private car transfers
in the Greater Bay Area, with a 33276-byte llms.txt. No live arena ranks consumer travel
services, and the submitter's suggestion names no existing arena. The planned travel-apis
arena ranks bookable-inventory APIs (Duffel, Amadeus Self-Service, Sabre, Kiwi Tequila);
The cited booking description does not establish an API surface for that roadmap arena. Skipped on
ranking fit with the probes recorded.

## Disclosure summary

Issues #835, #827, #774, #768, #607, and #752 are disclosed self-submissions by people
affiliated with the submitted product; under AGENT_POLICY a vendor self-submission is not
founder affiliation, and each accepted entry carries its disclosure and the standard bias
audit at bring-up. #784 is apparently vendor-submitted without an answered affiliation
question, recorded above. #769 is also a disclosed maintainer self-submission.
#779 carries no affiliation signal. No
submission involves Foreloop, AFK, or Ultrametric, so no needs-founder flag is raised.
