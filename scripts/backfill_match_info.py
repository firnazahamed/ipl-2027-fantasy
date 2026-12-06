"""Fill in each past match's teams, date, venue, scores and result line from ESPNcricinfo's fixtures pages.

The 2023-2026 history came from the old apps, which kept no team names or dates; 2019-2022 had no results.
One ScraperAPI request per season, saved to data/raw/series_<id>.json so it is never fetched twice.
Needs migration 009 (the result, venue and score columns).

    python3 scripts/backfill_match_info.py --dry-run          # every season, show what would change
    python3 scripts/backfill_match_info.py 2022 2023          # just these seasons

Team 1 is the side that batted first, as elsewhere. A winner already stored is never changed; a
disagreement is reported instead.
"""

from __future__ import annotations

import argparse
import json
import re
import sys
from pathlib import Path

REPO = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(REPO))
sys.path.insert(0, str(REPO / "scripts"))

from jobs.common import DbError, Supabase, fetch_espn  # noqa: E402
from load_fixtures import find_matches  # noqa: E402
from sic_engine.adapters.espn_json import extract_page_json, match_summary  # noqa: E402

SERIES = {
    2019: "ipl-2019-1165643", 2020: "ipl-2020-21-1210595", 2021: "ipl-2021-1249214",
    2022: "indian-premier-league-2022-1298423", 2023: "indian-premier-league-2023-1345038",
    2024: "indian-premier-league-2024-1410320", 2025: "ipl-2025-1449924", 2026: "ipl-2026-1510719",
}
FIELDS = ("team1", "team2", "starts_at", "venue", "score1", "score2", "result")


def fixtures(year: int) -> dict[str, dict]:
    slug = SERIES[year]
    sid = re.search(r"-(\d+)$", slug).group(1)
    cache = REPO / "data" / "raw" / f"series_{sid}.json"
    if cache.exists():
        page = json.loads(cache.read_text())
    else:
        url = f"https://www.espncricinfo.com/series/{slug}/match-schedule-fixtures-and-results"
        page = extract_page_json(fetch_espn(url))
        cache.parent.mkdir(parents=True, exist_ok=True)
        cache.write_text(json.dumps(page))
    found: dict = {}
    find_matches(page, sid, found)
    return found


def changes(row: dict, espn: dict) -> tuple[dict, str | None]:
    """What to write for one match, and a warning if ESPN's winner disagrees with the stored one."""
    info = match_summary(espn)
    patch = {k: info[k] for k in FIELDS if info[k] and info[k] != row.get(k)}
    if "starts_at" in patch and row.get("starts_at"):
        patch.pop("starts_at")  # same moment written differently; keep what's stored
    warn = None
    if row.get("winner_team_no") is None:
        if info["winner_team_no"]:
            patch["winner_team_no"] = info["winner_team_no"]
    elif info["winner_team_no"] and info["winner_team_no"] != row["winner_team_no"]:
        warn = f"match {row['match_no']}: stored winner is team {row['winner_team_no']}, ESPN says {info['result']}"
    return patch, warn


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("years", nargs="*", type=int, default=sorted(SERIES))
    ap.add_argument("--dry-run", action="store_true")
    args = ap.parse_args()
    db = Supabase()
    try:
        db.get("matches", select="id,result", id="none")
        cols = ",venue,score1,score2,result"
    except DbError:
        if not args.dry_run:
            sys.exit("Run migration 009 first (it adds the result, venue and score columns).")
        cols = ""
    for year in args.years:
        rows = db.get("matches", season=year, order="match_no.asc",
                      select="id,match_no,team1,team2,starts_at,winner_team_no" + cols)
        espn = fixtures(year)
        missing = [r["match_no"] for r in rows if r["id"] not in espn]
        planned = [(r, *changes(r, espn[r["id"]])) for r in rows if r["id"] in espn]
        for _, _, w in planned:
            if w:
                print("  check:", w)
        todo = [(r, p) for r, p, _ in planned if p]
        print(f"{year}: {len(rows)} matches, {len(todo)} to update"
              + (f", {len(missing)} not on ESPN's page (matches {missing[:8]})" if missing else ""))
        if todo:
            r, p = todo[0]
            print(f"  e.g. match {r['match_no']}: {p}")
        if not args.dry_run:
            for r, p in todo:
                db.patch("matches", p, id=r["id"])
    if not args.dry_run:
        print("Done. The site shows it within 5 minutes.")


if __name__ == "__main__":
    main()
