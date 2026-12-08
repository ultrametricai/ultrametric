#!/usr/bin/env python3
# Adversarial bias audit for the Ultrametric Cap Table bring-up (equity-management, 2026-12-08),
# the owner-product governance pass: Ultrametric Cap Table is built by Ultrametric Inc, which
# operates this site, so every favorable verdict was re-read against the bar the same stories
# applied to the other nine products in the arena and against the recorded probes. Downgrades
# only, never upgrades. Each change appends a dated bracket note to the rationale (the
# bias-audit-ultrametric-bringup-2026-10-08.py pattern) and is applied to BOTH verdicts.json
# and the judge cache file, because judge.ts assembles verdicts.json from the cache.
#
# Load-bearing counter-checks: the MCP probe records only the OAuth wall, and the published
# protected-resource metadata lists an empty scopes_supported; the docs-site llms.txt indexes
# no cap table page (the cap table instructions live only in the plugin skill and the CLI
# README); the plugin's LICENSE section says "The package is proprietary"; the supplemental
# evidence pack (append-equity-management-ultrametric-cap-table-docs-evidence.py) was authored
# by the same owner, so ambiguous bars take the lower reading.
import json
import os

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
VERDICTS = os.path.join(os.path.dirname(ROOT), 'open-rankings', 'equity-management', 'verdicts.json')
CACHE_DIR = os.path.join(ROOT, 'cache', 'judge', 'equity-management', 'ultrametric-cap-table')
PRODUCT = 'ultrametric-cap-table'

NOTE = 'Ultrametric-affiliation governance (owner product).'

# storyId -> (new verdict, new quality, new confidence or None to keep, audit note)
AUDITS = {
    'agentic-mcp-server': ('full', 7, 'medium',
        'quality capped 9 -> 7 and confidence high -> medium. Carta and Cake Equity sit at full 7 on documented hosted servers; the recorded probe shows only the OAuth wall (no observed initialize or tools/list session), and the published protected-resource metadata lists no scopes. A never-observed handshake cannot carry q9 high.'),
    'agentic-agent-docs': ('full', 7, 'medium',
        'quality 9 -> 7 and confidence high -> medium. The probed llms.txt at docs.ultrametric.ai indexes process and context pages and no cap table page; the cap table agent instructions exist only in the plugin SKILL.md and the CLI README. Cake Equity (full 8) and Qapita (full 7) serve llms.txt covering their own product, so the owner product does not rank above them on a skill file alone.'),
    'agentic-official-cli': ('full', 8, 'medium',
        'quality 9 -> 8 and confidence high -> medium. The cap-table commands are documented in the CLI README, but this bring-up recorded no hands-on CLI run against a cap table, so the cell rests on documentation only.'),
    'agentic-nl-commands': ('partial', 5, None,
        'reverted full 7 -> partial 5. The natural-language layer is the user\'s own agent following the plugin skill, which maps requests to tools; the product has no in-product language interface. Carta (partial 6, documented MCP setup for Claude) and Cake Equity (partial 5) sit at partial on the same pattern.'),
    'equity-api-read': ('partial', 7, None,
        'reverted full 7 -> partial 7. The rationale concedes vesting is documented only in the holder-scoped view, not in the full-table read, and that the OpenAPI excerpt shows summaries rather than response schemas. Carta sits at partial 7 for the same missing vesting-state evidence.'),
    'api-sandbox': ('partial', 3, None,
        'quality 5 -> 3. The evidence is one sentence pointing staging work at a separate api.ultrametric.dev connection, with nothing on customer access, isolated or seeded data, or reset. The thin-mention precedent (agent-skills audit 2026-10-08) sits at partial 3.'),
    'privacy-telemetry-optout': ('partial', 3, None,
        'quality 5 -> 3. The only documented switch disables setup reporting in the CLI; nothing covers usage tracking in the hosted API or MCP server. Every peer sits at none, so the owner product takes the lower reading of a narrow opt-out.'),
    'openness-open-license': ('none', 0, None,
        'reverted partial 3 -> none 0. The plugin README states "The package is proprietary; see LICENSE", and the hosted API source is not published. The open-modules README documents the public calculation library, which is not this product\'s source. Every peer sits at none.'),
    'agentic-ai-insights': ('none', 0, None,
        'reverted partial 4 -> none 0. Integrity errors and warnings and reconcile proposals are rule-based checks, not AI-generated insights inside the product; the AI in the workflow is the user\'s own agent. Partial credit for an external agent is the class the 2026-10-08 audit reverted.'),
    'custom-vesting-schedules': ('none', 0, None,
        'reverted partial 3 -> none 0. The rationale concedes nothing documents how a user defines cliffs, milestones or acceleration; a holder view that shows vesting does not establish custom schedule definition. Partial credit on a conceded absence is reverted.'),
    'openness-api-parity': ('partial', 4, None,
        'quality 6 -> 4. There is no web UI to compare against, so parity is undemonstrated rather than shown; the rationale concedes no documented parity statement. Carta and Ledgy sit at partial 3 for documented APIs without a parity claim, and the owner product does not get the higher reading of an ambiguous bar.'),
    'cap-table-migration': ('partial', 6, None,
        'quality 7 -> 6. The documented import proposes holders and securities, but classes and pools need a separate apply with authorized shares and dates followed by a second import with name maps. Cake Equity sits at partial 6 and Pulley, Eqvista and AngelList at partial 5; the owner product is capped at the top of that band.'),
    'agent-reconciles-ownership': ('partial', 6, None,
        'quality 7 -> 6. reconcile_cap_table compares an external cap table export with the ledger, not the data room documents the story names. Carta and Ledgy sit at partial 6 with programmatic reads; the owner product is held to the same band.'),
}


def audited_rationale(old: str, note: str) -> str:
    return f'{old} [2026-12-08 adversarial bias audit (owner-product bring-up lane): {note} {NOTE}]'


def apply(row: dict) -> dict:
    verdict, quality, confidence, note = AUDITS[row['storyId']]
    row['verdict'] = verdict
    row['quality'] = quality
    if confidence:
        row['confidence'] = confidence
    row['rationale'] = audited_rationale(row['rationale'], note)
    return row


def main() -> None:
    verdicts = json.load(open(VERDICTS))
    changed = 0
    for row in verdicts:
        if row['productId'] != PRODUCT or row['storyId'] not in AUDITS:
            continue
        if 'adversarial bias audit' in row['rationale']:
            print(f"skip (already audited): {row['storyId']}")
            continue
        apply(row)
        changed += 1
        print(f"audited verdicts.json: {row['storyId']} -> {row['verdict']} q{row['quality']}")
    with open(VERDICTS, 'w') as f:
        f.write(json.dumps(verdicts, indent=2, ensure_ascii=False) + '\n')

    for story_id in AUDITS:
        path = os.path.join(CACHE_DIR, f'{story_id}.json')
        cached = json.load(open(path))
        if 'adversarial bias audit' in cached['verdict']['rationale']:
            print(f"skip cache (already audited): {story_id}")
            continue
        apply(cached['verdict'])
        with open(path, 'w') as f:
            f.write(json.dumps(cached, indent=2, ensure_ascii=False) + '\n')
        print(f"audited cache: {story_id}")

    print(f"done: {changed} verdict rows audited")


if __name__ == '__main__':
    main()
