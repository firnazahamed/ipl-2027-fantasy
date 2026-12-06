#!/usr/bin/env python3
"""Player headshots from a season's ESPNcricinfo squad pages (one ScraperAPI request per team,
plus one for the list of squads). Only players already in the database are updated.

    python3 scripts/load_player_images.py https://www.espncricinfo.com/series/ipl-2026-1510719 --dry-run
    python3 scripts/load_player_images.py https://www.espncricinfo.com/series/ipl-2026-1510719

Safe to re-run; newer seasons' photos replace older ones, so run the oldest season first.
The scoring job also saves the photo of any player it meets in a scorecard.
Needs SUPABASE_URL, SUPABASE_SECRET_KEY and SCRAPER_API_KEY in .env.
"""

from __future__ import annotations

import argparse
import sys
from pathlib import Path

REPO = Path(__file__).resolve().parents[1]
sys.path[:0] = [str(REPO / "jobs"), str(REPO)]
from common import Supabase, fetch_espn  # noqa: E402

from sic_engine.adapters.espn_json import extract_page_json, player_images  # noqa: E402


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("series", help="the series page, e.g. https://www.espncricinfo.com/series/ipl-2026-1510719")
    ap.add_argument("--dry-run", action="store_true")
    args = ap.parse_args()
    base = args.series.rstrip("/").split("/squads")[0]

    index = extract_page_json(fetch_espn(f"{base}/squads"))
    squads = [s["squad"] for s in index["props"]["appPageProps"]["data"]["content"]["squads"]]
    images: dict[str, str] = {}
    for sq in squads:
        page = extract_page_json(fetch_espn(f"{base}/{sq['slug']}-{sq['objectId']}/series-squads"))
        found = player_images(page)
        images.update(found)
        print(f"  {sq.get('teamName') or sq['slug']}: {len(found)} photos")

    db = Supabase(dry_run=args.dry_run)
    known = {p["id"]: p.get("image") for p in db.get("players", select="id,name,image")}
    names = {p["id"]: p["name"] for p in db.get("players", select="id,name")}
    rows = [{"id": pid, "name": names[pid], "image": img} for pid, img in images.items()
            if pid in known and known[pid] != img]
    db.upsert("players", rows, "id")
    print(f"{len(images)} photos found, {len(rows)} players updated, "
          f"{sum(1 for p in images if p not in known)} not in the database (skipped).")
    if args.dry_run:
        print("Dry run: nothing written.")


if __name__ == "__main__":
    main()
