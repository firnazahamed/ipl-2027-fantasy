#!/usr/bin/env python3
"""Save ESPNcricinfo scorecard data for 2026 matches into data/raw/ (gitignored),
so the ESPN adapter can be checked against the points the 2026 app stored.

Run on your Mac (needs internet; Python 3.11+, standard library + certifi):
    cd ~/Documents/CT/Summer-2027/sic-2027
    python3 scripts/fetch_espn_sample.py 1529290 1529300     # any 2026 match ids

Reads SCRAPER_API_KEY from the environment or ./.env and never prints it.
One ScraperAPI request per match. Then run:  python3 -m pytest tests/test_espn_json.py
"""

from __future__ import annotations

import json
import os
import ssl
import sys
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

REPO = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(REPO))

from sic_engine.adapters.espn_json import ShapeChanged, extract_page_json, match_state, parse_match  # noqa: E402

SERIES_ID = 8048  # IPL 2026 on ESPNcricinfo
OUT = REPO / "data" / "raw"

# python.org installs on macOS often lack root certificates. Use certifi's
# bundle when present (it ships with `requests`, which the 2026 app used).
try:
    import certifi
    SSL_CONTEXT = ssl.create_default_context(cafile=certifi.where())
except ImportError:
    SSL_CONTEXT = ssl.create_default_context()


def api_key() -> str:
    key = os.environ.get("SCRAPER_API_KEY", "").strip()
    env = REPO / ".env"
    if not key and env.exists():
        for line in env.read_text().splitlines():
            if line.strip().startswith("SCRAPER_API_KEY="):
                key = line.split("=", 1)[1].split("#")[0].strip().strip("'\"")
    if not key:
        sys.exit("SCRAPER_API_KEY not found in the environment or .env")
    return key


def fetch(url: str, key: str) -> tuple[int, bytes]:
    proxied = "https://api.scraperapi.com/?" + urllib.parse.urlencode({"api_key": key, "url": url})
    try:
        with urllib.request.urlopen(proxied, timeout=90, context=SSL_CONTEXT) as resp:
            return resp.status, resp.read()
    except urllib.error.HTTPError as e:
        return e.code, e.read()
    except Exception as e:  # network errors
        if "CERTIFICATE_VERIFY_FAILED" in str(e):
            sys.exit("SSL certificates missing for this Python. Run:  python3 -m pip install certifi\n"
                     "(or double-click 'Install Certificates.command' in /Applications/Python 3.x/), then retry.")
        return 0, type(e).__name__.encode()


def main(match_ids: list[str]) -> None:
    key = api_key()
    OUT.mkdir(parents=True, exist_ok=True)
    for mid in match_ids:
        status, body = fetch(f"https://www.espncricinfo.com/series/{SERIES_ID}/scorecard/{mid}", key)
        try:
            page = extract_page_json(body)
            m = parse_match(page)
        except (ShapeChanged, ValueError) as e:
            print(f"{mid}: HTTP {status}, {len(body):,} bytes, could not read scorecard ({e})")
            continue
        (OUT / f"{mid}_page.json").write_text(json.dumps(page))
        print(f"{mid}: saved. state={match_state(page)}, {len(m.players)} players, "
              f"{len(m.batting)} batted, {len(m.bowling)} bowled, {len(m.fielding)} fielding credits")
    print(f"\nNext: python3 -m pytest tests/test_espn_json.py")


if __name__ == "__main__":
    main(sys.argv[1:] or ["1529290"])
