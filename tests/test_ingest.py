"""The 2027 scoring job's pure steps, checked against what actually happened in 2026."""

import os
from collections import defaultdict
from datetime import date, datetime, timezone
from pathlib import Path

import pytest

from sic_engine.history import SEASONS, build_all
from sic_engine.ingest import Fixture, OwnerWeek, assign_weeks, owner_match_rows
from sic_engine.rules import load_rules
from sic_engine.sheets import Names, season_players
from sic_engine.subs import Info, week_subs

R = load_rules("rules_2027").lineup
REPO = Path(__file__).resolve().parents[1]
CT = Path(os.environ.get("SIC_CT_DIR", REPO.parents[1]))
SHEETS = REPO / "data" / "sheets"
has_2026 = (CT / SEASONS[2026][0] / "settings.py").exists()


@pytest.fixture(scope="module")
def season_2026():
    imp = build_all(CT, [2026])
    return imp.rows


def _weeks(rows):
    week_of = {m["id"]: m["week_no"] for m in rows["matches"]}
    lineups = defaultdict(lambda: defaultdict(list))   # week -> owner -> rows
    for l in rows["lineups"]:
        lineups[l["week_no"]][l["owner"]].append(l)
    totals = defaultdict(dict)                          # match -> player -> raw
    for p in rows["player_match_points"]:
        totals[p["match_id"]][p["player_id"]] = p["batting"] + p["bowling"] + p["fielding"] + p["bonus"]
    return week_of, lineups, totals


@pytest.mark.skipif(not has_2026, reason="2026 season folder not found")
def test_owner_points_reproduce_every_2026_match(season_2026):
    week_of, lineups, totals = _weeks(season_2026)
    stored = {(r["match_id"], r["owner"]): r for r in season_2026["owner_match_points"]}
    order = {"C": 0, "VC": 1, "XI": 2}
    bad = []
    for mid, wk in week_of.items():
        ows = []
        for owner, ls in lineups[wk].items():
            xi = [l["player_id"] for l in sorted((l for l in ls if l["slot"] in order), key=lambda l: (order[l["slot"]], l["position"]))]
            ows.append(OwnerWeek(owner, xi, [l["player_id"] for l in ls if l["slot"] == "SUB"]))
        for row in owner_match_rows(mid, totals[mid], ows, R):
            want = stored.get((mid, row["owner"]))
            if want is None or want["points"] != row["points"]:
                bad.append((mid, row["owner"], row["points"], want and want["points"]))
    assert bad == []
    assert len(stored) == 74 * 11


@pytest.mark.skipif(not (has_2026 and SHEETS.exists()), reason="needs the 2026 folder and data/sheets")
def test_bench_subs_match_what_was_applied_in_2026(season_2026):
    week_of, lineups, totals = _weeks(season_2026)
    names = {p["id"]: p["name"] for p in season_2026["players"]}
    sp = season_players(SHEETS, Names(names))
    info = {r["player_id"]: Info(r["role"], bool(r["overseas"])) for r in sp if r["season"] == 2026}
    played, raw = defaultdict(set), defaultdict(lambda: defaultdict(int))
    for mid, wk in week_of.items():
        for pid, t in totals[mid].items():
            played[wk].add(pid)
            raw[wk][pid] += t
    order = {"C": 0, "VC": 1, "XI": 2}
    agree = differ = 0
    for wk, owners in lineups.items():
        for owner, ls in owners.items():
            xi = [l["player_id"] for l in sorted((l for l in ls if l["slot"] in order), key=lambda l: (order[l["slot"]], l["position"]))]
            bench = [l["player_id"] for l in ls if l["slot"] in ("BENCH", "SUB")]
            made = {l["player_id"] for l in ls if l["slot"] == "SUB"}
            got = {p for _, p in week_subs(xi, bench, played[wk], raw[wk], info, R)}
            if got or made:
                agree, differ = (agree + 1, differ) if got == made else (agree, differ + 1)
    assert agree >= 48 and differ <= 1   # Mabbu week 2 is the one the 2026 admin decided differently


def test_blocked_sub_is_skipped_for_the_next_valid_one():
    info = {p: Info("BAT", False) for p in "abcdefghijk"} | {"x": Info("BAT", False), "y": Info("BAT", False)}
    xi = list("abcdefghijk")
    played = set("bcdefghijk") | {"x", "y"}
    raw = {"x": 50, "y": 20}
    rules = load_rules("rules_2027").lineup.__class__(min_bowlers=0, min_wicketkeepers=0)
    assert week_subs(xi, ["x", "y"], played, raw, info, rules) == [("a", "x")]
    assert week_subs(xi, ["x", "y"], played, raw, info, rules, frozenset({"x"})) == [("a", "y")]


def test_overseas_cap_blocks_a_sub():
    info = {p: Info("AR", p in "abcd") for p in "abcdefghijk"} | {"x": Info("AR", True)}
    xi = list("abcdefghijk")
    assert week_subs(xi, ["x"], set("abcdefghij") | {"x"}, {"x": 9}, info, R) == []   # k out, x in = 5 overseas


def utc(s):
    return datetime.fromisoformat(s).replace(tzinfo=timezone.utc)


def test_weeks_run_saturday_to_friday_in_india_with_playoffs_apart():
    fx = [
        Fixture("1", utc("2026-03-28T14:00"), "1st Match", "SRH", "RCB"),       # Sat Mar 28: week 1
        Fixture("2", utc("2026-04-03T14:00"), "7th Match", "A", "B"),           # Fri Apr 3, 19:30 IST: week 1
        Fixture("3", utc("2026-04-04T10:00"), "8th Match", "A", "B"),           # Sat Apr 4, 15:30 IST: week 2
        Fixture("4", utc("2026-04-03T19:00"), "9th Match", "A", "B"),           # Sat Apr 4, 00:30 IST: week 2
        Fixture("5", utc("2026-05-26T14:00"), "Qualifier 1", None, None),
        Fixture("6", utc("2026-05-31T14:00"), "Final", None, None),
    ]
    week, lock = assign_weeks(fx, min_last_week=1)
    assert week == {"1": 1, "2": 1, "3": 2, "4": 2, "5": 3, "6": 3}
    assert lock[1] == utc("2026-03-28T14:00") and lock[2] == utc("2026-04-03T19:00")


def test_short_last_league_week_joins_the_week_before():
    # 2026: the league ended Sat-Mon 23-25 May (3 matches), playoffs from Tue 26 May.
    fx = [Fixture(str(i), utc(f"2026-05-{d}T14:00"), f"{60 + i}th Match", "A", "B")
          for i, d in enumerate(["16", "17", "18", "19", "20", "21", "22", "23", "24", "25"])]
    fx.append(Fixture("q1", utc("2026-05-26T14:00"), "Qualifier 1", None, None))
    week, lock = assign_weeks(fx, first_day=date(2026, 5, 16))
    assert [week[str(i)] for i in range(10)] == [1] * 10
    assert week["q1"] == 2 and set(lock) == {1, 2} and lock[1] == utc("2026-05-16T14:00")


def test_every_owner_gets_a_row_and_multipliers_round_up():
    rows = owner_match_rows("m", {"a": 33, "b": 41, "z": 7}, [OwnerWeek("O", ["a", "b", "c"], ["z"]), OwnerWeek("P", ["q"], [])], R)
    by = {r["owner"]: r for r in rows}
    assert by["O"]["lines"] == {"a": 50, "b": 50, "z": 4} and by["O"]["points"] == 104   # 49.5 -> 50, 49.2 -> 50, 3.5 -> 4
    assert by["P"]["points"] == 0 and by["P"]["lines"] == {}
