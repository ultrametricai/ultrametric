# Editorial and governance policy

## Maturity ladder (jurisdiction-scoped workflows and law rules)

- `stub`: mapped need, no actionable workflow.
- `draft`: structured workflow; sourcing or review incomplete. Not available for agent execution.
- `demonstration`: illustrative structure and source links, without independent expert review.
  Not available for automated external execution.
- `reviewed`: source-backed and checked by a named reviewer for stated scenario and date. Still
  needs case-specific review.
- `deprecated`: retained for historical reference; not matched for new events.

Legal changes require a primary-source URL and provision locator, a date check, independent
editorial review for a `reviewed` label, and notes on effective dates and affected versions.
The starter examples have source checks but **no independent expert sign-off**; their coverage
status is `example`, not production certified. A review expiry produces a stale warning and
must block any automated external action. Disputed rules stay visible with an issue and are
downgraded if material. No one may claim the repository is comprehensive for a country merely
because it has several playbooks — coverage is tracked per scenario and locale in
`open-law/workflow-coverage.json`, including known exclusions.

## Evidence doctrine (vendor layer — already enforced in the engine)

- **Everything evidence-driven.** Verdicts, scores, and ranks are computed from cited evidence;
  they are never hand-tuned. Negative results are recorded as probes.
- **Churn policy.** Upgrades require new cited evidence. With unchanged prior support,
  grade changes without new evidence are reverted. When previously cited content changes
  or disappears, a current-input judgment may lower full/partial credit toward none, with
  no quality increase. This cannot upgrade a verdict, raise quality, alter applicability,
  or invent a citation. An uncited none remains untested, not a verified failure. Repairs
  verify the current judge-cache provenance before publishing such a downgrade.
- **Unsupported additions.** A new claim or capability credit needs direct support already
  present in the candidate's evidence for the exact product and capability. Remove an
  unsupported addition instead of acquiring evidence to justify it. Preserve recorded
  observations, raw model outputs and exact-head provenance. Scored-cell corrections use
  the reviewed reconciliation or withdrawal path. For a product with no accepted rows on
  main, a reviewer records a withdrawal or an evidence exclusion in
  `rankings-engine/reviewed-corrections/<arena>.json` (see `docs/ACCURACY.md`); neither sets
  a grade by hand. If no path can represent the correction, keep publication blocked and
  report the limitation. Sparse sources may yield
  few or no extracted stories; a count quota never supplies evidence.
- **Owner-product bias audits.** Products affiliated with the maintainers (Foreloop, AFK,
  Ultrametric) carry affiliation disclosure on every surface and receive adversarial bias
  audits; favorable flips get extra scrutiny and have been reverted under this policy.
- **Determinism.** Committed rankings recompute bit-identically
  (`rankings-engine/scripts/recompute-check.ts` must report ALL DETERMINISTIC); provenance is
  HMAC-fingerprinted.
- **Maintainer-reviewed generated changes.** Unattended merges require an exact-head
  receipt from a trusted workflow. A maintainer can instead select the
  `maintainer-manual-merge` label, which pauses automatic merge and repair workers,
  with native auto-merge disabled. This route requires
  an approval on the current commit from a human account whose repository write,
  maintain, or admin permission is authenticated through GitHub. The gate rechecks
  that approval and permission before publishing its status. Label text, bot
  approvals, old approvals, dismissed reviews, or unavailable permission metadata
  supply no authority. Existing holds, same-repository bot identity, data-only scope,
  regular-file checks, current-head Greptile completion and unresolved findings still
  apply. Full required CI and normal branch protection remain mandatory. The
  maintainer reviews the evidence, pipeline inputs and available producer records;
  this route creates no workflow receipt and does not authorize hand-tuned scores.
- **No paid placement.** Payment cannot change scores, rankings, routing, or inclusion — in
  arenas, in workflows, or in vendor reviews. Maintainers with a vendor relationship disclose
  it and recuse themselves from that vendor's review; a vendor may respond to factual errors
  in public.

## Contribution workflow

1. Open an issue describing the founder scenario, jurisdiction dimensions, and specific gap.
   Search existing coverage first.
2. Add a source record for each legal assertion — current primary sources (statute, regulation,
   agency guidance, official form) with the exact section and a `checked_on` date. A provider
   blog can explain a practice but cannot establish law.
3. Copy `templates/process.json`. Narrow the applicability, separate legal requirements from
   operating advice, state the trigger and exceptions, and include a human decision at
   irreversible or regulated steps.
4. Add at least one wholly fictional fixture. Update `open-law/workflow-coverage.json` with the real
   maturity level.
5. For vendors, use `templates/vendor-review.json` per `open-rankings/reviews/README.md`. Disclose
   affiliations and compensation; record the tested scenario, observed evidence, cost date, and
   negatives. Marketing copy alone is `unverified`.
6. Run the gates: `pnpm test __tests__/founder-ops.test.ts` (structure + invariants) and
   the full suite before merging. A domain expert must review legal changes; two independent
   reviewers are preferred for high-stakes rules.
7. An agent contribution includes an audit trail of sources, dates accessed, uncertainty, and
   steps it did not perform. AI-generated legal assertions receive the same human review as any
   other contribution.

Never commit private company documents, PII, credentials, referral links without disclosure,
scraped copyrighted forms, or purported universal legal answers. Publish correction history and
keep an escalation path open.
