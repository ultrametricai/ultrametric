#!/usr/bin/env python3
# API-quality research wave 12, 2026-12-21 (issue #912).
# Historical fetch observations and reachability limits are recorded in
# reports/evidence-parity/2026-12-21-api-quality-wave12.json.
# This script replays only the explicit marker and HTTP-status checks below.
# Those checks do not revalidate every excerpt clause or prove product-wide absence.
# The bentolabs starter-spec exclusion and the colorado-sos/tx-comptroller
# insufficient-evidence rulings from wave 11 remain in force.
# No judge or derive runs here. Future judging requires separate scoped approval
# and reviewed reconciliation of retained judgments before publication.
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
# (verified 2026-12-08, re-verified 2026-12-21; see the wave-11 reachability notes).
HOST_UA_DEFAULT = {'www.canada.ca', 'developer.gst.gov.in'}

ITEMS = {
    ('government-services', 'gst-india'): [
        ('gst-india-api-versioning-20261221', 'claimed-docs',
         'https://developer.gst.gov.in/pages/apiportal/tpoverview.html',
         ['API published by GST System will be versioned to accommodate for future change.',
          'Version number will be in X.Y format, where X is major version number and Y is minor version number',
          'Minor change in API which does not break client code using previous version. In such case, previous version can be kept active.',
          'Major change in API which can break client code using previous version. In such case, previous version should be expired.'],
         'The GST Developer Portal publishes an API versioning scheme in its Taxpayer API overview content (the /pages/apiportal/tpoverview.html fragment that the portal\'s /apiportal/ route renders): "API published by GST System will be versioned to accommodate for future change. Version number will be in X.Y format, where X is major version number and Y is minor version number.", with a version-usage table: a minor change "does not break client code using previous version. In such case, previous version can be kept active." and a major change "can break client code using previous version. In such case, previous version should be expired." Caveats: the cited URL is the content fragment the AngularJS portal renders client-side, reachable directly over HTTPS; the scheme states versioning rules for GST System APIs without a committed deprecation notice window; and the portal\'s API catalog endpoint (/apiportal/apiportaldetls) answered 404 to an anonymous request on 2026-12-21, so per-API version records and the version-details template\'s schema downloads are not anonymously verifiable.'),
    ],
}

# Rows removed this wave (none).
REMOVALS: dict = {}

# Excerpt updates (none).
UPDATES: dict = {}

# Hand-recorded probes and wall-dependent fetches a scheduled refresh must not clobber.
PRESERVE_IDS = {
    'gst-india-api-versioning-20261221',
}

# Fail-closed exact-URL HTTP-status replays: every URL must answer one of the expected statuses
# or nothing is written.
NEGATIVE_CHECKS = {
    'gst-india-api-versioning-20261221': [
        'https://developer.gst.gov.in/apiportal/apiportaldetls',
    ],
}

# Secondary live-marker checks that ground cross-page claims in an excerpt.
EXTRA_CHECKS = {
    'gst-india-api-versioning-20261221': [
        ('https://developer.gst.gov.in/apiportal/',
         ['GST Developer Portal', 'Taxpayer API Overview']),
    ],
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
    # protocol negotiation are served normally (verified 2026-12-08, re-verified
    # 2026-12-21, see the reachability notes).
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
            for extra_url, extra_markers in EXTRA_CHECKS.get(iid, []):
                verify(extra_url, extra_markers)
            # Markers replay on every run, including for rows already appended, so a
            # rerun checks these explicit markers for drift rather than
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
