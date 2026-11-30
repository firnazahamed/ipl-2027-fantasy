"""Build database rows for past seasons (2023-2026) from the old apps' files.

History is imported AS SCORED AT THE TIME: rules changed between seasons
(e.g. maidens were 25 points before 2026, and vice-captains arrived in 2026),
so stored points are the record, not a rescore. Checks make sure the import
reproduces each season's final table.
"""

from __future__ import annotations

import csv
import json
import runpy
from dataclasses import asdict, dataclass, field
from pathlib import Path

# Season folder inside Documents/CT, and whether that season had a vice-captain.
SEASONS = {
    2023: ("Summer-2023/cricket-fantasy-app", False),
    2024: ("Summer-2024/ipl-2024-fantasy", False),
    2025: ("Summer-2025/ipl-2025-fantasy", False),
    2026: ("Summer-2026/ipl-2026-fantasy", True),
}

# Honour board from the 2026 app (pages/10_Honour_board.py). Ashkay = Ash.
HONOURS = {
    "IPL": {
        2018: ("Ash", "Mabbu", "Bhar"), 2019: ("Mabbu", "Bhar", "Shar"), 2020: ("Saju", "Siddhu", "Srini"),
        2021: ("Saju", "Srini", "Firi"), 2022: ("Firi", "Bhar", "Saju"), 2023: ("Firi", "Srini", "Ash"),
        2024: ("Vaithy", "Ash", "Abhi"), 2025: ("Srini", "Mabbu", "Firi"), 2026: ("Srini", "Firi", "Ash"),
    },
    "WC": {2019: ("Ash", "Srini", "Shar"), 2023: ("Bhar", "Firi", "Ash")},
}

TABLE_ORDER = ["owners", "seasons", "season_owners", "players", "weeks", "matches",
               "player_match_points", "lineups", "owner_match_points", "point_adjustments", "honours"]


def _i(v) -> int:
    return int(float(v)) if v not in ("", None) else 0


@dataclass
class Import:
    rows: dict[str, list[dict]] = field(default_factory=lambda: {t: [] for t in TABLE_ORDER})
    problems: list[str] = field(default_factory=list)
    expected_tables: dict[int, dict[str, int]] = field(default_factory=dict)

    def counts(self) -> dict[str, int]:
        return {t: len(r) for t, r in self.rows.items()}


def _f(v):
    try:
        return round(float(v), 2)
    except (TypeError, ValueError):
        return None


def _stats(r: dict) -> dict | None:
    """Raw scorecard figures + point components, as the scorecard page shows them."""
    if "batting_points" not in r:
        return None
    out: dict = {}
    if r.get("Desc") not in (None, "", "0", "0.0"):
        out["bat"] = {"pos": _i(r.get("index")), "how": r["Desc"], "r": _i(r.get("Runs_batting")), "b": _i(r.get("Balls_batting")),
                      "4s": _i(r.get("4s", r.get("4s_batting"))), "6s": _i(r.get("6s", r.get("6s_batting"))),
                      "sr": _f(r.get("SR")),
                      "pts": [_i(r.get(f"{k}_points_batting")) for k in ("base", "pace", "milestone", "impact")]}
    if r.get("Overs") not in (None, "", "0", "0.0"):
        out["bowl"] = {"o": r["Overs"], "m": _i(r.get("Maidens")), "r": _i(r.get("Runs_bowling")),
                       "w": _i(r.get("Wickets")), "econ": _f(r.get("Econ")), "dots": _i(r.get("Dots")),
                       "wd": _i(r.get("Wd")), "nb": _i(r.get("Nb")),
                       "pts": [_i(r.get(f"{k}_points_bowling")) for k in ("base", "pace", "milestone", "impact")]}
    return out or None


def _week_no(label: str) -> int:
    return int(label.replace("Week", ""))


def build_season(ct: Path, year: int, imp: Import, players: dict[str, str]) -> None:
    rel, has_vc = SEASONS[year]
    root = ct / rel
    ns = runpy.run_path(str(root / "settings.py"))
    name_to_id = {k.strip(): str(v) for k, v in ns["player_id_dict"].items()}
    for name, pid in name_to_id.items():
        players.setdefault(pid, name)

    rules = {}
    if year >= 2026:
        from .rules import load_rules  # needs Python 3.11+ (tomllib)
        rules = json.loads(json.dumps(asdict(load_rules(f"rules_{year}"))))
    imp.rows["seasons"].append({"year": year, "competition": "IPL", "status": "complete", "rules": rules,
                                "notes": f"Imported from {rel}"})
    for owner, team in ns["owner_team_dict"].items():
        imp.rows["season_owners"].append({"season": year, "owner": owner, "team_name": team})

    match_week = {}
    for label, cfg in ns["weeks"].items():
        wk = _week_no(label)
        imp.rows["weeks"].append({"season": year, "week_no": wk, "label": f"Week {wk}", "lock_at": None})
        for m in cfg["matches"]:
            match_week[str(m)] = wk

    files = sorted((root / "Scorecards").glob("*_scorecard.csv"))
    match_ids = [p.name.split("_")[0] for p in files]
    for no, (mid, path) in enumerate(zip(match_ids, files), start=1):
        if mid not in match_week:
            imp.problems.append(f"{year}: match {mid} has a scorecard but no week")
        with open(path, newline="", encoding="utf-8") as fh:
            rows = list(csv.DictReader(fh))
        mom, winner = None, None
        # Washed-out matches were saved as just Name, Player_id, total_points (all 0).
        abandoned = bool(rows) and "batting_points" not in rows[0]
        seen_rows: dict[str, dict] = {}
        for r in rows:
            pid = str(_i(r["Player_id"]))
            players[pid] = r["Name"]  # scorecard spelling wins
            team, bonus = _i(r.get("Team")) or None, _i(r.get("bonus_points"))
            if bonus in (25, 30):
                mom = pid
            if bonus in (5, 30):
                winner = team
            row = {"match_id": mid, "player_id": pid, "team_no": team,
                   "batting": _i(r.get("batting_points")), "bowling": _i(r.get("bowling_points")),
                   "fielding": _i(r.get("fielding_points")), "bonus": bonus, "breakdown": _stats(r)}
            if sum(row[k] for k in ("batting", "bowling", "fielding", "bonus")) != _i(r["total_points"]):
                imp.problems.append(f"{year} match {mid}: {r['Name']} components != stored total")
            if pid in seen_rows:  # old merge duplicated players whose names were spelled two ways
                strip = lambda x: {k: v for k, v in x.items() if k != "breakdown"}
                if strip(seen_rows[pid]) != strip(row):
                    imp.problems.append(f"{year} match {mid}: {r['Name']} has conflicting duplicate rows")
                continue
            seen_rows[pid] = row
            imp.rows["player_match_points"].append(row)
        imp.rows["matches"].append({"id": mid, "season": year, "match_no": no, "week_no": match_week.get(mid),
                                    "status": "abandoned" if abandoned else "complete", "winner_team_no": winner, "player_of_match": mom})

    for path in sorted((root / "Squads").glob("Week*.csv"), key=lambda p: _week_no(p.stem)):
        wk = _week_no(path.stem)
        with open(path, newline="", encoding="utf-8") as fh:
            reader = csv.reader(fh)
            header = next(reader)
            grid = list(reader)
        for col, owner in enumerate(header):
            seen = set()
            for pos, row in enumerate(grid[:19]):
                name = row[col].strip() if col < len(row) else ""
                if not name:
                    continue
                pid = name_to_id.get(name)
                if pid is None:
                    imp.problems.append(f"{year} {path.stem} {owner}: no player id for '{name}'")
                    continue
                if pid in seen:  # a subbed-in bench player also stays in the bench rows
                    continue
                seen.add(pid)
                slot = ("C" if pos == 0 else "VC" if (pos == 1 and has_vc) else "XI" if pos < 11
                        else "SUB" if pos < 15 else "BENCH")
                imp.rows["lineups"].append({"season": year, "week_no": wk, "owner": owner,
                                            "player_id": pid, "slot": slot, "position": pos})

    # Points each owner got from each player in each match (after multipliers).
    lines: dict[tuple[str, str], dict[str, int]] = {}
    with open(root / "Outputs" / "score_df.csv", newline="") as fh:
        for r in csv.DictReader(fh):
            pid = str(_i(r["Player_id"]))
            for i, mid in enumerate(match_ids):
                v = r.get(f"Match_{i + 1}")
                if v not in ("", None):
                    lines.setdefault((mid, r["Owner"]), {})[pid] = _i(v)

    with open(root / "Outputs" / "sum_df.csv", newline="") as fh:
        sums = list(csv.DictReader(fh))
    match_total = {}
    extra_cols: dict[str, int] = {}
    for r in sums:
        owner = r["Owner"]
        match_total[owner] = 0
        for i, mid in enumerate(match_ids):
            pts = _i(r.get(f"Match_{i + 1}"))
            match_total[owner] += pts
            detail = lines.get((mid, owner), {})
            if sum(detail.values()) != pts:
                imp.problems.append(f"{year} match {mid}: {owner} player lines {sum(detail.values())} != {pts}")
            imp.rows["owner_match_points"].append({"match_id": mid, "owner": owner, "points": pts, "lines": detail})
        # 2024 and 2025 kept penalties in an extra Match_75 column with no scorecard.
        extra_cols[owner] = sum(_i(v) for k, v in r.items()
                                if k.startswith("Match_") and int(k[6:]) > len(match_ids))

    with open(root / "Outputs" / "standings_df.csv", newline="") as fh:
        final = {r["Owner"]: _i(r["Points"]) for r in csv.DictReader(fh)}
    imp.expected_tables[year] = final
    for owner, pts in final.items():
        delta = pts - match_total.get(owner, 0)
        if delta:
            where = ("penalty column in the old app's points table" if extra_cols.get(owner) == delta
                     else "applied outside the old app")
            imp.rows["point_adjustments"].append({
                "season": year, "owner": owner, "delta": delta,
                "reason": f"{year} penalty of {delta}, imported as recorded ({where})"})


def build_all(ct: Path, years: list[int] | None = None) -> Import:
    imp = Import()
    players: dict[str, str] = {}
    for year in years or sorted(SEASONS):
        build_season(ct, year, imp, players)

    owners = {r["owner"] for r in imp.rows["season_owners"]}
    for comp, seasons in HONOURS.items():
        for season, podium in seasons.items():
            for place, owner in enumerate(podium, start=1):
                owners.add(owner)
                imp.rows["honours"].append({"season": season, "competition": comp, "place": place, "owner": owner})
    imp.rows["owners"] = [{"handle": o, "is_commissioner": o == "Firi"} for o in sorted(owners)]
    imp.rows["players"] = [{"id": pid, "name": name} for pid, name in sorted(players.items())]
    return imp


def check_tables(imp: Import) -> list[str]:
    """Final table per season from the imported rows == the old app's table."""
    week_of = {r["id"]: r["season"] for r in imp.rows["matches"]}
    got: dict[int, dict[str, int]] = {}
    for r in imp.rows["owner_match_points"]:
        s = week_of[r["match_id"]]
        got.setdefault(s, {}).setdefault(r["owner"], 0)
        got[s][r["owner"]] += r["points"]
    for a in imp.rows["point_adjustments"]:
        got[a["season"]][a["owner"]] += a["delta"]
    return [f"{s}: {o} imported {got.get(s, {}).get(o)} vs {p}"
            for s, exp in imp.expected_tables.items() for o, p in exp.items() if got.get(s, {}).get(o) != p]
