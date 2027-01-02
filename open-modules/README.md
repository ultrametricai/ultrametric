# Open modules

The startup calculations are here as code (cap tables, rounds, waterfalls, runway, tax
mechanics): every module is pure, deterministic, and validated against published worked
examples.

Part of [the open startup repo](../README.md#open-modules), separate from law (`open-law/`)
and the vendor evidence layer (`open-rankings/`). The modules live in
`lib/openstartup/` and are indexed in the table below
(`pnpm test lib/openstartup/__tests__/` runs their gates). Repo-first by design: use
them from tests, scripts, or your own agent.

The bar is fixed for every module: a contract, explicit assumptions, a citation on every
formula's doc comment (a published guide, form, or primary source — never "everyone
knows"), explicit rounding, worked examples reproduced number-for-number from the cited
sources, deterministic tests, and explicit jurisdiction dependencies. An open module may
PROPOSE a result; it must never silently authorize a tax election, equity grant, bank
transfer, contract, or vendor disclosure. A module that leans on a legal threshold must
reference a dated law rule in `open-law/` and return `needs_review` when the applicable
locale or date is unknown. Status, module by module: worked-example-verified and
property-tested — **not** independently expert-certified, and the module docs say so.

### Decimal cap-table interface

`lib/openstartup/capTableDecimal.ts` exports `modelDecimalRound` for consumers
that require decimal-string quantities and cash. Its input schema and runnable
example are in `registry.json`. SAFE and pool formulas follow the same YC sources
as `capTable.ts`; this interface calculates prices at 60 significant digits and
returns 18 decimal places. Existing `buildCapTable` and `replayPricedRound` outputs
retain the four-place prices used in the published worked examples. Differences
in new-investor share allocations from those examples are intentional precision
behavior, tested separately. The shared calendar helper is in `calendar.ts`.

`modelDecimalRound` converts post-money SAFEs against the post-SAFE, pre-financing capitalization,
excluding the financing's new shares and pool increase. Pre-money SAFEs convert against the
capitalization before the SAFEs plus the pool top-up.
`convertAtAssumption` converts outstanding SAFEs and notes for a fully diluted view, at the
cap only or at an assumed financing price, and lists the instruments that do not convert.
The caller states each cap basis and adds converting note interest to the amount. Tests
replay the Ashurst Perkins Coie Company A pre-money and post-money SAFE tables and the
Cooley GO discount example.

`poolTargetPct` accepts 0; the round then adds no pool shares.
`vestedMonthlyShares` returns whole vested shares on a monthly schedule with an optional
cliff, from a start date, an as-of date and an optional termination date, following the
Cooley GO convention cited for `capTable.ts`.

The [decimal vesting schedules and note interest](#decimal-vesting-schedules-and-note-interest)
module uses the same decimal-string contract.

Consume these sources at an exact public commit and verify their content hashes.
Upgrade the pin through a reviewed change with parity tests; local alterations to
the consumed calculation files should fail the consumer's integrity check. The
consumer owns authentication, persistence, approvals, MFN election decisions and
note conversion instructions. These modules only propose calculations.

## Module index

The catalog is organized into groups, committed per module in
`open-processes/business-logic-map.json` (`group`). The Serves column names the processes
each module computes for, written from the same map by
`scripts/generate-business-logic-serves.ts` and drift-gated like the per-module Serves
lines; edit the map, rerun the script.

### Formation & equity

| Module | What it computes | Serves | Worked-example source | Status |
| --- | --- | --- | --- | --- |
| [Cap table](#cap-table) | Issuance, pools, SAFE conversion, priced-round PPS, ownership after each event | Incorporate the company · Sign the founder agreement & split equity · Set up cap table · Update cap table · Audit cap table · Raise pre-seed funding · Close a priced equity round · Issue employee equity awards · Convert fundraising instruments at the priced round · Handle a co-founder departure | YC Post-Money Safe User Guide (Appendix II) | verified + property-tested |
| [Vesting mechanics](#vesting-mechanics) | Cliff/periodic/back-loaded schedules, acceleration, departures | Incorporate the company · Sign the founder agreement & split equity · Issue employee equity awards · Hire first employee · Hire an executive · Handle a co-founder departure | Cooley GO; Amazon 5/15/40/40; FAST grid | verified + property-tested |
| [Decimal vesting schedules and note interest](#decimal-vesting-schedules-and-note-interest) | Decimal-string vesting, leaves, milestones, acceleration and note interest | Raise pre-seed funding · Issue employee equity awards · Convert fundraising instruments at the priced round · Handle a co-founder departure | Cooley GO; NASPP; New York Fed; FINRA | verified + property-tested |
| [Multi-currency amounts and UK and EU equity plans](#multi-currency-amounts-and-uk-and-eu-equity-plans) | Stated-rate currency conversion, EMI and CSOP limits, EMI notification deadlines, BSPCE conditions | Issue employee equity awards | HMRC ETASSUM41230 example; FA 2024 s 13; BOFiP BOI-RSA-ES-20-40-10 example | verified; always `needsReview` |
| [83(b) election math](#83b-election-math) | Tax-at-grant vs tax-at-vesting, forfeiture cost, the election statement and filing status | Incorporate the company · Sign the founder agreement & split equity · Change the company legal form · Recover from a missed 83(b) deadline | Rev. Proc. 2012-29 (all six examples) | verified |
| [QSBS (§ 1202)](#qsbs--1202) | Eligibility checklist, holding clock, exclusion %, per-issuer cap | Incorporate the company · Change the company legal form | IRC § 1202 (re-derived caps) | verified, checklist-shaped |
| [Offer / equity-comp scenarios](#offer--equity-comp-scenarios) | Grant %, spread, exit scenarios | Issue employee equity awards · Hire first employee · Hire an executive | Holloway equity guide; Rewarding Talent | verified, pre-tax by design |
| [ISO / NSO exercise tax](#iso--nso-exercise-tax) | NSO income, ISO/AMT outcomes, § 422(d) $100k, dispositions | Issue employee equity awards · Offboard employee | Pub 525; Treas. Reg. § 1.422-4(d) Ex. 1–3; Rev. Proc. 2024-40/2025-32 | verified; AMT is illustration-only |
| [409A grant sanity](#409a-grant-sanity) | Strike floor, staleness, presumptions, refresh triggers, penalty illustration | Close a priced equity round · Get a 409A valuation · Issue employee equity awards | Treas. Reg. § 1.409A law rules | sanity model — never a valuation |
| [409A prototype allocation](#409a-prototype-allocation) | OPM backsolve and forward, PWERM, hybrid, Finnerty and Chaffe DLOM, as a labeled prototype | Get a 409A valuation | CPA Journal OPM example (Sept 2020); Elmore (2017) DLOM exhibits; Hull Black-Scholes | prototype estimate — never a valuation |
| [Phantom units and profits interests](#phantom-units-and-profits-interests) | Phantom/VSOP and profits-interest exit payouts, thresholds and catch-ups, the Rev. Proc. 93-27/2001-43 and § 409A checklists | Get a 409A valuation · Issue employee equity awards | The Tax Adviser profits-interest examples (Jan 2025); Equidam phantom shares; CPA Journal OPM | verified; checklists need review |

### Fundraising & exits

| Module | What it computes | Serves | Worked-example source | Status |
| --- | --- | --- | --- | --- |
| [Convertible notes](#convertible-notes) | Interest, cap/discount conversion, maturity paths, pricing with notes | Raise pre-seed funding · Convert fundraising instruments at the priced round | Cooley GO convertible-debt primers | verified |
| [Priced-round mechanics](#priced-round-mechanics) | Pro rata, pool-from-hiring-plan, down-round model, secondaries | Close a priced equity round · Convert fundraising instruments at the priced round | YC User Guide §E; Rewarding Talent; Springmeyer; Cooley GO | verified |
| [Decimal pro rata allocation and multiple closings](#decimal-pro-rata-allocation-and-multiple-closings) | Pro rata entitlements and bases, super pro rata, take-up, oversubscription, cutbacks; per-closing pro formas; pay-to-play participation across closings | Close a priced equity round · Convert fundraising instruments at the priced round | YC Appendix II Ex. 1; NVCA IRA §4.1; NVCA SPA §1.2(b) | verified + property-tested |
| [Priced-round composer](#priced-round-composer) | The round end-to-end: term sheet → wires/issuance → post-close | Close a priced equity round · Convert fundraising instruments at the priced round | YC Appendix II Ex. 1, replayed end-to-end | verified by composition-equality |
| [Secondary transfers and tender offers](#secondary-transfers-and-tender-offers) | ROFR and co-sale legs of a secondary; tender eligibility, proration, buyer allocation, seller proceeds, ledger events | Update cap table | Cooley GO co-sale example; NVCA ROFR and Co-Sale Agreement; Rule 13e-4(f)(3) | verified + property-tested |
| [Anti-dilution](#anti-dilution) | NVCA weighted-average / full-ratchet conversion-price adjustments, Exempted Securities, waivers, splits and the pay-to-play conversion | Close a priced equity round · Take a down round or recap | NVCA model COD; Springmeyer worked example | verified + property-tested |
| [Liquidity-event waterfall](#liquidity-event-waterfall) | Per-holder and per-class proceeds at an exit value, breakpoints, exit-value sweeps, earnout and escrow payments | Raise pre-seed funding · Close a priced equity round | YC User Guide Appendix II Ex. 1 Q3/Q4; Equidam; Hustle Fund; CPA Journal (Sept 2020) | verified + property-tested |

### Tax & compliance

| Module | What it computes | Serves | Worked-example source | Status |
| --- | --- | --- | --- | --- |
| [Deadline calendar](#deadline-calendar) | Law-rule-backed due dates and recurring clocks | Incorporate the company · Sign the founder agreement & split equity · Change the company legal form · File DE franchise tax · File the company income tax return · Cure a Delaware franchise tax delinquency | Dated law rules in `open-law/` | verified, always `needsReview` where dates can move |
| [Rule 701 sales limit](#rule-701-sales-limit) | 12-month Rule 701 sales against the greatest of $1M, 15% of assets, 15% of the class; the $10M disclosure trigger | Issue employee equity awards | SEC Securities Act Rules C&DIs 271.26 and 271.27 ($9.9M / $10.1M / $9.6M) | verified, always `needsReview` |
| [Employer payroll tax](#employer-payroll-tax) | FICA/FUTA employer load, per-employee cost | Set up payroll · Hire first employee · Run payroll | IRS Pub 15 / instructions (pinned maxima) | verified, FEDERAL ONLY |
| [Delaware franchise tax](#delaware-franchise-tax) | Both published methods, exactly; the March comparison | File DE franchise tax · Cure a Delaware franchise tax delinquency | 8 Del. C. § 503 + Division worked examples | verified |
| [R&D tax mechanics](#rd-tax-mechanics) | § 174 amortization patterns, § 41(h) offset caps, Form 8974 application | Claim research-and-development tax incentives | IRC § 174/41; Form 8974 instructions | explanation + arithmetic — never a credit computation |
| [Form 3921 data](#form-3921-data) | Boxes 1 to 5 per ISO exercise, due dates per exercise year, CSV | — | IRS General Instructions for Certain Information Returns (2025) dates | data only, always `needsReview` |

### Finance & runway

| Module | What it computes | Serves | Worked-example source | Status |
| --- | --- | --- | --- | --- |
| [Runway & burn](#runway--burn) | Default-alive trajectories, hiring impact | Track runway · Send the board financial report · Set the annual budget & get board approval · Avert a missed payroll | paulgraham.com/aord.html (model) | verified, hand-derived arithmetic |
| [Unit economics](#unit-economics) | LTV/CAC, MRR movement, burn multiple, Rule of 40, magic number | Track runway · Send the board financial report · Prepare a board meeting · Save a churning customer · Roll out a pricing change | Skok; Sacks; Feld; O'Driscoll (all verified 2026-10-14) | verified; benchmarks are inputs |
| [Deferred revenue (subscriptions)](#deferred-revenue-subscriptions) | Straight-line day-count recognition, plan-change proration | Bookkeeping close · Set up subscription billing · Roll out a pricing change | Stripe revenue-recognition subscription examples | verified; ASC 606 judgment excluded |
| [Stock-based compensation expense](#stock-based-compensation-expense) | ASC 718 grant-date fair value, period expense, option roll-forward, disclosure tables; IFRS 2 differences flagged | Bookkeeping close · Administer an employee equity plan · Prepare for and complete an external financial audit | ASC 718-20-55 illustrations via Grant Thornton (2019); SAB 110 | verified; valuation inputs and policy elections are the preparer's |
| [Venture fund economics](#venture-fund-economics) | Whole-fund and deal-by-deal distribution waterfalls, carry escrow, final and interim GP clawback, management fee installments with offsets, capital calls with excused LPs | Run the fund back office | ILPA model LPAs and sample letter; EisnerAmper; FundCount; LeverVenture; Covercy; Umbrex; O'Connell; AngelList | verified + property-tested; the partnership agreement controls |

## Module registry

[`registry.json`](./registry.json) is the machine-readable index of this catalog: per
module its entrypoint file, every exported function, a registered entrypoint with a JSON
Schema for its positional arguments, one runnable example call with its result shape, and
the status line from the tables above. An agent calling a module starts there instead of
reading source: look up the entry, build the arguments against `inputSchema`, and call the
named function. Registered entrypoints validate their input against the same schema and
raise a `RangeError` naming the function, argument, and field when the structure is wrong;
semantic rules (ranges, dates, share arithmetic) keep their own named errors. The file is
generated from the entry specs beside each module by
`scripts/generate-module-registry.ts` and drift-gated by
`__tests__/module-registry.test.ts` — edit the specs or the catalog, rerun the script.

## Conformance vectors

[`conformance/`](./conformance/) publishes the worked examples as plain-JSON test
vectors, one file per covered module: literal inputs for the registered entrypoint above and the
output values the cited source pins, validated against these implementations on every
test run. An implementation in any language can replay them;
[`conformance/README.md`](./conformance/README.md) has the file format, the comparison
rules, and the provenance requirements. The files are generated by
`scripts/generate-conformance-vectors.ts` and drift-gated by
`__tests__/conformance-vectors.test.ts` — edit the case definitions in the script, rerun
it.

## Modules

Each module entry follows one template: the module file and what it computes in a
sentence, a function table (inputs and returns in plain words), one **Worked example**
traced from the golden-test fixtures with the arithmetic shown, the machine-owned
**Serves** line, the module's **Honesty boundaries**, and its **Sources**. The Serves
line names the corpus processes wired to the module in
`open-processes/business-logic-map.json`, with `nodeId function` pairs wherever a specific
function genuinely computes a specific step's math (those steps also wear a
`compute: <module>.<function>` chip on the live process page). It is generated by
`scripts/generate-business-logic-serves.ts` and drift-gated by
`lib/__tests__/businessLogicServes.test.ts` — edit the map, rerun the script; never
hand-edit the lines.

### Cap table

`lib/openstartup/capTable.ts` — computes the cap table as a fold over events (founding,
pools, grants, SAFEs, priced rounds), with post-money SAFE conversion and priced-round
pricing per the YC Post-Money Safe User Guide; `capTableCodec.ts` carries the same event
list in a shareable `?ct=` permalink token. Consumers that require decimal-string
quantities and cash use the [decimal cap-table interface](#decimal-cap-table-interface)
(`capTableDecimal.ts`), which follows the same YC sources.

| Function | Inputs | Returns |
| --- | --- | --- |
| `buildCapTable` | the event list | one ownership snapshot per event, the priced-round breakdown, and any error with earlier snapshots preserved |
| `vestedShares` | total shares, cliff and total months, months elapsed | whole shares vested |
| `safeOwnershipPct` / `safeProRataAllocationPct` / `maxSafesPctWithProRata` / `estimateRoundDilution` | SAFE amounts, caps, and round percentages | the Quick Start dilution arithmetic, in percent |
| `poolIncreaseForTarget` / `poolIncreaseForRoundTarget` | fully diluted, unissued pool, target percent (plus pre and post money inside a round) | smallest whole-share pool increase meeting the target |
| `reportToCsv` / `reportToMarkdown` | a cap-table report | CSV of the final snapshot; markdown of every snapshot |
| `encodeCapTableState` / `decodeCapTableState` (`capTableCodec.ts`) | the event list; a `?ct=` token | an unpadded base64url token; the events, or null on any malformation |
| `floorShares` / `roundPrice` / `PRICE_DECIMALS` (re-exported from `rounding.ts`) | a share count or a price | whole shares rounded down; a price rounded to 4 decimals |

**Worked example.** YC User Guide Appendix II Example 1, pinned in
`lib/openstartup/__tests__/capTable.test.ts`. ABC, Inc. holds 10,000,000 fully diluted
shares (9,250,000 founders, 650,000 options outstanding and promised, 100,000 unissued
pool) plus a $200,000 SAFE at a $4M post-money cap (5%) and an $800,000 SAFE at an $8M
cap (10%, pro rata). Series A raises $5,000,000 at $15,000,000 pre with a 1,695,000-share
pool increase. Company Capitalization = 10,000,000 ÷ (1 − 0.15) = 11,764,705; the SAFEs
convert into 5% × 11,764,705 = 588,235 and 10% × 11,764,705 = 1,176,470 shares.
PPS = 15,000,000 ÷ (11,764,705 + 1,695,000) = $1.1144; new shares =
floor(5,000,000 ÷ 1.1144) = 4,486,719; Investor B's pro rata = 4,486,719 × 10% = 448,671.
Final fully diluted: 17,946,424, with founders at 51.54% and the pool at 10.00%.
The guide states the 1,695,000 pool increase; `poolIncreaseForRoundTarget` computes the
exact minimum for the same inputs, 1,694,570.

The same test file replays the guide's other worked figures. Appendix II Example 1 Q5
($2,200,000 Series Seed at $8,800,000 pre, 1,573,000-share pool increase): PPS $0.6577;
Investor B converts at the round price into 1,216,360 shares (10.3%, above its cap's
10%), and Investor A converts at its cap into 590,334. Quick Start §3: 15% of SAFEs with
pro rata and 25% new investors give a pro rata allocation of 25 ÷ (1 − 0.15) − 25 = 4.41%;
with a 10% pool increase the round dilutes 39.41% and the SAFEs end at
15% × (1 − 0.3941) = 9.09%. §E.3: 100% − 25% ÷ 28% = 10.7% of SAFEs can carry pro rata.
Discount, cap-and-discount and MFN conversion (Appendix I §1–3) are tested on
constructed examples with the arithmetic written in the test comments.

**Serves:** [Incorporate the company](https://ultrametric.ai/processes/incorporate-the-company) (n7 `buildCapTable`) · [Sign the founder agreement & split equity](https://ultrametric.ai/processes/sign-the-founder-agreement-split-equity) (n4 `buildCapTable`) · [Set up cap table](https://ultrametric.ai/processes/set-up-cap-table) (n2 `buildCapTable`, n3 `safeOwnershipPct`) · [Update cap table](https://ultrametric.ai/processes/update-cap-table) (n2 `buildCapTable`) · [Audit cap table](https://ultrametric.ai/processes/audit-cap-table) (n2 `buildCapTable`) · [Raise pre-seed funding](https://ultrametric.ai/processes/raise-pre-seed-funding) (n6 `safeOwnershipPct`, n8 `buildCapTable`) · [Close a priced equity round](https://ultrametric.ai/processes/close-a-priced-equity-round) (n7 `buildCapTable`) · [Issue employee equity awards](https://ultrametric.ai/processes/issue-employee-equity-awards) · [Convert fundraising instruments at the priced round](https://ultrametric.ai/processes/convert-fundraising-instruments-at-the-priced-round) (n2 `buildCapTable`) · [Handle a co-founder departure](https://ultrametric.ai/processes/handle-a-co-founder-departure) (n7 `buildCapTable`)

**Honesty boundaries.** The module records what documents say and decides no terms.
Shares floor and prices round to 4 decimals (the guide's convention), so sub-cent prices
lose precision; SAFEs selling 100% or more are refused, and so are uncapped/discount SAFE
claims that reach the pre-money (no conversion price exists there). The event list has no
convertible notes, preferred terms, cancellations or transfers; the related modules below
cover those. Educational model, no legal advice.

**Related modules.** Decimal-string quantities and cash, pre-money SAFEs, SAFE and note
conversion at an assumed price, and a round's pool target (0% included) are in the
[decimal cap-table interface](#decimal-cap-table-interface). Other parts of an equity
ledger have their own modules: [vesting schedules and note interest](#decimal-vesting-schedules-and-note-interest),
[convertible notes](#convertible-notes), [pro rata allocation and closings](#decimal-pro-rata-allocation-and-multiple-closings),
[anti-dilution and pay-to-play](#anti-dilution), [secondary transfers and tender offers](#secondary-transfers-and-tender-offers),
the [liquidity-event waterfall](#liquidity-event-waterfall),
[stock-based compensation expense](#stock-based-compensation-expense) (ASC 718) and
[multi-currency amounts and UK and EU plans](#multi-currency-amounts-and-uk-and-eu-equity-plans).

**Hosted cap table.** [Ultrametric Cap Table](https://docs.ultrametric.ai/cap-table) stores a
company's equity ledger and runs these calculations from agents. These modules compute;
storing the ledger, imports and access roles are part of the hosted product and
not of this repo.

**Sources.** YC Post-Money Safe User Guide, Feb 2023 (PDF linked from
https://www.ycombinator.com/documents) — Quick Start, Q&A §B–§E, Appendices I–II · Cooley
GO, "Founder's Stock, Vesting and Founder Departures"
(https://www.cooleygo.com/founder-basics-founders-stock/).

### Vesting mechanics

`lib/openstartup/vesting.ts` — computes vesting dates and share counts for time-based
grants: cliff plus periodic schedules, back-loaded tranches, departures, acceleration,
portfolios of grants, and FAST advisor grants.

| Function | Inputs | Returns |
| --- | --- | --- |
| `vestingEvents` | grant (shares, commencement date, schedule) | every vesting date with shares vested and cumulative totals |
| `vestedAsOf` | grant, measurement date, optional termination date | vested and unvested counts, next vesting date |
| `cliffVesting` | grant | the first vesting event and whether it is a cliff |
| `departureSummary` | grant, termination date | vested/unvested split and the repurchasable share count |
| `applyAcceleration` | grant, trigger policy, sale and termination dates | shares accelerated and unvested remainder |
| `portfolioVestedAsOf` | list of grants, measurement date | per-grant and total vested/unvested counts |
| `fastAdvisorGrant` | stage, level, fully diluted shares, start date | an advisor grant sized from the FAST grid |
| `addMonthsClamped` | ISO date, months | the monthly anniversary, clamped to short months |

**Worked example.** The Cooley GO founder convention, replayed in
`lib/openstartup/__tests__/vesting.test.ts`: 4,800,000 shares commencing 2026-01-15 on
the standard 48-month schedule with a 12-month cliff. Through 2027-01-14 nothing is
vested. On the cliff date 2027-01-15, floor(4,800,000 × 12/48) = 1,200,000 shares vest,
exactly 25%. One month later, cumulative vesting is floor(4,800,000 × 13/48) = 1,300,000,
an increment of 100,000. At month 24 (2028-01-15) the cumulative total is 2,400,000, and
the final event on 2030-01-15 reaches 4,800,000 exactly. A founder departing 2027-07-15
keeps 1,800,000 vested shares (18/48) and 3,000,000 remain subject to the company's
repurchase right.

**Serves:** [Incorporate the company](https://ultrametric.ai/processes/incorporate-the-company) · [Sign the founder agreement & split equity](https://ultrametric.ai/processes/sign-the-founder-agreement-split-equity) (n1 `vestingEvents`) · [Issue employee equity awards](https://ultrametric.ai/processes/issue-employee-equity-awards) (n4 `vestingEvents`) · [Hire first employee](https://ultrametric.ai/processes/hire-first-employee) (n10 `vestingEvents`) · [Hire an executive](https://ultrametric.ai/processes/hire-an-executive) (n5 `applyAcceleration`) · [Handle a co-founder departure](https://ultrametric.ai/processes/handle-a-co-founder-departure) (n2 `vestedAsOf`, n4 `departureSummary`)

**Honesty boundaries.** Anniversary clamping and cumulative-floor rounding are stated
conventions; the plan documents control, so every position carries `needsReview`.
Repurchase price and windows, "without cause" determinations, and milestone or
performance vesting are contract questions the module names but does not decide. Tax math
and the 30-day 83(b) window belong to the tax and deadlines modules.

**Sources.** Cooley GO, "Founder's Stock, Vesting and Founder Departures"
(https://www.cooleygo.com/founder-basics-founders-stock/) · Cooley GO, "Pulling the
Trigger(s)"
(https://www.cooleygo.com/what-are-single-and-double-trigger-acceleration-and-how-do-they-work/)
· Founder Institute FAST Agreement, Version 3 (https://fi.co/fast) · Bruce Brumberg,
Forbes, 2022-02-08
(https://www.forbes.com/sites/brucebrumberg/2022/02/08/amazon-apple-google-restricted-stock-grants-evolve-to-retain-top-talent/)
· Index Ventures, Rewarding Talent (https://www.indexventures.com/rewarding-talent/) ·
law rule `us-fed.83b-filing-period`.

### Decimal vesting schedules and note interest

**Serves:** [Raise pre-seed funding](https://ultrametric.ai/processes/raise-pre-seed-funding) · [Issue employee equity awards](https://ultrametric.ai/processes/issue-employee-equity-awards) · [Convert fundraising instruments at the priced round](https://ultrametric.ai/processes/convert-fundraising-instruments-at-the-priced-round) · [Handle a co-founder departure](https://ultrametric.ai/processes/handle-a-co-founder-departure)

`lib/openstartup/capTableSchedules.ts` calculates whole vested shares and accrued
note interest from supplied contract terms. Dates use `YYYY-MM-DD` in UTC. Invalid
inputs raise `RangeError`; the grant and note documents determine which terms apply.

| Function | Required inputs | Returns |
| --- | --- | --- |
| `vestedScheduleShares` | `shares` (integer string), `start`, `asOf` | `vested` and `unvested` integer strings, `nextVestDate` or `null` |
| `noteAccruedInterest` | `principal` (decimal string), `ratePct` (number), `start`, `asOf` | `days` (number), `interest` and `total` decimal strings with 18 places |

For vesting, supply either `months` or `tranches: [{ date, shares }]`.
Periodic schedules accept `frequencyMonths` of 1, 3, 6 or 12 (default 1), with a
duration divisible by that frequency, and optional `cliffMonths` (default 0).
Calendar anniversaries clamp to the last day of short months. Completed periods
vest with cumulative whole-share flooring; the cliff releases the accrued amount.
Explicit tranches leave any unscheduled remainder unvested.

`milestones: [{ id, shares }]` reserve shares from a periodic grant or supplement
explicit tranches within the grant total. `achievedMilestones: [{ id, date }]`
supplies the achievement dates. A milestone-only grant can omit both `months` and
`tranches`. `pauses: [{ start, end }]` suspend the time-based clock from the start
date inclusive to the end date exclusive and extend later vest dates.

`accelerations: [{ date, pct }]` apply in date order to then-unvested shares,
flooring each percentage calculation. The caller supplies the date on which the
required single or double trigger has occurred. This module takes accelerated
shares from the end of the schedule; later scheduled vesting continues up to the
grant total. Optional `terminatedAt` stops accrual, including milestones and
acceleration, at that date. `nextVestDate` reports the next increase supported by
the supplied events, or `null` when none remains before termination.

For interest, `dayCount` selects `actual_365` (default), `actual_360` or the
FINRA `30_360` convention. `compounding` selects `simple` (default) or `annual`.
Simple interest is principal × annual rate × days / basis. Annual compounding
capitalizes interest on clamped start-date anniversaries using each period's day
count and accrues a final simple stub. `stopAtMaturity: true` requires
`maturityDate` and caps the accrual date there. Dates on or before `start` return
zero interest. Arithmetic uses 60 significant digits before rounding the output.

**Sources and tests.** The module cites the
[Cooley vesting convention](https://www.cooleygo.com/founder-basics-founders-stock/),
[acceleration definitions](https://www.cooleygo.com/what-are-single-and-double-trigger-acceleration-and-how-do-they-work/),
[NASPP leave policies](https://www.naspp.com/blog/equity-awards-and-leave-of-absence-policies)
and [Cooley interest definitions](https://www.cooleygo.com/convertible-debt/).
`capTableSchedules.test.ts` replays the
[New York Fed actual/360 example](https://www.newyorkfed.org/markets/reference-rates/additional-information-about-reference-rates)
and [FINRA day-count examples](https://www.finra.org/rules-guidance/rulebooks/finra-rules/11620),
and compares monthly schedules with `vestedMonthlyShares` across generated inputs.
Anniversary compounding and acceleration allocation are module conventions;
these calculations do not determine trigger eligibility or authorize external actions.

### Multi-currency amounts and UK and EU equity plans

**Serves:** [Issue employee equity awards](https://ultrametric.ai/processes/issue-employee-equity-awards)

`lib/openstartup/capTableInternational.ts` converts decimal-string amounts between
currencies, checks UK and French equity plan conditions, and states the German payout
treatment of virtual share plans. Each threshold or treatment cites a rule in `open-law/UK`,
`open-law/FR` or `open-law/DE`. Results are `needsReview: true`.

| Function | Required inputs | Returns |
| --- | --- | --- |
| `convertAmount` | `amount`, `from`, `to`, optional `rate` (`base`, `quote`, `rate`, `date`, `source`) and `asOf` | the converted amount rounded half-up to 18 places with the rate used, or `needs_review` with the reason |
| `checkUkPlanLimits` | `grants` (`id`, `holderId`, `plan` of `emi` or `csop`, `grantDate`, `shares`, optional `marketValueGbp` and `reductions`), optional `specifiedNorthernIrelandCompany` | per grant: `within_limits`, `over_limit` or `needs_review`, whole qualifying shares, limit findings with the value and excess in GBP, and the EMI notification deadline |
| `emiNotificationDeadline` | `grantDate` | 6 July after the tax year of grant from 6 April 2024; 92 days after grant before then |
| `checkEmiIndependence` | `date`, `holdings` (`holderId`, `classId`, `shares`), `classes` (`id`, optional `nominalValue` and `fixedRateDividendOnly`), `holders` (`id`, optional `kind`), optional `rights` and the stated `subsidiaryOfCompany`, `controlledByCompany`, `arrangements` and `employeeOwnershipTrust` | `conditions_met`, `conditions_not_met` or `needs_review`, with a finding per failed or unknown condition and each company holder's direct percentage of ordinary share capital |
| `bspceNaturalPersonHolding` | `holdings` (`holderId`, `classId`, `shares`), `classes` (`id`, optional `nominalValue`), `holders` (`id`, optional `kind`) | the share of capital held by individuals and qualifying legal persons, excluding venture investors from the denominator, as a `low`/`high` range over the two measures and any unclassified holders |
| `checkBspceGrant` | `grantDate` and the known company, beneficiary and price facts, with `holdings` in place of `naturalPersonHoldingPct` | `conditions_met`, `conditions_not_met` or `needs_review`, with a finding per failed or unknown condition |
| `checkVsopAward` | `grantDate`, optional `settlement`, `recipientEmployee`, `domesticEmployer`, `sociallyInsured` and `payoutDate` | `treatment_stated`, `outside_rules` or `needs_review`, a finding per rule with its outcome, the calendar year of inflow when the payout date is known, and review items |

A rate of `base` to `quote` means one unit of `base` equals `rate` units of `quote`. The
module fetches no rates and does not invert one: a missing rate, a rate for the other
direction, or a rate dated after `asOf` returns `needs_review`.

`checkUkPlanLimits` processes grants by grant date, with input order breaking ties. An
option counts towards later limits while it has unexercised shares at the later grant
date, valued at the market value at its own grant. Earlier EMI options count only for
their qualifying shares; CSOP options count in full towards the EMI individual limit. The
limits are £250,000 per employee for EMI from 16 June 2012; £6 million per company for EMI
grants from 6 April 2026 (£3 million before, and for a specified Northern Ireland
company); and £60,000 per individual for CSOP grants from 6 April 2023 (£30,000 before).
An EMI grant over a limit qualifies up to the limit; a CSOP grant over its limit is
prohibited and reports zero qualifying shares with the largest grant that would fit.
A missing market value returns `needs_review` for that grant and for later grants whose
totals depend on it. CSOP grants from 6 April 2027 return `needs_review`, because HMRC has
announced changes from that date that are not yet law. The paragraph 6 three-year rule,
other company qualifying conditions, employee working time and material interest are
listed as review items, not tested.

`checkEmiIndependence` applies ITEPA 2003 Sch 5 para 9. From the holdings it fails a
company holder that directly owns more than 50% of the ordinary share capital (a 51%
subsidiary), measured by nominal value (HMRC CG64050, citing Canada Safeway Ltd v IRC), or
by share count when one class is held. Several classes without a nominal value above zero
for each return `needs_review`. A class
whose holders have only a fixed-rate dividend right is not ordinary share capital; a class
with that fact unknown makes the result `needs_review` only when it decides the outcome.
A holder of unknown kind, an LLP or another non-company holder that may own more than
half, and any non-individual
holder of rights to acquire shares, are review findings. Indirect ownership, control by
another company and arrangements are stated facts, and an employee-ownership trust meets
the requirement from 1 October 2014.

`checkBspceGrant` tests the issuer's legal form, registration age (under fifteen years),
corporate-tax liability, individual holding (15% from 1 January 2026, 25% before), listed
market capitalisation (below €150 million), restructuring origin, the beneficiary's role,
and an exercise price below an equivalent share issue in the six months before grant. An
omitted issue history returns `needs_review`; an empty list states that there were none.
`bspceNaturalPersonHolding` computes the holding ratio from the holdings at grant, by share
count and by nominal value, because BOFiP does not say which applies. The condition is
decided only when both give the same answer; otherwise, or when several classes lack a
nominal value above zero, it returns `needs_review`. The ratio is individuals and legal persons held
at least 75% by individuals over the capital less the holdings of venture structures with
no dependence link (BOI-RSA-ES-20-40-10 § 140-160). Unclassified holders widen the result
to a range; the condition fails only when the top of the range is below the floor. The
holdings are a snapshot at grant, so `checkBspceGrant` also needs the stated
`holdingContinuous` fact before it treats the condition as met.

A German virtual share plan (VSOP) is a contract, and no statute governing the plan itself
is mapped. `checkVsopAward` states what the cited statutes say about the payout: a payout
to an employee is employment income (EStG § 19 Abs. 1 Satz 1 Nr. 1), received in the
calendar year it flows to the employee (EStG § 38a Abs. 1 Satz 3, § 11 Abs. 1 Satz 4), with
wage tax withheld by a domestic employer (EStG § 38); the EStG § 19a deferral covers
transfers of the asset interests listed in 5. VermBG § 2 Abs. 1, which a cash-settled award
does not make; and for social insurance the payout is earnings (SGB IV § 14 Abs. 1),
allocated as a one-off payment under SGB IV § 23a. Plan terms, the EStG § 34 relief and
valuation are review items. A stock-settled award or a non-employee recipient returns
`outside_rules`. Other plan types have no cited rules; a consumer records them with a
jurisdiction and a tax-favoured flag and treats them as `needs_review`.

**Sources and tests.** ITEPA 2003 Sch 5 paras 5, 7, 9, 26, 28-29, 44 and 58, ss 718-719,
Sch 4 para 6, ITA 2007 ss 989 and 995, CTA 2010 s 1154,
Finance Act 2026 s 13, Finance (No. 2) Act 2023 s 16, Finance Act 2024 s 13, HMRC manual
pages ETASSUM51020, ETASSUM41230, ETASSUM52030, ETASSUM52031, ETASSUM56010 and SVM110050, and the BOFiP commentary
BOI-RSA-ES-20-40-10 and BOI-RSA-ES-20-40-20 on CGI art. 163 bis G (versions of 28 May
2026; the statute was not read, and the French rules await legal review), and EStG §§ 11,
19, 19a, 38 and 38a, 5. VermBG § 2 and SGB IV §§ 14 and 23a.
`capTableInternational.test.ts` replays the ETASSUM41230 example (a £60,000 CSOP option
leaves £190,000 of EMI headroom), the BOFiP fifteen-year registration example and the
BOFiP § 170 holding-ratio example.

### 83(b) election math

`lib/openstartup/election83b.ts` — computes the dollar consequences of filing or skipping
a § 83(b) election from explicit share, price, FMV, and rate inputs.

| Function | Inputs | Returns |
| --- | --- | --- |
| `compare83bScenario` | shares, price paid, FMV at transfer, vesting-event FMVs | income, basis, and holding-period start with and without the election |
| `scenarioTax83b` | the same facts plus a sale price and hypothetical rates | total tax on each path and the election savings |
| `forfeitureAfterElection` | shares, price paid, FMV at transfer, repurchase price | gain or capped loss and the unrecovered inclusion |
| `earlyExercise83b` | early-exercise flag, shares, strike, FMV at exercise | the NSO income or ISO AMT inclusion the election locks in |
| `election83bStatement` | restricted stock or early exercise, shares, class, transfer date, restrictions, FMV, price paid | the Treas. Reg. § 1.83-2(e) fields and statement text, with personal data as placeholders and absent facts listed as missing |
| `election83bFilingStatus` | transfer date, as-of date, recorded filing date, proof type, copy dates | timely, late, pending, or missing; days remaining; gaps in the recorded evidence |

**Worked example.** Rev. Proc. 2012-29's own fact pattern (§ 5, Examples 1 and 2),
replayed in `lib/openstartup/__tests__/election83b.test.ts`: 25,000 substantially
nonvested shares, $1.00 paid per share equal to the $1.00 transfer FMV. With the
election, income at transfer is 25,000 × ($1.00 − $1.00) = $0 and basis is $25,000.
Without it, vesting at $1.60 produces 25,000 × ($1.60 − $1.00) = $15,000 of compensation
and a $40,000 basis. Selling at $2.40 ($60,000 total) yields a $35,000 capital gain with
the election versus $20,000 without. At the test's hypothetical 37% ordinary and 20%
capital-gains rates: with = 0.20 × 35,000 = $7,000; without = 0.37 × 15,000 +
0.20 × 20,000 = $9,550; savings $2,550.

The statement follows the Rev. Proc. 2012-29 § 6 sample election (rule
`us-fed.83b-statement-contents`). The tests complete it with the Example 1 facts: items 5
and 6 read $1.00 per share x 25,000 shares = $25,000.00, the amount to include is $0.00,
and nominal day 30 after the 2012-04-01 transfer is 2012-05-01. Name, address, and
taxpayer identification number are never inputs; the taxpayer completes them on the
signed copy. The filing status reads a recorded filing date and proof; it does not file
an election.

**Serves:** [Incorporate the company](https://ultrametric.ai/processes/incorporate-the-company) (n8a `compare83bScenario`) · [Sign the founder agreement & split equity](https://ultrametric.ai/processes/sign-the-founder-agreement-split-equity) (n4b `compare83bScenario`) · [Change the company legal form](https://ultrametric.ai/processes/change-the-company-legal-form) (n8a `compare83bScenario`) · [Recover from a missed 83(b) deadline](https://ultrametric.ai/processes/recover-from-a-missed-83-b-deadline) (n3 `compare83bScenario`)

**Honesty boundaries.** Rates and FMV trajectories are inputs; the module predicts no
value, applies no current rate table, and authorizes no filing (the election is
irrevocable without IRS consent). The 30-day window lives in the deadlines module. Every
result carries the cited forfeiture risk: elect, forfeit, and the inclusion is never
recovered.

**Sources.** Rev. Proc. 2012-29 (https://www.irs.gov/pub/irs-drop/rp-12-29.pdf) · law
rules `us-fed.83b-scenario-arithmetic`, `us-fed.83b-election-effect`,
`us-fed.83b-filing-period`, `us-fed.83b-revocation`,
`us-fed.restricted-property-holding-period`.

### QSBS (§ 1202)

`lib/openstartup/qsbs.ts` — computes the § 1202 mechanics: eligibility conditions, the
holding clock, the exclusion percentage, and the per-issuer cap.

| Function | Inputs | Returns |
| --- | --- | --- |
| `qsbsEligibilityChecklist` | issuance date and known facts | cited conditions, an overall not-met or needs_review, and the applicable gross-asset ceiling |
| `qsbsHoldingClock` | acquisition date, vesting and 83(b) facts | the clock start and the 5-year or 3/4/5-year milestone dates |
| `qsbsExclusionPercentage` | acquisition and disposition dates | 0, 50, 75, or 100 with regime and boundary flags |
| `qsbsPerIssuerCap` | acquisition date, basis disposed, prior-year gain, filing status | the greater-of cap with both limbs labeled |
| `qsbsExclusionIllustration` | gain, dates, basis | eligible, excluded, and taxable gain |
| `qsbsHolderStatus` | issuer facts, each holder's stock lots, an as-of date, optional per-holder filing status and prior-year gain | per lot: regime, holding-period start, tier dates, first qualifying date, exclusion % at the as-of date, gross-assets status; per holder: basis, the per-issuer cap if every candidate lot were sold, earliest qualifying date |
| `SECTION_1045_ROLLOVER` | none | the cited rollover summary, `computed: false` |

**Worked example.** The § 1202(b)(1) cap arithmetic re-derived in
`lib/openstartup/__tests__/qsbs.test.ts`: a $30,000,000 gain on stock acquired
2019-06-01, sold 2026-01-15, with $2,000,000 of basis disposed. The cap is the greater of
$10,000,000 and 10 × $2,000,000 = $20,000,000, so $20,000,000 governs. The stock sits in
the 100% regime (acquired after 2010-09-27, on or before the 2025-07-04 applicable date)
and was held more than 5 years, so the percentage is 100. Eligible gain:
min($30,000,000, $20,000,000) = $20,000,000. Excluded: $20,000,000. Taxable: $10,000,000.
Stock acquired after the applicable date instead earns 50/75/100 at 3/4/5 years against a
$15,000,000 base, also pinned in the tests.

**Serves:** [Incorporate the company](https://ultrametric.ai/processes/incorporate-the-company) (n7 `qsbsEligibilityChecklist`, n7b `qsbsHoldingClock`) · [Change the company legal form](https://ultrametric.ai/processes/change-the-company-legal-form) (n7 `qsbsEligibilityChecklist`, n7b `qsbsHoldingClock`)

**Honesty boundaries.** The active-business test always returns needs_review, so the
checklist is never a QSBS opinion. The post-2026 inflation adjustments and the
$15,000,000 limb's same-year interaction with pre-applicable-date dispositions are
flagged, not computed. The § 1045 rollover is explained and cited, never calculated.

**Sources.** 26 U.S.C. § 1202 (https://www.law.cornell.edu/uscode/text/26/1202) · 26
U.S.C. § 1045 · IRS Publication 525 (restricted property holding period) · law rules
`us-fed.qsbs-eligibility`, `us-fed.qsbs-exclusion-percentage`,
`us-fed.qsbs-per-issuer-cap`, `us-fed.qsbs-1045-rollover`,
`us-fed.restricted-property-holding-period`.

### Deadline calendar

`lib/openstartup/deadlines.ts` — computes nominal compliance due dates from dated law
rules in `open-law/` and lays them out as a recurring calendar.

| Function | Inputs | Returns |
| --- | --- | --- |
| `deFranchiseTaxDue` | tax year | March 1 of the following year, with the rule id and review flag |
| `form1120Due` | tax-year end date | 15th day of the 4th month (3rd for June 30 year ends through 2026-06-30, per the Pub. L. 114-41 sunset), with weekend and exception flags |
| `form941Due` | year, quarter | last day of the month after the quarter |
| `election83bWindow` | transfer date | nominal day 30, always flagged for review |
| `complianceCalendar` | date range, payroll option | sorted entries due inside the range |

**Worked example.** From `lib/openstartup/__tests__/deadlines.test.ts`, where the
arithmetic is re-derived against the law rules (the rules cite the IRS instructions and
8 Del. C. §§ 502(a)/504(a)). An 83(b) election for a 2026-01-15 transfer: rule
`us-fed.83b-filing-period` counts the transfer date plus 30 calendar days, so 16
remaining January days plus 14 February days lands on 2026-02-14. That date is a
Saturday, so the result carries `needsReview: true` and a note pointing at the
instructions' next-business-day postmark rule. The 2026 calendar for a payroll-running
Delaware C corporation sorts six entries: Form 941 for 2025 Q4 (2026-01-31), franchise
tax for 2025 (2026-03-01), Form 1120 for 2025 (2026-04-15), then the 941s for Q1 through
Q3 (2026-04-30, 2026-07-31, 2026-10-31).

**Serves:** [Incorporate the company](https://ultrametric.ai/processes/incorporate-the-company) (n8 `election83bWindow`) · [Sign the founder agreement & split equity](https://ultrametric.ai/processes/sign-the-founder-agreement-split-equity) (n5 `election83bWindow`) · [Change the company legal form](https://ultrametric.ai/processes/change-the-company-legal-form) (n8 `election83bWindow`) · [File DE franchise tax](https://ultrametric.ai/processes/file-de-franchise-tax) (n3 `deFranchiseTaxDue`) · [File the company income tax return](https://ultrametric.ai/processes/file-the-company-income-tax-return) (n6 `form1120Due`) · [Cure a Delaware franchise tax delinquency](https://ultrametric.ai/processes/cure-a-delaware-franchise-tax-delinquency) (n5 `deFranchiseTaxDue`)

**Honesty boundaries.** Legal holidays are out of scope: weekend landings flag, holiday
landings do not. The module computes nominal dates and does not extend or legally
determine a deadline; the 83(b) transfer date is a legal determination, so that window is
always flagged.

**Sources.** Law rules `us-de.franchise-tax-annual-report`,
`us-fed.1120-filing-deadline`, `us-fed.941-quarterly-deadline`,
`us-fed.83b-filing-period` · IRS Instructions for Form 1120, "When To File"
(https://www.irs.gov/instructions/i1120) · Pub. L. 114-41 § 2006(a)(3) (the June 30
sunset; https://www.congress.gov/114/plaws/publ41/PLAW-114publ41.htm).

### Rule 701 sales limit

`lib/openstartup/rule701.ts` computes Rule 701 sales over 12-month periods against the
17 CFR § 230.701(d)(2) limit and the § 230.701(e) $10 million disclosure trigger, from
caller-supplied sales and balance sheets.

| Function | Inputs | Returns |
| --- | --- | --- |
| `rule701Report` | Rule 701 sales (options and RSUs at grant, options at exercise price x shares, option cancellations and repricings), balance sheets, as-of date, fiscal year end, optional fixed-period anchor | the current period's usage, dollar and share limits, headroom and disclosure trigger; every earlier sale-date period over the limit or the threshold; the affected sale ids; warnings |

**Worked example.** SEC Securities Act Rules C&DIs 271.26 and 271.27, replayed in
`lib/openstartup/__tests__/rule701.test.ts`. Options with an aggregate exercise price of
$9.9 million, $10.1 million and $9.6 million are granted in three consecutive fixed
12-month periods. Only the second period exceeds $10 million, so only its grant requires
the § 230.701(e) disclosure, and only that period's offering loses the exemption if the
disclosure is not delivered. With $80,000,000 of total assets (fictional) each period's
limit is $12,000,000, so the third period has $2,400,000 of limit headroom and $400,000
below the disclosure threshold. The tests also replay C&DI 271.08 (the $1,000,000 amount
applies even when 15% of assets is $300,000), 271.10 (a repriced option replaces the
original grant as a new sale) and 271.11 (cancelled options stop counting).

**Serves:** [Issue employee equity awards](https://ultrametric.ai/processes/issue-employee-equity-awards) (n2 `rule701Report`)

**Honesty boundaries.** The caller decides which sales rely on Rule 701 and values non-cash
consideration. The dollar limits apply to the aggregate sales price and the class limit to
the number of securities; a period passes when either does, which counsel confirms. State
compensatory exemptions are out of scope, and nothing here authorizes a grant.

**Sources.** 17 CFR § 230.701(d)-(e) via law rules `us-fed.rule-701-compensatory-exemption`,
`us-fed.rule-701-sale-measurement` and `us-fed.rule-701-disclosure-trigger` · SEC
Securities Act Rules C&DIs 271.06-271.12, 271.24, 271.26-271.27 via
`us-fed.rule-701-calculation-period`, `us-fed.rule-701-cancelled-repriced-options` and
`us-fed.rule-701-disclosure-trigger`
(https://www.sec.gov/rules-regulations/staff-guidance/compliance-disclosure-interpretations/securities-act-rules).

### Convertible notes

`lib/openstartup/convertibleNote.ts` — computes note interest, conversion pricing,
maturity status, and series pricing when notes convert.

| Function | Inputs | Returns |
| --- | --- | --- |
| `accruedSimpleInterest` / `noteBalance` | principal, rate, dates, day basis | simple interest and total |
| `noteConversionPrice` | round price, discount, cap with the note's share count | the lowest price and which term set it |
| `convertNote` | note, event date, terms | shares, amount converted, interest repaid |
| `capImpliedDiscountPct` | cap, pre-money valuation | the discount the cap implies |
| `maturityStatus` | note, as-of date | matured flag, balance due, the three published paths |
| `seriesPricingWithNotes` | pre-money, new money, note balance, discount, share count | the three methods' prices and ownership |
| `daysBetween` | two dates | whole days |

**Worked example.** Cooley GO's "Calculating Share Price With Outstanding Convertible
Notes or Safes" (Derek Colla), replayed in
`lib/openstartup/__tests__/convertibleNote.test.ts`: $8,000,000 pre-money, $2,000,000 new
money, $1,000,000 of notes at a 30% discount, 1,000,000 fully diluted shares.
Percentage-ownership method: gross up the note balance to $1,000,000 / 0.70 =
$1,428,571.43; price per share = ($8,000,000 − $1,428,571.43) / 1,000,000 = $6.5714;
conversion price = $6.5714 × 0.70 = $4.60; note shares = floor($1,000,000 / $4.60) =
217,391. Ownership lands on the article's 65.71% existing / 14.29% notes / 20% new money,
the method's defining property (new investors hold exactly $2m of a $10m post-money). The
pre-money method ($8.00 / $5.60, 70% / 12.5% / 17.5%) and the dollars-invested method
($7.5714 / $5.30, 68.83% / 12.99% / 18.18%) replay the same way.

**Serves:** [Raise pre-seed funding](https://ultrametric.ai/processes/raise-pre-seed-funding) · [Convert fundraising instruments at the priced round](https://ultrametric.ai/processes/convert-fundraising-instruments-at-the-priced-round) (n2 `seriesPricingWithNotes`)

**Honesty boundaries.** Simple interest on an actual-day count only; compounding, 30/360
conventions, and default interest belong to the note's text. The cap denominator is
contract-specific, so a cap conversion requires the share count the note's own
"capitalization" definition produces. Maturity outcomes are surfaced as the three
published paths and left to the parties.

**Sources.** Cooley GO, "Primer on Convertible Debt" (Peter Werner) —
https://www.cooleygo.com/convertible-debt/ · Cooley GO, "Understanding the Valuation Cap"
— https://www.cooleygo.com/troublesome-convertible-note-cap/ · Cooley GO, "Calculating
Share Price With Outstanding Convertible Notes or Safes" (Derek Colla) —
https://www.cooleygo.com/calculating-share-price-outstanding-convertible-notes-or-safes/
· YC Post-Money Safe User Guide (note-vs-SAFE lines) — PDF linked from
https://www.ycombinator.com/documents.

### Liquidity-event waterfall

`lib/openstartup/waterfall.ts` — computes per-holder and per-class proceeds at an exit
value across stacked preferred series, safes, notes, options, warrants, phantom units and
profits interests, with the breakpoint schedule that the 409A prototype's option-pricing
method reuses.

| Function | Inputs | Returns |
| --- | --- | --- |
| `liquidityWaterfall` | holders, preferred, safes, pool, sale price | per-holder proceeds report |
| `safeLiquidityShares` | safes, outstanding shares | each safe's conversion shares and Liquidity Price |
| `conversionIndifferencePrice` | series, other shares | the sale price where preference and conversion pay the same |
| `allocateCents` | total dollars, weights | proportional whole-cent split that sums exactly |
| `waterfallAnalysis` | common, options/warrants with exercise prices, preferred series (multiple, participation, cap, seniority, dividends, conversion ratio), post-money, pre-money, discount-only and unelected MFN safes (each with its form: a YC standard form or a custom form with a stated sale treatment), notes (day count, simple or annual compounding, maturity stop), phantom units and profits interests, warrants for preferred stock (Warrant Price, cash or net exercise, expiry, exercised or assumed in a sale), debt, expenses, carve-out, escrow, exit value | per-holder rows in cents with decisions and escrow split, per-class totals and per-share values, the reconciliation |
| `waterfallBreakpoints` | the same inputs | the equity values where each security starts or stops sharing, and each tranche's share fractions by security and class |
| `waterfallSweep` | the same inputs, a list or range of exit values | per-class proceeds at each exit value |
| `waterfallScenarios` | the same inputs, a list of exit values | per-holder rows, per-class totals and the reconciliation at each exit value, with the breakpoint schedule |
| `earnoutWaterfall` | the same inputs, the closing consideration, contingent payments (earnouts, escrow releases) with probabilities and timing | each holder's closing and per-payment proceeds, the all-paid total, and probability-weighted expected and present values |
| `conversionEquilibrium` | the same inputs, an equity value | each convertible's best-response route solved directly (the cross-check on the breakpoint schedule) |
| `accruedSeriesDividends` | a series' dividend terms, exit date | accrued cumulative (simple or annual) plus declared-but-unpaid dividends |

**Worked example.** YC Post-Money Safe User Guide, Appendix II Example 1 Q3 (Feb 2023
edition), replayed in `lib/openstartup/__tests__/waterfall.test.ts`. Outstanding equity:
9,250,000 founder shares plus 300,000 outstanding options = 9,550,000 (the 450,000-share
unissued pool is excluded per §C.1). Safe ownerships: $200,000 / $4,000,000 = 5% and
$800,000 / $8,000,000 = 10%, so the Liquidity Capitalization is 9,550,000 / 85% and the
Conversion Amounts are 561,764 and 1,123,529 shares. At a $10,000,000 acquisition the
per-share consideration is $10,000,000 / 11,235,293 = $0.8901; the guide's comparison
figures, 561,764 × $0.8901 = $500,026 and 1,123,529 × $0.8901 = $1,000,053, both exceed
the Purchase Amounts, so both safes convert. The report's rows then allocate the actual
$10,000,000 in exact cents (the display-rounded price would over-distribute by about
$534). At $3,000,000 the figures are $0.2670, $149,991, and $299,982; both safes cash out
and the remaining $2,000,000 goes pro rata to the 9,550,000 outstanding shares.

The analysis engine replays the Hustle Fund "Waterfall modeling for startup exits" example
in `lib/openstartup/__tests__/waterfallAnalysis.test.ts`: founders 5.4M and employees 0.6M
common, a junior Seed (2M shares, $2M, 1x non-participating) and a senior Series A (2M
shares, $6M, 1x participating capped at $12M total). The breakpoints are $6M (Series A's
preference), $8M (Seed's preference), $16M (Seed converts: 8M residual shares × $1.00),
$36M (Series A reaches its cap: 10M shares × $2.00 more) and $60M (Series A converts: 8M
shares × $3.00 more). At a $45M exit the per-share level is $3.00 + $9M ÷ 8M = $4.125, so
Seed takes 2M × $4.125 = $8.25M, founders $22.275M, employees $2.475M and Series A its
$12M cap. The same file replays Equidam's four structures at five exits and the CPA
Journal's seven breakpoints and per-range participation percentages.

`earnoutWaterfall` follows the NVCA model charter's allocation of escrow and contingent
consideration: the closing payment runs through the waterfall alone, and each later payment
is allocated after the earlier ones as part of the same transaction, so a preference is
measured against the whole deal. The tests replay WilmerHale's $10 million sale with a
$3 million escrow: Investor X (20%, $5 million 1x non-participating) takes $5 million of the
$7 million closing payment and the common take the whole release, or $3.5 million each at
closing and $1.5 million each from escrow under the pro-rata alternative. Expected values
enumerate every outcome of independent contingencies.

**Serves:** [Raise pre-seed funding](https://ultrametric.ai/processes/raise-pre-seed-funding) (n6 `liquidityWaterfall`) · [Close a priced equity round](https://ultrametric.ai/processes/close-a-priced-equity-round)

**Honesty boundaries.** `liquidityWaterfall` keeps its original scope: the sale price is
net of debt, one preferred series, uncapped participation only. `waterfallAnalysis` adds the
stacked terms, but its ordering conventions are inputs the documents control: the carve-out
is paid from net proceeds ahead of notes and preferred, notes rank ahead of every preferred
tier, safes default to the most junior preferred tier, and a note's change-of-control
conversion shares come from the caller. Carve-out, escrow, note interest and gross/net
exercise have no reachable published worked example, so their tests are hand-derived.
A pre-money safe converts at its Valuation Cap divided by a Liquidity Capitalization that
excludes the unissued pool, every safe and convertible notes (the YC pre-money form), so
every pre-money safe converts on the same base, and its conversion shares count as
Converting Securities for any post-money safe. The pre-money form ranks cash-out safes only
among themselves, so their tier against preferred is the stated seniority input. An MFN
safe with no recorded election takes its Purchase Amount as a cash-out claim. A
discount-only safe's Liquidity Price is the deal-implied fair market value of the common
times the Discount Rate, so converting pays Purchase Amount ÷ Discount Rate on par with the
common: the common shares nothing until every converting discount-only safe has that
amount, and a safe switches from cash-out to conversion once the dollars per unit of
Conversion Amount pass its Discount Rate. Discount-only safes stay out of the post-money
safes' Liquidity Capitalization because their share count moves with the exit value. In a mixed outcome,
Conversion Amounts stay fixed from the all-safes-included solve (the guide's Appendix II Q4
convention); a strict §C.1 recomputation excluding cashed-out safes is not performed.

Each safe records its form. A YC standard form (post-money Valuation Cap Only, Discount Only
or MFN Only, or the 2016 pre-money Valuation Cap or Discount form) keeps that form's §1(b)
Liquidity Event terms. The YC forms modeled here do not combine a cap and a discount, so this model treats such a safe as
custom. A custom safe states its sale treatment: the cash-out multiple of the Purchase Amount
and the conversion route (cap, discount, the greater of the two, or none). `safeSaleTreatment`
and `safeTreatmentReview` return `needs_review` for a custom safe with no stated treatment and
for a cap-and-discount safe with no stated form; the waterfall functions then raise
`SafeTreatmentNeedsReview` instead of applying YC terms. A safe with no stated form whose terms
match one YC form takes that form, and the report names it.

A warrant for preferred stock is its own security. Its terms follow a lender Warrant to
Purchase Stock filed on EDGAR (Alimera Sciences, warrant to MidCap Funding III, 2011): in a
cash acquisition the holder exercises immediately before closing or the warrant expires
(§1.6.2(A)), and in other acquisitions the acquirer assumes it (§1.6.2(C)). Each warrant states
its Warrant Price, its exercise method (cash under §1.1, or net under §1.2, receiving shares x
(FMV − Warrant Price) / FMV), its expiry and its sale treatment. A warrant is exercised when a
share it buys is worth more than the Warrant Price in the deal; the exercised shares carry the
series terms with no accrued dividends, and cash paid in joins the proceeds. The exercise
decision depends on the exit value, so `waterfallAnalysis`, `waterfallScenarios` and
`waterfallSweep` accept preferred warrants and the other entry points reject them. The
examples are hand-derived: 8,000,000 common, 2,000,000 Series A at $1.00 (1x
non-participating) and a 100,000-share Series A warrant at $1.00. At a $30 million sale the
warrant is exercised and every share is worth $30.1 million / 10.1 million = $2.980198, so the
warrant nets $198,019.80 under either exercise method (net exercise receives 66,445.18 shares).
At $2 million a Series A share is worth exactly the Warrant Price and the warrant expires.

**Sources.** YC Post-Money Safe User Guide §A.3, §A.5–A.6, §C.1, Appendix II Example 1 —
PDF linked from https://www.ycombinator.com/documents · Cooley GO glossary, "Preferred
Stock" — https://www.cooleygo.com/glossary/preferred-stock/ · Brad Feld, "Term Sheet:
Liquidation Preference" — https://feld.com/archives/2005/01/term-sheet-liquidation-preference/
· NVCA Model Certificate of Incorporation, Art. Fourth B §1, §2.1, §2.2 —
https://nvca.org/model-legal-documents/ · Equidam, "Liquidation preference" —
https://www.equidam.com/liquidation-preference/ · Hustle Fund, "Waterfall modeling for
startup exits" — https://www.hustlefund.vc/post/exit-waterfall-modeling · Frank Kiepura,
"Valuing Securities Using the Option Pricing Method", The CPA Journal (Sept 2020), Exhibits
1–3 — https://www.cpajournal.com/2020/09/09/valuing-securities-using-the-option-pricing-method/
· CRV, "Liquidation Preference" — https://www.crv.com/content/liquidation-preference
· YC "Safe: Valuation Cap" (2016 pre-money form) §1(b), §2 —
https://web.archive.org/web/20160414103913/http://www.ycombinator.com/docs/SAFE_Cap.rtf
· YC "Post-Money Safe - MFN Only" §1(b) and "Post-Money Safe - Discount Only" §1(b), §1(d) —
linked from https://www.ycombinator.com/documents · YC "Safe: Discount, no Valuation Cap"
(2016 pre-money form) — https://web.archive.org/web/20160305022620/http://www.ycombinator.com/docs/SAFE_Discount.rtf
· Ashurst Perkins Coie, "What is the Difference Between 'Pre-Money' and 'Post-Money'
Valuation Cap SAFEs?" (June 15, 2021) —
https://www.ashurstperkinscoie.com/en/insights/what-is-the-difference-between-pre-money-and-post-money-valuation-cap-safes/
· NVCA Model Certificate of Incorporation, Art. Fourth B §2.3.4 (allocation of escrow and
contingent consideration); filed copy: Via Transportation, Inc., Form S-1 Exhibit 3.1 §3(h) —
https://www.sec.gov/Archives/edgar/data/1603015/000162828025040484/exhibit31-sx1.htm
· John Demeter, "Liquidation Preference and Why it Matters", WilmerHale Launch (2015) —
https://launch.wilmerhale.com/research/blog/liquidation-preference-matters.

### Anti-dilution

`lib/openstartup/antiDilution.ts` — computes conversion-price adjustments for dilutive
issuances on the broad-based, narrow-based, and full-ratchet bases, with the conversion
mechanics that turn an adjusted price into shares.

| Function | Inputs | Returns |
| --- | --- | --- |
| `weightedAverageConversionPrice` | the prior conversion price, the base share count, the issuance | CP2 = CP1 × (A + B) ÷ (A + C); unchanged for at-or-above-price issuances |
| `fullRatchetConversionPrice` | the prior conversion price, the issuance | the new round's price per share when dilutive |
| `broadBase` | common, preferred as-converted, options as-exercised | the broad base ("A") |
| `applyAntiDilution` | a series, an issuance, a basis, the broad base when needed | before/after conversion prices, ratios, as-converted counts, the extra common issued |
| `conversionRatio` / `asConvertedShares` | original issue price, conversion price, preferred shares | OIP ÷ CP; floor(preferred × OIP ÷ CP) |
| `classifyIssuances` | issuances by category, the charter's Exempted Securities list and cap headroom | each issuance split into Exempted Securities and Additional Shares of Common Stock (NVCA §4.4.1(d)) |
| `adjustForIssuances` | a series, any number of issuances, a basis, the broad base, exemptions, waivers | one adjustment per closing group (§4.4.6), exempt and waived issuances skipped (§4.4.2), each step listed |
| `deemedIssuance` | an Option or Convertible Security's consideration and maximum common | the deemed issue of §4.4.3 and §4.4.5(b), or a deferral when the number is not calculable (capped SAFEs and notes) |
| `downRoundIntoExistingSeries` | a series, new preferred of that series, the price paid, a basis | the series' adjusted conversion price, the combined series, and the preference the new shares carry beyond what was paid |
| `splitAdjustedConversionPrice` / `stockDividendAdjustedConversionPrice` | the conversion price and common outstanding | the §4.5 split and combination and §4.6 stock-dividend adjustments |
| `applyPayToPlay` | every preferred holding with its Offered Securities bought, the conversion terms | the §5A special mandatory conversion: Pro Rata Amounts with affiliates aggregated, shares converted at the pre-financing price or moved to a shadow series, preference removed |
| `payToPlayConsequence` | participated flag, mechanism | a plain-language explanation of the consequence |
| `toWaterfallSeries` | a series and its adjustment | the post-adjustment series shaped for the waterfall module |

**Worked example.** The Springmeyer narrow-based adjustment, pinned in
`lib/openstartup/__tests__/antiDilution.test.ts`. Series A: 4,000,000 preferred at
OIP = CP = $2.00 ($8M invested); the down round sells 5,000,000 shares for $5,000,000.
Narrow base = the series' own as-converted 4,000,000; B = 5,000,000 ÷ 2.00 = 2,500,000;
CP2 = 2.00 × (4,000,000 + 2,500,000) ÷ (4,000,000 + 5,000,000) = 2.00 × 6.5 ÷ 9 =
$1.4444. As-converted = floor(8,000,000 ÷ 1.4444) = 5,538,631 shares, the article's
"5.54 million". The same tests pin broad-based $1.7059 → 4,689,606 and full ratchet
$1.00 → 8,000,000, and property-test the ordering ratchet ≤ narrow ≤ broad ≤ CP1.
`lib/openstartup/__tests__/antiDilutionCharter.test.ts` extends the same facts through the
charter mechanics: a 1,000,000-share plan grant alongside the round is exempt and leaves
$1.7059 unchanged; the round's 5,000,000 shares split across two related closings still
give $1.7059, while the same closings adjusted as unrelated issues compound to $1.8000 and
then $1.7083; 2,500,000 more Series A sold at $1.00 is a deemed issue of 2,500,000 common
and moves the broad-based price to $1.8276, leaving the new shares $2,500,000 of
preference beyond the $2,500,000 paid.

**Serves:** [Close a priced equity round](https://ultrametric.ai/processes/close-a-priced-equity-round) (n1 `weightedAverageConversionPrice`) · [Take a down round or recap](https://ultrametric.ai/processes/take-a-down-round-or-recap) (n3 `weightedAverageConversionPrice`)

**Honesty boundaries.** The model charter's clauses are bracketed choices, so the caller
supplies its own Exempted Securities list, cap headroom, approval facts, closing groups and
pay-to-play terms; the defaults are the model's unbracketed clauses. A capped clause's excess
takes a pro-rata share of the consideration, where the charter leaves the split to the board.
Between unrelated issues the broad base adds the issued shares (exercises and conversions
excepted, since the base already counts them) and the series' own as-converted increase;
other series' increases are the caller's to add. Liquidation
preference here is shares × OIP × multiple, before dividends. Adjusted prices round to 4
decimals, the model's "nearest [one-hundredth of a cent]" (a barely-dilutive issuance can
round back to CP1); split and stock-dividend adjustments are proportionate and unrounded.
Every result is `needsReview`.

**Sources.** NVCA Model Amended and Restated Certificate of Incorporation, Article Fourth,
Part B §4.1.1, §4.4.1–§4.4.6, §4.5, §4.6 and §5A (the .docx at
https://nvca.org/recommends/certificate-of-incorporation/; the index page
https://nvca.org/model-legal-documents/ blocks scripted fetches, and Cooley GO prints the same
weighted-average formula) · Cooley GO, "What You Need to Know About Down Round
Financings" (https://www.cooleygo.com/down-round-financings/) · Bryan Springmeyer,
"Anti-Dilution Provisions in Venture Capital Transactions"
(https://www.calstartuplawfirm.com/business-lawyer-blog/anti-dilution-provisions.php) ·
Fenwick & West, "What is a 'Pay-to-Play' Financing?"
(https://www.fenwick.com/insights/publications/what-is-a-pay-to-play-financing) ·
Holloway Guide to Raising Venture Capital, "Pay-to-Play Provisions"
(https://www.holloway.com/g/venture-capital/sections/pay-to-play-provisions).

### Priced-round mechanics

`lib/openstartup/round.ts` — computes the negotiation arithmetic around a priced round:
pro rata purchases, bottom-up option-pool sizing from a hiring plan, down-round modeling,
and secondary sales.

| Function | Inputs | Returns |
| --- | --- | --- |
| `proRataShares` / `maintainOwnership` | round shares, holder's stake, fully diluted, price | the pro rata purchase; shares and dollars needed to hold a percentage, with the exercised and declined outcomes |
| `poolTargetFromHiringPlan` / `hiringPlanPoolIncrease` / `hiringPlanPoolTopUp` | planned per-hire grant percentages (from a published grid) and a buffer | the pool target, and the share increase inside or outside a round via the cap-table pool algebra |
| `downRoundModel` | snapshot rows, protected-series specs, the dilutive issuance | adjusted conversion prices, per-holder before/after shares and percentages, who absorbs the dilution |
| `founderSecondary` | rows, seller, buyer, shares, optional price | the post-transfer table, seller proceeds, unchanged fully diluted |

**Worked example.** The Springmeyer down round, pinned in
`lib/openstartup/__tests__/round.test.ts`. Before: 8,000,000 founder and pool shares plus
4,000,000 Series A preferred at OIP = CP = $2.00. The dilutive round sells 5,000,000
shares for $5,000,000 ($1.00). Broad base = 8,000,000 + 4,000,000 = 12,000,000;
CP2 = 2.00 × (12,000,000 + 5,000,000 ÷ 2.00) ÷ (12,000,000 + 5,000,000) =
2.00 × 14,500,000 ÷ 17,000,000 = $1.7059. Series A then converts into
floor(8,000,000 ÷ 1.7059) = 4,689,606 shares, 689,606 more than before. Fully diluted
after = 8,000,000 + 4,689,606 + 5,000,000 = 17,689,606: founders fall from 66.67% to
45.22%, protected Series A holds 26.51%, and the new investor takes 28.27%.

**Serves:** [Close a priced equity round](https://ultrametric.ai/processes/close-a-priced-equity-round) (n1 `maintainOwnership`) · [Convert fundraising instruments at the priced round](https://ultrametric.ai/processes/convert-fundraising-instruments-at-the-priced-round) (n2 `proRataShares`)

**Honesty boundaries.** Per-role grant benchmarks stay in the published grids and arrive
as inputs. The computed broad base counts each row at its row share count (the 1:1-before
case; pass as-converted rows for pre-adjusted series). Transfer restrictions, ROFRs,
exempt-issuance carve-outs, and the 409A implications of a secondary price are deal and
valuation questions; every report carries `needsReview`.

**Sources.** YC Post-Money Safe User Guide §E and Appendix II
(https://www.ycombinator.com/documents) · Index Ventures, Rewarding Talent
(https://www.indexventures.com/rewarding-talent/) · Bryan Springmeyer, "Anti-Dilution
Provisions in Venture Capital Transactions"
(https://www.calstartuplawfirm.com/business-lawyer-blog/anti-dilution-provisions.php) ·
Cooley GO glossary, "Secondary Sale" (https://www.cooleygo.com/glossary/secondary-sale/).

### Decimal pro rata allocation and multiple closings

**Serves:** [Close a priced equity round](https://ultrametric.ai/processes/close-a-priced-equity-round) · [Convert fundraising instruments at the priced round](https://ultrametric.ai/processes/convert-fundraising-instruments-at-the-priced-round)

`lib/openstartup/roundAllocation.ts` allocates the shares a priced round offers between
holders with pro rata rights and the new investors, and lays the round out across an
initial closing and additional closings. Share counts are integer strings and the
arithmetic is exact; percentages carry 8 decimal places. Invalid inputs raise `RangeError`.

| Function | Required inputs | Returns |
| --- | --- | --- |
| `proRataBasisShares` | a basis, the holder's and the company's share counts (outstanding, derivatives, converting, unissued pool) | `heldShares` and `basisShares` for that basis |
| `allocateProRata` | `offeredShares`, `rights`, `newInvestors` | per right: entitlement, election, cutback, oversubscription and allocation; per new investor: allocation and cutback; unsold shares |
| `planClosings` | holdings before the round, pool before and top-up, conversions, `closings` | per closing and final: shares issued, pool, fully diluted shares and ownership by holder |
| `payToPlayParticipation` | `closings`, optional `windowEnds`, the allocation's `offeredShares` and `rights` (each with its closing), every new-money request with its closing | per holder: shares bought inside the pay-to-play window, by closing, and the most it was permitted to buy after cutbacks |

The `fully_diluted` basis follows NVCA IRA §4.1(b): common held including common issuable
on the holder's preferred and Derivative Securities, over all common outstanding on the same
assumption, so the unissued reserve is left out. `fully_diluted_with_pool` adds the reserve
to the denominator; `outstanding` counts issued stock only. `safe_company_capitalization`
is the YC Pro Rata Side Letter ratio: the holder's conversion shares from its post-money
safes over the Company Capitalization.

Entitlement is floor(offered × held × multiple ÷ basis), where `multiple` (default 1) is a
super pro rata term. Each right is taken up in full, in part (`partialShares`, at most the
entitlement) or not at all. Elections above the shares offered are cut back in proportion
to the elections. The unsubscribed entitlement goes to holders that took up in full and set
`oversubscribeShares`, in proportion to held shares and capped at each request, as in NVCA
IRA §4.1(b). The pro rata purchases come out of the new investors' requests: investors
without `lead: true` are cut back first, in proportion to their requests.

`planClosings` issues safe and note conversions at the initial closing and every purchase
at the round's single price (NVCA SPA §1.2(b) additional closings sell on the same terms).
`poolTopUp: 'initial'` reserves the whole top-up at the initial closing; `'spread'` adds it
in proportion to the shares sold so far, rounded up. It rejects an additional closing after
`additionalClosingDeadline`, additional shares above `maxAdditionalShares`, and purchases
after the initial closing by holders in `initialClosingOnly` (a YC side letter right ends
at the initial closing). `modelDecimalRound` takes `sizingNewMoney` so an initial closing,
or a round whose purchases changed under pro rata carve-outs, prices and sizes its pool on
the whole round's new money.

`payToPlayParticipation` feeds `antiDilution.ts` `applyPayToPlay` when a round has pro rata
rights, several closings and a pay-to-play together. NVCA charter §5A.1 counts the Offered
Securities a holder buys "within the time period specified by the Corporation", so purchases
at closings dated on or before `windowEnds` (default: the initial closing) count and later
ones do not; each purchase is a right's or a request's allocated shares at its own closing. Clause (b) of the charter's "Pro Rata Amount" caps it at what the holder was
permitted to buy after cutbacks: a holder is capped when every way it bought was capped,
that is a pro rata right cut back because elections exceeded the shares offered, or a
new-money request the allocation cut back. A full take-up is capped at the shares its election
kept. A partial or declined election requires the corporation's documented
`maxPermittedShares` when elections exceed the offering. The helper rejects missing limits
instead of inferring an unsupported maximum from the amount elected.
`roundAllocation.test.ts` also replays one fictional down round with all the terms together:
a pro rata carve-out across three closings, a pay-to-play window ending at the second
closing, and broad-based weighted-average anti-dilution readjusted on the cumulative
issuance at each closing (§4.4.6), number for number.

**Sources and tests.** `roundAllocation.test.ts` replays YC Post-Money Safe User Guide
Appendix II Example 1: Investor B's 1,176,470 conversion shares over the 11,764,705
Company Capitalization give 448,671 of the 4,486,719 Series A shares, the lead keeps
3,589,375 and the other new investors take 448,673. It compares entitlements with
`round.ts` `proRataShares` across generated inputs and checks that allocations never exceed
the shares offered. The module quotes the
[YC Pro Rata Side Letter and post-money safe](https://www.ycombinator.com/documents), the
[NVCA model IRA, SPA and charter](https://nvca.org/model-legal-documents/) and the
[Holloway pro rata section](https://holloway.com/g/venture-capital/sections/pro-rata-rights).
The cutback and pool-spread rules are module conventions, stated in each result's notes.
Anti-dilution across closings (the charter's Multiple Closing Dates clause) is computed by
the anti-dilution module from each closing's issuance.

### Priced-round composer

`lib/openstartup/roundComposer.ts` — replays a priced equity round end to end by
sequencing the cap-table, round-mechanics, anti-dilution, and waterfall modules into the
closing process's stages.

| Function | Inputs | Returns |
| --- | --- | --- |
| `termSheetEconomics` | pre-money, new money, optional SAFE percentages and pool increase | post-money, the percentage the new money buys, the Quick Start §3 dilution estimate |
| `replayPricedRound` | the company's event history plus the round terms | the term-sheet stage, the closing stage (conversions and the wires to verify), the post-close table with at-close conversion terms, and every engine snapshot |
| `postCloseLiquidityCheck` | a replay and a sale price | the liquidity waterfall over the signed table, the preference basis, the conversion-indifference price |
| `downRoundPreview` | a replay, a future dilutive issuance, a basis | the anti-dilution clause quantified on the post-close table via `downRoundModel` |

**Worked example.** The YC Appendix II Example 1 pro-forma through the composer, pinned
in `lib/openstartup/__tests__/roundComposer.test.ts`. Term sheet: $5,000,000 at
$15,000,000 pre makes $20,000,000 post, selling 5 ÷ 20 = 25%. Closing: PPS $1.1144; the
SAFEs convert at their caps into 588,235 and 1,176,470 shares and wire nothing; the wires
to verify are 4,038,048 new-investor shares × $1.1144 = $4,500,000.69 plus Investor B's
pro rata 448,671 × $1.1144 = $499,998.96, totalling $4,999,999.65 (a hair under
$5,000,000 because share counts floor; the guide prints $499,998.97). Post-close: fully
diluted 17,946,424; new preferred = 4,486,719 + 588,235 + 1,176,470 = 6,251,424;
conversion price at close $1.1144 at ratio 1.0. Composition-equality assertions prove the
replay equals the cap-table engine's own fold.

**Serves:** [Close a priced equity round](https://ultrametric.ai/processes/close-a-priced-equity-round) (n1 `termSheetEconomics`, n7 `replayPricedRound`, n9 `replayPricedRound`) · [Convert fundraising instruments at the priced round](https://ultrametric.ai/processes/convert-fundraising-instruments-at-the-priced-round) (n4 `replayPricedRound`)

**Honesty boundaries.** The liquidity check collapses all round preferred into one pari
passu 1x non-participating series; per-sub-series preference choices are charter text.
SAFE sub-series are protected in a down-round preview only via `extraProtected` at their
own effective prices. Counsel's closing mechanics, consents, and filings control; every
stage reports `needsReview`.

**Sources.** YC Post-Money Safe User Guide, Quick Start §2–§3, §B/§C/§E, Appendix II
Example 1 (https://www.ycombinator.com/documents) · NVCA model Certificate of
Incorporation via the anti-dilution module (https://nvca.org/model-legal-documents/) ·
Cooley GO definitions via the round and waterfall modules (https://www.cooleygo.com/).

### Secondary transfers and tender offers

**Serves:** [Update cap table](https://ultrametric.ai/processes/update-cap-table) (n2 `modelSecondaryLiquidity`)

`lib/openstartup/secondaryLiquidity.ts` models a holder's sale of shares to a buyer and a
company-led tender offer, in the decimal-string contract of `capTableDecimal.ts`. Shares
are integer strings and cash is exact to 18 decimal places. `modelSecondaryLiquidity`
takes `mode: "secondary_transfer"` or `mode: "tender_offer"` and calls
`modelSecondaryTransfer` or `modelTenderOffer`.

| Function | Inputs | Returns |
| --- | --- | --- |
| `modelSecondaryTransfer` | seller, buyer, class, shares, price, the seller's holding; ROFR decisions, Secondary Refusal and co-sale elections, each with its document reference; bylaw reference and consents; optional FMV, surplus and class rows | the legs (company ROFR, investor ROFR, undersubscription, co-sale, seller sale), restriction checks, premium notes, proposed `repurchase` and `transfer` events, holding changes and a class pro forma |
| `modelTenderOffer` | price, `maxShares` and/or `maxAmount`, eligible classes and holders, per-holder cap, buyers (company or third party) with caps, buyer allocation, holder positions and tenders; optional FMV, surplus, reporting status and offer dates | capacity, proration factor, per-seller report (tendered, eligible, accepted, returned, gross, exercise cost, net), buyer shares and cash, Rule 13e-4, Rule 14e-1 and § 160 checks, tax notes, proposed `exercise`, `repurchase` and `transfer` events, pro forma outstanding and fully diluted |

The secondary transfer follows the NVCA Right of First Refusal and Co-Sale Agreement in
order. The company buys all, some or none of the offered shares (§ 2.1(b)). Each Investor
may buy up to floor(remaining × its Capital Stock ÷ all Investors' Capital Stock)
(§ 2.1(c)), and Investors who took their full portion split any shares left over pro rata
to those purchases (§ 2.1(d)); shares a capped request leaves go round again to the other
requesters. The bracketed forfeiture in § 2.1(e) is an input. Co-sale
participants then include floor(shares left for the buyer × their Capital Stock ÷ (all
participants' Capital Stock + the seller's Transfer Stock)), where participants are the
holders with a positive election, and the seller's shares fall
by the same amount (§ 2.2(b)). Restriction checks read the stated references: a missing
bylaw reference, ROFR decision or vesting figure returns `needs_review`; an unvested sale or
an outstanding consent returns `blocked`.

In the tender offer, stock is eligible to its vested amount and options to their vested,
in-the-money amount. Options tender through a cashless exercise, so the exercise cost is
deducted from proceeds and an `exercise` event precedes the sale. Each holder's request is
capped at its eligible shares and the per-holder cap. When requests exceed capacity, each
holder takes floor(capacity × its request ÷ all requests), the Rule 13e-4(f)(3) method,
and the shares lost to rounding are reported as `unallocatedShares`. Buyers fill in listed
order (`priority`) or by capacity with largest remainders (`pro_rata`). Company purchases
become `repurchase` events and are tested against a stated surplus under 8 Del. C. § 160;
third-party purchases become `transfer` events.

Tax notes flag the premium over a supplied FMV for each service-provider seller, separately
for company and third-party purchases, and the NSO spread or ISO disqualifying disposition
on options exercised into the tender. The spread is measured at the supplied FMV, or at the
offer price when no FMV is given. The offer-period check counts business days with and
without the commencement date; supplied federal holidays are excluded, and without them the
check returns `needs_review`. A `minimumBusinessDays` below twenty returns `needs_review`,
since a shorter period depends on exemptive relief.

**Worked example.** The Cooley GO co-sale example, pinned in
`lib/openstartup/__tests__/secondaryLiquidity.test.ts`. Two founders hold 40% each and an
investor 20%; one founder finds a buyer for 10,000 shares. With everyone party to the
co-sale right, the other founder sells 10,000 × 40 ÷ (40 + 20 + 40) = 4,000, the investor
2,000 and the selling founder 4,000. With the right in favor of the investor only, the
investor sells floor(10,000 × 20 ÷ 60) = 3,333 and the founder 6,667. The tender tests use
a fictional offer: requests of 85,000 shares after a 50% per-holder cap against 68,000 of
capacity prorate at 0.8.

**Honesty boundaries.** The bylaws, the ROFR and co-sale agreement, the offer documents and
the stock plan control; the module reads their terms from inputs and does not read the
documents. Whether a purchase program is a tender offer, whether a premium is compensation,
and the company's surplus are legal and accounting determinations. Odd-lot priority,
conditional tenders and repurchased options returning to the pool are not modeled. Every
result carries `needsReview`, and the ledger events are proposals for review.

**Sources.** NVCA Model Right of First Refusal and Co-Sale Agreement, April 2026
(https://nvca.org/wp-content/uploads/2026/04/NVCA-Model-ROFRA.docx) · Cooley GO, Founder
Basics: Founder's Stock, Vesting and Founder Departures
(https://www.cooleygo.com/founder-basics-founders-stock/) · 17 CFR § 240.13e-4, § 240.14e-1
and § 240.14d-1(g)(3) (https://www.law.cornell.edu/cfr/text/17/240.13e-4) · 8 Del. C. §§ 154
and 160 (https://delcode.delaware.gov/title8/c001/sc05/index.html) · 26 U.S.C. § 61(a)(1)
(https://www.law.cornell.edu/uscode/text/26/61) · The Tax Adviser, "Premium or paycheck?
Tax treatment of secondary sales above FMV", October 31, 2025
(https://www.thetaxadviser.com/issues/2025/oct/premium-or-paycheck-tax-treatment-of-secondary-sales-above-fmv/).
Rule cards: `us-fed.tender-offer-minimum-period`, `us-fed.issuer-tender-offer-proration`,
`us-de.stock-repurchase-capital-impairment`.

### 409A grant sanity

`lib/openstartup/grant409aSanity.ts` — runs grant-timing and strike-floor checks against
dated 409A law rules, taking the 409A fair market value as an input it cannot produce.

| Function | Inputs | Returns |
| --- | --- | --- |
| `strikeFloorCheck` | strike and FMV per share | pass or fail against the stock-right exception |
| `fmvAgeCheck` | FMV date, grant date, event flags | pass/flag/fail plus the stale-after date |
| `appraisalPresumptionCheck` | appraisal date, grant date | 12-month window pass or fail |
| `preferredCommonRatioIllustration` | preferred price, common FMV | labeled ratio, no valuation |
| `grantSanityReport` | one grant's inputs | all findings plus the worst level |
| `PRESUMPTION_METHODS` / `checkMethodEligibility` | explicit presumption-route inputs | per-method findings; judgments flag |
| `refreshTriggerChecklist` | FMV date, grant date, events | refresh recommendation |
| `penaltyIllustration409a` | hypothetical includible amount, underpayment rows | the 20% line plus a simple-interest line |
| `fmvHistoryReport` | recorded valuations, grants, material events, status date | per-grant findings against the valuation in effect, current refresh status, and a flat warning list |

**Worked example.** The penalty illustration from
`lib/openstartup/__tests__/grant409aSanity.test.ts`, replaying the percentages of IRC
§ 409A(a)(1)(B) via rule `us-fed.409a-penalty-additions` (the statute's own figures,
hand-derived in the test; no published appraisal example exists for a module that
declines to value companies). A hypothetical $100,000 required inclusion: the
additional-tax line is 20% × $100,000 = $20,000. A stated hypothetical underpayment of
$50,000 at a 7% underpayment rate outstanding 2 years: the premium-interest line is
$50,000 × (7 + 1)% × 2 = $8,000, labeled a simple-interest illustration because the
Code's actual interest computation runs year by year. Both outputs carry
`producesValuation: false` and `needsReview: true`.

**Serves:** [Close a priced equity round](https://ultrametric.ai/processes/close-a-priced-equity-round) (n9 `refreshTriggerChecklist`) · [Get a 409A valuation](https://ultrametric.ai/processes/get-a-409a-valuation) · [Issue employee equity awards](https://ultrametric.ai/processes/issue-employee-equity-awards) (n1 `fmvAgeCheck`, n4 `strikeFloorCheck`)

**Honesty boundaries.** OPM, backsolve, and every other appraisal method are out of
scope; the module cannot produce an FMV. Qualification under a presumption (appraiser,
written-report substance, materiality) is counsel's question, so judgment inputs flag
rather than pass.

**Sources.** Treas. Reg. § 1.409A-1(b)(5) via law rules
`us-fed.409a-stock-right-exception`, `us-fed.reasonable-method`, `us-fed.staleness`,
`us-fed.independent-appraisal-presumption`, `us-fed.illiquid-startup-presumption`,
`us-fed.binding-formula-presumption` · IRC § 409A(a)(1)(B) via
`us-fed.409a-penalty-additions` · YC Post-Money Safe User Guide §B.6 (term-sheet
convention) — PDF linked from https://www.ycombinator.com/documents.

### 409A prototype allocation

`lib/openstartup/valuation409a.ts` — computes the allocation arithmetic of a 409A-style
report (OPM backsolve or forward, PWERM, hybrid, DLOM) from inputs the user supplies, as a
prototype estimate. Every result carries `prototype`, `notAValuation`, `notAStrikePrice` and
`needsReview`, and no output is named or shaped as a fair market value or an exercise price.
The Treas. Reg. § 1.409A-1(b)(5)(iv)(B)(2) presumption of reasonableness attaches to an
independent appraisal, a binding formula, or a qualified person's written report on
illiquid start-up stock; a calculation run from user inputs is none of these.

| Function | Inputs | Returns |
| --- | --- | --- |
| `estimate409aPrototype` | capital structure, method (`opm-forward`, `opm-backsolve`, `pwerm`, `hybrid`), DLOM choice, common class | per-class allocated value, the common class before and after DLOM, breakpoints, the prototype flags |
| `opmAllocate` | breakpoint schedule, total equity value, volatility, term, risk-free rate | Black-Scholes call at each breakpoint, tranche values, per-class value and per-share value |
| `opmBacksolveEquityValue` | breakpoint schedule, calibration class and price, option inputs | the total equity value at which the calibration class is allocated that price |
| `pwermAllocate` | structure, scenarios (kind, probability, exit value, years, discount rate) | probability-weighted present value by class, with each scenario's waterfall |
| `dlomFinnerty` / `dlomChaffe` / `resolveDlom` | volatility, term (and risk-free rate for Chaffe), or a stated figure with its source | the DLOM as a fraction in [0, 1) |
| `blackScholesCall` / `blackScholesPut` / `normCdf` | spot, strike, option inputs | European option values |

**Worked example.** Frank Kiepura's forward OPM in The CPA Journal (September 2020),
replayed in `lib/openstartup/__tests__/valuation409a.test.ts`. The structure (Exhibit 1):
Series B 5,000,000 shares with a $7.5M preference that then participates; a $6M accrued
Series A dividend paid ahead of the Series A preference and kept on conversion; Series A
15,000,000 shares with a $19.5M preference; 2,000,000 common; options 1,000,000 at $0.75;
warrants 10,000,000 at $2.00 and 3,000,000 at $3.00. The waterfall module's breakpoints are
$7.5M, $13.5M, $33M, $38.25M, $42.65M, $58.75M and $91.75M. At $40,000,000 total equity, 3.0
years, 80% volatility and a 2.0% risk-free rate, the Black-Scholes calls at those strikes are
$33,935,184, $30,393,433, $22,895,835, $21,481,600, $20,422,584, $17,279,014 and $13,029,043,
so the first tranche is worth $40,000,000 − $33,935,184 = $6,064,816. Allocating every
tranche by the participation fractions gives Exhibit 6 to the dollar: Series B $10,873,779
($2.17), Series A $16,908,325 ($1.13), common $1,923,585 ($0.96), options $759,759, Warrants
I $4,907,048, Warrants II $1,085,754 and the dividend $3,541,751. Run as a backsolve
calibrated to the Series B figure, the module recovers the $40,000,000 equity value. The
DLOM functions reproduce every cell of Elmore's Finnerty table (Exhibit 9; 75% volatility
and one year give 16.3%) and the Chaffe table at r = 2% for terms up to one year
(Exhibit 5; one year at 75% gives 28.0%).

**Serves:** [Get a 409A valuation](https://ultrametric.ai/processes/get-a-409a-valuation) (n6 `estimate409aPrototype`)

**Honesty boundaries.** A prototype estimate: volatility, term, risk-free rate, scenarios,
probabilities, discount rates and the DLOM method are the user's inputs, while an appraiser
selects and supports them in a report. Nothing is fetched from market data. The AICPA
Accounting and Valuation Guide (2013) describes the OPM, backsolve, PWERM, hybrid and DLOM
methods, but it is login-gated, so none of its worked examples is replayed. No fully
specified published backsolve was reachable either; the backsolve test inverts the CPA
Journal forward example. The PWERM test replays an example its publisher labels as invented
numbers. Elmore's Chaffe table sits 0.1 to 0.2 points below a Black-Scholes put for terms
of two years or more at 25% to 50% volatility; those cells are not asserted. The OPM refuses
exit deductions and nonzero dividend yields because it allocates total equity value
without interim dividend payments. PWERM requires an explicit `exitDate` per scenario
when claims accrue by date. IPO scenarios require an already-converted structure;
scenario-specific conversion terms are unsupported. Backsolve rejects calibration
classes with separately allocated dividend entitlements. `grant409aSanity` remains the
module for grant-timing and strike-floor checks against a real 409A FMV.

**Sources.** Treas. Reg. § 1.409A-1(b)(5)(iv)(B)(1)–(2) via law rules
`us-fed.reasonable-method`, `us-fed.independent-appraisal-presumption`,
`us-fed.binding-formula-presumption`, `us-fed.illiquid-startup-presumption`,
`us-fed.staleness` (text read through the eCFR versioner API,
https://www.ecfr.gov/api/versioner/v1/full/2026-11-20/title-26.xml?section=1.409A-1) · AICPA
Accounting and Valuation Guide, "Valuation of Privately-Held-Company Equity Securities
Issued as Compensation" (2013; method descriptions, login-gated) · Black and Scholes, "The
Pricing of Options and Corporate Liabilities", Journal of Political Economy 81(3) (1973) ·
Hull, Options, Futures, and Other Derivatives, 8th ed., pp. 315–316, as printed at
https://tomasplihal.github.io/financial_derivatives/week_09.html · Frank Kiepura, "Valuing
Securities Using the Option Pricing Method", The CPA Journal (September 2020), Exhibits 1–6
— https://www.cpajournal.com/2020/09/09/valuing-securities-using-the-option-pricing-method/
· Finnerty, "An Average-Strike Put Option Model of the Marketability Discount", Journal of
Derivatives 19(4) (2012), and Chaffe, "Option Pricing as a Proxy for Discount for Lack of
Marketability in Private Company Valuations", Business Valuation Review 12(4) (1993), both
via John E. Elmore, Willamette Management Associates Insights (Winter 2017), Exhibits 5 and 9
— https://vanguardecon.com/resources/DLOM_Using_Put_Options_2017.pdf · Axevil, "OPM backsolve
vs PWERM" — https://axevil.com/learn/opm-backsolve-vs-pwerm · KNAV, "PWERM and hybrid methods
for Allocation of Value" —
https://uk.knavcpa.com/wp-content/uploads/2023/03/PWERM-AND-HYBRID-METHODS.pdf · West,
"Better approximations to cumulative normal functions", Wilmott Magazine (2005).

### Phantom units and profits interests

`lib/openstartup/syntheticEquity.ts` — computes the grant-date threshold of an LLC profits
interest and checks a grant against Rev. Proc. 93-27 and 2001-43; checks a phantom-unit plan
against the § 409A exclusions and payment rules; and lists phantom units beside the equity
fully diluted count. The exit payouts are in the [waterfall](#liquidity-event-waterfall)
(`phantomUnits` and `profitsInterests` on the analysis inputs), so the waterfall, its
breakpoints and the [409A prototype](#409a-prototype-allocation) OPM price the same terms.

| Function | Inputs | Returns |
| --- | --- | --- |
| `profitsInterestThreshold` | structure before the grant, grant-date equity value | the value per common unit in a liquidation at that value: the lowest threshold with zero liquidation value |
| `profitsInterestSafeHarbor` | structure with the grant, grant-date equity value, vesting at grant, stated facts | the grant's liquidation value at grant, findings against Rev. Proc. 93-27 §§ 2.01–4.02 and 2001-43 §§ 3–4, the § 83(b) position |
| `phantomPlan409a` | settlement, base price, grant-date FMV, exercise and vesting terms, payment events | stock-right exclusion, short-term deferral or deferred compensation, with findings per rule |
| `unitAwardsDilution` | equity fully diluted shares, phantom grants, profits interests | fully diluted shares without phantom units, phantom units and their economic percent beside it, profits interests with thresholds |

Plan terms are inputs. A phantom grant pays each vested unit max(0, reference value − base
price), with the base at 0 for full-value phantom stock. `payout: 'alongside'` takes the
per-common-share value behind every preference. It is an option struck at the base price,
so the payout solves P = n × ((E − P) ÷ S − K), the circular "exit proceeds per common
share" a VSOP pays once the plan is itself paid. `payout: 'before'` pays a transaction bonus
of n × max(0, net ÷ referenceShares − K) from net proceeds ahead of the security stack. A
profits interest shares above `thresholdPerUnit`. With `catchUpPct` c it then takes c% of
each dollar until its value per unit equals a common unit's. Unvested units follow
`unvestedAtExit`, as options do.

**Worked example.** Foreman and Kabel, The Tax Adviser (January 2025), replayed in
`lib/openstartup/__tests__/syntheticEquity.test.ts`. Partnership P is valued at $1,000 (the
hurdle). X and Y hold Class A units and Z a Class B profits interest taking 20% above the
hurdle: 500, 500 and 250 units with a $1.00 threshold. At a $1,200 sale X and Y receive $580
each and Z $40; at $900, $450 each and nothing to Z. With a full catch-up, a $1,750 sale pays Z
the next $250 and then $500 pro rata: $700, $700 and $350. With a 30% catch-up, a $4,000 sale
pays Z 30% of the next $2,000 ($600) and X and Y $700 each, then $1,000 pro rata: $1,600,
$1,600 and $800. The article's second example, a 10% interest above $100 granted when the
value was $500, has a $40 liquidation value at grant, so the safe-harbor check fails it.
Equidam's phantom-share example (10,000,000 shares, 50,000 units, EUR 1.00 base, EUR 50M exit)
pays 200,000 to appreciation units and 250,000 to full-value units, and at EUR 8M pays 0 and
40,000. Holding the CPA Journal options as profits interests struck at $0.75 leaves Exhibit 6
unchanged at $759,759.

**Serves:** [Get a 409A valuation](https://ultrametric.ai/processes/get-a-409a-valuation) · [Issue employee equity awards](https://ultrametric.ai/processes/issue-employee-equity-awards)

**Honesty boundaries.** The checklists apply stated facts to the cited text. Grant-date fair
market value, plan definitions, the exit definition's match to a § 1.409A-3(i)(5) change in
control event, and whether an exit condition is a substantial risk of forfeiture are inputs or
flags for counsel. No published German VSOP example runs a payout through preferences with
numbers; Orrick's VSOP guide gives the formula and ordering in prose, which the 'alongside'
mode follows. Tax treatment outside US-FED returns `unsupported`. The OPM refuses 'before'
payouts as it refuses other exit deductions. Profits interests with safes outstanding,
overlapping catch-ups, and partial catch-ups in the direct equilibrium solver are
unsupported.

**Sources.** Rev. Proc. 93-27, 1993-2 C.B. 343, §§ 2.01, 2.02, 4.01, 4.02 (Tax Notes printout,
https://wcginc.com/wp-content/documents/taxcourt/Rev.Proc.93-27.pdf; irs.gov does not host it)
via rules `us-fed.profits-interest-safe-harbor` and
`us-fed.profits-interest-safe-harbor-exceptions` · Rev. Proc. 2001-43, 2001-34 I.R.B. 191,
§§ 3–4 (https://www.irs.gov/pub/irs-irbs/irb01-34.pdf) via `us-fed.profits-interest-unvested-grant`
· Treas. Reg. § 1.409A-1(b)(4)(i)(A), (b)(5)(i)(B), (d)(1) and § 1.409A-3(a), (i)(5)(i),
(i)(5)(iv)(A) (https://www.ecfr.gov/current/title-26/section-1.409A-1, section-1.409A-3) via
`us-fed.409a-short-term-deferral`, `us-fed.409a-sar-exclusion`,
`us-fed.409a-permissible-payment-events`, `us-fed.409a-change-in-control-event`,
`us-fed.409a-transaction-based-compensation` · Foreman and Kabel, "Profits interests: The
most tax-efficient equity grant to employees", The Tax Adviser (January 2025) —
https://www.thetaxadviser.com/issues/2025/jan/profits-interests-the-most-tax-efficient-equity-grant-to-employees/
· Faloppa, "Phantom Shares vs Stock Options for European Startups", Equidam —
https://www.equidam.com/phantom-shares-vs-stock-options/ · Orrick, "OLNS#8 ESOPs, VSOPs &
Co." (2025/26 edition), pp. 53–54 —
https://media.orrick.com/Media%20Library/public/files/insights/2021/olns-8-esops-vsops-co.pdf

### Offer / equity-comp scenarios

`lib/openstartup/equityComp.ts` — computes what an offer's option grant is worth under
explicit exit and dilution scenarios, pre-tax.

| Function | Inputs | Returns |
| --- | --- | --- |
| `grantOwnershipPct` | option shares, fully diluted shares | the grant as a percentage of fully diluted |
| `commonSharePriceAtExit` | exit valuation, fully diluted at exit | a common-share price proxy |
| `optionSpread` | shares, strike, share price | intrinsic value, floored at zero |
| `grantExitOutcome` / `offerScenarioTable` | grant, exit scenarios | share price, ownership, gross, exercise cost, net pre-tax per scenario |
| `vestedExitOutcome` | grant, scenario, months elapsed | the vested slice of the outcome |

**Worked example.** The hand-derived offer in
`lib/openstartup/__tests__/equityComp.test.ts`: 50,000 options at a $0.40 strike on a
10,000,000-share fully diluted table, 0.50% of the company. At a $100,000,000 exit with
20% further dilution, fully diluted at exit is 10,000,000 / 0.8 = 12,500,000 shares, the
price proxy is 100,000,000 / 12,500,000 = $8.00, and ownership falls to 0.40%. Gross
value is 50,000 × $8.00 = $400,000, exercise cost 50,000 × $0.40 = $20,000, net $380,000
pre-tax. At month 24 of the standard 48/12 schedule, 25,000 vested options are worth
25,000 × ($8.00 − $0.40) = $190,000. A $3,000,000 exit prices the share at $0.30, under
the strike, so the net is $0.

**Serves:** [Issue employee equity awards](https://ultrametric.ai/processes/issue-employee-equity-awards) · [Hire first employee](https://ultrametric.ai/processes/hire-first-employee) (n1 `grantOwnershipPct`) · [Hire an executive](https://ultrametric.ai/processes/hire-an-executive) (n5 `offerScenarioTable`)

**Honesty boundaries.** The share price at exit is a common-stock proxy that ignores
liquidation preferences, participation, and carve-outs, so below the preference stack it
overstates value; every outcome carries `needsReview`. Everything is pre-tax, and the
409A FMV and strike are inputs the module never invents.

**Sources.** The Holloway Guide to Equity Compensation
(https://www.holloway.com/g/equity-compensation) · Index Ventures, Rewarding Talent
(https://www.indexventures.com/rewarding-talent/) · law rule
`us-fed.409a-stock-right-exception` (Treas. Reg. § 1.409A-1(b)(5)).

### ISO / NSO exercise tax

`lib/openstartup/optionTax.ts` — computes the federal tax mechanics of option exercises
and dispositions from explicit inputs: NSO ordinary income and withholding, the ISO AMT
inclusion, the $100,000 limit, holding periods, and an AMT exposure illustration.

| Function | Inputs | Returns |
| --- | --- | --- |
| `nsoExerciseIncome` | shares, strike, FMV at exercise | ordinary income, exercise cost, basis |
| `supplementalWithholdingIllustration` | payment, year-to-date supplemental wages | withholding at the published 22%/37% rates |
| `isoExerciseOutcome` | shares, strike, FMV, vested-at-exercise flag | zero regular income, the AMT adjustment, dual basis |
| `iso100kAttribution` | grants with per-year first-exercisable counts | ISO/NSO split per grant per year |
| `isoDisposition` | grant, exercise, and sale dates, strike, FMV, amount realized | qualifying or disqualifying result with ordinary and capital pieces |
| `amtExposureIllustration` | hypothetical AMTI, ISO spread, filing status | tentative minimum tax, labeled an illustration |

**Worked example.** Treas. Reg. § 1.422-4(d) Example 3, replayed in
`lib/openstartup/__tests__/optionTax.test.ts`: three 2004 grants at a $10 grant-date FMV,
all first exercisable in 2004 after an acceleration. Option 1 (April 1, 6,000 shares,
$60,000) fits inside the $100,000 budget, leaving $40,000. Option 2 (May 1, 5,000 shares,
$50,000) bifurcates: 4,000 ISO shares ($40,000) and 1,000 nonstatutory shares ($10,000).
Option 3 (June 1, 4,000 shares, $40,000) is entirely nonstatutory, and the year's
remaining budget is $0. The AMT phaseout arithmetic is checked against both revenue
procedures: each published complete-phaseout amount equals threshold + exemption ÷ rate
(2025, Rev. Proc. 2024-40 § 2.11 at 25 cents — single: 626,350 + 88,100 ÷ 0.25 = 978,750;
2026, Rev. Proc. 2025-32 § 2.10 at 50 cents — single: 500,000 + 90,100 ÷ 0.50 = 680,200).

**Serves:** [Issue employee equity awards](https://ultrametric.ai/processes/issue-employee-equity-awards) (n4 `iso100kAttribution`) · [Offboard employee](https://ultrametric.ai/processes/offboard-employee)

**Honesty boundaries.** The AMT exposure is a labeled illustration,
`producesFilingComputation: false`; Form 6251 capital-gain rates, credits, and state tax
are outside it. Year-indexed amounts are asOf-dated parameter objects: the defaults are
the 2026 figures (P.L. 119-21 reset the phaseout thresholds and doubled the rate), with
the 2025 object retained for 2025 exercises. FMVs and per-year exercisability are inputs,
and exact anniversary day-counting is flagged for counsel.

**Sources.** Treas. Reg. § 1.422-4 (https://www.law.cornell.edu/cfr/text/26/1.422-4) ·
Rev. Proc. 2024-40 § 2.11 (https://www.irs.gov/pub/irs-drop/rp-24-40.pdf) · Rev. Proc.
2025-32 § 2.10 (https://www.irs.gov/pub/irs-drop/rp-25-32.pdf) · IRS Publication 15
(2026) (https://www.irs.gov/publications/p15) · IRS Publication 525 · law rules
`us-fed.nso-spread-ordinary-income`, `us-fed.supplemental-wage-withholding-2026`,
`us-fed.iso-exercise-no-regular-income`, `us-fed.iso-holding-periods-disqualifying`,
`us-fed.iso-100k-limit`, `us-fed.iso-amt-adjustment`, `us-fed.amt-exemption-2025`,
`us-fed.amt-exemption-2026`.

### Form 3921 data

`lib/openstartup/form3921.ts` prepares Form 3921 data from recorded incentive stock
option exercises. It produces rows and a CSV; it does not file a return. Exercises
that are not ISO exercises are rejected.

| Function | Inputs | Returns |
| --- | --- | --- |
| `form3921Returns` | exercises (`exerciseId`, `employeeRef`, `optionType`, `grantDate`, `exerciseDate`, `exercisePricePerShare`, `fmvPerShareOnExerciseDate`, `sharesTransferred`, optional `transferorIsIssuer`); optional `taxYear`, and `otherInformationReturnCount` for that year | rows grouped by calendar year of exercise, each year's due dates and e-file requirement, and one CSV |
| `form3921Row` | one exercise | Box 1 grant date, Box 2 exercise date, Box 3 exercise price per share, Box 4 FMV per share on the exercise date, Box 5 shares transferred, and `box6Required` |
| `form3921DueDates` | calendar year of exercise | furnish-to-employee, paper-filing and e-filing dates |
| `form3921Csv` | rows | CSV with a header row of the box columns |

Box 6 (the name, address and TIN of the corporation whose stock is transferred) applies
only when that corporation is not the transferor; the row carries a flag and the preparer
adds the identity fields. The regular due dates are January 31 (employee copy), February 28
(paper) and March 31 (electronic) of the year after the exercise, moved to Monday when
they fall on a Saturday or Sunday. A filer with 10 or more information returns of any type
in the year must e-file; with fewer than 10 Forms 3921 and no count of other returns,
`eFileRequired` is `needs_review`.

**Worked example.** `lib/openstartup/__tests__/form3921.test.ts` replays the dates the
2025 General Instructions publish for Forms 3921: furnish by February 2, 2026 and file on
paper by March 2, 2026 (January 31 and February 28, 2026 are Saturdays), e-file by
March 31, 2026.

**Honesty boundaries.** Legal holidays are not modeled; a legal holiday in the District
of Columbia or the state where a paper return is filed also moves a date, so every result
is `needsReview`. Names, addresses and TINs are outside the module.

**Sources.** Instructions for Forms 3921 and 3922 (Rev. April 2025) —
https://www.irs.gov/instructions/i3921 · General Instructions for Certain Information
Returns (2025) — https://www.irs.gov/instructions/i1099gi · law rules
`us-fed.form-3921-boxes`, `us-fed.form-3921-due-dates`.

### Employer payroll tax

`lib/openstartup/payrollTax.ts` — computes the employer-side federal payroll tax load on
one employee's annual wages.

| Function | Inputs | Returns |
| --- | --- | --- |
| `employerFicaAnnual` | annual wages, optional 2026 parameter object | employer social security and Medicare shares, their total, and the employee-only Additional Medicare withholding |
| `futaAnnual` | annual wages, optional state credit rate | FUTA wages, gross 6.0% tax, credit applied, net FUTA |
| `employerPayrollCostAnnual` | annual wages, optional credit and parameter overrides | wages plus employer FICA plus net FUTA, with the federal-only load factor |

**Worked example.** A $120,000 salary, replaying the Publication 15 (2026) and Form 940
(2025) figures pinned in `lib/openstartup/__tests__/payrollTax.test.ts`. Employer social
security: 6.2% × $120,000 = $7,440. Employer Medicare: 1.45% × $120,000 = $1,740.
Employer FICA total: $9,180. FUTA: wages capped at the $7,000 base, gross 6.0% = $420,
full 5.4% credit = $378, net $42. Federal employer total: $120,000 + $9,180 + $42 =
$129,222, a load factor of 0.0769. The same tests pin the published maxima: 6.2% × the
$184,500 wage base = $11,439 employer social security, and $42 full-credit FUTA per
employee.

**Serves:** [Set up payroll](https://ultrametric.ai/processes/set-up-payroll) · [Hire first employee](https://ultrametric.ai/processes/hire-first-employee) (n1 `employerPayrollCostAnnual`) · [Run payroll](https://ultrametric.ai/processes/run-payroll) (n3 `employerFicaAnnual`)

**Honesty boundaries.** Federal only: state unemployment insurance, state disability and
paid-leave programs, local payroll taxes, and workers' compensation are out of scope and
can be material. The full 5.4% credit assumes timely state payments in a
non-credit-reduction state, a yearly Schedule A determination. Deposit schedules and Form
941/940 filings are separate obligations.

**Sources.** IRS Publication 15 (2026) — https://www.irs.gov/publications/p15 ·
Instructions for Form 940 (2025) — https://www.irs.gov/instructions/i940 · SSA
contribution and benefit base — https://www.ssa.gov/oact/cola/cbb.html · law rules
`us-fed.fica-rates-2026`, `us-fed.futa-2025`.

### Delaware franchise tax

`lib/openstartup/deFranchiseTax.ts` — computes the Delaware corporation franchise tax
under both published methods and reports which one is cheaper.

| Function | Inputs | Returns |
| --- | --- | --- |
| `authorizedSharesMethodTax` | total authorized shares | the tiered tax ($175 minimum, $200,000 maximum) with the quarterly-installment flag |
| `assumedParValueCapitalTax` | gross assets, issued shares, authorized classes with par values | assumed par, assumed par value capital, and the $400-per-million tax |
| `largeCorporateFilerTax` | none | the fixed $250,000 amount, qualification unverified |
| `compareFranchiseTaxMethods` | the assumed-par inputs | both taxes, the cheaper method, and the saving |

**Worked example.** The Division of Corporations' published example, replayed in
`lib/openstartup/__tests__/deFranchiseTax.test.ts`: gross assets $1,000,000, 485,000
issued shares, authorized 1,000,000 shares of $1.00 par and 250,000 shares of $5.00 par.
Step 1: $1,000,000 / 485,000 = 2.06185567…, carried to 6 decimal places, $2.061856.
Step 2: the $1.00 par is below the assumed par, so 1,000,000 × 2.061856 = $2,061,856.
Step 3: the $5.00 par is above it, so 250,000 × $5.00 = $1,250,000. Step 4: assumed par
value capital $3,311,856. Step 5: over $1,000,000 rounds up to 4 million, 4 × $400 =
$1,600. The default authorized-shares bill on the same 1,250,000 shares is
$250 + $85 × 124 = $10,790, so the comparison reports a $9,190 saving.

**Serves:** [File DE franchise tax](https://ultrametric.ai/processes/file-de-franchise-tax) (n1 `compareFranchiseTaxMethods`) · [Cure a Delaware franchise tax delinquency](https://ultrametric.ai/processes/cure-a-delaware-franchise-tax-delinquency) (n2 `assumedParValueCapitalTax`)

**Honesty boundaries.** No-par stock is refused for the assumed-par method; Large
Corporate Filer qualification is surfaced as an amount only. The annual report fee,
penalties, interest, and installment scheduling are separate, and every result carries an
asOf date with needsReview set.

**Sources.** Delaware Division of Corporations, "How to Calculate Franchise Taxes" —
https://corp.delaware.gov/frtaxcalc/ · Annual report and tax instructions —
https://corp.delaware.gov/paytaxes/ · 8 Del. C. § 503 · law rules
`us-de.franchise-tax-authorized-shares-method`, `us-de.franchise-tax-assumed-par-method`,
`us-de.franchise-tax-annual-report`.

### R&D tax mechanics

`lib/openstartup/rdCredit.ts` — computes § 174/§ 174A amortization schedules and the
§ 41(h) payroll-offset election mechanics from explicit inputs.

| Function | Inputs | Returns |
| --- | --- | --- |
| `midpointAmortizationSchedule` | amount, period in years | a year-by-year schedule with half-year first and last entries |
| `domesticSre5YearSchedule` / `foreignSre15YearSchedule` | amount | the 5-year (domestic, 2022-2024 years) or 15-year (foreign) midpoint schedule |
| `domesticSre2025Treatment` | amount, optional election of 60 or more months | the current deduction, or the monthly election amount |
| `qsbPayrollOffsetEligibility` | gross receipts, receipts history, prior election years | cited conditions with an overall not-met or needs_review |
| `payrollOffsetElectionCap` | whether the tax year begins after 2022 | $250,000 or $500,000 |
| `quarterlyOffsetApplication` | elected amount, election year, quarterly liabilities | per-quarter application to social security then Medicare, with carryforward |

**Worked example.** $100,000 of domestic research from a taxable year beginning in
2022-2024, replayed in `lib/openstartup/__tests__/rdCredit.test.ts` from the § 174 text
("ratably over the 5-year period beginning with the midpoint of the taxable year"). The
ratable year is $100,000 / 5 = $20,000; the midpoint gives half of that in year one.
Year 1: $10,000. Years 2-5: $20,000 each. Year 6: the remaining $10,000. The schedule
sums to $100,000 exactly, the published 10/20/20/20/20/10 pattern. The same test file
hand-derives the Form 8974 ordering: a $500,000 election splits into a $250,000
social-security-only pool and a $250,000 Medicare pool, applied quarter by quarter with
carryforward.

**Serves:** [Claim research-and-development tax incentives](https://ultrametric.ai/processes/claim-research-and-development-tax-incentives) (n1 `qsbPayrollOffsetEligibility`, n6 `payrollOffsetElectionCap`, n6 `quarterlyOffsetApplication`)

**Honesty boundaries.** Whether expenditures are qualified research (§ 41(d)) and the
credit amount itself (Form 6765) are never computed, so eligibility is at most
needs_review. Transition treatment of unamortized pre-2025 amounts, § 280C interactions,
and state R&D credits are out of scope.

**Sources.** 26 U.S.C. § 174 and § 174A —
https://www.law.cornell.edu/uscode/text/26/174A · 26 U.S.C. § 41(h) · Instructions for
Form 8974 — https://www.irs.gov/instructions/i8974 · law rules
`us-fed.research-expenditure-amortization`, `us-fed.rd-payroll-offset`.

### Runway & burn

`lib/openstartup/runway.ts` — projects cash month by month on Paul Graham's default-alive
model and measures what a hiring plan does to the outcome.

| Function | Inputs | Returns |
| --- | --- | --- |
| `simpleRunwayMonths` | cash on hand, net monthly burn | months of runway at constant burn (Infinity once profitable) |
| `defaultAliveReport` | cash, monthly revenue and expenses, revenue growth % per month, optional expense growth and horizon | status (default-alive, default-dead, indeterminate), months to profitability, months to zero cash, the cash trough, and the month-by-month trajectory |
| `growthAdjustedRunwayMonths` | the same inputs | the month cash runs out once compounding revenue is credited, or null if it never does |
| `hiringImpact` | the same inputs plus a hiring plan (monthly cost, start month, count) | base and with-hires reports, the runway delta, and whether the plan flips the company to default dead |

**Worked example.** The running fixture in `lib/openstartup/__tests__/runway.test.ts`:
$200,000 cash, $10,000 monthly revenue growing 10% per month, $30,000 flat expenses.
Revenue crosses expenses when 1.1^m ≥ 3: 1.1^11 = 2.853 gives $28,531, 1.1^12 = 3.138
gives $31,384.28, so profitability lands in month 12. Cumulative net burn through
month 11 is 11 × 30,000 − 10,000 × 20.384284 = 330,000 − 203,842.84 = $126,157.16, so the
cash trough is 200,000 − 126,157.16 = $73,842.84 and the status is default-alive. The
same company on $100,000 runs out in month 7 (cumulative burn $105,641.12): default-dead.
The model replays the projection described in "Default Alive or Default Dead?"; the essay
publishes no numeric example, so the arithmetic is hand-derived in the test comments.

**Serves:** [Track runway](https://ultrametric.ai/processes/track-runway) (n3 `simpleRunwayMonths`, n3 `defaultAliveReport`) · [Send the board financial report](https://ultrametric.ai/processes/send-the-board-financial-report) (n4 `defaultAliveReport`) · [Set the annual budget & get board approval](https://ultrametric.ai/processes/set-the-annual-budget-get-board-approval) (n2 `hiringImpact`) · [Avert a missed payroll](https://ultrametric.ai/processes/avert-a-missed-payroll) (n1 `defaultAliveReport`)

**Honesty boundaries.** Growth rates are inputs rather than predictions, and the
projection answers only the essay's question: whether profitability arrives before zero
cash. The module is educational and does not give financial advice.

**Sources.** Paul Graham, "Default Alive or Default Dead?" (October 2015) —
https://paulgraham.com/aord.html (verified 2026-10-14).

### Unit economics

`lib/openstartup/unitEconomics.ts` — computes the SaaS efficiency ratios (LTV/CAC, MRR
movement, burn multiple, Rule of 40, magic number) from the caller's own numbers.

| Function | Inputs | Returns |
| --- | --- | --- |
| `customerLifetimePeriods` | churn rate % | average customer lifetime, in the churn rate's own period |
| `ltvSimple` / `ltv` | ARPA, churn %, gross margin % (for `ltv`) | lifetime revenue, or lifetime gross-margin dollars |
| `cac` | sales & marketing spend, new customers | cost to acquire a customer |
| `ltvToCacRatio` / `cacPaybackMonths` | LTV, CAC, monthly ARPA, gross margin % | the ratio; months to recover CAC |
| `netNewMrr` / `netMrrChurnRatePct` / `annualizedNetChurnPct` | MRR movements, beginning MRR, monthly net churn % | net new MRR, net churn %, the compounded annual rate |
| `burnMultiple` | net burn and net new ARR over the same period | the multiple, or a stated not-computable report when net new ARR is zero or negative |
| `ruleOf40` | growth %, profit margin % | the sum and whether it reaches 40 |
| `magicNumber` | two quarters' subscription revenue, the prior quarter's S&M spend | the annualized ratio |
| `compareToBenchmark` | a computed value plus a sourced benchmark band | a meets/misses comparison, always `needsReview` |

**Worked example.** The LTV-to-payback chain in
`lib/openstartup/__tests__/unitEconomics.test.ts`, instantiating David Skok's SaaS
Metrics 2.0 formulas: at 2% monthly churn the lifetime is 100 ÷ 2 = 50 months; $500 ARPA
at 80% gross margin gives LTV = 500 × 0.80 × 50 = $20,000; $120,000 of sales and
marketing spend for 30 new customers gives CAC = $4,000; the ratio is 20,000 ÷ 4,000 =
5.0; payback is 4,000 ÷ (500 × 0.80) = 10 months. The tests also replay the sources' own
figures: Skok's 3% monthly → 33-month lifetime and "about 22%" annualization of 2%
monthly churn (exactly 21.53%), Sacks' $2M/$1M = 2x and $5M/$1M = 5x, Feld's 20+20 /
40+0 / 50−10, O'Driscoll's prior-quarter denominator.

**Serves:** [Track runway](https://ultrametric.ai/processes/track-runway) · [Send the board financial report](https://ultrametric.ai/processes/send-the-board-financial-report) (n4 `burnMultiple`) · [Prepare a board meeting](https://ultrametric.ai/processes/prepare-a-board-meeting) (n4 `burnMultiple`, n4 `ruleOf40`) · [Save a churning customer](https://ultrametric.ai/processes/save-a-churning-customer) (n3 `ltv`) · [Roll out a pricing change](https://ultrametric.ai/processes/roll-out-a-pricing-change) (n7 `netMrrChurnRatePct`)

**Honesty boundaries.** Benchmark bands are caller-supplied inputs with a required
source; the module ships no benchmark tables and every comparison is `needsReview`. ARPA,
churn, margins, burn, and spend are explicit inputs from the company's own books.
Educational, not financial advice.

**Sources.** David Skok, "SaaS Metrics 2.0 – Detailed Definitions" —
https://www.forentrepreneurs.com/saas-metrics-2-definitions/ · David Skok, "SaaS Metrics
2.0" (the 2%-monthly ≈ 22%-annual churn line) —
https://www.forentrepreneurs.com/saas-metrics-2/ · David Sacks, "The Burn Multiple"
(2020-04-23) — https://sacks.substack.com/p/the-burn-multiple-51a7e43cb200 · Brad Feld,
"The Rule of 40% For a Healthy SaaS Company" (2015-02-03) —
https://feld.com/archives/2015/02/rule-40-healthy-saas-company/ · Rory O'Driscoll, "Magic
Number Math" (2010-04-20) — https://www.scalevp.com/blog/magic-number-math (all verified
2026-10-14).

### Deferred revenue (subscriptions)

`lib/openstartup/deferredRevenue.ts` — spreads time-based subscription invoice lines
across calendar months by whole days and prorates mid-period plan changes.

| Function | Inputs | Returns |
| --- | --- | --- |
| `serviceDays` | inclusive start and end dates | the whole-day count of the service period |
| `recognitionSchedule` | one invoice line (amount, service period, billed date) | per-month days and recognized dollars, summing to the line exactly |
| `recognitionReport` | a set of invoice lines | month-by-month billed, recognized, and deferred balance, with totals and `needsReview` |
| `prorationOnPlanChange` | billing period, change date, old and new plan amounts | the unused-time credit, remaining-time charge, net due, and both items as revenue lines ready to fold into a report |

**Worked example.** Stripe's $31 monthly subscription, replayed in
`lib/openstartup/__tests__/deferredRevenue.test.ts`: the invoice covers January 15
through February 14, 2026, which is 31 inclusive service days, 17 of them in January and
14 in February. Recognition is 31 × 17/31 = $17.00 in January and 31 × 14/31 = $14.00 in
February, so the January close shows billed $31, recognized $17, deferred $14; February
recognizes the remaining $14 and the deferred balance returns to zero. The same tests
replay Stripe's $365 annual example (deferred 334 → 306 → 275 across Q1) and the April
upgrade and downgrade prorations (−$30/+$40 and −$30/+$10, April recognizing $100 and
$70).

**Serves:** [Bookkeeping close](https://ultrametric.ai/processes/bookkeeping-close) (n5 `recognitionReport`) · [Set up subscription billing](https://ultrametric.ai/processes/set-up-subscription-billing) · [Roll out a pricing change](https://ultrametric.ai/processes/roll-out-a-pricing-change) (n4 `prorationOnPlanChange`)

**Honesty boundaries.** Performance obligations, standalone selling prices, usage
pricing, refunds, FX, and collectibility are the accountant's calls under ASC 606 /
IFRS 15 and stay out of scope; every report is `needsReview` and the bookkeeping close's
accountant-review step owns the books. Educational, not accounting advice.

**Sources.** Stripe Docs, "Revenue Recognition — Subscription examples" —
https://docs.stripe.com/revenue-recognition/examples/subscriptions · Stripe Docs,
"Revenue Recognition examples" — https://docs.stripe.com/revenue-recognition/examples
(verified 2026-10-14).

### Stock-based compensation expense

`lib/openstartup/stockComp.ts` — computes ASC 718 stock-based compensation from grant
records and their dated events (forfeitures, exercises, early exercises, expirations,
cancellations, modifications, vesting-schedule changes) and share splits recorded after grant: grant-date
fair value per unit, expense by month, quarter or fiscal year,
the option and SAR roll-forward, the nonvested-shares table, and the ASC 718-10-50-2
disclosure items. Options and stock-settled SARs are valued with the Black-Scholes call
from the 409A module; RSUs at the share price; restricted stock at the share price less the
purchase price; a stated fair value (an appraiser's or lattice figure) overrides the model.

| Function | Inputs | Returns |
| --- | --- | --- |
| `stockCompensationReport` | framework (`us-gaap` or `ifrs`), policy (attribution `graded` or `straight-line`; forfeitures `as-occur` or `estimate`), grants with tranches and valuation inputs, events, share splits after grant, report period and frequency | per-grant fair values and expected terms, period expense and cumulative, per-grant period expense, modifications with their Type (I to IV) and incremental cost, the splits restated, early exercises (liability for prices received, reclassification as shares vest, repurchases, unvested shares outside basic EPS), income tax effects by period (deferred tax benefit, asset written off, current benefit, excess benefit or deficiency, ISO disqualifying dispositions) with `needs_review` and the missing inputs when the rate, an option's ISO or NSO treatment or a deduction is not given, earnings per share by period from net income, weighted-average shares and the average share price (treasury stock method per award, two-class method for awards with nonforfeitable dividends), option and SAR roll-forwards (weighted-average exercise price, remaining term, aggregate intrinsic value), the nonvested table, unrecognized cost with its weighted-average recognition period, the disclosure items with their paragraph, `needsReview` |
| `tranchesFromSchedule` | quantity, start, months, cliff months, frequency months | vesting tranches under the ledger's cliff and cumulative-floor convention |
| `simplifiedExpectedTerm` | tranche vesting years and quantities, contractual term | the SAB Topic 14 simplified expected term |

The rules and their paragraphs: measurement at grant-date fair value (ASC 718-10-30-2,
30-3), with unvested forfeitability handled through attribution rather than valuation
(30-11); expected term as an input, the SEC staff's simplified method (SAB Topic 14.D.2
Question 6 as amended by SAB 110) or the nonpublic practical expedient (ASC
718-10-30-20A(a), for awards meeting 30-20B); the graded-vesting attribution election with
the vested-portion floor (ASC 718-10-35-8); the forfeiture election (ASC 718-10-35-3);
performance conditions accrued at the probable outcome (ASC 718-10-25-20); modification
incremental cost (ASC 718-20-35-3(a)) and the four modification types by probability of
vesting before and after (ASC 718-20-55-109 to 55-119): Types I and II keep the grant-date
cost and add any incremental value, Types III and IV measure the modified award at its
modification-date fair value, which accrues once the modified condition is probable;
vesting-schedule changes spread the remaining and incremental cost over the new service
period, keeping grant-date cost for units forfeited after their original vest date (Method 2
of the Statement 123R Resource Group, May 26, 2005); share splits after grant restate units,
exercise prices and per-unit fair values retroactively with no modification accounting when
antidilution terms keep fair value, vesting and classification unchanged (ASC 718-20-35-2A,
35-6; Example 13, ASC 718-20-55-104 to 55-106; SAB Topic 4C; ASC 260-10-55-12); cancellation without replacement (ASC 718-20-35-9);
cash-settled SARs remeasured each reporting date (ASC 718-30-35-4); exercises drawn
first-vested, first-exercised (ASC 718-20-55-34); early exercise of unvested options is not
substantive (ASC 718-10-55-31(a)), so cost follows the original vesting, the price received
is a liability until the shares vest, and the unvested shares stay out of basic EPS (ASC
260-10-45-13, as PwC's guide §7.4.3.5 applies it); income taxes with the enacted rate as an
input: a deferred tax asset of rate × cumulative cost for awards that ordinarily give a
deduction (ASC 718-740-25-2, 25-4, 30-1), written off when the deduction arises, with the
excess benefit or deficiency in income tax expense (ASC 718-740-35-2 as amended by ASU
2016-09), the whole asset charged to expense on expiry (ASC 718-20-55-23), no asset for ISOs
and a disqualifying disposition's deduction recognized when it occurs (ASC 718-740-25-3),
tested against the holding periods (26 U.S.C. §422(a)(1)). The gain-on-sale cap applies only
when `lossWouldBeRecognized` confirms a sale or exchange meeting §422(c)(2)(B); unknown
or other dispositions return `needs_review` without a computed deduction for that grant.
A partial sale across different exercise prices on one exercise date must identify the paid-price
lot with `exercisePrice`; it cannot consume shares from another price lot.

Diluted EPS uses the treasury stock method per award, from the grant date and weighted for
the days outstanding, with assumed proceeds of unpaid exercise prices plus the average
unrecognized cost of the units actually outstanding (ASC 260-10-45-22 to 45-29A, as amended
by ASU 2016-09), antidilutive awards and loss periods excluded (45-17 to 45-19, 45-25).
Basic and diluted EPS use the two-class method for unvested awards with nonforfeitable
dividends (45-60B, 45-61A, 45-67, 45-68B), with diluted EPS taking the more dilutive result
for one participating grant. Periods with multiple participating grants are omitted and return `needs_review`: separate dilution
comparisons for each participating security are not modeled (Grant Thornton §10.1.4).
Strike cash already received from early exercise is excluded from hypothetical exercise
proceeds; remaining compensation cost is included (Equity Methods, EPS Treatment).

**Worked example.** The Codification's Example 1, Case B (ASC 718-20-55-25 to 55-32),
replayed in `lib/openstartup/__tests__/stockComp.test.ts` with 20X5 mapped to 2025: Entity T
grants 900,000 options vesting 25%, 25% and 50% over three years, valued per tranche at
$13.44, $14.17 and $14.69. Ninety, 87 and 85 of its 3,000 employees leave in successive
years, so 218,250, 211,725 and 410,700 options vest and the expected cost is $11,966,606.
Graded attribution recognizes the first tranche's $2,933,280 in year one, half of the
second tranche's $3,000,143 in each of the first two years and a third of the third
tranche's $6,033,183 in each year: $6,444,412, $3,511,133 and $2,011,061. The
straight-line election spreads the same total at $3,988,868 a year, and when half the award
vests in year one the floor lifts year one to $5,866,560 (436,500 × $13.44). The same tests
replay Case A (821,406 options expected to vest at a 3% estimate, $4,022,151 a year, then
747,526 vested and $10,981,157 after the estimate moves to 6%), Example 2's performance
condition ($447,066, $813,826, $2,441,478 cumulative), Example 12's repricings ($2,593,915
at once for vested options; $3.23 incremental plus $9.79 unrecognized over the remaining
two years), Example 14's four modification types (Case A and B keep $146,900 when the original target
is met; Cases C and D recognize the $80,000 modification-date value when the modified target
is met), the Resource Group's Method 2 vesting change ($4 remaining plus $2 incremental over
three years), the tax entries of Example 1, Case A as amended by ASU 2016-09 (a $1,407,753
deferred tax asset in the first year; at exercise $3,843,405 written off, $7,849,023 current
benefit, $4,005,618 excess benefit), the $958,307 deferred tax asset on the cash-settled SAR
liability, Example 8's treasury stock method (892,500 options, $37,719,050 assumed
proceeds, 35,249 incremental shares, $3.90 basic and $3.89 diluted EPS), Example 9, Case D's
two-class method ($55,450 undistributed, $1.85 a share, $3.35 for common stock and $3.26
for the awards), the cash-settled
SAR liability of $2,738,020, and SAB 110's 6.25-year simplified term. The Codification
prints whole dollars, so dollar figures are asserted within $1.

**Serves:** [Bookkeeping close](https://ultrametric.ai/processes/bookkeeping-close) · [Administer an employee equity plan](https://ultrametric.ai/processes/administer-an-employee-equity-plan) (n5 `stockCompensationReport`) · [Prepare for and complete an external financial audit](https://ultrametric.ai/processes/prepare-for-and-complete-an-external-financial-audit) (n2 `stockCompensationReport`)

**Honesty boundaries.** Share price, volatility (or the peer-set volatilities it averages),
risk-free rate, dividend yield, expected term, forfeiture estimates, performance
probabilities and modification-date fair values are the preparer's inputs, and every report
is `needsReview`. The tax rate, each option's ISO or NSO treatment and restricted-stock
vesting deductions are inputs; the deferred tax asset is gross, and valuation allowances and
deduction limits such as 26 U.S.C. §162(m) are the preparer's (ASC 718-740-30-2).
Restricted stock and deductible early-exercised options require `deductionTiming: 'vesting'`.
Unknown timing, `upfront-election` timing (including section 83(b) elections), and positive
deductions without a modeled taxable event return `needs_review`. Deferred tax liabilities
are not modeled. The module
values with Black-Scholes only; lattice values enter as a
stated fair value. Not modeled: tax effects outside US federal rules, contingently
issuable shares from performance awards and the shares stock-settled SARs issue in diluted
EPS (listed for review), participation ratios other than 1:1,
liability awards other than cash-settled SARs, intrinsic-value measurement of liabilities,
market conditions, repurchase prices below the price paid on early-exercised shares (the
liability released is the price paid), modifications of cash-settled SARs, Method 1 of the
Resource Group vesting-change election, and the IFRS 2 treatment of modifications of awards
not expected to vest (Types III and IV, refused under `ifrs`). A split that leaves fractional
units is refused; record the rounded post-split award instead. Early exercise under `ifrs` is refused.
An option or SAR lapses the day after its expiration or exercise deadline, recorded or not;
early-exercised shares stay until they vest. Positive quantified outcomes
for a modified condition spanning multiple original condition groups are refused because
their allocation is unspecified; all-or-none outcomes remain supported. Under `ifrs` the
module requires graded attribution and estimated forfeitures. The Example 9 disclosure
illustration prints a $47 ending weighted-average exercise price that its own rows do not
produce ($46.34); the test asserts the computed figure. The FASB Codification and the IFRS 2
text are behind registration walls, so the ASC text is read in Grant Thornton's
reproduction and the IFRS 2 differences in EY's comparison.

**Sources.** Grant Thornton, "Share-based payments: Navigating the guidance in ASC 718"
(June 2019), reproducing ASC 718-10 and 718-20 with FASB permission —
https://grantthornton.com/-/media/content-page-files/audit/pdfs/2019/share-based-payments-navigating-guidance-in-ASC-718.ashx
· SEC Staff Accounting Bulletin No. 110 (amending SAB Topic 14.D.2, Question 6) —
https://www.sec.gov/interps/account/sab110.htm · EY, "US GAAP versus IFRS Accounting
Standards: The basics" (January 2026), Share-based payments —
https://www.ey.com/content/dam/ey-unified-site/ey-com/en-us/technical/accountinglink/documents/ey-ifrs29540-261us-01-21-2026.pdf
· Black and Scholes (1973) and Hull's printed example, as cited in the 409A prototype
allocation section · Equity Methods, "Stock Option Early Exercises: Accounting Considerations" (December 2021) —
https://equitymethods.com/articles/stock-option-early-exercises-accounting-considerations/
· PwC, "Financial statement presentation" guide, §7.4.3.5, employee stock options (basic EPS) —
https://viewpoint.pwc.com/dt/us/en/pwc/accounting_guides/financial_statement_/financial_statement___18_US/chapter_7_earnings_p_US/74_basic_eps_US.html
· FASB Accounting Standards Update No. 2016-09 (March 2016), amended ASC 718-20-55-12 to
55-23 and ASC 260-10-55-69 to 55-70 — https://storage.fasb.org/ASU%202016-09.pdf · 26 U.S.C.
§421 and §422 — https://www.law.cornell.edu/uscode/text/26/421,
https://www.law.cornell.edu/uscode/text/26/422
· SEC Staff Accounting Bulletin Topic 4C, change in capital structure —
https://www.sec.gov/interps/account/sabcodet4.htm · PwC, "Financial statement presentation"
guide, §7.6, change in capital structure (ASC 260-10-55-12) —
https://viewpoint.pwc.com/dt/us/en/pwc/accounting_guides/financial_statement_/financial_statement___18_US/chapter_7_earnings_p_US/76_change_in_capital_US.html

### Venture fund economics

**Serves:** [Run the fund back office](https://ultrametric.ai/processes/run-the-fund-back-office) (n1 `allocateCapitalCall`, n4 `managementFeeSchedule`)

`lib/openstartup/fundEconomics.ts` computes a fund's own money: how distributions split
between limited partners and the general partner, what the GP owes back, the management fee,
and each partner's share of a capital call. The
[liquidity-event waterfall](#liquidity-event-waterfall) covers a portfolio company's sale.

| Function | Inputs | Returns |
| --- | --- | --- |
| `fundWaterfall` | preferred return and compounding, catch-up, carry; partners and commitments; dated contributions and distributions | each distribution by tier, cumulative totals per partner, carry as a share of profit, unreturned capital and unpaid preferred return |
| `dealByDealWaterfall` | the same terms and partners; each investment's contributions and write-downs; fund expenses; each distribution's investment; escrow percentage; taxes on the carry | each distribution by tier with its capital base and escrow, the escrow balance, and the whole-fund clawback split between escrow and the GP |
| `gpClawback` | contributions, distributions, preferred return accrued, carry received and taxes on it, carry and catch-up | the carry the terms allow, excess carry, the limited partners' shortfall and the amount owed back |
| `interimClawback` | the deal-by-deal inputs plus remaining asset value on `asOf` and any liquidation liabilities | actual cash-flow totals and escrow, hypothetical liquidation split, and the § 14.7.2 interim clawback capped at actual after-tax carry |
| `managementFeeSchedule` | commitments, both rates, the later base, installments a year, offset percentage; each installment's net invested capital and fee income | gross fee, offset and net fee per installment, credit carried forward |
| `allocateCapitalCall` | the amount; each partner's commitment, prior contributions, affiliation and excuse status; the limit on additional calls | original and additional call per partner, remaining commitments, any shortfall |

A distribution is apportioned to the partners first, and the GP's own commitment receives its
share without carry. The rest passes four tiers: contributions, preferred return, catch-up,
and the carry split. The tiers are cumulative, so a call made after carry has been paid
returns the new capital and its preferred return before the GP shares again. With profit
distributions L to the limited partners and G to the GP, carry k and catch-up c, the catch-up
tier is (k(L + G) − G) ÷ (c − k).

The preferred return runs from the date of each contribution. Time is counted in whole
anniversaries of the first contribution plus the remaining days over the days in that year.
Payments are whole cents, and amounts shared between partners use the largest remainder.
The catch-up and carry split round cumulative payments. Revised calls for an excused LP's share go to
the other limited partners.

`dealByDealWaterfall` follows the ILPA deal-by-deal model agreement. Before the GP shares in an
investment's proceeds, the limited partners recover the cost of that investment, of every
investment already realized, the unrealized losses on the rest, and fund expenses, with the
preferred return on all of it since funding. The tiers are cumulative across investments, so a
loss is made up out of the next winner. Enter only proceeds from actual dispositions. If a
write-down reverses and the GP has been paid ahead, the limited partners take everything until
the ratio is restored. Escrow releases on the payout that brings their receipts to commitments
plus preferred return on all contributions. The clawback estimate uses the available escrow
balance and actual cash flows. `interimClawback` runs the § 14.7.2 interim test separately.
It distributes the remaining asset value, net of § 18.3.2.1 liabilities, through the
deal-by-deal tiers on `asOf`. The calculation carries forward actual capital and preferred
return payments in their respective tiers. Actual carry and escrow determine the repayment
cap and funding. Prior interim repayments and limited partner givebacks are outside this
calculation. Where an agreement lets every deal stand alone, run `fundWaterfall` on each deal.

The clawback is the greater of the excess carry and the limited partners' shortfall, capped
at the carry received less taxes on it. The carry allowed on a cumulative profit P with
preferred return A is the lesser of k × P and c × (P − A), or k × (P − A) without a catch-up.

**Worked example.** FundCount's fund calls $100 million and distributes $160 million five
years later, at 8% compounded annually with 20% carry. The preferred return is
100 × (1.08^5 − 1) = $46.93 million. A full catch-up pays the GP $11.73 million and the last
$1.33 million splits 80/20, so the GP has $12.0 million; at a 50% catch-up it has
$6.5 million, and with none $2.6 million. `lib/openstartup/__tests__/fundEconomics.test.ts`
replays the published table at five outcomes and four catch-up terms, LeverVenture's four deals
under both waterfalls, Covercy's and Umbrex's two-deal funds, EisnerAmper's
distribution with a GP commitment, O'Connell's two exits and $200,000 clawback, AngelList's
two distributions without a preferred return, its management fees and its capital calls, and the
ILPA sample letter's 50% fee offset.

**Honesty boundaries.** The partnership agreement and side letters control every term. Tiered
carry, recycling, recallable and tax distributions are not modeled, and write-downs follow the
GP's valuations. All limited partners share in proportion to their
commitments, so a fund with excused, defaulted or fee-exempt partners needs a waterfall per
partner. Partial first and last fee periods are not prorated. Whether a partner may be
excused, and which fee income is credited, are legal determinations. Every result carries
`needsReview`; no call, fee or distribution is authorized.

**Sources.** ILPA Model Limited Partnership Agreement (Deal-by-Deal Waterfall), July 2020
(https://ilpa.org/wp-content/uploads/2020/07/ILPA-Model-Limited-Parnership-Agreement-Deal-By-Deal.pdf) ·
LeverVenture, "European Waterfall vs American Waterfall: Worked Example"
(https://www.leverventure.com/insights/growth-equity/european-and-american-waterfalls) ·
Covercy, "What's the difference between an American and a European waterfall?"
(https://www.covercy.com/learn/american-vs-european-waterfall/) · Umbrex, "Deal-by-Deal
Distribution Waterfall"
(https://umbrex.com/resources/frameworks/private-equity-frameworks/deal-by-deal-distribution-waterfall/) ·
ILPA Model Limited Partnership Agreement (Whole of Fund), Term Sheet, July 2020
(https://ilpa.org/wp-content/uploads/2020/07/ILPA-Model-LPA-Term-Sheet-WOF-Version.pdf) ·
ILPA, Capital Calls & Distribution Notices, version 1.1
(https://ilpa.org/wp-content/uploads/2019/05/ILPA-Best-Practices-Capital-Calls-Distribution-Notices_Version-1.1.pdf) ·
EisnerAmper, "Calculating Waterfall Distributions When the General Partner Has Committed
Capital"
(https://www.eisneramper.com/insights/real-estate/waterfall-distributions-general-partners-committed-capital-0724/) ·
FundCount, "Distribution Waterfalls Explained: The Four Tiers"
(https://www.fundcount.com/private-equity-waterfall/) and "The GP Catch-Up Clause Explained"
(https://www.fundcount.com/gp-catch-up/) · Ryan O'Connell, "Private-Fund Distribution
Waterfalls" (https://ryanoconnellfinance.com/private-equity-distribution-waterfall/) ·
AngelList, "Venture Capital Fee Economics" (https://www.angellist.com/learn/management-fees)
and "How Do Capital Calls Work?" (https://www.angellist.com/learn/capital-calls).

## How the modules connect to the processes

`open-processes/business-logic-map.json` is the wiring: task-level (which modules
serve which processes — the "Open modules" line on live process pages) and
step-level (which exported FUNCTION computes which step's math — the per-step
`compute:` chips). The map is curated from both sides and totality-tested both ways in
`lib/__tests__/businessLogicMap.test.ts` + `businessLogicServes.test.ts`: files, process
ids, node ids, exported functions, anchors, and the Serves lines can never point at
nothing. Three walk-throughs show what the function-level wiring means:

**A priced round, end to end (fund_002).** Negotiating the term sheet (n1) is
`roundComposer.termSheetEconomics` — post-money, the % the new money buys, the dilution
estimate over the outstanding SAFEs — alongside `round.maintainOwnership` (the pro rata
algebra investors negotiate with) and `antiDilution.weightedAverageConversionPrice` (the
clause going onto the table). Verifying the wires and issuing the shares (n7) is
`capTable.buildCapTable` narrated by `roundComposer.replayPricedRound`: on the YC
Appendix II Example 1 inputs that stage prints PPS $1.1144, the 588,235/1,176,470 SAFE
conversions, 4,486,719 new shares, and the exact wires (the new investors' cash plus
Investor B's 448,671-share pro rata — the SAFEs wire nothing). Updating the cap table
(n9) must reproduce the replay's post-close stage — 17,946,424 fully diluted, founders at
51.54%, the pool at 10% — and the closed financing trips
`grant409aSanity.refreshTriggerChecklist`. The same replay is the pro-forma reviewed with
the lead investor in fund_006 (n4).

**Founder stock at formation (form_001).** The founder issuance step (n7) is
`capTable.buildCapTable` (rows summing to 100%) and `qsbs.qsbsEligibilityChecklist` (the
cited § 1202 conditions at original issuance), with `qsbs.qsbsHoldingClock` starting the
five-year clock at n7b. The 83(b) decision (n8a) is `election83b.compare83bScenario` —
tax-at-grant vs tax-at-vesting, the zero-spread founder case flagged — and the filing
window (n8) is `deadlines.election83bWindow`, day 30 on rule `us-fed.83b-filing-period`,
always `needsReview`.

**The finance spine (qs_050 → fin_003 → scale_005 → fin_002).** Tracking runway (qs_050
n3) is `runway.simpleRunwayMonths` and `runway.defaultAliveReport`; the board financial
report's burn step (fin_003 n4) adds `unitEconomics.burnMultiple` (net burn ÷ net new ARR,
not computable when net new ARR ≤ 0); the board-meeting KPI step (scale_005 n4) computes
`unitEconomics.burnMultiple` and `unitEconomics.ruleOf40`; and the bookkeeping close's P&L
step (fin_002 n5) gets its subscription revenue split from
`deferredRevenue.recognitionReport` — with the accountant-review step still owning the
books.

## Coverage limits

State payroll, complete option withholding, and final-paycheck calculations remain outside
the current federal examples. Extensions require dated jurisdiction law rules and cited
worked examples before implementation. Fund economics do not model tiered carry,
recycled proceeds or per-partner side letters.

The module admission requirements below apply to each extension. A workflow step without
supported arithmetic stays in the process or law-rule layer. Judgment, legal interpretation,
and authorization remain with the responsible human.

## What you can contribute here

- **A new open module** — pure TypeScript under `lib/openstartup/` plus an index-table row
  and a templated section in this README (the one-sentence what-it-computes line, the
  function table, a Worked example traced from the golden tests, Serves, Honesty
  boundaries, Sources). The bar is fixed: pure functions, a citation on every formula's
  doc comment, explicit rounding, worked examples reproduced number-for-number from the
  cited source, and property tests. See the [coverage limits](#coverage-limits) for the
  prerequisites of remaining candidates. Gate:
  `pnpm test lib/openstartup/__tests__/` (and `pnpm test`).
- **Harden an existing module** — a missed edge case from a cited worked example, a new
  property test, or a correction with the source that proves it (e.g. the YC Post-Money
  Safe User Guide for `capTable.ts`).
- **Legal thresholds** — a module that leans on one must reference a dated law
  rule in `open-law/` and return `needs_review` when locale or date is unknown; results are
  decision support, never authorization. The conservative workflow planner lives in
  `lib/founderOps.ts` and is gated by `__tests__/founder-ops.test.ts`.

This area's maturity grade and known gaps are tracked in [`coverage/index.json`](../coverage/index.json).
