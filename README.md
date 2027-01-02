![Ultrametric](assets/banner.svg)

[![Discord](https://img.shields.io/badge/Discord-Join_the_community-5865F2?style=for-the-badge&logo=discord&logoColor=white)](https://discord.gg/3aHky836qP)

**The open repo for the whole startup journey in the agentic era.**

Navigate all business processes, compare and select AI native vendors, inform yourself on startup lore, run open modules to become vendor free, save money using open documentation. Help future founders by making PRs to the open artifacts, gaps in open documents or improve the open module logic. Let's make it easy to start and run a startup around the world.

<pre>
ultrametric/
├── <a href="#open-vendor-rankings">open-rankings</a>/      per-market products, stories, evidence, verdicts
├── <a href="#open-processes">open-processes</a>/     founder processes and situations as routed, timed steps
├── <a href="#open-modules">open-modules</a>/       worked guides to each startup calculation
├── <a href="#open-startup-simulator">open-startup-sim</a>/   what the simulator runs and assumes
├── <a href="#open-law">open-law</a>/           startup legal rules by jurisdiction, the distilled laws
├── <a href="#open-lore">open-lore</a>/          founder advice and stories, who said it, the reading library
├── <a href="#open-docs">open-documents</a>/     openly published legal documents, by use case
├── <a href="#open-artifacts">open-artifacts</a>/     the business objects processes exchange, with field standards
├── rankings-engine/    the code that crawls, probes, judges, scores
├── lib/                loaders, scoring, the calculation and simulator code
├── jurisdictions/      country and state data, vendor availability
├── coverage/           what each area covers and what is missing
├── schemas/            the JSON shape each data file validates against
└── policies/           how records are reviewed and what agents may do here
</pre>

<!-- Legacy anchor: external links to #start-here predate the merge into this map. -->
<a id="start-here"></a>

Supporting founders globally: 🌐 🇺🇸 🇬🇧 🇮🇳 🇩🇪 🇫🇷 🇵🇹 🇨🇦 🇳🇿 🇸🇬 🇦🇺 🇰🇷 🇭🇰 🇪🇪 🇳🇱 🇮🇪 🇪🇸 🇸🇪 🇨🇭 🇯🇵 🇧🇷 🇦🇪

[![A tour of ultrametric.ai at 4x: the simulator founding a company, a process page, a vendor page, a situation, the overall rankings, government services, and open documents](assets/readme/demo.gif)](https://ultrametric.ai)

<a id="vendors"></a>

## Open vendor rankings

We've looked at all the tools and vendors needed for founders to start and operate their company. Vendors are then ranked in terms of how easy it is for your AI to access and control them. From business banking, to payroll, to gov services for filing tax or your trademark. We want to know what claims match reality and who is the most AI native when it comes to their APIs, CLIs, MCPs and computer use surface area.

Example rankings:

- [Startup banking](https://ultrametric.ai/arena/startup-banking) — business bank accounts ranked on agent access, from opening the account to moving money
- [Cap table & equity](https://ultrametric.ai/arena/equity-management) — cap table platforms ranked on how well an agent can read and update the cap table
- [Startup legal & incorporation](https://ultrametric.ai/arena/legal-ops) — formation services ranked on agent access to incorporation, filings, and the documents they produce
- [Online payments](https://ultrametric.ai/arena/payments) — payment processors ranked on how well an agent can integrate and operate them
- [Email marketing](https://ultrametric.ai/arena/email-marketing) — campaign platforms ranked on agent control of audiences, sends, and results
- [CRM](https://ultrametric.ai/arena/crm) — customer systems ranked on what an agent can read, write, and automate
- [Government services](https://ultrametric.ai/arena/government-services) — the IRS, Companies House, HMRC and other agencies, judged like vendors, compared per country

The [full index of ranked markets](https://ultrametric.ai/arenas) is live, and the data behind each board lives under [`open-rankings/`](open-rankings/).

[![The overall rankings on ultrametric.ai: companies ranked by agent readiness, scored on agent access and built-in AI](assets/readme/rankings-overall.png)](https://ultrametric.ai/overall)

[Add your vendor](CONTRIBUTING.md#add-your-vendor)

<a id="processes"></a>

## Open processes

The founder processes are written step by step. Read the process, situation, and chain guides directly in the repo through the [full index](open-processes/README.md). The [startup task inventory](coverage/STARTUP-TASKS.md) groups common and conditional work across the company lifecycle. Each step has an [execution assessment](open-processes/execution.md), is timed, and marked by how hard it is to undo. The vendors that can run a step are
listed on it, with their judged scores. See it live at
[ultrametric.ai/processes](https://ultrametric.ai/processes).

[Process and jurisdiction completeness](coverage/PROCESS-COVERAGE.md) shows local instruction depth, review status, tested scope and remaining gaps.

[![The founder processes on ultrametric.ai, ranked on the founder timeline, with area and agentic share](assets/readme/processes-index.png)](https://ultrametric.ai/processes)

### Examples

The diagrams are generated from the linked process definitions, preserving their step
dependencies, execution assessments, estimates and explicit approval or signature markers.
The guides include applicability, alternatives and verification details.

- [Incorporate C-Corp](open-processes/pages/incorporate-c-corp.md) — set up a Delaware C-corp, filing to signed 83(b)

<details open>
<summary>Incorporate C-Corp: process diagram</summary>

[![Incorporate C-Corp: canonical steps, dependencies and execution assessments](open-processes/assets/incorporate-c-corp.svg)](open-processes/pages/incorporate-c-corp.md)

</details>

- [Get a 409A valuation](open-processes/pages/get-a-409a-valuation.md) — establish the fair market value for stock options

<details open>
<summary>Get a 409A valuation: process diagram</summary>

[![Get a 409A valuation: canonical steps, dependencies and execution assessments](open-processes/assets/get-a-409a-valuation.svg)](open-processes/pages/get-a-409a-valuation.md)

</details>

- [Set up mailing address](open-processes/pages/set-up-mailing-address.md) — a business mailing address for legal and banking purposes

<details open>
<summary>Set up mailing address: process diagram</summary>

[![Set up mailing address: canonical steps, dependencies and execution assessments](open-processes/assets/set-up-mailing-address.svg)](open-processes/pages/set-up-mailing-address.md)

</details>

[![The Incorporate C-Corp process: the step diagram, steps with ranked vendor options](assets/readme/process-page.png)](https://ultrametric.ai/processes/incorporate-c-corp)

<!-- Legacy anchor: external links to #business-logic predate the open-modules/ rename. -->
<a id="business-logic"></a>

## Open modules

The standard startup calculations are ready to run: cap table math, SAFE conversion,
dilution, sale waterfalls, runway, vesting, option tax, and filing deadlines. The code
lives in [`lib/openstartup/`](lib/openstartup/), and you can run and check it. Formulas
cite their sources and replay the published worked examples in tests.

The catalog is organized into four groups; the Serves column names the processes each
module computes for, written from the committed module-to-process map by
`scripts/generate-business-logic-serves.ts`.

### Formation & equity

| Module | What it computes | Serves |
| --- | --- | --- |
| [Cap table](open-modules/README.md#cap-table) | Issuance, option pools, SAFE conversion, priced-round price per share, dilution | Incorporate the company · Sign the founder agreement & split equity · Set up cap table · Update cap table · Audit cap table · Raise pre-seed funding · Close a priced equity round · Issue employee equity awards · Convert fundraising instruments at the priced round · Handle a co-founder departure |
| [Vesting](open-modules/README.md#vesting-mechanics) | Cliff and periodic schedules, back-loaded tranches, acceleration, departures | Incorporate the company · Sign the founder agreement & split equity · Issue employee equity awards · Hire first employee · Hire an executive · Handle a co-founder departure |
| [Vesting schedules and note interest](open-modules/README.md#decimal-vesting-schedules-and-note-interest) | Whole vested shares across periodic, tranche and milestone schedules, pauses, acceleration; accrued note interest | Raise pre-seed funding · Issue employee equity awards · Convert fundraising instruments at the priced round · Handle a co-founder departure |
| [Multi-currency and UK/EU equity plans](open-modules/README.md#multi-currency-amounts-and-uk-and-eu-equity-plans) | Stated-rate currency conversion, EMI and CSOP limits, EMI notification deadlines, BSPCE conditions | Issue employee equity awards |
| [83(b) election](open-modules/README.md#83b-election-math) | Tax at grant vs tax at vesting, forfeiture cost, the election statement and filing status | Incorporate the company · Sign the founder agreement & split equity · Change the company legal form · Recover from a missed 83(b) deadline |
| [QSBS (§ 1202)](open-modules/README.md#qsbs--1202) | Eligibility conditions, holding clock, exclusion percentages, per-issuer cap | Incorporate the company · Change the company legal form |
| [Equity comp](open-modules/README.md#offer--equity-comp-scenarios) | Offer grant percentage, option spread, exit scenarios | Issue employee equity awards · Hire first employee · Hire an executive |
| [Option tax](open-modules/README.md#iso--nso-exercise-tax) | NSO income at exercise, ISO/AMT outcomes, the $100,000 limit, sale outcomes | Issue employee equity awards · Offboard employee |
| [409A](open-modules/README.md#409a-grant-sanity) | Strike floor, valuation staleness, presumption timing | Close a priced equity round · Get a 409A valuation · Issue employee equity awards |
| [409A prototype allocation](open-modules/README.md#409a-prototype-allocation) | OPM backsolve and forward, PWERM, hybrid and DLOM as a labeled prototype estimate | Get a 409A valuation |
| [Phantom units and profits interests](open-modules/README.md#phantom-units-and-profits-interests) | Phantom/VSOP and profits-interest exit payouts and the Rev. Proc. 93-27/2001-43 and § 409A checklists | Get a 409A valuation · Issue employee equity awards |

### Fundraising & exits

| Module | What it computes | Serves |
| --- | --- | --- |
| [Convertible notes](open-modules/README.md#convertible-notes) | Interest accrual, cap/discount conversion, maturity paths | Raise pre-seed funding · Convert fundraising instruments at the priced round |
| [Priced round](open-modules/README.md#priced-round-mechanics) | Pro rata, pool sizing from a hiring plan, down rounds, secondaries | Close a priced equity round · Convert fundraising instruments at the priced round |
| [Pro rata allocation and closings](open-modules/README.md#decimal-pro-rata-allocation-and-multiple-closings) | Pro rata entitlements and bases, oversubscription cutbacks, per-closing pro formas, pay-to-play participation | Close a priced equity round · Convert fundraising instruments at the priced round |
| [Round composer](open-modules/README.md#priced-round-composer) | A priced round end to end, term sheet to post-close table | Close a priced equity round · Convert fundraising instruments at the priced round |
| [Secondaries and tender offers](open-modules/README.md#secondary-transfers-and-tender-offers) | ROFR and co-sale legs of a secondary sale; tender offer proration, seller proceeds and ledger events | Update cap table |
| [Anti-dilution](open-modules/README.md#anti-dilution) | Weighted-average and full-ratchet adjustments | Close a priced equity round · Take a down round or recap |
| [Sale waterfall](open-modules/README.md#liquidity-event-waterfall) | Per-holder and per-class proceeds across stacked preferred, safes, notes, options, phantom units and profits interests; breakpoints, exit sweeps and earnout payments | Raise pre-seed funding · Close a priced equity round |

### Tax & compliance

| Module | What it computes | Serves |
| --- | --- | --- |
| [Deadlines](open-modules/README.md#deadline-calendar) | The founder compliance calendar, each date citing a law rule | Incorporate the company · Sign the founder agreement & split equity · Change the company legal form · File DE franchise tax · File the company income tax return · Cure a Delaware franchise tax delinquency |
| [Rule 701](open-modules/README.md#rule-701-sales-limit) | 12-month Rule 701 sales against the $1M, 15%-of-assets and 15%-of-class limits, the $10M disclosure trigger | Issue employee equity awards |
| [Payroll tax](open-modules/README.md#employer-payroll-tax) | Employer FICA/FUTA load, per-employee annual cost | Set up payroll · Hire first employee · Run payroll |
| [Delaware franchise tax](open-modules/README.md#delaware-franchise-tax) | Both published methods, the cheaper-method comparison | File DE franchise tax · Cure a Delaware franchise tax delinquency |
| [R&D tax](open-modules/README.md#rd-tax-mechanics) | § 174 amortization, § 41(h) payroll-offset mechanics | Claim research-and-development tax incentives |
| [Form 3921](open-modules/README.md#form-3921-data) | Boxes 1 to 5 per ISO exercise, due dates per exercise year, CSV | — |

### Finance & runway

| Module | What it computes | Serves |
| --- | --- | --- |
| [Runway](open-modules/README.md#runway--burn) | Default-alive trajectories, hiring impact | Track runway · Send the board financial report · Set the annual budget & get board approval · Avert a missed payroll |
| [Unit economics](open-modules/README.md#unit-economics) | LTV/CAC, burn multiple, Rule of 40, magic number | Track runway · Send the board financial report · Prepare a board meeting · Save a churning customer · Roll out a pricing change |
| [Deferred revenue](open-modules/README.md#deferred-revenue-subscriptions) | Subscription revenue recognition, plan-change proration | Bookkeeping close · Set up subscription billing · Roll out a pricing change |
| [Stock-based compensation](open-modules/README.md#stock-based-compensation-expense) | ASC 718 expense, option roll-forward, disclosure tables | Bookkeeping close · Administer an employee equity plan · Prepare for and complete an external financial audit |
| [Fund economics](open-modules/README.md#venture-fund-economics) | A venture fund's distributions and carry, whole-fund or deal by deal, escrow, final and interim clawback, management fees with offsets, capital calls | Run the fund back office |

[`open-modules/README.md`](open-modules/README.md) has each module's contract, worked
examples, and boundaries.

### Shared data fields

The modules and processes read one shared set of company fields: incorporation date,
authorized shares, par value, cash on hand, the common-share FMV. Each field is
registered in [`open-artifacts/fields.json`](open-artifacts/fields.json), so the
same value feeds the modules that need it. The data shapes are published as JSON
Schemas in [`schemas/`](schemas/).

## Open artifacts

Artifacts are the documents and files that processes produce and consume: the certificate of
incorporation, the EIN letter, the cap table. Each is registered in
[`open-artifacts/registry.json`](open-artifacts/registry.json), so the processes declare what
they make and what they need. The typed data fields those artifacts establish (the EIN, the
incorporation date, the file number) are specified in
[`open-artifacts/fields.json`](open-artifacts/fields.json), each with its format, defining
authority, and per-country equivalents; [`open-artifacts/README.md`](open-artifacts/README.md)
is the guide. See it live at
[ultrametric.ai/artifacts](https://ultrametric.ai/artifacts).

[![The artifacts view on ultrametric.ai: the documents and files founder processes produce and consume](assets/readme/artifacts.png)](https://ultrametric.ai/artifacts)

<!-- Legacy anchor: inbound links to #open-docs predate the fold under Open artifacts. -->
<a id="open-docs"></a>

### Open docs

The openly published startup legal [documents](open-documents/) are collected and grouped
by what they are for. Each entry links the publisher's live page and carries the date it was last
checked. Known gaps are recorded too. [Fillable US/Delaware equity
templates](open-documents/README.md#fillable-templates) (RSU award, board and
stockholder consents, stock certificate, uncertificated share notice) carry merge fields an
agent fills from cap-table ledger data. Where a standard form is already in use, such as
YC's SAFE or IRS Form 15620, the registry links it instead. See it live at
[ultrametric.ai/open-documents](https://ultrametric.ai/open-documents).

| Category | Example documents |
| --- | --- |
| Formation | [Cooley GO Delaware incorporation package](https://www.cooleygo.com/documents/incorporation-package-delaware/), [IRS Form SS-4](https://www.irs.gov/pub/irs-pdf/fss4.pdf) |
| Fundraising | [YC post-money SAFEs, User Guide, and pro rata side letter](https://www.ycombinator.com/documents) |
| Governance | [Orrick Delaware incorporation toolkit](https://www.orrick.com/en/tech-studio/forms/Incorporation-Toolkit), [cap table template](https://www.orrick.com/en/tech-studio/forms/Capitalization-Table) |
| Hiring | [Offer letter](https://www.cooleygo.com/documents/form-employee-offer-letter/), [CIIAA/PIIA](https://www.cooleygo.com/documents/form-employee-confidential-information-inventions-assignment-agreement/), [Balanced Employee IP Agreement](https://github.com/github/balanced-employee-ip-agreement) |
| Commercial | [Cloud service agreement](https://commonpaper.com/standards/cloud-service-agreement/), [terms of service](https://commonpaper.com/standards/terms-of-service/), [SLA](https://commonpaper.com/standards/service-level-agreement/) |
| Privacy | [DPA](https://commonpaper.com/standards/data-processing-agreement/), [BAA](https://commonpaper.com/standards/business-associate-agreement/), [AI addendum](https://commonpaper.com/standards/ai-addendum/) |
| Open-source | [Apache ICLA](https://www.apache.org/licenses/icla.pdf), [Developer Certificate of Origin](https://developercertificate.org/) |

<!-- Legacy anchor: inbound links to #situations predate the open- family rename. -->
<a id="situations"></a>

## Open situations

[Unplanned events](open-processes/SITUATIONS.md) are routed into the process graph: a breach, a
summons, a tax notice. Each names what triggers it, how fast you must act (hours, days, or
weeks), and the steps that run, routed agent, form, or human like any process. See it live
at [ultrametric.ai/situations](https://ultrametric.ai/situations).

[![The situations index on ultrametric.ai, reactive work sorted hottest clock first](assets/readme/situations.png)](https://ultrametric.ai/situations)

<a id="add-your-country-or-state"></a>

### Example: Founder country switch

Processes and vendor availability adapt to where you operate. The US is the baseline;
the UK, India, Germany, France, Portugal, Canada, and New Zealand have country analogs with official
filing links. Adding your country is a pull request that the data checks validate
automatically.

- [Get EIN](open-processes/pages/get-ein.md) — in the UK, France, Portugal, and Canada the tax ID arrives automatically with incorporation; in Germany it is its own filing with the tax office
- [Set up an LLC](open-processes/pages/set-up-an-llc.md) — the analog shifts by country (LLP in the UK and India, UG in Germany, SARL in France) and Canada and New Zealand have no LLC at all

[![Founder country switch: the authored country treatments for company tax identifiers and LLC setup](open-processes/assets/founder-country-switch.svg)](open-processes/pages/get-ein.md#geography)

Read the country guidance for [company tax identifiers](open-processes/pages/get-ein.md#geography)
and [LLC setup](open-processes/pages/set-up-an-llc.md#geography).

## Open lore

Lore is the [advice](open-lore/) founders actually pass around and the [stories](open-lore/LORE.md)
behind it: who said it, where it is written down, and how well documented it is. When the
schools disagree, both sides are recorded. The [library](open-lore/library.json) collects the
best essays, guides, books, and talks, organized from deciding to start through getting
acquired.

| Section | What it teaches | Example entry |
| --- | --- | --- |
| Deciding to start | Whether to start a startup at all: the case for building, the cost of the bargain, and the mindset that survives it. | [How to Make Wealth](https://paulgraham.com/wealth.html) — Paul Graham |
| Ideas and markets | Finding an idea worth working on, judging the market it lives in, and choosing the scale of ambition. | [How to Get Startup Ideas](https://paulgraham.com/startupideas.html) — Paul Graham |
| Starting up | The first months of a company: the condensed playbooks, the accelerator application, and the mistakes that kill early startups. | [How to Start a Startup](https://paulgraham.com/start.html) — Paul Graham |
| Co-founders and founding decisions | Picking co-founders, splitting equity, naming, and the setup decisions made once: incorporation, banking, cap table, visas, and where to build. The readings are US-centric. | [How to pick a co-founder](https://venturehacks.com/pick-cofounder) — Naval Ravikant |
| Finding product-market fit | Talking to users, shipping a minimum product, and measuring whether the market pulls. | [The Only Thing That Matters](https://pmarchive.com/guide_to_startups_part4.html) — Marc Andreessen |
| Building the product | Scoping the MVP, product design and UX, and the engineers who ship it. | [Getting Real](https://basecamp.com/gettingreal) — Jason Fried, David Heinemeier Hansson, and Matt Linderman |
| Fundraising | Raising seed and priced rounds: instruments, term sheets, pitching, investor emails, and runway math. The instruments and norms described are US-centric. | [How to Raise Money](https://paulgraham.com/fr.html) — Paul Graham |
| Hiring and culture | Recruiting, interviewing, compensation, and the cultures teams are built on. | [How to Hire](https://blog.samaltman.com/how-to-hire) — Sam Altman |
| Operating | Running the company: management systems, founder time, prioritization, and pace. | [High Output Management](https://www.penguinrandomhouse.com/books/72467/high-output-management-by-andrew-s-grove-former-chairman-and-ceo-of-intel/) — Andrew S. Grove |
| Growth and distribution | First users, growth loops, channel decay, and when to scale spend and headcount. | [Startup = Growth](https://paulgraham.com/growth.html) — Paul Graham |
| Pricing and sales | Setting and raising prices, founder-led selling, and building the first sales team. | [Why Your Customers Would Be Happier If You Charged More](https://www.kalzumeus.com/2012/09/21/ramit-sethi-and-patrick-mckenzie-on-why-your-customers-would-be-happier-if-you-charged-more/) — Patrick McKenzie with Ramit Sethi |
| Exits and acquisitions | Deciding whether to sell, running an acquisition process, and life after the deal. | [Notes on the Acquisition Process](https://cdixon.org/2012/09/10/notes-on-the-acquisition-process/) — Chris Dixon |

### Example: Getting acquired

The mechanics are extracted from the essays, each tied to its source: contested claims in
the [registry](open-lore/registry.json) with their tensions mapped, uncontested rules in
[rules.json](open-lore/rules.json), and the works themselves in the
[library](open-lore/library.json). From Justin Kan's
[The Founder's Guide to Selling Your Company](https://web.archive.org/web/20181123041114/https://justinkan.com/the-founders-guide-to-selling-your-company-a1b2025c9481):
an offer is real only when it carries an expiration date or a term sheet promised within
24-48 hours; once committed to a sale, share diligence data freely under an NDA and refuse
acquirer interviews of your team; leverage ends at the term sheet, so settle the points and
a short close (target 30 days) before signing. Where the canon disagrees, both sides are
linked as a tension: Horowitz's case for the fat startup (in a big market, outspending
beats running lean) against Ries's lean loop, and Kan's sell-from-strength against Cohen's
rich-versus-king. The acquisition stories (WhatsApp, Twitch, MySpace) are in
[`open-lore/LORE.md`](open-lore/LORE.md) with lessons and sources, and the waterfall
module computes who gets what at any price. The [acquisition guide](open-processes/pages/sell-the-company-through-an-acquisition.md) covers the operational path from sale preparation through closing and post-close obligations, with qualified advisers owning the transaction decisions.

[![Acquisition process: preparation, approvals, diligence, closing and post-close obligations](open-processes/assets/sell-the-company-through-an-acquisition.svg)](open-processes/pages/sell-the-company-through-an-acquisition.md)

## Open law

Map the [law](open-law/) that applies to startups, across jurisdictions, and connect it to
the processes, calculations, and vendors that act on it. Each legal statement is one dated
rule citing a primary [authority](open-law/citations/) (a statute, regulation, or
agency page) with the exact section. A blog post cannot establish law. The rules are scoped
by jurisdiction: [federal](open-law/US-FED/), [Delaware](open-law/US-DE/),
[California](open-law/US-CA/), [Nevada](open-law/US-NV/), [New York](open-law/US-NY/),
[Texas](open-law/US-TX/), [Washington](open-law/US-WA/), and the [EU](open-law/EU/). The
distilled [startup laws](open-law/LAWS.md) collect the recurring principles the reading
canon keeps re-teaching, grouped by lifecycle stage from
[idea](open-law/LAWS.md#idea-and-validation) through
[survival](open-law/LAWS.md#survival-and-the-long-game), each citing its sources. The
[domain map](open-law/README.md#the-map) ties each legal area to the rules covering
it and the processes it governs, graded mapped, partial, or unmapped.

### Example: The 83(b) election

One rule, followed through the repo. The distilled law states the thirty-day window
([Formation and housekeeping](open-law/LAWS.md#formation-and-housekeeping)); its rule
[`us-fed.83b-filing-period`](open-law/US-FED/us-fed-83b-filing-period.json) pins the IRS
procedure; the [Incorporate C-Corp](open-processes/pages/incorporate-c-corp.md)
process signs and files the election as explicit steps, with the jurisdiction-scoped
workflow [`equity.us-de.83b-election`](open-processes/equity/us-de/83b-election.json)
requiring a named human approval on the filing; and the
[83(b) election math module](open-modules/README.md#83b-election-math) computes
tax-at-grant against tax-at-vesting, replaying the IRS revenue-procedure examples in
tests.

[![The 83(b) election: related law, workflow, calculation module and private outputs, with conditional filing and scoped recipient approvals](open-processes/assets/83b-election-map.svg)](open-processes/pages/consider-a-section-83-b-election-after-a-restricted-property-transfer.md)

[Read the scoped 83(b) workflow](open-processes/pages/consider-a-section-83-b-election-after-a-restricted-property-transfer.md)
for applicability, stop conditions and recipient approvals. The diagram summarizes the
existing demonstration workflow.

## Government services and startups

Government [agencies](open-rankings/government-services/) are judged like vendors: the IRS,
Companies House, HMRC, the Handelsregister. Per-country boards compare how well each
agency works for a founder or an agent. See it live at
[ultrametric.ai/arena/government-services](https://ultrametric.ai/arena/government-services).

[![The government services country board on ultrametric.ai: countries compared through their judged agencies, company registry to immigration](assets/readme/government-services.png)](https://ultrametric.ai/arena/government-services)

## Startup ecosystem

The service providers around a startup (law firms, immigration counsel, accountants,
banks) are ranked in their own markets and wired to the process steps they serve. See the
law firms live at
[ultrametric.ai/rankings/law-firms](https://ultrametric.ai/rankings/law-firms).

[![The startup law firms ranking on ultrametric.ai: firms scored on venture financing, formation, IP protection, and startup programs, with country availability](assets/readme/law-firms.png)](https://ultrametric.ai/rankings/law-firms)

## Open startup simulator

A simulated company runs the whole process library end to end, and everything it
generates is visibly marked simulated.

[![The Open Startup simulator mid-run: a simulated company executing the founder processes](assets/readme/startup-sim.png)](https://ultrametric.ai/startup-sim)

<a id="for-ai-agents"></a>
<a id="use-it-from-an-agent"></a>

## Stages

Each lifecycle stage cuts across the repo: the processes to run, the vendor markets to
pick from, the modules that do the math, the artifacts produced, and the lore and law
behind the decisions. Two stages as examples:

### Stage: Formation

- Process: [Incorporate C-Corp](open-processes/pages/incorporate-c-corp.md) — filing to signed 83(b)
- Vendors: [startup legal & incorporation](https://ultrametric.ai/arena/legal-ops) and [startup banking](https://ultrametric.ai/arena/startup-banking)
- Modules: [cap table](open-modules/README.md#cap-table) and [83(b) election math](open-modules/README.md#83b-election-math)
- Artifacts: the certificate of incorporation and EIN letter in the [registry](open-artifacts/registry.json), establishing the incorporation-date and EIN [fields](open-artifacts/fields.json)
- Lore: the [library's](open-lore/library.json) co-founders and founding-decisions readings, distilled in [formation and housekeeping](open-law/LAWS.md#formation-and-housekeeping)
- Law: the [Delaware incorporation cards](open-law/US-DE/) and the [83(b) filing period](open-law/US-FED/us-fed-83b-filing-period.json)

### Stage: Growth

- Processes: [set up email marketing](open-processes/pages/set-up-email-marketing.md) and [build an SEO & content engine](open-processes/pages/build-an-seo-content-engine.md)
- Vendors: [email marketing](https://ultrametric.ai/arena/email-marketing) and [CRM](https://ultrametric.ai/arena/crm)
- Module: [runway & burn](open-modules/README.md#runway--burn) — default-alive trajectories as spend scales
- Artifacts: the marketing email audience and subscription billing in the [registry](open-artifacts/registry.json)
- Lore: the [library's](open-lore/library.json) growth and distribution readings, distilled in [growth, people and spending](open-law/LAWS.md#growth-people-and-spending)
- Law: the [CAN-SPAM requirements](open-law/US-FED/us-fed-can-spam-requirements.json) on the sends

[![Formation and Growth: the README selections of processes, vendors, modules, artifacts, lore and law](open-processes/assets/formation-and-growth-map.svg)](open-processes/README.md)

Explore the [process index](open-processes/README.md), [calculation modules](open-modules/README.md)
and [artifact guide](open-artifacts/README.md) through their linked entries.

<a id="install-ultrametric"></a>

## Install Ultrametric into your agent

Ultrametric is available as a hosted service to integrate directly into your agent
of choice. The MCP or CLI allows agents to find, read, and start processes as well
as keep track of company information across agents.

The simplest way to get started is to copy and paste
`set up https://ultrametric.ai/install` into your agent, it will walk you through
the rest.

### CLI

The CLI requires Node.js 22.12 or later. Install it and sign in through the browser:

```bash
npm install -g ultrametric@latest
ultrametric auth login
```

Follow the [CLI installation and sign-in guide](https://docs.ultrametric.ai/cli/install)
for setup through a terminal agent.

### Hosted MCP

In an AI application that supports remote MCP and OAuth, add this server URL in
its MCP connection settings:

```text
https://api.ultrametric.ai/mcp
```

Complete the application's sign-in flow and choose your Ultrametric account and
organization.

Follow the [MCP connection guide](https://docs.ultrametric.ai/mcp/connect) for setup
and the [MCP tool reference](https://docs.ultrametric.ai/mcp/tools) for available operations.

### Hosted cap table

Ultrametric Cap Table is the hosted product for a company's cap table. The
[open modules](#open-modules) compute ownership, SAFE conversion, rounds, exit
waterfalls and the 409A prototype allocation. The hosted product stores the dated
ledger, its change history and generated equity documents for your organization.
Agents use it through the hosted MCP tools or the `ultrametric cap-table` CLI
commands. See the [cap table documentation](https://docs.ultrametric.ai/cap-table).

## License

Code is Apache-2.0 ([LICENSE](./LICENSE)); the data is viewable and quotable with
attribution, and bulk reuse needs written permission ([DATA-LICENSE](./DATA-LICENSE)). Document
templates are CC BY 4.0 ([open-documents/templates/LICENSE](./open-documents/templates/LICENSE)).
