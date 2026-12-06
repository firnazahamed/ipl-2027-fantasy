#!/usr/bin/env python3
"""Full season pages for 2020-2022 from the league's old Google Sheets.

    python3 -m pip install openpyxl        # once
    python3 scripts/import_old_seasons.py --dry-run      # build and check, upload nothing
    python3 scripts/import_old_seasons.py                # upload, then verify against the final tables

Reads data/old_sheets/<year>.xlsx (each year's sheet, downloaded as .xlsx; gitignored), the 2022
scorecards in ~/Documents/CT/Scorecards, and ESPN's 2020 and 2021 fixture lists (one ScraperAPI
request each, saved to data/raw/ and reused). Needs migration 008 (player_match_points.unsplit).
Checks before uploading: each owner's match points add up to the final table, and each week's
points match the sheet's 'Points weekly' tab (so every match is in the right week).
Safe to re-run: rows are upserted; existing players keep their names.
"""

from __future__ import annotations

import argparse
import json
import re
import sys
from collections import defaultdict
from pathlib import Path

REPO = Path(__file__).resolve().parents[1]
CT = REPO.parents[1]
sys.path[:0] = [str(REPO / "jobs"), str(REPO), str(REPO / "scripts")]
from common import Supabase, fetch_espn  # noqa: E402

from sic_engine.adapters.espn_json import extract_page_json  # noqa: E402
from sic_engine.history import Import  # noqa: E402
from sic_engine.old_seasons import SheetSeason, build_2019, build_sheet_season, read_scorecards, weeks_from_counts, weeks_from_list  # noqa: E402

SERIES = {2019: "https://www.espncricinfo.com/series/ipl-2019-1165643/match-schedule-fixtures-and-results",
          2020: "https://www.espncricinfo.com/series/ipl-2020-21-1210595/match-schedule-fixtures-and-results",
          2021: "https://www.espncricinfo.com/series/ipl-2021-1249214/match-schedule-fixtures-and-results"}
COUNT_TAB = {2020: "Matches weekly", 2021: "Matches weekly", 2022: "Match Count Weekly"}
UPLOAD_ORDER = ["seasons", "season_owners", "players", "weeks", "matches", "player_match_points",
                "lineups", "owner_match_points", "point_adjustments"]
KEYS = {"seasons": "year", "season_owners": "season,owner", "players": "id", "weeks": "season,week_no",
        "matches": "id", "player_match_points": "match_id,player_id", "lineups": "season,week_no,owner,player_id",
        "owner_match_points": "match_id,owner"}


def workbook(year: int) -> dict[str, list[list]]:
    try:
        import openpyxl
    except ImportError:
        sys.exit("Needs openpyxl:  python3 -m pip install openpyxl")
    path = REPO / "data" / "old_sheets" / f"{year}.xlsx"
    if not path.exists():
        sys.exit(f"Missing {path}: download the {year} sheet as .xlsx (File > Download > Microsoft Excel).")
    wb = openpyxl.load_workbook(path, data_only=True, read_only=True)
    return {name: [list(r) for r in wb[name].iter_rows(values_only=True)] for name in wb.sheetnames}


def espn_fixtures(year: int) -> list[dict]:
    """Every match in the season, in start order: id, start time, the two teams."""
    from load_fixtures import find_matches
    sid = re.search(r"-(\d+)/match-schedule", SERIES[year]).group(1)
    cache = REPO / "data" / "raw" / f"series_{sid}.json"
    if cache.exists():
        page = json.loads(cache.read_text())
    else:
        page = extract_page_json(fetch_espn(SERIES[year]))
        cache.parent.mkdir(parents=True, exist_ok=True)
        cache.write_text(json.dumps(page))
    found: dict = {}
    find_matches(page, sid, found)
    out = []
    for m in found.values():
        teams = [((t.get("team") or {}).get("abbreviation") or None) for t in m.get("teams") or []] + [None, None]
        out.append({"id": str(m["objectId"]), "starts_at": m["startTime"], "team1": teams[0], "team2": teams[1]})
    return sorted(out, key=lambda m: m["starts_at"])


def espn_squad_players(series: str) -> dict[str, str]:
    """ESPN id -> name for everyone in a season's squads (one request per team plus the list; saved)."""
    from sic_engine.adapters.espn_json import player_images
    sid = re.search(r"-(\d+)$", series.rstrip("/")).group(1)
    cache = REPO / "data" / "raw" / f"squad_players_{sid}.json"
    if cache.exists():
        return json.loads(cache.read_text())["names"]
    index = extract_page_json(fetch_espn(f"{series}/squads"))
    out: dict[str, str] = {}
    images: dict[str, str] = {}

    def walk(o) -> None:
        if isinstance(o, dict):
            if "objectId" in o and "longName" in o and ("playingRoles" in o or "battingStyles" in o):
                out[str(o["objectId"])] = o["longName"]
            for v in o.values():
                walk(v)
        elif isinstance(o, list):
            for v in o:
                walk(v)
    for s in index["props"]["appPageProps"]["data"]["content"]["squads"]:
        sq = s["squad"]
        page = extract_page_json(fetch_espn(f"{series}/{sq['slug']}-{sq['objectId']}/series-squads"))
        walk(page)
        images.update(player_images(page))
    cache.write_text(json.dumps({"names": out, "images": images}))
    return out


def season(year: int) -> tuple[SheetSeason, dict[str, list[list]]]:
    tabs = workbook(year)
    if year == 2022:
        ids = sorted(p.name.split("_")[0] for p in (CT / "Scorecards").glob("*_scorecard"))
        fixtures = [{"id": i} for i in ids]
        cards = read_scorecards(CT / "Scorecards", ids)
    else:
        fixtures, cards = espn_fixtures(year), None
    weeks = weeks_from_list(tabs[COUNT_TAB[year]]) or weeks_from_counts(tabs[COUNT_TAB[year]], len(fixtures))
    if len(weeks) != len(fixtures):
        sys.exit(f"{year}: {len(weeks)} matches in the sheet's week list, {len(fixtures)} fixtures")
    for m, w in zip(fixtures, weeks):
        m["week"] = w
    week_tabs = {int(n[4:]): rows for n, rows in tabs.items() if n.startswith("Week") and n[4:].isdigit()}
    return SheetSeason(year, tabs["Standings"], tabs["Points"], week_tabs, fixtures, cards), tabs


def weekly_check(year: int, tabs: dict[str, list[list]], imp: Import) -> list[str]:
    """Owner points per week from the import == the sheet's 'Points weekly' tab, summed per owner."""
    rows = tabs.get("Points weekly")
    if not rows:
        return [f"{year}: no 'Points weekly' tab to check weeks against"]
    head = [str(c or "").strip() for c in rows[0]]
    sheet: dict[tuple[str, int], int] = defaultdict(int)
    for r in rows[1:]:
        owner = str(r[0] or "").strip()
        for i, h in enumerate(head):
            if owner and h.startswith("Week") and h.endswith("_points") and r[i] not in (None, ""):
                sheet[(owner, int(h[4:-7]))] += int(round(float(r[i])))
    week_of = {m["id"]: m["week_no"] for m in imp.rows["matches"] if m["season"] == year}
    got: dict[tuple[str, int], int] = defaultdict(int)
    for r in imp.rows["owner_match_points"]:
        if r["match_id"] in week_of:
            got[(r["owner"], week_of[r["match_id"]])] += r["points"]
    keys = set(sheet) | {k for k, v in got.items() if v}
    return [f"{year} week {w} {o}: import {got.get((o, w), 0)} vs sheet {sheet.get((o, w), 0)}"
            for o, w in sorted(keys) if got.get((o, w), 0) != sheet.get((o, w), 0)]


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--dry-run", action="store_true")
    ap.add_argument("--years", default="2020,2021,2022")
    args = ap.parse_args()
    years = [int(y) for y in args.years.split(",")]

    imp, players, problems = Import(), {}, []
    merges: dict[str, str] = {}                     # placeholder id -> real ESPN id
    imp.rows.setdefault("point_adjustments", [])
    if 2019 in years:
        from sic_engine.sheets import ALIASES, Names
        known = {p["id"]: p["name"] for p in Supabase(dry_run=True).get("players", select="id,name")}
        # The 2022 notebooks' name -> ESPN id list (full names) covers players who left before 2023.
        dict_file = CT / "player_id_dict.txt"
        if dict_file.exists():
            for n, pid in re.findall(r"'([^']+)':\s*'(\d+)'", dict_file.read_text()):
                known.setdefault(pid, n)
        for pid, n in espn_squad_players("https://www.espncricinfo.com/series/ipl-2019-1165643").items():
            known.setdefault(pid, n)
        names = Names(known)
        by_key: dict[tuple[str, str], set[str]] = defaultdict(set)
        for pid, n in known.items():
            parts = n.lower().replace("-", " ").split()
            if parts and not pid.startswith("x-"):
                by_key[(parts[-1], parts[0][0])].add(pid)
        extra = {pid: n for n, pid in re.findall(r"'([^']+)':\s*'(\d+)'", dict_file.read_text())} if dict_file.exists() else {}
        for pid, n in extra.items():
            names.by_name.setdefault(n.lower(), pid)
        unmatched: list[str] = []
        real = {}                                   # exact name -> real ESPN id (never a placeholder)
        for pid, n in known.items():
            if not pid.startswith("x-"):
                real.setdefault(n.lower(), pid)

        def name_id(name: str) -> str | None:
            key = " ".join(name.split()).lower()
            key = ALIASES.get(key, key)
            if key in real:
                return real[key]
            parts = key.replace("-", " ").split()
            cands = by_key.get((parts[-1], parts[0][0]), set()) if parts else set()
            if len(cands) == 1:                    # 'Christopher Gayle' -> 'CH Gayle', one player only
                pid = next(iter(cands))
                names.by_name[key] = pid
                return pid
            if name not in unmatched:
                unmatched.append(name)
            return names.id(name)                  # a placeholder id ('x-...') until ESPN knows him
        build_2019(workbook(2019), espn_fixtures(2019), name_id, imp, players)
        for pid in list(players):                   # ESPN's spelling over the sheet's
            if not pid.startswith("x-") and pid in known:
                players[pid] = known[pid]
        merges.update({p: real[ALIASES.get(n.lower(), n.lower())] for p, n in known.items()
                       if p.startswith("x-") and ALIASES.get(n.lower(), n.lower()) in real})
        if unmatched:
            print(f"2019: {len(unmatched)} players with no ESPN id match get placeholder ids: " + ", ".join(unmatched))
    for y in [y for y in years if y != 2019]:
        s, tabs = season(y)
        build_sheet_season(s, imp, players)
        problems += weekly_check(y, tabs, imp)
    imp.rows["players"] = [{"id": pid, "name": n} for pid, n in sorted(players.items())]

    got: dict[int, dict[str, int]] = defaultdict(lambda: defaultdict(int))
    season_of = {m["id"]: m["season"] for m in imp.rows["matches"]}
    for r in imp.rows["owner_match_points"]:
        got[season_of[r["match_id"]]][r["owner"]] += r["points"]
    for a in imp.rows["point_adjustments"]:
        got[a["season"]][a["owner"]] += a["delta"]
    problems += [f"{y}: {o} {got[y][o]} vs final table {p}" for y, t in imp.expected_tables.items() for o, p in t.items() if got[y][o] != p]
    problems = imp.problems + problems

    print("Rows:", ", ".join(f"{t} {len(imp.rows.get(t, [])):,}" for t in UPLOAD_ORDER))
    for a in imp.rows["point_adjustments"]:
        print(f"  adjustment: {a['season']} {a['owner']} {a['delta']:+}")
    if problems:
        print(f"{len(problems)} problems:\n  " + "\n  ".join(problems[:60]))
        sys.exit(1)
    print("Checks: every final table and every week's points match the sheets.")

    out = REPO / "data" / "import_preview_old"
    out.mkdir(parents=True, exist_ok=True)
    for t in UPLOAD_ORDER:
        (out / f"{t}.json").write_text(json.dumps(imp.rows.get(t, []), indent=1))
    if merges:
        print(f"{len(merges)} placeholder players get their real ESPN ids: "
              + ", ".join(sorted(players.get(r, r) for r in merges.values())))
    if args.dry_run:
        print(f"Dry run: wrote {out}. Nothing uploaded.")
        return

    db = Supabase()
    if merges:
        from ingest import merge_player
        names_now = {p["id"]: p["name"] for p in db.get("players", select="id,name")}
        for old, new in merges.items():
            if new not in names_now:
                db.upsert("players", [{"id": new, "name": players.get(new) or names_now.get(old, new)}], "id")
            merge_player(db, old, new, 0)
        print(f"  merged {len(merges)} placeholder players into their ESPN ids")
    known = {p["id"] for p in db.get("players", select="id")}
    imp.rows["players"] = [p for p in imp.rows["players"] if p["id"] not in known]   # keep existing names
    ylist = ",".join(map(str, years))
    for t in UPLOAD_ORDER:
        rows = imp.rows.get(t, [])
        if t == "point_adjustments":
            for y in years:
                db.delete("point_adjustments", season=y)
            for r in rows:
                db.insert("point_adjustments", r)
        else:
            db.upsert(t, rows, KEYS[t])
        print(f"  uploaded {t}: {len(rows):,}")
    if 2019 in years:                               # photos from the 2019 squad pages, where missing
        cache = REPO / "data" / "raw" / "squad_players_1165643.json"
        imgs = json.loads(cache.read_text()).get("images", {}) if cache.exists() else {}
        have = {p["id"]: p for p in db.get("players", select="id,name,image")}
        rows = [{"id": pid, "name": have[pid]["name"], "image": img} for pid, img in imgs.items()
                if pid in have and not have[pid].get("image")]
        db.upsert("players", rows, "id")
        print(f"  photos added for {len(rows)} players from the 2019 squads")
    live = {(r["season"], r["owner"]): r["points"] for r in db.get("standings", select="season,owner,points", season=("in", years))}
    bad = [f"{y} {o}: database {live.get((y, o))} vs {p}" for y, t in imp.expected_tables.items() for o, p in t.items() if live.get((y, o)) != p]
    print("Verify FAILED:\n  " + "\n  ".join(bad) if bad else f"Verified: the database standings match the final tables for {ylist}.")
    sys.exit(1 if bad else 0)


if __name__ == "__main__":
    main()
