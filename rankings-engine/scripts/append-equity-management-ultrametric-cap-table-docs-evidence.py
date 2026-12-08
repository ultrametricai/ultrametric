#!/usr/bin/env python3
# equity-management bring-up of Ultrametric Cap Table (2026-12-08): supplements the evidence
# pack with verbatim passages from the CRAWLED vendor docs that the generic extraction pass
# could not see (the append-ai-code-review-docs-evidence.py / kitty precedent). The extract
# stage gives each of the product's 13 crawled sources an equal share of a 60,000-character
# prompt (about 4,600 characters each). The cap table sections start past that cut in every
# source that documents them: character 11,093 of the CLI README, 12,677 of the plugin skill,
# and about 409,000 of the OpenAPI contract. The generic pass therefore extracted only the
# product's general CLI and MCP setup text.
#
# Ultrametric Cap Table is built by Ultrametric Inc, which operates this site (disclosed in
# products.json). This pack is owner-product material, so it carries the documented limits
# alongside the capabilities: the 409A output is a prototype and not a valuation, integrity
# findings do not block saves, the feature can be off for an account, and the stakeholder
# invite sends no email. It leaves out the README's XLSX import claim (a known defect the
# vendor is fixing) and the OpenAPI document operation's signing wording (signing is a
# staff-only trial). The adversarial bias audit runs over the cells judged from this pack.
#
# Every excerpt quotes rankings-engine/cache/crawl/equity-management/ultrametric-cap-table/*.md
# verbatim (checked below at run time against the crawl cache, whitespace-normalized); URLs
# are the crawled sources.
import datetime
import json
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
CRAWL = os.path.join(ROOT, 'rankings-engine', 'cache', 'crawl', 'equity-management', 'ultrametric-cap-table')
EVIDENCE = os.path.join(ROOT, 'open-rankings', 'equity-management', 'evidence', 'ultrametric-cap-table.json')
NOW = datetime.datetime.now(datetime.timezone.utc).strftime('%Y-%m-%dT%H:%M:%S.000Z')

README = ('extra-0', 'https://unpkg.com/ultrametric@0.5.5/README.md')
OPENAPI = ('extra-1', 'https://api.ultrametric.ai/openapi.json')
SKILL = ('extra-2', 'https://raw.githubusercontent.com/ultrametricai/ultrametric-plugin/8c310049b888cb7835d043691f3f3726a35e7c4c/skills/ultrametric/SKILL.md')

# (id, source, [verbatim quotes]) — the excerpt is the quotes joined with ' … '.
ITEMS = [
    ('ultrametric-cap-table-supp-1', README, [
        "`cap-table` commands call the API's cap table operations, the same ones MCP uses. They are available to every signed-in organization member with the required workspace permissions. If the feature is off for an account, the API returns `Cap tables are not available for this account.`",
    ]),
    ('ultrametric-cap-table-supp-2', README, [
        "`show`, `preview`, `round`, `waterfall`, `409a`, `reconcile` and `audit` (alias `history`) save nothing. Text output is a table; `--json` returns the complete API result, including holder, class, pool and security IDs.",
    ]),
    ('ultrametric-cap-table-supp-3', README, [
        "With `--save`, it saves the holders and securities that have no missing values or unmapped names, after an interactive confirmation or `--yes`.",
        "Classes and pools need authorized shares and dates from the charter and plan: save them with `apply`, then import again with `--maps maps.json` (`holderMap`, `classMap`, `poolMap` from names to saved IDs).",
    ]),
    ('ultrametric-cap-table-supp-4', README, [
        "`apply` previews up to ten `cap_event` or `cap_correction` records, asks for confirmation, then saves them with the previewed ledger revision. `export` saves a protected draft document pinned to the current ledger revision, downloads it, checks its size and SHA-256, and writes a new file with private permissions.",
    ]),
    ('ultrametric-cap-table-supp-5', README, [
        "The 409A result is a prototype allocation, not a 409A valuation and not a strike price. `show --as-converted` adds ownership with SAFEs and notes converted at their caps; `--price-per-share` sets an assumed financing price, and `--note-cap-basis` and `--note-interest` set note terms.",
    ]),
    ('ultrametric-cap-table-supp-6', README, [
        "`show` and `preview` list integrity errors and warnings; they do not block saves.",
    ]),
    ('ultrametric-cap-table-supp-7', README, [
        "Holders use their own login. Sign in with the verified email the company invited; membership in the company's organization is not required.",
        "`list` shows only the holder's own securities, vesting, exercisable shares, acceptances and exercise requests, 20 holder links per page (`--after`).",
        "`request-exercise` takes `--method cash|net|cashless`.",
    ]),
    ('ultrametric-cap-table-supp-8', README, [
        "`invite` sends no email; tell the holder to sign in and run `equity list`.",
        "`approve` needs the ID of a saved `exercise` cap event for the request's security and shares; save it first with `cap-table apply`. `revoke` ends access and rejects pending requests.",
    ]),
    ('ultrametric-cap-table-supp-9', SKILL, [
        "`get_cap_table` with `asOf` (effective date). Add `knownAt` for what the ledger said at a recorded time",
        "`get_cap_table_audit`. With `from` and `to` it also returns the net change, and with `asOf` the ownership before and after.",
    ]),
    ('ultrametric-cap-table-supp-10', SKILL, [
        "`preview_cap_table_update` with a `cap_correction`: `amend` a field, `void` an entry made in error, `reissue` a voided entry, `merge_holders` for duplicates or `holder_identity` for name details. Then `save_update`.",
    ]),
    ('ultrametric-cap-table-supp-11', SKILL, [
        "\"Make a cap table from this spreadsheet.\", \"Here's my Pulley export, move my cap table.\" or \"Check our Carta export.\" | `reconcile_cap_table` with `mode: \"import\"` to propose a new ledger, or `mode: \"reconcile\"` to compare with the saved ledger. It saves nothing.",
    ]),
    ('ultrametric-cap-table-supp-12', SKILL, [
        "`model_cap_table_round`. It previews dilution, applies recorded anti-dilution terms and saves nothing.",
        "`model_cap_table_round` with `proRata`, `lead` on the lead investment and `closings`. Report `proRata`, `cutbacks` and each closing's ownership",
        "`model_cap_table_round` with `liquidity`. It previews legs, proration, proceeds and records and saves nothing.",
    ]),
    ('ultrametric-cap-table-supp-13', SKILL, [
        "`model_waterfall`. Read-only proceeds by holder and class, breakpoints or a sweep.",
        "`model_409a_prototype`. Read-only prototype allocation. It is not a 409A valuation and not a strike price; say so in the answer.",
    ]),
    ('ultrametric-cap-table-supp-14', SKILL, [
        "`get_cap_table` returns `integrity` errors and warnings with event IDs; `preview_cap_table_update` returns them for the proposed ledger.",
        "`get_cap_table` with `collection: \"approvals\"`. Link a board consent, minutes or charter to a saved event with an `amend` correction",
    ]),
    ('ultrametric-cap-table-supp-15', SKILL, [
        "`show_context` with `collection: \"cap_table\"`, `companyId` and `asOf`. Its CSV and Excel controls save a revision-pinned protected draft.",
        "Ask before saving ledger records.",
    ]),
    ('ultrametric-cap-table-supp-16', OPENAPI, [
        '"/cap-table/read":{"post":{"operationId":"readCapTable","summary":"Read protected dated ownership."',
    ]),
]

OPENAPI_SUMMARIES = [
    'Validate resolved equity records before saving.',
    'Preview a financing round without saving.',
    'Model exit proceeds and breakpoints without saving.',
    'Prototype 409A-style allocation. Not a valuation or strike price. Does not save.',
    'Compare an external cap table export with the ledger and propose corrections without saving.',
    'Read the recorded change history of equity and holder records.',
    'Save a revision-pinned CSV or XLSX summary in the protected document workspace.',
]


def norm(text: str) -> str:
    return re.sub(r'\s+', ' ', text).strip()


def main() -> int:
    sources = {}
    for key in ('extra-0', 'extra-1', 'extra-2'):
        with open(os.path.join(CRAWL, f'{key}.md')) as f:
            sources[key] = norm(f.read())
    items = list(ITEMS)
    # The OpenAPI read-operation key spelling is checked; if the contract orders keys
    # differently, fall back to the summaries alone (each verified verbatim).
    if norm(ITEMS[-1][2][0]) not in sources['extra-1']:
        items = items[:-1]
        items.append(('ultrametric-cap-table-supp-16', OPENAPI, ['"summary":"Read protected dated ownership."']))
    items.append(('ultrametric-cap-table-supp-17', OPENAPI, [f'"summary":"{s}"' for s in OPENAPI_SUMMARIES]))
    for eid, (key, _url), quotes in items:
        for q in quotes:
            if norm(q) not in sources[key]:
                print(f'{eid}: quote not found verbatim in {key}: {q[:80]}', file=sys.stderr)
                return 1
    with open(EVIDENCE) as f:
        evidence = json.load(f)
    existing = {e['id'] for e in evidence}
    added = 0
    for eid, (_key, url), quotes in items:
        if eid in existing:
            continue
        evidence.append({'id': eid, 'tier': 'claimed-docs', 'url': url, 'excerpt': ' … '.join(quotes), 'fetchedAt': NOW})
        added += 1
    with open(EVIDENCE, 'w') as f:
        json.dump(evidence, f, indent=2, ensure_ascii=False)
        f.write('\n')
    print(f'ultrametric-cap-table: +{added} supplemental docs items ({len(evidence)} total)')
    return 0


if __name__ == '__main__':
    sys.exit(main())
