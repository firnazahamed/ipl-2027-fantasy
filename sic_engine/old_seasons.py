"""Full season rows for 2020-2022 from that year's league Google Sheet (and, for 2022, the old
scorecard CSVs), in the same shape the 2023-2026 import produces.

The sheets kept, per owner and match, the points each owned player earned for that owner (after
the captain and sub multipliers), each week's lineup grid, and the final table. That is enough for
the table, race, weekly points, squads and owner pages, checked against the final table.
Players' own points:
  * with scorecards (2022): every player, split into batting/bowling/fielding/bonus, as scored then;
  * without (2020, 2021): owned players only, worked back from the owner's points by the slot
    (captain points / the captain multiplier, sub points x 2), stored as an unsplit total.
History is stored as scored at the time, never rescored.
"""

from __future__ import annotations

import csv
import math
from dataclasses import dataclass
from pathlib import Path

from .history import Import, _i, _stats

# Captain multiplier by season (the old notebooks: x2 in 2020, x1.5 rounded up from 2022).
# Subs (bench players brought in) earned half, rounded, in every season.
CAPTAIN_MULT = {2020: 2.0, 2021: 2.0, 2022: 1.5}


@dataclass
class SheetSeason:
    year: int
    standings: list[list]          # 'Standings' tab rows
    points: list[list]             # 'Points' tab rows: Owner, Player_id, Player, Match_1 ...
    weeks: dict[int, list[list]]   # week number -> 'WeekN' tab rows (header row = owners)
    matches: list[dict]            # in match order: {"id", "week", "starts_at"?, "team1"?, "team2"?}
    scorecards: dict[str, list[dict]] | None = None   # match id -> scorecard CSV rows (2022)


def _s(v) -> str:
    return "" if v is None else str(v).strip()


def _num(v) -> float | None:
    s = _s(v)
    if not s:
        return None
    try:
        return float(s)
    except ValueError:
        return None


def final_table(rows: list[list]) -> dict[str, tuple[str, int]]:
    """Owner -> (team name, final points) from a 'Standings' tab (header row has 'Owner')."""
    out: dict[str, tuple[str, int]] = {}
    head = None
    for r in rows:
        cells = [_s(c) for c in r]
        if head is None:
            if "Owner" in cells and "Points" in cells:
                head = {name: i for i, name in enumerate(cells) if name}
            continue
        owner = cells[head["Owner"]] if head["Owner"] < len(cells) else ""
        if not owner:
            if out:
                break
            continue
        out[owner] = (cells[head["Team"]], int(_num(cells[head["Points"]]) or 0))
    return out


def build_sheet_season(s: SheetSeason, imp: Import, players: dict[str, str]) -> None:
    year = s.year
    table = final_table(s.standings)
    owners = list(table)
    imp.expected_tables[year] = {o: p for o, (_, p) in table.items()}
    unsplit = s.scorecards is None
    imp.rows["seasons"].append({"year": year, "competition": "IPL", "status": "complete",
                                "rules": {"player_points": "owned"} if unsplit else {},
                                "notes": f"Imported from the {year} league sheet"
                                         + ("" if unsplit else " and the 2022 scorecards")})
    for o, (team, _) in table.items():
        imp.rows["season_owners"].append({"season": year, "owner": o, "team_name": team or o})

    week_nos = sorted({m["week"] for m in s.matches})
    for wk in week_nos:
        first = min((m.get("starts_at") for m in s.matches if m["week"] == wk and m.get("starts_at")), default=None)
        imp.rows["weeks"].append({"season": year, "week_no": wk, "label": f"Week {wk}", "lock_at": first})
    match_ids = [m["id"] for m in s.matches]

    # Owner points per player per match, straight from the sheet.
    head = [_s(c) for c in s.points[0]]
    col = {name: i for i, name in enumerate(head)}
    name_to_id: dict[str, str] = {}
    lines: dict[tuple[str, str], dict[str, int]] = {}
    for r in s.points[1:]:
        owner, pid_raw, name = _s(r[col["Owner"]]), r[col["Player_id"]], _s(r[col["Player"]])
        if not owner or _num(pid_raw) is None:
            continue
        pid = str(int(_num(pid_raw)))
        name_to_id[name] = pid
        players.setdefault(pid, name)
        for i, mid in enumerate(match_ids):
            v = _num(r[col[f"Match_{i + 1}"]]) if f"Match_{i + 1}" in col and col[f"Match_{i + 1}"] < len(r) else None
            if v is not None:
                lines.setdefault((mid, owner), {})[pid] = int(round(v))
    extra = [c for c in head if c.startswith("Match_") and int(c[6:]) > len(match_ids)]
    if extra:
        imp.problems.append(f"{year}: the Points tab has more match columns ({len(match_ids) + len(extra)}) than matches")

    # Scorecards (2022): every player's own points, as scored then.
    winners: dict[str, int | None] = {}
    moms: dict[str, str | None] = {}
    if s.scorecards is not None:
        for mid in match_ids:
            rows = s.scorecards.get(mid)
            if rows is None:
                imp.problems.append(f"{year}: no scorecard for match {mid}")
                continue
            seen: set[str] = set()
            for r in rows:
                pid = str(_i(r["Player_id"]))
                players[pid] = r.get("Name") or players.get(pid, pid)
                name_to_id.setdefault(_s(r.get("Name")), pid)
                team, bonus = _i(r.get("Team")) or None, _i(r.get("bonus_points"))
                if bonus in (25, 30):
                    moms[mid] = pid
                if bonus in (5, 30):
                    winners[mid] = team
                if pid in seen:
                    continue
                seen.add(pid)
                row = {"match_id": mid, "player_id": pid, "team_no": team,
                       "batting": _i(r.get("batting_points")), "bowling": _i(r.get("bowling_points")),
                       "fielding": _i(r.get("fielding_points")), "bonus": bonus, "unsplit": 0, "breakdown": _stats(r)}
                if row["batting"] + row["bowling"] + row["fielding"] + row["bonus"] != _i(r.get("total_points")):
                    imp.problems.append(f"{year} match {mid}: {r.get('Name')} components != stored total")
                imp.rows["player_match_points"].append(row)

    for no, m in enumerate(s.matches, start=1):
        imp.rows["matches"].append({"id": m["id"], "season": year, "match_no": no, "week_no": m["week"],
                                    "starts_at": m.get("starts_at"), "team1": m.get("team1"), "team2": m.get("team2"),
                                    "status": "complete", "winner_team_no": winners.get(m["id"]),
                                    "player_of_match": moms.get(m["id"])})

    # Lineups: XI (captain first), subs brought in, bench.
    slot_of: dict[tuple[int, str, str], str] = {}
    for wk, grid in sorted(s.weeks.items()):
        header = [_s(c) for c in grid[0]]
        body = grid[1:20]
        for c, owner in enumerate(header):
            if owner not in table:
                continue
            seen: set[str] = set()
            for pos, row in enumerate(body):
                name = _s(row[c]) if c < len(row) else ""
                if not name:
                    continue
                pid = name_to_id.get(name)
                if pid is None:
                    imp.problems.append(f"{year} week {wk} {owner}: no player id for '{name}'")
                    continue
                if pid in seen:
                    continue
                seen.add(pid)
                slot = "C" if pos == 0 else "XI" if pos < 11 else "SUB" if pos < 15 else "BENCH"
                slot_of[(wk, owner, pid)] = slot
                imp.rows["lineups"].append({"season": year, "week_no": wk, "owner": owner,
                                            "player_id": pid, "slot": slot, "position": pos})

    week_of = {m["id"]: m["week"] for m in s.matches}
    totals = {o: 0 for o in owners}
    derived: dict[tuple[str, str], int] = {}
    for mid in match_ids:
        for o in owners:
            detail = lines.get((mid, o), {})
            pts = sum(detail.values())
            totals[o] += pts
            imp.rows["owner_match_points"].append({"match_id": mid, "owner": o, "points": pts, "lines": detail})
            if not unsplit:
                continue
            for pid, v in detail.items():
                slot = slot_of.get((week_of[mid], o, pid))
                if slot is None:
                    imp.problems.append(f"{year} match {mid}: {o} scored {v} from {players.get(pid, pid)}, who isn't in their week {week_of[mid]} lineup")
                    continue
                raw = v / CAPTAIN_MULT[year] if slot == "C" else v * 2 if slot == "SUB" else v
                derived[(mid, pid)] = int(round(raw)) if slot != "C" or CAPTAIN_MULT[year] == 2 else math.floor(raw + 0.5)

    for (mid, pid), raw in derived.items():
        imp.rows["player_match_points"].append({"match_id": mid, "player_id": pid, "team_no": None, "batting": 0,
                                                "bowling": 0, "fielding": 0, "bonus": 0, "unsplit": raw, "breakdown": None})

    gamble = side_column(s.standings, "Gamble")
    for o, (_, final) in table.items():
        if totals.get(o, 0) != final:
            delta = final - totals.get(o, 0)
            why = "the sheet's Gamble column" if gamble.get(o) == delta else "final table vs match points"
            imp.rows["point_adjustments"].append({
                "season": year, "owner": o, "delta": delta,
                "reason": f"{year} {'gamble' if gamble.get(o) == delta else 'adjustment'} of {delta:+}, imported as recorded ({why})"})


def side_column(rows: list[list], name: str) -> dict[str, int]:
    """Owner -> value of a named column in any owner grid on the tab (e.g. 'Gamble' in 2022)."""
    out: dict[str, int] = {}
    for i, r in enumerate(rows):
        cells = [_s(c) for c in r]
        if "Owner" in cells and name in cells:
            oi, ci = cells.index("Owner"), cells.index(name)
            for r2 in rows[i + 1:]:
                c2 = [_s(c) for c in r2]
                if oi >= len(c2) or not c2[oi]:
                    break
                v = _num(c2[ci]) if ci < len(c2) else None
                if v:
                    out[c2[oi]] = int(v)
    return out


def read_scorecards(folder: Path, ids: list[str]) -> dict[str, list[dict]]:
    out = {}
    for mid in ids:
        path = folder / f"{mid}_scorecard"
        if path.exists():
            with open(path, newline="", encoding="utf-8") as fh:
                out[mid] = list(csv.DictReader(fh))
    return out


def weeks_from_list(rows: list[list]) -> list[int] | None:
    """Week of each match from a 'Gameweek' / 'Match No' list on the tab (2021 has one), else None."""
    head = [_s(c) for c in rows[0]]
    if "Gameweek" not in head or "Match No" not in head:
        return None
    gi, mi = head.index("Gameweek"), head.index("Match No")
    pairs = sorted((int(_num(r[mi])), int(_num(r[gi]))) for r in rows[1:]
                   if len(r) > max(gi, mi) and _num(r[mi]) is not None and _num(r[gi]) is not None)
    return [w for _, w in pairs]


def weeks_from_counts(rows: list[list], n_matches: int) -> list[int]:
    """Week of each match, in order, from a 'matches per team per week' grid: a week holds
    (sum of its team counts) / 2 matches; whatever is left over (the playoffs) is one more week."""
    head = [_s(c).upper() for c in rows[0]]
    cols = [i for i, h in enumerate(head) if h.startswith("WEEK")]
    sizes = []
    for i in cols:
        total = sum(int(_num(r[i]) or 0) for r in rows[1:] if i < len(r) and _s(r[0]) and _s(r[0]).isupper() and len(_s(r[0])) <= 5)
        sizes.append(total // 2)
    out: list[int] = []
    for w, n in enumerate(sizes, start=1):
        out += [w] * n
    if len(out) < n_matches:
        out += [len(sizes) + 1] * (n_matches - len(out))
    return out[:n_matches]


# ── 2019: one tab per owner ──────────────────────────────────────────────────
# Each owner's tab has the end-of-season squad (all 15 scored; no XI or bench), trades with the
# week they took effect, captains by window, and a 'Points - Week' grid: points each player earned
# for the owner in each match (captain doubled). 'By match and week' has each owner's match totals.
TAB_OWNER_2019 = {"Mubb": "Mabbu", "Sid": "Siddhu", "Saj": "Saju"}


def _at(r: list, i: int):
    return r[i] if i < len(r) else None


def _eff_week(v) -> int:
    """'Eff. Week 6' -> 6; 0 / blank (before the season) -> 1."""
    s = _s(v).lower().replace("eff.", "").replace("week", "").strip()
    n = _num(s)
    return max(1, int(n)) if n is not None else 1


def week_groups(header: list) -> list[list[tuple[int, str]]]:
    """Match columns grouped by week: runs of match headers separated by blank columns, until 'Total'."""
    groups: list[list[tuple[int, str]]] = [[]]
    for i, c in enumerate(header):
        h = _s(c)
        if h == "Total":
            break
        if not h:
            if groups[-1]:
                groups.append([])
            continue
        if _num(h) is not None or h in ("Q1", "E1", "Q2", "Final"):
            groups[-1].append((i, h))
    return [g for g in groups if g]


def build_2019(tabs: dict[str, list[list]], fixtures: list[dict], name_id, imp: Import, players: dict[str, str]) -> None:
    """name_id(name) -> player id (or None). fixtures: the 60 matches in order (id, starts_at, team1, team2)."""
    year = 2019
    main = tabs["Main table - overall"]
    hi = next(i for i, r in enumerate(main) if "Team name" in [_s(c) for c in r])
    cols = [_s(c) for c in main[hi]]
    table: dict[str, tuple[str, int]] = {}
    for r in main[hi + 1:]:
        tab = _s(_at(r, cols.index("Player")))
        if not tab:
            break
        table[TAB_OWNER_2019.get(tab, tab)] = (_s(_at(r, cols.index("Team name"))), int(_num(_at(r, cols.index("Total"))) or 0))
    imp.expected_tables[year] = {o: p for o, (_, p) in table.items()}
    imp.rows["seasons"].append({"year": year, "competition": "IPL", "status": "complete", "rules": {"player_points": "owned"},
                                "notes": "Imported from the 2019 league sheet: owner points per match, squads and players' points by week (reserves not marked)"})
    for o, (team, _) in table.items():
        imp.rows["season_owners"].append({"season": year, "owner": o, "team_name": team})

    # Weeks from the 'By match and week' grid; its match columns are the fixtures in order.
    bm = tabs["By match and week"]
    hrow = next(i for i, r in enumerate(bm) if "Player" in [_s(c) for c in r])
    groups = week_groups(bm[hrow])
    order = [(w, i) for w, g in enumerate(groups, start=1) for i, _ in g]
    if len(order) != len(fixtures):
        imp.problems.append(f"2019: {len(order)} match columns, {len(fixtures)} fixtures")
        return
    match_of_col = {col: fixtures[k]["id"] for k, (_, col) in enumerate(order)}
    week_of = {fixtures[k]["id"]: w for k, (w, _) in enumerate(order)}
    for w in range(1, len(groups) + 1):
        first = min(f["starts_at"] for f in fixtures if week_of[f["id"]] == w)
        imp.rows["weeks"].append({"season": year, "week_no": w, "label": f"Week {w}", "lock_at": first})
    for no, f in enumerate(fixtures, start=1):
        imp.rows["matches"].append({"id": f["id"], "season": year, "match_no": no, "week_no": week_of[f["id"]],
                                    "starts_at": f["starts_at"], "team1": f["team1"], "team2": f["team2"],
                                    "status": "complete", "winner_team_no": None, "player_of_match": None})
    sheet_total: dict[tuple[str, str], int] = {}
    for r in bm[hrow + 1:]:
        o = TAB_OWNER_2019.get(_s(_at(r, 1)), _s(_at(r, 1)))
        if o not in table:
            break                                       # end of the by-match grid (a weekly grid follows)
        for col, mid in match_of_col.items():
            sheet_total[(mid, o)] = int(_num(_at(r, col)) or 0)

    weeks = range(1, len(groups) + 1)
    lines: dict[tuple[str, str], dict[str, int]] = {}
    for tab, rows in tabs.items():
        owner = TAB_OWNER_2019.get(tab, tab)
        if owner not in table:
            continue
        # Trades (cols H-L) and injury replacements (the 'Replacements' table), each: in, out, from week.
        hi = next(i for i, r in enumerate(rows) if _s(_at(r, 1)) == "Player")
        ci = next(i for i, r in enumerate(rows) if _s(_at(r, 7)) == "Captains")
        moves = [(_s(_at(r, 8)), _s(_at(r, 9)), _eff_week(_at(r, 11))) for r in rows[hi + 1:ci]
                 if _s(_at(r, 8)) and _num(_at(r, 7)) is not None]
        for i, r in enumerate(rows[:40]):
            for j, c in enumerate(r):
                if _s(c) == "Replacements":
                    moves += [(_s(_at(x, j + 1)), _s(_at(x, j + 2)), _eff_week(_at(x, j + 4)))
                              for x in rows[i + 2:i + 10] if _s(_at(x, j + 1))]
        captains = []
        for r in rows[ci + 2:ci + 20]:
            if _num(_at(r, 7)) is None:
                break
            if _s(_at(r, 8)) and _num(_at(r, 8)) is None:
                captains.append((_eff_week(_at(r, 11)), _s(_at(r, 8))))
        captains.sort()

        ids: dict[str, str | None] = {}
        def pid_of(name: str) -> str | None:
            if name not in ids:
                pid = name_id(name)
                if pid is None:
                    imp.problems.append(f"2019 {owner}: no player id for '{name}'")
                ids[name] = pid
                if pid:
                    players.setdefault(pid, name)
            return ids[name]

        def same(a: str, b: str) -> bool:
            """Same player despite spelling ('Lungi' / 'Lungisani Ngidi', 'De' / 'de')."""
            if a.lower() == b.lower() or (pid_of(a) and pid_of(a) == pid_of(b)):
                return True
            pa, pb = a.lower().split(), b.lower().split()
            return bool(pa and pb) and pa[-1] == pb[-1] and pa[0][0] == pb[0][0]

        # One 'Points - Week N' grid per week, stacked down the tab: that week's squad by name, and the
        # points each earned for the owner in each match (match numbers 1-56, then Q1, E1, Q2, Final).
        fixture_of = {str(k + 1): f["id"] for k, f in enumerate(fixtures[:56])}
        fixture_of.update(zip(("Q1", "E1", "Q2", "Final"), (f["id"] for f in fixtures[56:])))
        cap_of = {w: next((c for e, c in reversed(captains) if e <= w), None) for w in weeks}
        found_weeks = set()
        for i, r in enumerate(rows):
            label = _s(_at(r, 1))
            if not label.startswith("Points - Week"):
                continue
            w = int(_num(label.replace("Points - Week", "")) or 0)
            if w not in cap_of:
                continue
            found_weeks.add(w)
            head = [_s(c) for c in rows[i + 1]]
            cols = {}
            for j, h in enumerate(head):
                key = str(int(_num(h))) if _num(h) is not None else h
                mid = fixture_of.get(key)
                if mid and week_of[mid] == w:
                    cols[j] = mid
            cap, pos = cap_of[w], 0
            for x in rows[i + 2:i + 25]:
                name = _s(_at(x, 1))
                if not name:
                    break
                pid = pid_of(name)
                if not pid:
                    continue
                is_cap = bool(cap and same(name, cap))
                imp.rows["lineups"].append({"season": year, "week_no": w, "owner": owner, "player_id": pid,
                                            "slot": "C" if is_cap else "XI", "position": pos})
                pos += 1
                for j, mid in cols.items():
                    v = _num(_at(x, j))
                    if v is None:
                        continue
                    imp.rows["player_match_points"].append({
                        "match_id": mid, "player_id": pid, "team_no": None, "batting": 0, "bowling": 0, "fielding": 0,
                        "bonus": 0, "unsplit": int(round(v / 2 if is_cap else v)), "breakdown": None})
            if cap and not any(same(_s(_at(x, 1)), cap) for x in rows[i + 2:i + 25] if _s(_at(x, 1))):
                imp.problems.append(f"2019 {owner}: captain {cap} isn't in the week {w} grid")
        missing = set(weeks) - found_weeks
        if missing:
            imp.problems.append(f"2019 {owner}: no points grid for weeks {sorted(missing)}")

    # Owner points per match come from the sheet's by-match table: the weekly grids show every squad
    # player's points, but not which four were reserves on half points that week, so their sum is not
    # the owner's score. The per-player breakdown (lines) is left empty rather than shown wrong.
    totals = {o: 0 for o in table}
    for f in fixtures:
        for o in table:
            pts = sheet_total.get((f["id"], o), 0)
            totals[o] += pts
            imp.rows["owner_match_points"].append({"match_id": f["id"], "owner": o, "points": pts, "lines": {}})
    for o, (_, final_pts) in table.items():
        if totals[o] != final_pts:
            imp.rows["point_adjustments"].append({"season": year, "owner": o, "delta": final_pts - totals[o],
                                                  "reason": f"2019 adjustment of {final_pts - totals[o]:+}, imported as recorded"})
