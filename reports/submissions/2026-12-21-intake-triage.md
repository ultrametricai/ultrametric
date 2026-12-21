# Submission intake triage, 2026-12-21

Dispositions for the three open product-submission issues under the published
candidate-approval policy. Products affiliated with the Ultrametric founders stay
founder-only; none appears here. Every candidate was probed live and keylessly with curl
and a plain browser user agent on 2026-12-21, with 2-second pacing between same-host
requests; GitHub metadata came from the keyless REST API. The adjacent JSON carries the
same rows with every fetched URL, HTTP status, byte size where recorded, and UTC timestamp. Each
approved product is staged as a roster record in
`rankings-engine/seeds/approved-products-pending.json` (the 2026-12-08 staging contract:
no `products.json` entries, no verdicts, no scores); bring-up runs through the keyed CI
spike-engine afterwards.

| issue | candidate | proposed arena | decision | reason |
| --- | --- | --- | --- | --- |
| #910 | moqx | realtime-infra | approve-for-staging | Apache-2.0 C++ MoQT relay with releases, container image, config JSON Schema, admin HTTP API, Prometheus metrics, and a nightly performance dashboard; the arena definition covers media relays and already rosters moq-relay. Disclosed maintainer self-submission |
| #904 | Lizard Sandboxes | agent-sandboxes | approve-for-staging | Shipped Firecracker-microVM sandboxes with SDK (PyPI and npm at 1.0.37), CLI, MCP server, docs, limits, and pricing; squarely the arena definition alongside E2B, Daytona, Modal. Disclosed vendor self-submission |
| #901 | Kunavo | model-gateways | approve-for-staging | Hosted gateway: one key and one prepaid balance in front of OpenAI-compatible Chat Completions and Anthropic Messages, OpenAPI 3.1 with 24 paths, usage API, documented markup formula, MCP adapter; api.kunavo.com answers keylessly with an auth-gated 401. Disclosed operator self-submission |

## Approved for staging

**moqx → realtime-infra (#910).** An Apache-2.0 C++ relay server for Media over QUIC
Transport (MoQT, an IETF draft standard), based on moxygen, running over QUIC,
WebTransport, and QMux over TCP, with object caching and relay-to-relay networking. The
repo (created 2026-01-16, pushed 2026-12-21, 41 stars, 17 forks) ships releases: v0.3.9
published 2026-12-01 with Linux and Debian-bookworm tarballs for amd64 and arm64. The
agentic surface is layered: AGENTS.md in the repo, a 106091-byte config JSON Schema, a
`validate-config` subcommand, an admin HTTP API returning config and relay state as JSON,
Prometheus metrics docs, and an llms.txt on openmoq.org. The realtime-infra definition
names media relays explicitly, and the roster already carries moq-relay and
cloudflare-moq, so a MoQT relay is on-axis. The submitter states moqx is a different
project from moq-dev's MoQ Relay; the probes agree (different org, different codebase
lineage, moq.dev versus openmoq.org). It is a relay, not a conferencing platform, and the
arena's recording and telephony stories will judge from that absence at bring-up, the
Community Phone precedent. Staged with site openmoq.org (the consortium homepage the repo
itself declares) and the GitHub repo in the github field.

**Lizard Sandboxes → agent-sandboxes (#904).** Firecracker microVMs, each with its own
kernel, created from an SDK, a CLI, or an MCP server, in six sizes from Nano (0.5 vCPU,
1 GB RAM) to Big (16 vCPU, 32 GB RAM, paid plans only), billed per second, with pause,
file-only fork, and private HTTPS URLs per port. The shipping evidence is independent of
the vendor's site: `lizard-sdk` 1.0.37 on PyPI (uploaded 2026-12-19, 114 released
versions) and `@lizard-build/sdk` 1.0.37 on npm (107 versions), plus three active repos
under lizard-build (sdk, cli, mcp). Docs, limits, pricing, changelog, and a 49986-byte
llms.txt all answered 200. Two findings for bring-up: the submitted product URL
lizard.build/sandboxes redirects to the homepage (title "Fastest AI agent sandboxes to
run untrusted code"), so the staged site URL is the homepage; and the llms.txt says Pro
runs 60 vCPU of sandboxes at once while the limits page says 40, a vendor-doc
inconsistency the bring-up probes should pin down rather than resolve here. The trial
terms the submitter discloses (card required, $5 usage, 1-hour sandbox lifetime, US
regions, small sizes only) are recorded for the probe plan.

**Kunavo → model-gateways (#901).** A hosted gateway from DaoWorks Limited: one API key
and one prepaid balance in front of Claude, GPT, and media models through
OpenAI-compatible Chat Completions and Anthropic Messages. That is the model-gateways
definition (peers OpenRouter, Requesty; Impact Relay was accepted on the same shape on
2026-12-08). The OpenAPI document is substantive: OpenAPI 3.1.0, title "Kunavo API",
version 1.4.0, 24 paths spanning /chat/completions, /messages, /responses, image, video,
audio, usage, management, and balance endpoints, server https://api.kunavo.com/v1. The
keyless probe of https://api.kunavo.com/v1/models returned 401 with an OpenAI-style
authentication-error JSON body: the API is deployed and auth-gated (the Scrapfly 401
precedent), unlike Impact Relay's keyless-open models list, which was a bonus, not a
requirement. The billing docs publish the pricing model as a formula
(`user_cost = max(catalog_cost, upstream_cost × markup_factor)`), and the usage API and
MCP adapter (cooldk/kunavo-mcp, MIT, created 2026-11-28, pushed 2026-12-19) give agents a
spend-check surface. The adapter repo's youth and 0 stars are context, not a policy test;
the product's substance is the live gateway and its documented API.

## Disclosure summary

All three issues are disclosed self-submissions. #910 is submitted by a maintainer of
openmoq/moqx on behalf of the OpenMOQ Software Consortium. #904 is submitted by Yura
Dubinin, who works on Lizard and discloses AI assistance in writing the submission. #901
is submitted by Kunavo's operator, DaoWorks Limited, which discloses AI assistance and
states that no model calls or MCP tests were performed for the submission; the GitHub
account that filed the issue (cooldk) owns the kunavo-mcp repo, consistent with the
disclosure. Under AGENT_POLICY a vendor self-submission is not founder affiliation; each
staged record carries its disclosure in `affiliation` and gets the standard bias audit at
bring-up. No submission involves Foreloop, AFK, or Ultrametric, so no needs-founder flag
is raised.
