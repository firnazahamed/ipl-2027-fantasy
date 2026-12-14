#!/usr/bin/env python3
"""Uploads the league crests (assets/crests/*.svg, drawn by scripts/make_crests.py) to the "team-logos"
storage bucket and sets each as the logo of that team in every season from 2027 on (logos are new in
2027; older seasons never get one). A logo an owner uploaded is never replaced. Run it after loading each
season's draft. Needs migration 011, and SUPABASE_URL and SUPABASE_SECRET_KEY in .env.

    python3 scripts/load_crests.py --dry-run
    python3 scripts/load_crests.py

Safe to re-run. Teams with no crest keep the owner's latest earlier logo on the site.
"""

from __future__ import annotations

import argparse
import sys
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

REPO = Path(__file__).resolve().parents[1]
sys.path[:0] = [str(REPO / "jobs"), str(REPO / "scripts")]
from common import SSL, Supabase, setting  # noqa: E402
from make_crests import TEAMS, slug  # noqa: E402

CRESTS = REPO / "assets" / "crests"
FIRST_LOGO_SEASON = 2027  # same as web/lib/data.ts


def upload(path: str, body: bytes) -> None:
    key = setting("SUPABASE_SECRET_KEY")
    url = f"{setting('SUPABASE_URL').rstrip('/')}/storage/v1/object/team-logos/{urllib.parse.quote(path)}"
    headers = {"apikey": key, "Content-Type": "image/svg+xml", "x-upsert": "true", "Cache-Control": "3600"}
    if key.startswith("eyJ"):
        headers["Authorization"] = f"Bearer {key}"
    req = urllib.request.Request(url, data=body, method="POST", headers=headers)
    try:
        with urllib.request.urlopen(req, timeout=60, context=SSL):
            pass
    except urllib.error.HTTPError as e:
        sys.exit(f"Upload of {path} failed: HTTP {e.code}: {e.read().decode()[:300]}")


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--dry-run", action="store_true")
    args = ap.parse_args()
    db = Supabase(dry_run=args.dry_run)
    rows = db.get("season_owners", select="season,owner,team_name,logo")
    for team in TEAMS:
        file = CRESTS / f"{slug(team)}.svg"
        if not file.exists():
            sys.exit(f"{file} is missing: run scripts/make_crests.py first.")
        path = f"crests/{slug(team)}.svg"
        mine = [r for r in rows if r["team_name"] == team and r["season"] >= FIRST_LOGO_SEASON]
        todo = [r for r in mine if not r["logo"] or r["logo"].startswith("crests/")]
        print(f"{team}: {path}, seasons {', '.join(str(r['season']) for r in todo) or '(none)'}"
              + (f"; kept {len(mine) - len(todo)} owner upload(s)" if len(todo) < len(mine) else ""))
        if args.dry_run:
            continue
        upload(path, file.read_bytes())
        for r in todo:
            db.patch("season_owners", {"logo": path}, season=r["season"], owner=r["owner"])
    if args.dry_run:
        print("Dry run: nothing uploaded or changed.")


if __name__ == "__main__":
    main()
