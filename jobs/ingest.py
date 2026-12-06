#!/usr/bin/env python3
"""The 2027 scoring job. Run it every 15-30 minutes on match days (Cloud Run job +
Cloud Scheduler); every run is safe to repeat.

Each run:
  1. Scores finished matches: fetches ESPNcricinfo's scorecard (through ScraperAPI),
     scores it with the engine and stores every player's points and scorecard detail.
  2. Fills in lineups for owners who didn't send one before a week locked: last week's
     lineup carries over, with traded-in players taking the traded-out players' slots.
  3. Once all of a week's matches are in, applies bench subs (skipping any the
     admin undid), then works out every owner's points for every match.
  4. Logs the run, and tells the website to refresh.

    python3 jobs/ingest.py --dry-run     # read and compute, write nothing, print what would change
    python3 jobs/ingest.py               # the real thing
"""

from __future__ import annotations

import argparse
import json
import sys
from collections import defaultdict
from datetime import datetime, timedelta, timezone
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from common import Supabase, fetch_espn, tell_site_to_refresh  # noqa: E402

from sic_engine.adapters.espn_json import ShapeChanged, extract_page_json, match_state, parse_match, player_images  # noqa: E402
from sic_engine.ingest import OwnerWeek, owner_match_rows, player_rows  # noqa: E402
from sic_engine.rules import load_rules  # noqa: E402
from sic_engine.scoring import score_match  # noqa: E402
from sic_engine.subs import Info, week_subs  # noqa: E402

DONE = {"complete", "abandoned"}
SCORE_AFTER = timedelta(hours=3, minutes=30)   # a T20 is usually over by then
ORDER = {"C": 0, "VC": 1, "XI": 2}


def ts(s: str | None) -> datetime | None:
    return datetime.fromisoformat(s.replace("Z", "+00:00")) if s else None


def norm(name: str) -> str:
    return " ".join(name.lower().replace("-", " ").split())


# ── 1. Score finished matches ────────────────────────────────────────────────

def score_due(db: Supabase, season: dict, rules, now: datetime, fetch, limit: int, log: list) -> int:
    matches = db.get("matches", season=season["year"], order="match_no.asc")
    due = [m for m in matches if m["status"] in ("scheduled", "live") and ts(m.get("starts_at"))
           and ts(m["starts_at"]) + SCORE_AFTER <= now][:limit]
    if not due:
        return 0
    players = {p["id"]: p["name"] for p in db.get("players", select="id,name")}
    placeholders = {norm(n): pid for pid, n in players.items() if pid.startswith("x-")}
    series = season.get("espn_series_id") or "ipl"
    scored = 0
    photos: set[str] | None = None
    for m in due:
        try:
            page = extract_page_json(fetch(f"https://www.espncricinfo.com/series/{series}/scorecard/{m['id']}"))
            meta = page["props"]["appPageProps"]["data"]["match"]
        except (ShapeChanged, KeyError, RuntimeError, ValueError) as e:
            log.append(f"match {m['match_no']} ({m['id']}): could not read the scorecard ({e})")
            continue
        if meta.get("isCancelled") or str(meta.get("status", "")).upper() in ("ABANDONED", "NO RESULT", "CANCELLED"):
            # As in 2026: named XIs get a zero row, so they count as having played (no bench sub for them).
            zero = []
            for side_no, side in enumerate(page["props"]["appPageProps"]["data"].get("content", {}).get("matchPlayers", {}).get("teamPlayers", []), 1):
                for entry in side.get("players", []):
                    pl = entry["player"]
                    pid = str(pl["objectId"])
                    if pid not in players:
                        db.upsert("players", [{"id": pid, "name": pl.get("longName", pid)}], "id")
                        players[pid] = pl.get("longName", pid)
                    zero.append({"match_id": m["id"], "player_id": pid, "team_no": side_no, "batting": 0, "bowling": 0,
                                 "fielding": 0, "bonus": 0, "breakdown": None})
            db.upsert("player_match_points", zero, "match_id,player_id")
            db.patch("matches", {"status": "abandoned"}, id=m["id"])
            log.append(f"match {m['match_no']}: abandoned ({meta.get('statusText')})")
            scored += 1
            continue
        if match_state(page) != "POST":
            if m["status"] != "live":
                db.patch("matches", {"status": "live"}, id=m["id"])
            log.append(f"match {m['match_no']}: not finished yet ({meta.get('statusText') or match_state(page)})")
            continue
        mi = parse_match(page)
        result = score_match(mi, rules)
        # New players: take over a draft placeholder ("x-...") with the same name, if there is one.
        for p in mi.players:
            if p.player_id in players:
                continue
            ph = placeholders.pop(norm(p.name), None)
            db.upsert("players", [{"id": p.player_id, "name": p.name}], "id")
            players[p.player_id] = p.name
            if ph:
                merge_player(db, ph, p.player_id, season["year"])
                log.append(f"linked {p.name}: {ph} -> {p.player_id}")
        db.upsert("player_match_points", player_rows(mi, result), "match_id,player_id")
        # Photos for players who don't have one yet (draft picks ESPN hadn't listed, new call-ups).
        if photos is None:
            photos = {p["id"] for p in db.get("players", select="id", image=("not.is", "null"))}
        new_photos = [{"id": pid, "name": players[pid], "image": img} for pid, img in player_images(page).items()
                      if pid in players and pid not in photos]
        db.upsert("players", new_photos, "id")
        photos.update(r["id"] for r in new_photos)
        abbrev = {}
        for t in meta.get("teams", []):
            abbrev[t["team"]["id"]] = t["team"].get("abbreviation")
        sides = [inn["team"]["id"] for inn in page["props"]["appPageProps"]["data"]["content"]["innings"]]
        sides = list(dict.fromkeys(sides + list(abbrev)))
        db.patch("matches", {"status": "complete", "winner_team_no": mi.winner_team, "player_of_match": mi.player_of_match_id,
                             "team1": abbrev.get(sides[0]) if sides else m.get("team1"),
                             "team2": abbrev.get(sides[1]) if len(sides) > 1 else m.get("team2")}, id=m["id"])
        if result.unmatched_fielders:
            log.append(f"match {m['match_no']}: check fielders {result.unmatched_fielders}")
        log.append(f"match {m['match_no']}: scored ({meta.get('statusText')})")
        scored += 1
    return scored


def merge_player(db: Supabase, old: str, new: str, season: int) -> None:
    """Move every reference from a draft placeholder id to the real ESPN id."""
    for table in ("season_players", "squad_players", "lineups", "trade_items", "player_seasons", "sub_overrides"):
        db.patch(table, {"player_id": new}, player_id=old)
    db.delete("players", id=old)


# ── 2. Carry lineups over for owners who didn't send one ─────────────────────

def squad_for(squad: list[dict], owner: str, week: int) -> list[str]:
    return [r["player_id"] for r in squad if r["owner"] == owner and r["from_week"] <= week
            and (r["to_week"] is None or r["to_week"] >= week)]


def carried_lineup(prev: list[dict], squad: list[str], owner: str, season: int, week: int) -> list[dict]:
    """Last week's slots, with players who left the squad replaced by the ones who joined."""
    prev = sorted(prev, key=lambda l: l["position"])
    joined = [p for p in squad if p not in {l["player_id"] for l in prev}]
    rows, used = [], set()
    for l in prev:
        pid = l["player_id"] if l["player_id"] in squad else (joined.pop(0) if joined else None)
        if pid is None or pid in used:
            continue
        used.add(pid)
        slot = "BENCH" if l["slot"] == "SUB" else l["slot"]
        rows.append({"season": season, "week_no": week, "owner": owner, "player_id": pid, "slot": slot, "position": l["position"]})
    for pid in squad:
        if pid not in used:
            rows.append({"season": season, "week_no": week, "owner": owner, "player_id": pid, "slot": "BENCH",
                         "position": 15 + len([r for r in rows if r["slot"] == "BENCH"])})
    return rows


def carry_forward(db: Supabase, season: int, weeks: list[dict], owners: list[str], lineups: list[dict],
                  squad: list[dict], now: datetime, log: list) -> bool:
    changed = False
    by = defaultdict(list)
    for l in lineups:
        by[(l["week_no"], l["owner"])].append(l)
    for w in sorted(weeks, key=lambda w: w["week_no"]):
        if not w.get("lock_at") or ts(w["lock_at"]) > now:
            continue
        for owner in owners:
            if by[(w["week_no"], owner)]:
                continue
            prev_week = max((k[0] for k in by if k[1] == owner and k[0] < w["week_no"] and by[k]), default=None)
            if prev_week is None:
                continue
            rows = carried_lineup(by[(prev_week, owner)], squad_for(squad, owner, w["week_no"]), owner, season, w["week_no"])
            db.upsert("lineups", rows, "season,week_no,owner,player_id")
            by[(w["week_no"], owner)] = rows
            lineups.extend(rows)
            log.append(f"week {w['week_no']}: {owner} sent no lineup, week {prev_week}'s carried over")
            changed = True
    return changed


# ── 3. Bench subs and owner points ───────────────────────────────────────────

def settle(db: Supabase, season: int, rules, matches: list[dict], weeks: list[dict], owners: list[str],
           lineups: list[dict], now: datetime, log: list) -> int:
    done = [m for m in matches if m["status"] in DONE]
    if not done:
        return 0
    points = db.get("player_match_points", select="match_id,player_id,total", match_id=("in", [m["id"] for m in done]))
    totals = defaultdict(dict)
    for p in points:
        totals[p["match_id"]][p["player_id"]] = p["total"]
    info = {r["player_id"]: Info(r.get("role"), bool(r.get("overseas")))
            for r in db.get("season_players", season=season, select="player_id,role,overseas")}
    blocked = defaultdict(set)
    for o in db.get("sub_overrides", season=season):
        blocked[(o["week_no"], o["owner"])].add(o["player_id"])
    existing = {(r["match_id"], r["owner"]): r for r in db.get("owner_match_points", select="match_id,owner,points,lines",
                                                                match_id=("in", [m["id"] for m in done]))}
    by = defaultdict(list)
    for l in lineups:
        by[(l["week_no"], l["owner"])].append(l)

    changed_rows = []
    for w in weeks:
        wk = w["week_no"]
        week_matches = [m for m in matches if m["week_no"] == wk]
        if not week_matches or not any(m["status"] in DONE for m in week_matches):
            continue
        finished = all(m["status"] in DONE for m in week_matches)
        played, raw = set(), defaultdict(int)
        for m in week_matches:
            for pid, t in totals.get(m["id"], {}).items():
                played.add(pid)
                raw[pid] += t
        ows = []
        for owner in owners:
            rows = by[(wk, owner)]
            xi = [l["player_id"] for l in sorted((l for l in rows if l["slot"] in ORDER), key=lambda l: (ORDER[l["slot"]], l["position"]))]
            bench = [l["player_id"] for l in rows if l["slot"] in ("BENCH", "SUB")]
            subs = [p for _, p in week_subs(xi, bench, played, raw, info, rules.lineup, frozenset(blocked[(wk, owner)]))] if finished else []
            for l in rows:   # make the stored slots match: chosen subs SUB, other bench BENCH
                want = "SUB" if l["player_id"] in subs else ("BENCH" if l["slot"] in ("BENCH", "SUB") else l["slot"])
                if want != l["slot"]:
                    db.patch("lineups", {"slot": want}, season=season, week_no=wk, owner=owner, player_id=l["player_id"])
                    if want == "SUB":
                        log.append(f"week {wk}: {owner} sub in {l['player_id']}")
                    l["slot"] = want
            ows.append(OwnerWeek(owner, xi, subs))
        for m in week_matches:
            if m["status"] not in DONE:
                continue
            for row in owner_match_rows(m["id"], totals.get(m["id"], {}), ows, rules.lineup):
                old = existing.get((m["id"], row["owner"]))
                if not old or old["points"] != row["points"] or (old.get("lines") or {}) != row["lines"]:
                    changed_rows.append(row)
    db.upsert("owner_match_points", changed_rows, "match_id,owner")
    return len(changed_rows)


# ── The run ──────────────────────────────────────────────────────────────────

def run(db: Supabase, now: datetime, fetch=fetch_espn, limit: int = 6) -> dict:
    started = now
    log: list[str] = []
    seasons = [s for s in db.get("seasons") if s["status"] == "live"]
    if not seasons:
        return {"status": "idle", "log": ["no live season"]}
    season = max(seasons, key=lambda s: s["year"])
    year = season["year"]
    try:
        rules = load_rules(f"rules_{year}")
    except FileNotFoundError:
        rules = load_rules("rules_2027")
    scored = score_due(db, season, rules, now, fetch, limit, log)
    matches = db.get("matches", season=year)
    weeks = db.get("weeks", season=year)
    owners = [r["owner"] for r in db.get("season_owners", season=year)]
    lineups = db.get("lineups", season=year)
    squad = db.get("squad_players", season=year)
    carried = carry_forward(db, year, weeks, owners, lineups, squad, now, log)
    changed = settle(db, year, rules, matches, weeks, owners, lineups, now, log)
    if scored or carried or changed:
        log.append(tell_site_to_refresh() if not db.dry_run else "would refresh the site")
    summary = {"status": "ok", "season": year, "matches_scored": scored, "owner_rows_changed": changed, "log": log}
    if not db.dry_run:
        db.insert("ingest_runs", {"started_at": started.isoformat(), "finished_at": datetime.now(timezone.utc).isoformat(),
                                  "status": "ok", "matches_scored": scored, "detail": {"log": log[-50:], "owner_rows_changed": changed}})
    return summary


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--dry-run", action="store_true", help="compute everything, write nothing")
    ap.add_argument("--limit", type=int, default=6, help="most matches to fetch in one run")
    args = ap.parse_args()
    db = Supabase(dry_run=args.dry_run)
    try:
        out = run(db, datetime.now(timezone.utc), limit=args.limit)
    except Exception as e:
        if not args.dry_run:
            try:
                db.insert("ingest_runs", {"finished_at": datetime.now(timezone.utc).isoformat(), "status": "error",
                                          "detail": {"error": f"{type(e).__name__}: {e}"[:500]}})
            except Exception:
                pass
        raise
    print(json.dumps(out, indent=1))
    if args.dry_run:
        print("\nWould write:\n  " + "\n  ".join(db.writes or ["nothing"]))


if __name__ == "__main__":
    main()
