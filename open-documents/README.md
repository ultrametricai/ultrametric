# Open documents

The registry catalogs openly licensed and freely published legal documents a founder can
actually use, as dated records that link to the publisher's live page rather than copying
anything here.

The records live in `registry.json`, spanning formation, fundraising, governance, hiring,
commercial, privacy, and open-source. Policy for these records: **link, never redistribute**; each record
points at the publisher's stable page, verified live on its `checked_on` date (publishers
rotate asset URLs, so records link the stable page and the note says so).

`license_note` is part of the record: it states the actual terms as published and
what still requires counsel. A free form is a starting point: none of these substitute for a
lawyer on formation filings, financings, employment in a new state or country, token sales,
data transfers, or board actions.

The record shape is `{id, name, publisher, url, license_note, use_case, jurisdiction, format,
checked_on}` with `use_case` ∈ formation | fundraising | hiring | commercial | governance |
privacy | open-source. The registry states a `review_window_days` (currently 120): every
record's `checked_on` must fall within that window before `updated_on` (the currency
invariant). Gate: `lib/documents.ts` + `__tests__/documents.test.ts` (unique ids, HTTPS, enums,
dated checks, the review window, and this README staying in sync with the registry — every
record has a table row below, and every row's Document cell links OUT to the record's
canonical, `checked_on`-dated URL; an unlinked or re-typed URL fails the gate).

## Exclusions and dead-link corrections (2026-09-30 sweep)

Candidates that failed live verification are excluded or re-homed rather than linked
hopefully, with reasons:

- **seriesseed.com** — still unreachable; the canonical live home is the original GitHub repo
  (`series-seed-github`), with Cooley GO's generator as the guided fill.
- **meetair.co (BSA-AIR's original open-source home)** — the domain is squatted (301s to an
  unrelated site); `bsa-air` points at Seedsummit's live page instead.
- **500.co/kiss** — serves a bare logo shell with no document content; `kiss-500-global`
  points at Cooley GO's KISS generator, the live home of 500 Global's open-sourced forms.
- **NVCA model Term Sheet** — no longer offered among NVCA's financing documents (verified on
  the page); the suite is enumerated per document with NVCA's own update dates, and
  `yc-series-a-term-sheet` covers the term-sheet need.
- **HHS sample BAA provisions** — hhs.gov returns 403 to scripted fetches (same class as the
  SEC/DOL exclusions from the first pass); `commonpaper-baa` and `bonterms-baa` are the
  verifiable open BAAs.
- **seedlegals.com/seednote/** — 404; `seedlegals-seednote` links the live resource page.
- **ICO's old IDTA guidance path** — 404; `uk-idta-addendum` links the current home.
- **EC Art. 28 SCC sub-page** — guessable slugs 404; `eu-scc-controller-processor` links the
  stable SCC hub, which hosts both sets.
- **Option plan and stock option grant forms** — Cooley GO offers none and Clerky's are
  platform-gated. `orrick-stock-plan-toolkit` emails its forms and `crowell-growthstudio-forms`
  downloads without registration; both records state their terms.
- **NVCA PIPE and university-licensing documents** — live on the same page but out of scope
  for a startup registry (public-company PIPEs, TTO licensing); deliberately not cataloged.

## Cross-references (documents ↔ citations ↔ law)

Documents implement laws and pair with guides already cataloged elsewhere; cite ids rather
than duplicating rows:

- `irs-form-15620` implements the 83(b) election — law rules `us-fed-83b-filing-period`,
  `us-fed-83b-form-and-copies`, `us-fed-83b-revocation` (open-law/US-FED); also a reading
  row in open-lore/citations.json (`irs-form-15620` there points at the same form).
- Advisor/option grants (`cooley-advisor-agreement`, `fi-fast-advisor`) sit under the 409A
  law rules (open-law/US-FED) and the Delaware option-authorization rule (open-law/US-DE).
- Equity-compensation context: the Holloway Guide and Index Rewarding Talent are reading
  records (`holloway-equity-compensation` in open-lore/library.json,
  `index-rewarding-talent` in open-lore/citations.json), not duplicated here.
- The SAFE cap-table arithmetic in `yc-safe-user-guide` is implemented in
  `lib/openstartup/capTable.ts` and replayed in its tests.
- `eu-scc-international-transfers` and `uk-idta-addendum` are the GDPR Art. 46 / UK GDPR
  transfer mechanisms that the DPAs here (`commonpaper-dpa`, `bonterms-dpa`, `onedpa`)
  incorporate by reference.
- Resource-registry umbrella rows (`yc-safe-documents` in open-lore/library.json;
  `cooleygo-documents`, `nvca-model-docs`, `commonpaper-standards`, `bonterms-forms`,
  `onenda`, `saft-project` in open-lore/citations.json) point at the same publishers;
  this registry enumerates the individual documents.
- "Raise on standard documents; negotiate the numbers, not the boilerplate" (law 21 in
  open-law/LAWS.md) is the doctrine behind the fundraising table.

## Formation

| id | Document | Publisher | What counsel still does |
| --- | --- | --- | --- |
| `cooley-incorporation-package-de` | [Incorporation Package (Delaware)](https://www.cooleygo.com/documents/incorporation-package-delaware/) | Cooley GO | Review before filing; confirm share counts and par value |
| `cooley-incorporation-package-nv` | [Incorporation Package (Nevada)](https://www.cooleygo.com/documents/incorporation-package-nevada/) | Cooley GO | Confirm the entity-state choice — Nevada ≠ Delaware |
| `cooley-pbc-incorporation-package-de` | [PBC Incorporation Package (Delaware)](https://www.cooleygo.com/documents/pbc-incorporation-package-delaware/) | Cooley GO | Charter-level public-benefit drafting |
| `cooley-subsidiary-incorporation-package` | [Wholly Owned Subsidiary Incorporation Package](https://www.cooleygo.com/documents/wholly-owned-subsidiary-incorporation-package-generator/) | Cooley GO | Cross-border tax structuring |
| `de-formation-instructions` | [How to Form a New Business Entity](https://corp.delaware.gov/howtoform/) | Delaware Division of Corporations | Entity choice; certificate customization |
| `irs-form-ss4` | [Form SS-4 (EIN application)](https://www.irs.gov/pub/irs-pdf/fss4.pdf) | IRS | Usually none — the online EIN flow is free |
| `irs-form-15620` | [Form 15620 (83(b) election)](https://www.irs.gov/pub/irs-pdf/f15620.pdf) | IRS | Confirm the election is right; the 30-day window is unforgiving (rule `us-fed.83b-filing-period`) |
| `uk-model-articles` | [Model articles of association](https://www.gov.uk/guidance/model-articles-of-association-for-limited-companies) | UK Government (Companies House) | Bespoke articles at the first priced round |
| `startup-india-templates` | [Startup India legal/HR template library](https://www.startupindia.gov.in/content/sih/en/reources/templates.html) | Startup India (DPIIT) | Indian company-law formalities |

## Fundraising

| id | Document | Publisher | What counsel still does |
| --- | --- | --- | --- |
| `yc-postmoney-safe-cap` | [Post-Money SAFE — Valuation Cap Only](https://www.ycombinator.com/documents) | Y Combinator | Securities filings (Form D, blue sky); side letters |
| `yc-postmoney-safe-discount` | [Post-Money SAFE — Discount Only](https://www.ycombinator.com/documents) | Y Combinator | Same as above |
| `yc-postmoney-safe-mfn` | [Post-Money SAFE — MFN Only](https://www.ycombinator.com/documents) | Y Combinator | Same as above |
| `yc-pro-rata-side-letter` | [SAFE Pro Rata Side Letter](https://www.ycombinator.com/documents) | Y Combinator | Model dilution before granting (see `lib/openstartup/capTable.ts`) |
| `yc-safe-intl-variants` | [SAFE variants: Canada, Cayman, Singapore](https://www.ycombinator.com/documents) | Y Combinator | Local securities and corporate law |
| `yc-safe-user-guide` | [Post-Money SAFE User Guide](https://www.ycombinator.com/documents) | Y Combinator | — (explanatory; our cap-table tests replay its examples) |
| `yc-series-a-term-sheet` | [Series A Term Sheet Template](https://www.ycombinator.com/series_a_term_sheet) | Y Combinator | Drafting the definitive documents |
| `cooley-yc-safe-generator-us` | [YC SAFE generator (US)](https://www.cooleygo.com/documents/y-combinator-safe-financing-document-generator/) | Cooley GO | Wrapper on YC's forms — same counsel items |
| `cooley-yc-safe-generator-uk` | [YC SAFE generator (UK)](https://www.cooleygo.com/documents/y-combinator-safe-financing-documents-uk-generator/) | Cooley GO | SEIS/EIS interaction — compare `seedlegals-seedfast` |
| `cooley-yc-safe-generator-sg` | [YC SAFE generator (Singapore)](https://www.cooleygo.com/documents/y-combinator-safe-financing-document-generator-singapore/) | Cooley GO | Singapore counsel |
| `orrick-safe-financing-toolkit` | [SAFE Financing Toolkit (US)](https://www.orrick.com/en/tech-studio/forms/SAFE-Financing-Toolkit) | Orrick Tech Studio | Registration may be required; same SAFE counsel items |
| `kiss-500-global` | [KISS debt + equity documents](https://www.cooleygo.com/documents/kiss-convertible-debt-equity-agreements/) | 500 Global (via Cooley GO) | Instrument choice; securities filings |
| `series-seed-github` | [Series Seed equity documents (originals)](https://github.com/seriesseed/equity) | Series Seed | Closing mechanics, disclosure schedule |
| `cooley-series-seed-package` | [Series Seed Equity Financing Package](https://www.cooleygo.com/documents/series-seed-equity-financing-package/) | Cooley GO | Closing mechanics, disclosure schedule |
| `cooley-series-seed-note-package` | [Series Seed Convertible Note Package](https://www.cooleygo.com/documents/series-seed-notes-financing-package/) | Cooley GO | Note vs SAFE choice |
| `nvca-certificate-of-incorporation` | [NVCA Model Certificate of Incorporation (Oct 2025)](https://nvca.org/model-legal-documents/) | NVCA | Everything — counsel's starting brackets |
| `nvca-stock-purchase-agreement` | [NVCA Model Stock Purchase Agreement (Oct 2025)](https://nvca.org/model-legal-documents/) | NVCA | Disclosure schedule; negotiation |
| `nvca-investors-rights-agreement` | [NVCA Model Investors' Rights Agreement (Oct 2025)](https://nvca.org/model-legal-documents/) | NVCA | Registration/information-rights brackets |
| `nvca-voting-agreement` | [NVCA Model Voting Agreement (Jun 2026)](https://nvca.org/model-legal-documents/) | NVCA | Board composition, drag-along |
| `nvca-rofr-cosale-agreement` | [NVCA Model ROFR and Co-Sale Agreement (Apr 2026)](https://nvca.org/model-legal-documents/) | NVCA | Transfer-restriction alignment |
| `nvca-management-rights-letter` | [NVCA Model Management Rights Letter (Jul 2020)](https://nvca.org/model-legal-documents/) | NVCA | Explaining what it obliges |
| `nvca-indemnification-agreement` | [NVCA Model Indemnification Agreement (Jul 2020)](https://nvca.org/model-legal-documents/) | NVCA | Alignment with charter and D&O policy |
| `nvca-model-legal-opinion` | [NVCA Model Legal Opinion](https://nvca.org/model-legal-documents/) | NVCA | This one *is* counsel's document |
| `cooley-nvca-financing-generator` | [NVCA Financing Documents Generator](https://www.cooleygo.com/documents/nvca-financing-documents/) | Cooley GO | The negotiation itself |
| `cooley-convertible-note-term-sheet` | [Convertible Note Term Sheet](https://www.cooleygo.com/documents/convertible-note-term-sheet/) | Cooley GO | Note vs SAFE choice; maturity/interest terms |
| `cooley-convertible-note-sg` | [Convertible Note + Term Sheet (Singapore)](https://www.cooleygo.com/documents/convertible-note-and-term-sheet-singapore/) | Cooley GO | Singapore securities formalities |
| `seedlegals-seedfast` | [SeedFAST — UK SEIS/EIS ASA](https://seedlegals.com/seedfast/) | SeedLegals | Platform-generated (not an open download); SEIS/EIS advice |
| `seedlegals-seednote` | [SeedNOTE — UK convertible loan note](https://seedlegals.com/resources/seednote-updates/) | SeedLegals | Platform-generated; not SEIS/EIS-friendly |
| `bsa-air` | [BSA-AIR (France)](https://www.seedsummit.org/bsa-air) | Seedsummit (orig. SB Avocats + TheFamily) | French warrant-issuance formalities |
| `100x-isafe` | [iSAFE (India)](https://www.100x.vc/isafe) | 100X.VC | CCPS issuance formalities |
| `saft-form` | [SAFT form and whitepaper](https://saftproject.com/) | SAFT Project | Mandatory — contested securities-law territory |
| `cooley-cap-table-pro-forma` | [Sample Cap Table (financing pro forma)](https://www.cooleygo.com/documents/sample-cap-table-pro-forma/) | Cooley GO | — (modeling aid) |
| `cooley-cap-table-simple` | [Sample Cap Table (simple)](https://www.cooleygo.com/documents/sample-cap-table-simple/) | Cooley GO | — (record-keeping aid / stock-ledger stand-in) |
| `cooley-accredited-investor-questionnaire` | [Accredited Investor Questionnaire](https://www.cooleygo.com/documents/accredited-investor-questionnaire/) | Cooley GO | Exemption strategy (506(b)/506(c), Form D) |
| `cooley-dd-request-list` | [Sample VC Due Diligence Request List](https://www.cooleygo.com/documents/sample-vc-due-diligence-request-list/) | Cooley GO | — (data-room checklist) |

## Governance

| id | Document | Publisher | What counsel still does |
| --- | --- | --- | --- |
| `orrick-tech-studio` | [Tech Studio forms library (incorporation, financing, equity, consents)](https://www.orrick.com/en/Tech-Studio) | Orrick | Confirm statutory formalities of board action (see `open-law/US-DE`); some downloads gated by registration |
| `orrick-incorporation-toolkit` | [Incorporation Toolkit — charter, bylaws, board/stockholder consents, founder stock](https://www.orrick.com/en/tech-studio/forms/Incorporation-Toolkit) | Orrick | Review before filing; cross-check against the Cooley package |
| `orrick-stock-plan-toolkit` | [Stock Plan Toolkit — stock plan, option agreement, restricted stock agreements, plan consents](https://www.orrick.com/en/tech-studio/forms/Stock-Plan-Toolkit) | Orrick | Plan terms, ISO and state securities compliance; read Orrick's terms of use |
| `crowell-growthstudio-forms` | [GrowthStudio forms — equity incentive plan, option grants, restricted stock purchase, initial consents](https://www.crowell.com/en/growthstudio-resources) | Crowell & Moring | Bring older text up to date; plan terms and securities compliance |
| `orrick-cap-table-template` | [Capitalization Table template](https://www.orrick.com/en/tech-studio/forms/Capitalization-Table) | Orrick | Reconcile the ledger with consents and certificates |
| `seedlegals-allotment-resolutions-example` | [Written resolutions for the allotment of new shares (worked example)](https://help.seedlegals.com/en/2767688-written-resolution-for-the-allotment-of-new-shares-template) | SeedLegals | Wording for sections 569 and 571; site terms unread |
| `companies-house-resolution-template` | [Give notice of a resolution (example template)](https://www.gov.uk/government/publications/give-notice-of-a-special-written-or-ordinary-resolution) | UK Government (Companies House) | Blank filing form; resolution wording |
| `uniwide-share-certificate` | [Share certificate template (UK private company)](https://www.uniwide.co.uk/free-share-certificate-template/) | Uniwide Formations | Add "fully paid" and the share class |

## Hiring

| id | Document | Publisher | What counsel still does |
| --- | --- | --- | --- |
| `cooley-offer-letter` | [Form of Employee Offer Letter](https://www.cooleygo.com/documents/form-employee-offer-letter/) | Cooley GO | State-specific employment law (California especially) |
| `cooley-offer-letter-sg` | [Employee Offer Letter (Singapore)](https://www.cooleygo.com/documents/form-employee-offer-letter-singapore/) | Cooley GO | Singapore Employment Act coverage |
| `cooley-new-employee-package-uk` | [Offer Letter + Employment Agreement (UK)](https://www.cooleygo.com/documents/new-employee-package-uk/) | Cooley GO | UK statutory particulars |
| `cooley-ciiaa` | [Employee CIIAA / PIIA](https://www.cooleygo.com/documents/form-employee-confidential-information-inventions-assignment-agreement/) | Cooley GO | State invention-assignment carve-out notices |
| `cooley-ciiaa-sg` | [Employee CIIAA (Singapore)](https://www.cooleygo.com/documents/form-employee-confidential-information-and-inventions-assignment-agreement-singapore/) | Cooley GO | Restraint-of-trade enforceability |
| `github-beipa` | [Balanced Employee IP Agreement (CC0)](https://github.com/github/balanced-employee-ip-agreement) | GitHub | Scope choice vs a maximalist CIIAA |
| `cooley-advisor-agreement` | [Form of Advisor Agreement](https://www.cooleygo.com/documents/form-advisor-agreement/) | Cooley GO | Board approval + 409A-defensible strike for any equity |
| `cooley-advisor-agreement-sg` | [Advisor Agreement (Singapore)](https://www.cooleygo.com/documents/form-advisor-agreement-singapore/) | Cooley GO | Singapore corporate approvals |
| `fi-fast-advisor` | [FAST advisor agreement + equity matrix](https://fi.co/fast) | Founder Institute | Board approval; the matrix is convention, not law |
| `cooley-consulting-agreement` | [Form of Consulting Agreement](https://www.cooleygo.com/documents/form-consulting-agreement/) | Cooley GO | Worker-classification analysis |
| `cooley-consulting-agreement-sg` | [Consulting Agreement (Singapore)](https://www.cooleygo.com/documents/form-consulting-agreement-singapore/) | Cooley GO | CPF/classification analysis |
| `cooley-consultancy-agreement-uk` | [Consultancy Agreement (UK)](https://www.cooleygo.com/documents/consultancy-agreement-uk/) | Cooley GO | IR35 / off-payroll analysis |

## Commercial

| id | Document | Publisher | What counsel still does |
| --- | --- | --- | --- |
| `commonpaper-csa` | [Cloud Service Agreement (standard)](https://commonpaper.com/standards/cloud-service-agreement/) | Common Paper | Cover-page variables for unusual deals |
| `commonpaper-terms-of-service` | [Terms of Service (standard)](https://commonpaper.com/standards/terms-of-service/) | Common Paper | Consumer-protection overlays per market |
| `commonpaper-sla` | [Service Level Agreement (standard)](https://commonpaper.com/standards/service-level-agreement/) | Common Paper | Uptime/credit variables |
| `commonpaper-psa` | [Professional Services Agreement (standard)](https://commonpaper.com/standards/professional-services-agreement/) | Common Paper | Statements of work |
| `commonpaper-design-partner` | [Design Partner Agreement (standard)](https://commonpaper.com/standards/design-partner-agreement/) | Common Paper | IP boundaries for early access |
| `commonpaper-pilot` | [Pilot Agreement (standard)](https://commonpaper.com/standards/pilot-agreement/) | Common Paper | Conversion terms to a full CSA |
| `commonpaper-partnership` | [Partnership Agreement (standard)](https://commonpaper.com/standards/partnership-agreement/) | Common Paper | Not an entity formation — commercial only |
| `commonpaper-software-license` | [Software License Agreement (standard)](https://commonpaper.com/standards/software-license-agreement/) | Common Paper | On-prem specifics |
| `commonpaper-mutual-nda` | [Mutual NDA (standard)](https://commonpaper.com/standards/mutual-nda/) | Common Paper | Usually none — sign as-is |
| `onenda` | [oneNDA (open standard NDA)](https://www.onenda.org/products/onenda) | oneNDA | Usually none — the point is not modifying it |
| `bonterms-cloud-terms` | [Bonterms Cloud Terms (CC BY 4.0)](https://bonterms.com/download-center/) | Bonterms | Enterprise-specific attachments |
| `bonterms-mutual-nda` | [Bonterms Mutual NDA (CC BY 4.0)](https://bonterms.com/download-center/) | Bonterms | Usually none — sign as-is |
| `bonterms-oneway-nda` | [Bonterms One-Way NDA (CC BY 4.0)](https://bonterms.com/download-center/) | Bonterms | Direction-of-disclosure check |
| `bonterms-sla` | [Bonterms SLA (CC BY 4.0)](https://bonterms.com/download-center/) | Bonterms | Service-credit calibration |
| `bonterms-psa` | [Bonterms Professional Services Agreement (CC BY 4.0)](https://bonterms.com/download-center/) | Bonterms | Statements of work |
| `bonterms-software-license-terms` | [Bonterms Software License Terms (CC BY 4.0)](https://bonterms.com/download-center/) | Bonterms | Self-hosted licensing specifics |
| `yc-sales-agreement` | [Sales Agreement Template (SaaS)](https://www.ycombinator.com/sales_agreement) | Y Combinator | Fallback positions for enterprise redlines |
| `cooley-mutual-nda` | [Mutual NDA (negotiable form)](https://www.cooleygo.com/documents/form-non-disclosure-agreement-mutual/) | Cooley GO | When a counterparty rejects fixed standards |
| `cooley-oneway-nda` | [One-Way NDA (US)](https://www.cooleygo.com/documents/form-non-disclosure-agreement-one-way/) | Cooley GO | Direction-of-disclosure check |
| `cooley-mutual-nda-uk` | [Mutual NDA (UK)](https://www.cooleygo.com/documents/mutual-non-disclosure-agreement-uk/) | Cooley GO | English-law specifics |
| `cooley-unilateral-nda-uk` | [Unilateral NDA (UK)](https://www.cooleygo.com/documents/non-disclosure-agreement-uk/) | Cooley GO | English-law specifics |
| `cooley-mutual-nda-sg` | [Mutual NDA (Singapore)](https://www.cooleygo.com/documents/form-non-disclosure-agreement-mutual-singapore/) | Cooley GO | Singapore-law specifics |

## Privacy & data

| id | Document | Publisher | What counsel still does |
| --- | --- | --- | --- |
| `commonpaper-dpa` | [Data Processing Agreement (standard)](https://commonpaper.com/standards/data-processing-agreement/) | Common Paper | Verify transfer mechanisms for your data flows |
| `commonpaper-baa` | [Business Associate Agreement (standard)](https://commonpaper.com/standards/business-associate-agreement/) | Common Paper | Whether you're a business associate at all |
| `commonpaper-ai-addendum` | [AI Addendum (standard)](https://commonpaper.com/standards/ai-addendum/) | Common Paper | Training-data and output-rights choices |
| `bonterms-dpa` | [Bonterms Data Protection Addendum (CC BY 4.0)](https://bonterms.com/download-center/) | Bonterms | Transfer-mechanism check |
| `bonterms-baa` | [Bonterms BAA (CC BY 4.0)](https://bonterms.com/download-center/) | Bonterms | HIPAA applicability |
| `bonterms-ai-addendum` | [Bonterms AI Addendum (CC BY 4.0)](https://bonterms.com/download-center/) | Bonterms | AI-feature term choices |
| `onedpa` | [oneDPA (open standard DPA)](https://www.onenda.org/products/onedpa) | oneNDA (Claustack) | Annexes must match actual data flows |
| `eu-scc-international-transfers` | [EU SCCs for international transfers (2021/914)](https://commission.europa.eu/law/law-topic/data-protection/international-dimension-data-protection/standard-contractual-clauses-scc/standard-contractual-clauses-international-transfers_en) | European Commission | Transfer impact assessments; module selection |
| `eu-scc-controller-processor` | [EU SCC hub incl. Art. 28 controller–processor clauses](https://commission.europa.eu/law/law-topic/data-protection/international-dimension-data-protection/standard-contractual-clauses-scc_en) | European Commission | Art. 28 vs transfer-SCC scoping |
| `uk-idta-addendum` | [UK IDTA + UK Addendum to the EU SCCs](https://ico.org.uk/for-organisations/uk-gdpr-guidance-and-resources/international-transfers/appropriate-safeguards/what-are-standard-data-protection-clauses-the-uk-idta-and-the-addendum/) | ICO | UK transfer risk assessments |

## Open source & IP

| id | Document | Publisher | What counsel still does |
| --- | --- | --- | --- |
| `apache-icla` | [Apache Individual CLA](https://www.apache.org/licenses/icla.pdf) | Apache Software Foundation | Adapting the named beneficiary |
| `apache-ccla` | [Apache Corporate CLA](https://www.apache.org/licenses/cla-corporate.pdf) | Apache Software Foundation | Corporate-contribution policy |
| `harmony-cla-templates` | [Harmony CLA/CAA templates](https://harmonyagreements.org/) | Project Harmony | License-grant option selection |
| `linux-dco` | [Developer Certificate of Origin 1.1](https://developercertificate.org/) | Linux Foundation | DCO-vs-CLA IP strategy |
| `choosealicense` | [Choose a License](https://choosealicense.com/) | GitHub | License fit with commercial strategy |
| `osi-approved-licenses` | [OSI Approved Licenses list](https://opensource.org/licenses) | Open Source Initiative | Accurate labeling of source-available terms |
| `spdx-license-list` | [SPDX License List](https://spdx.org/licenses/) | Linux Foundation (SPDX) | Metadata/LICENSE consistency |
| `contributor-covenant` | [Contributor Covenant](https://www.contributor-covenant.org/) | Organization for Ethical Source | Enforcement process you'll actually run |
| `cc-license-chooser` | [Creative Commons licenses + chooser](https://creativecommons.org/share-your-work/cclicenses/) | Creative Commons | Content vs code licensing boundaries |

## Fillable templates

`templates/` holds document text published here, with merge fields, so the API and agents can
fill it from cap-table ledger data and send it for signature. A template is published only
where no well-accepted form is free to use. For these documents, use the standard form:

| Document | Use |
| --- | --- |
| SAFE | Y Combinator's forms: `yc-postmoney-safe-cap`, `yc-postmoney-safe-discount`, `yc-postmoney-safe-mfn` |
| Section 83(b) election | IRS Form 15620: `irs-form-15620` |
| Equity incentive plan | `orrick-stock-plan-toolkit` or `crowell-growthstudio-forms` |
| Stock option grant and agreement | The form that goes with the plan: `orrick-stock-plan-toolkit` or `crowell-growthstudio-forms` |
| Restricted stock purchase agreement | `cooley-incorporation-package-de`, `orrick-incorporation-toolkit` or `crowell-growthstudio-forms` |
| UK members' resolution | `seedlegals-allotment-resolutions-example` (wording) and `companies-house-resolution-template` (filing) |
| UK share certificate | `uniwide-share-certificate` |

Where several are listed, the order states no preference. Each record's `license_note` states
the publisher's terms.

The RSU award and the consents work with any equity plan: they name the company's plan and
attach no plan text. Confirm the plan permits RSUs before using the RSU award.

The templates are licensed under CC BY 4.0 with an added permission: a copy filled in,
negotiated or signed for a transaction needs no credit
([templates/LICENSE](templates/LICENSE)). They come as is, with no warranty, and are not legal,
tax or accounting advice; the full text is in
[templates/DISCLAIMER.md](templates/DISCLAIMER.md). Each body opens with the same short notice
on its own page, ahead of and separate from the document the parties sign. Example values in
`registry.json` are fictional.

Template text is either original or comes from a source whose licence permits redistribution
with modification (public domain, CC0, CC BY 4.0, or the Open Government Licence; the gate
rejects other classes). Other forms stay link-only records above and are cited from the
template's `third_party_forms`.

The UK set (jurisdiction `UK`) is original text for a private company limited by shares
registered in England and Wales, with EMI and non-tax-advantaged options under ITEPA 2003. Each
template says that no lawyer qualified in England and Wales has reviewed it. Pound amounts are
`decimal` fields printed after a `£` sign, because the `money` type prints dollars.

There is no UK template for a members' resolution or a share certificate. Before the board
allots shares or grants options, the members may need to give authority under section 551 of the
Companies Act 2006 and disapply pre-emption rights by special resolution under section 569, 570
or 571. The board resolution records that decision and does not replace it. For the section 551
and 570 wording, see `seedlegals-allotment-resolutions-example`; to file it, see
`companies-house-resolution-template`.

| Template | id | Licence | Basis |
| --- | --- | --- | --- |
| [Restricted stock unit award notice and agreement](templates/us-de-rsu-award.md) | us-de-rsu-award | CC BY 4.0, original | Treas. Reg. § 1.409A-1(b)(4); Rule 701 |
| [Board consent: grants, issuances, SAFE financing, plan, 409A value](templates/us-de-board-consent.md) | us-de-board-consent | CC BY 4.0, original | 8 Del. C. §§ 116, 141(f), 152, 153, 157; Treas. Reg. § 1.409A-1(b)(5) |
| [Stockholder consent: plan approval and reserve increase](templates/us-de-stockholder-consent.md) | us-de-stockholder-consent | CC BY 4.0, original | 8 Del. C. § 228; 26 U.S.C. § 422(b)(1); Treas. Reg. § 1.422-3 |
| [Stock certificate](templates/us-de-stock-certificate.md) | us-de-stock-certificate | CC BY 4.0, original | 8 Del. C. §§ 151(f), 158, 202(a) |
| [Notice of issuance of uncertificated shares](templates/us-de-uncertificated-share-notice.md) | us-de-uncertificated-share-notice | CC BY 4.0, original | 8 Del. C. §§ 151(f), 202(a) |
| [EMI option agreement](templates/uk-emi-option-agreement.md) | uk-emi-option-agreement | CC BY 4.0, original | ITEPA 2003 Sch 5 paras 5-7, 25-33, 35-38, 44, 57F; ITEPA 2003 s 529; FA 2026 s 13 |
| [Option agreement (non-tax-advantaged)](templates/uk-unapproved-option-agreement.md) | uk-unapproved-option-agreement | CC BY 4.0, original | CA 2006 ss 549-551, 560, 561, 580; ITEPA 2003 ss 475-477 |
| [Share subscription letter](templates/uk-share-subscription-letter.md) | uk-share-subscription-letter | CC BY 4.0, original | CA 2006 ss 554, 555, 580, 582, 769 |
| [Board resolution or minutes: allotment of shares and grant of options](templates/uk-board-allotment-resolution.md) | uk-board-allotment-resolution | CC BY 4.0, original | CA 2006 ss 29, 30, 44, 248, 549-551, 554, 555, 560-562, 565, 566, 569-571, 769; Model Articles art 8; ITEPA 2003 Sch 5 para 44 |

### Template format

A template is a `registry.json` record plus a Markdown body. The record states `id`, `name`,
`file`, `version`, `jurisdiction`, `use_case`, `signing_document_type` (the signing flow's
document type), `license`, `source` (`original`, or `open-licensed` with the source URL),
`third_party_forms`, `law_rule_ids` (open-law rules), `authorities` (primary sources with
URLs), `signers` (role and the text field holding the signer's name), `fields`, optional
`requires_any` (fields of which at least one must be set, so a consent always takes an action),
and a fictional `example`.

Field types are `text`, `date` (ISO input, printed "March 2, 2026"), `integer`, `decimal`,
`money` (USD), `percent`, `year` (printed without grouping), `boolean`, `enum` (with `options`), and `list` (with `item_fields`,
no nesting). Values are strings for numbers so no precision is lost.

The body is a Markdown subset (`#` headings, paragraphs, `- ` and `1. ` lists, `**bold**`, and
a `[[page-break]]` line) with these tags:

- `{{field}}` inserts the formatted value, escaped so it cannot add markup.
- `{{#if field}}…{{else}}…{{/if}}` renders when the value is present, true, or a non-empty list.
- `{{#if field == "X"}}` and `!=` compare an enum or text value.
- `{{#each list as item}}…{{/each}}` repeats per item; `{{item.field}}` reads it.

The engine is `lib/documentTemplate.ts`: pure and dependency-free, so a consumer
can pin it and the templates by commit and content hash. Taxpayer identification numbers and
home addresses are left as blanks for the signer to complete by hand.

Gate: `pnpm test __tests__/documentTemplates.test.ts lib/__tests__/documentTemplate.test.ts`
(every tag resolves to a declared field and every field is used, examples render, licences
and sources are recorded, cited documents and law rules exist).

## Contribute here

- **A new document** — add the record to `registry.json` (the shape above, with the
  publisher's stable page verified live on `checked_on`) and the matching table row in the
  right section, with the Document cell linking the record's canonical URL; the gate fails
  on a missing, extra, or re-typed row.
- **A re-verification pass** — follow a record's link, confirm the page still serves the
  claimed document, and bump `checked_on`; a dead link is re-homed with the correction
  recorded in the exclusions section above.

Gate: `pnpm test __tests__/documents.test.ts`.

This area's maturity grade and known gaps are tracked in [`coverage/index.json`](../coverage/index.json).
