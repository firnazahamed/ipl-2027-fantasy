#!/usr/bin/env python3
"""A throwaway practice season (2099) built from 2026, to try the site for real before 2027.

    python3 scripts/practice_season.py            # create it (or --reset to start it over)
    python3 scripts/practice_season.py --delete   # remove every trace of it

What you get:
  * The 2026 owners, team names, players, roles and prices; every owner's squad is
    their 2026 week-1 squad, and everyone else is in the unsold pool.
  * Week 1, already played: 2026's week-1 matches, points and lineups. The script runs the
    scoring job once, so bench subs are made and owner points are worked out. Undo a sub
    on /admin, then run `python3 jobs/ingest.py` to see the job pick the next bench player.
  * Weeks 2 and 3, open: 2026's matches for those weeks, moved to start 7 and 14 days
    from now. Pick a lineup on /me, propose a trade and approve it on /admin.

It is the only live season while it exists, so the home page, /me and /admin show it.
Practice match ids start with "p-", so they never touch the real 2026 matches.
Needs SUPABASE_URL and SUPABASE_SECRET_KEY in .env.
"""

from __future__ import annotations

import argparse
import json
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path[:0] = [str(ROOT / "jobs"), str(ROOT)]
from common import Supabase  # noqa: E402

import ingest  # noqa: E402  (jobs/ingest.py)

YEAR, FROM = 2099, 2026
NOTE = "practice"
WEEKS = (1, 2, 3)


def ts(s: str) -> datetime:
    return datetime.fromisoformat(s.replace("Z", "+00:00"))


def hour(d: datetime) -> datetime:
    return d.replace(minute=0, second=0, microsecond=0)


def start_times(matches: list[dict]) -> dict[str, datetime]:
    """The history has no start times; take them from the 2026 ESPN page that
    load_fixtures.py saves, or else space each week's matches a day apart from Saturday."""
    raw = ROOT / "data" / "raw" / "series_1510719.json"
    found: dict = {}
    if raw.exists():
        sys.path.insert(0, str(ROOT / "scripts"))
        from load_fixtures import find_matches
        find_matches(json.loads(raw.read_text()), "1510719", found)
    out, day = {}, datetime(2026, 3, 28, 14, tzinfo=timezone.utc)
    for m in sorted(matches, key=lambda m: m["match_no"]):
        n = sum(1 for x in matches if x["week_no"] == m["week_no"] and x["match_no"] < m["match_no"])
        guess = day + timedelta(weeks=m["week_no"] - 1, hours=n * 18)
        out[m["id"]] = ts(found[m["id"]]["startTime"]) if m["id"] in found else guess
    return out


def delete(db: Supabase) -> None:
    season = db.get("seasons", year=YEAR)
    if not season:
        print(f"No {YEAR} season: nothing to delete.")
        return
    if season[0].get("notes") != NOTE:
        sys.exit(f"Season {YEAR} is not marked as the practice season; not touching it.")
    # Children first: these point at weeks, matches or trades without cascading.
    for table in ("sub_overrides", "squad_players", "trades", "point_adjustments", "lineups", "matches"):
        db.delete(table, season=YEAR)
    db.delete("seasons", year=YEAR)   # weeks, season_owners and season_players go with it
    print(f"Practice season {YEAR} deleted.")


def create(db: Supabase) -> None:
    if db.get("seasons", year=YEAR):
        sys.exit(f"Season {YEAR} already exists. Use --reset to start it over, or --delete.")
    live = [s["year"] for s in db.get("seasons", select="year,status") if s["status"] == "live"]
    if live:
        sys.exit(f"Season {live[0]} is live; a practice season would get in its way.")
    src = db.get("seasons", year=FROM)[0]
    now = datetime.now(timezone.utc)

    matches = [m for m in db.get("matches", season=FROM) if m["week_no"] in WEEKS]
    when = start_times(matches)
    for m in matches:
        m["starts_at"] = when[m["id"]].isoformat()
    first = {w: min(ts(m["starts_at"]) for m in matches if m["week_no"] == w) for w in WEEKS}
    last1 = max(ts(m["starts_at"]) for m in matches if m["week_no"] == 1)
    played_shift = hour(now - timedelta(days=1)) - hour(last1)          # week 1 ended yesterday
    open_shift = hour(now + timedelta(days=7)) - hour(first[2])         # week 2 locks in 7 days

    db.upsert("seasons", [{"year": YEAR, "competition": src["competition"], "status": "live", "rules": src["rules"],
                           "notes": NOTE}], "year")
    db.upsert("season_owners", [{**r, "season": YEAR} for r in db.get("season_owners", season=FROM)], "season,owner")
    db.upsert("weeks", [{"season": YEAR, "week_no": w, "label": f"Week {w}",
                         "lock_at": (first[w] + (played_shift if w == 1 else open_shift)).isoformat()} for w in WEEKS],
              "season,week_no")

    lineup = db.get("lineups", season=FROM, week_no=1)
    owned = {l["player_id"] for l in lineup}
    db.upsert("season_players", [{**r, "season": YEAR, "in_unsold_pool": r["player_id"] not in owned}
                                 for r in db.get("season_players", season=FROM)], "season,player_id")
    db.upsert("squad_players", [{"season": YEAR, "owner": l["owner"], "player_id": l["player_id"], "from_week": 1,
                                 "how": "draft"} for l in lineup], "season,player_id,from_week")

    rows = []
    for m in matches:
        played = m["week_no"] == 1
        row = {k: m[k] for k in ("match_no", "week_no", "team1", "team2", "venue")}
        row.update(id=f"p-{m['id']}", season=YEAR, starts_at=(ts(m["starts_at"]) + (played_shift if played else open_shift)).isoformat(),
                   status=m["status"] if played else "scheduled",
                   winner_team_no=m["winner_team_no"] if played else None,
                   player_of_match=m["player_of_match"] if played else None)
        rows.append(row)
    db.upsert("matches", rows, "id")
    week1 = [m["id"] for m in matches if m["week_no"] == 1]
    pts = db.get("player_match_points", match_id=("in", week1),
                 select="match_id,player_id,team_no,batting,bowling,fielding,bonus,breakdown")
    db.upsert("player_match_points", [{**p, "match_id": f"p-{p['match_id']}"} for p in pts], "match_id,player_id")

    # Week-1 lineups as the owners sent them; the scoring job makes the bench subs.
    db.upsert("lineups", [{"season": YEAR, "week_no": 1, "owner": l["owner"], "player_id": l["player_id"],
                           "slot": "BENCH" if l["slot"] == "SUB" else l["slot"], "position": l["position"]}
                          for l in lineup], "season,week_no,owner,player_id")

    out = ingest.run(db, datetime.now(timezone.utc))
    subs = [x for x in out["log"] if "sub in" in x]
    print(f"Practice season {YEAR} is live: {len({l['owner'] for l in lineup})} owners, {len(rows)} matches "
          f"(week 1 played, weeks 2-3 open)")
    print(f"  week 1: {len(pts)} player scores, {len(subs)} bench subs, {out['owner_rows_changed']} owner-match rows")
    print(f"  week 2 locks {first[2] + open_shift:%a %d %b %H:%M} UTC, week 3 {first[3] + open_shift:%a %d %b %H:%M} UTC")
    print(f"  {sum(r['player_id'] not in owned for r in db.get('season_players', season=YEAR))} players in the unsold pool")
    for line in out["log"]:
        if "refresh" in line:
            print(f"  {line}")
    print(f"Delete it with: python3 scripts/practice_season.py --delete")


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    g = ap.add_mutually_exclusive_group()
    g.add_argument("--delete", action="store_true", help="remove the practice season")
    g.add_argument("--reset", action="store_true", help="delete it, then create it again")
    args = ap.parse_args()
    db = Supabase()
    if args.delete or args.reset:
        delete(db)
    if not args.delete:
        create(db)


if __name__ == "__main__":
    main()
