# Decision record: Foreloop retirement (2026-12-02)

## Ruling

Founder ruling, 2026-12-02, verbatim:

> "we can remove foreloop from the vendors, its being retired for now."

## Disclosure

Foreloop is Ultrametric's own product. Ultrametric Inc builds Foreloop and operates
this repository and the site that renders it. Both arena entries carry the standard
`affiliation` disclosure and are judged by the same evidence rules as every other
product.

## Mechanism

The ruling is applied through the shutdown gate, the same mechanism used for
non-affiliated products (precedent: Pulley in
`open-rankings/equity-management/products.json`, founder rule 2026-09-15). Both
Foreloop entries (`open-rankings/product-feedback/products.json`,
`open-rankings/software-factory/products.json`) now carry a dated `shutdown` note and
a `shutdownSource` pointing at this record. Per `lib/shutdown.ts`, the product keeps
its row, verdicts, evidence, and score history; list and rank surfaces tag it; pick
and recommend surfaces skip it. No rows, evidence, verdicts, caches, or recorded
identifiers were deleted, and no score was hand-changed. There are no preferential
mechanics for the affiliated product.

The scheduled api-quality gap-repair pick
(`rankings-engine/scripts/api-gap-pick.ts`) now also defers shutdown products, with
the reason "shutdown/retired product", so a retired product is neither repaired
autonomously nor re-queued for a human.

## Items this ruling moots

1. The two human-adjudicated wave-7 cells awaiting a maintainer ruling
   (`reports/evidence-parity/2026-11-06-api-quality-wave7.json`). The retirement is
   the ruling: no repair wave for Foreloop follows. The wave-7 ledger stays
   published unchanged as the dated record of that queue.
2. The pending Foreloop api-quality repair row carried in the api-gap-repair
   needs-human queue. The standing `needs-human` entry for Foreloop in
   `rankings-engine/api-gap-exclusions.json` is removed in the same change, since
   its stated reason (awaiting the maintainer ruling) is resolved by this record and
   the shutdown skip now covers the product.
