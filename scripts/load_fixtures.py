#!/usr/bin/env python3
"""Load a season's fixtures from ESPNcricinfo: the season, its weeks (Saturday to Friday
on Indian dates, playoffs apart) with each week's lock at its first match, and every match.

    python3 scripts/load_fixtures.py 2027 https://www.espncricinfo.com/series/ipl-2027-XXXXXXX/match-schedule-fixtures-and-results --dry-run
    python3 scripts/load_fixtures.py 2027 <same url>

Safe to re-run when ESPN moves a match: weeks and lock times are worked out again, and
matches already scored keep their status. Saves the raw page to data/raw/ for checking.
Needs SUPABASE_URL, SUPABASE_SECRET_KEY and SCRAPER_API_KEY in .env.
"""

from __future__ import annotations

import argparse
import json
import re
import sys
from dataclasses import asdict
from datetime import datetime
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "jobs"))
from common import REPO, Supabase, fetch_espn  # noqa: E402

from sic_engine.adapters.espn_json import extract_page_json  # noqa: E402
from sic_engine.ingest import PLAYOFF_WORDS, Fixture, assign_weeks  # noqa: E402
from sic_engine.rules import load_rules  # noqa: E402


def find_matches(obj, series_id: str | None, out: dict) -> None:
    """Every match-like object in the page (ESPN nests them differently on different pages)."""
    if isinstance(obj, dict):
        if {"objectId", "startTime", "teams", "title"} <= obj.keys():
            sid = str((obj.get("series") or {}).get("objectId") or "")
            if not series_id or not sid or sid == series_id:
                out[str(obj["objectId"])] = obj
        for v in obj.values():
            find_matches(v, series_id, out)
    elif isinstance(obj, list):
        for v in obj:
            find_matches(v, series_id, out)


def to_fixture(m: dict) -> Fixture:
    teams = [((t.get("team") or {}).get("abbreviation") or None) for t in m.get("teams") or []]
    teams = [None if (t or "").upper() in ("TBA", "TBC", "") else t for t in teams] + [None, None]
    return Fixture(str(m["objectId"]), datetime.fromisoformat(m["startTime"].replace("Z", "+00:00")), m.get("title") or "", teams[0], teams[1])


def match_no(title: str, fallback: int) -> int:
    m = re.match(r"(\d+)(st|nd|rd|th) Match", title or "")
    return int(m.group(1)) if m else fallback


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("year", type=int)
    ap.add_argument("url", help="the series' 'Fixtures and results' page on ESPNcricinfo")
    ap.add_argument("--dry-run", action="store_true")
    args = ap.parse_args()

    sid = (re.search(r"-(\d+)(?:/|$)", args.url.split("/series/")[-1]) or [None, None])[1]
    page = extract_page_json(fetch_espn(args.url))
    raw = REPO / "data" / "raw"
    raw.mkdir(parents=True, exist_ok=True)
    (raw / f"series_{sid or args.year}.json").write_text(json.dumps(page))
    found: dict = {}
    find_matches(page, sid, found)
    if not found:
        sys.exit("No matches found on that page. Check the URL (it should be the 'Fixtures and results' page).")
    fixtures = sorted((to_fixture(m) for m in found.values()), key=lambda f: f.starts_at)
    week, lock = assign_weeks(fixtures)

    db = Supabase(dry_run=args.dry_run)
    existing = {m["id"]: m for m in db.get("matches", season=args.year)}
    season = db.get("seasons", year=args.year)
    rules = load_rules(f"rules_{args.year}") if (REPO / "config" / f"rules_{args.year}.toml").exists() else load_rules("rules_2027")
    db.upsert("seasons", [{"year": args.year, "competition": "IPL", "status": season[0]["status"] if season else "setup",
                           "rules": json.loads(json.dumps(asdict(rules))), "espn_series_id": sid}], "year")
    playoff_weeks = {week[f.match_id] for f in fixtures if any(x in f.title.lower() for x in PLAYOFF_WORDS)}
    db.upsert("weeks", [{"season": args.year, "week_no": w, "label": "Playoffs" if w in playoff_weeks else f"Week {w}",
                         "lock_at": lock[w].isoformat()} for w in sorted(lock)], "season,week_no")
    rows = []
    for i, f in enumerate(fixtures, start=1):
        old = existing.get(f.match_id, {})
        rows.append({"id": f.match_id, "season": args.year, "match_no": match_no(f.title, i), "week_no": week[f.match_id],
                     "status": old.get("status", "scheduled"), "starts_at": f.starts_at.isoformat(),
                     "team1": old.get("team1") if old.get("status") == "complete" else f.team1,
                     "team2": old.get("team2") if old.get("status") == "complete" else f.team2})
    db.upsert("matches", rows, "id")

    print(f"{len(fixtures)} matches in {len(lock)} weeks (series {sid}).")
    for w in sorted(lock):
        n = sum(1 for v in week.values() if v == w)
        print(f"  week {w}: {n:2} matches, locks {lock[w]:%a %d %b %H:%M} UTC")
    if args.dry_run:
        print("Dry run: nothing written. Would write:\n  " + "\n  ".join(db.writes))


if __name__ == "__main__":
    main()
