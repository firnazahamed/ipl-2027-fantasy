"""ESPNcricinfo JSON adapter.

1. Synthetic cases for the rules the adapter applies (no network, no ESPN data).
2. If real pages saved by scripts/fetch_espn_sample.py are in data/raw/, each
   one is rescored and compared with the points the 2026 app stored.
"""

import json
import os
from pathlib import Path

import pytest

from sic_engine.adapters import espn_json, legacy_2026
from sic_engine.rules import load_rules
from sic_engine.scoring import score_match

R = load_rules("rules_2026")
REPO = Path(__file__).resolve().parents[1]
RAW = REPO / "data" / "raw"
ROOT_2026 = Path(os.environ.get("SIC_2026_DIR", REPO.parents[1] / "Summer-2026" / "ipl-2026-fantasy"))


def player(oid, name):
    return {"objectId": oid, "longName": name}


def bat(oid, name, runs, balls, text, out=True, short="caught", fielders=(), bowler=None, batted="yes"):
    return {"player": player(oid, name), "battedType": batted, "runs": runs, "balls": balls,
            "fours": 0, "sixes": 0, "isOut": out,
            "dismissalText": {"long": text, "short": short},
            "dismissalFielders": [{"player": player(*f[:2]), "isSubstitute": f[2]} for f in fielders],
            "dismissalBowler": player(*bowler) if bowler else None}


def page(batsmen_1, bowlers_2=(), mom=None, winner=None):
    return {"props": {"appPageProps": {"data": {
        "match": {"objectId": 99, "state": "POST", "winnerTeamId": winner},
        "content": {
            "matchPlayers": {"teamPlayers": [
                {"team": {"id": 10}, "players": [{"player": player(1, "Bat One")}, {"player": player(2, "Bat Two")}]},
                {"team": {"id": 20}, "players": [{"player": player(3, "Bowl Three")}, {"player": player(4, "Field Four")}]},
            ]},
            "innings": [{"team": {"id": 10}, "inningBatsmen": list(batsmen_1), "inningBowlers": []},
                        {"team": {"id": 20}, "inningBatsmen": [], "inningBowlers": list(bowlers_2)}],
            "matchPlayerAwards": [{"type": "PLAYER_OF_MATCH", "player": player(mom, "x")}] if mom else [],
        }}}}}


def test_catch_by_fielder_id_and_bonuses():
    p = page([bat(1, "Bat One", 30, 20, "c Four b Three", fielders=[(4, "Field Four", False)])],
             mom=3, winner=20)
    res = score_match(espn_json.parse_match(p), R)
    assert res.points["4"].fielding == 10
    assert res.points["3"].bonus == 25 + 5
    assert res.points["4"].bonus == 5 and res.points["1"].bonus == 0


def test_substitute_fielder_gets_nothing():
    p = page([bat(1, "Bat One", 5, 5, "c sub (Someone) b Three", fielders=[(9, "Someone", True)])])
    res = score_match(espn_json.parse_match(p), R)
    assert all(pp.fielding == 0 for pp in res.points.values())


def test_caught_and_bowled_credits_bowler_when_no_fielder_listed():
    p = page([bat(1, "Bat One", 0, 2, "c & b Three", bowler=(3, "Bowl Three"))])
    res = score_match(espn_json.parse_match(p), R)
    assert res.points["3"].fielding == 10
    assert res.points["1"].batting == 0 - 2 - 5  # duck


def test_run_out_credits_each_fielder():
    p = page([bat(1, "Bat One", 10, 8, "run out (Four/Three)", short="run out",
                  fielders=[(4, "Field Four", False), (3, "Bowl Three", False)])])
    res = score_match(espn_json.parse_match(p), R)
    assert res.points["3"].fielding == 10 and res.points["4"].fielding == 10


def test_did_not_bat_and_not_out_have_no_duck():
    p = page([bat(1, "Bat One", 0, 0, "not out ", out=False),
              bat(2, "Bat Two", 0, 0, "", out=False, batted="DNB")])
    m = espn_json.parse_match(p)
    assert [b.player_id for b in m.batting] == ["1"]
    assert score_match(m, R).points["1"].batting == 0


def test_shape_change_fails_loudly():
    with pytest.raises(espn_json.ShapeChanged):
        espn_json.parse_match({"props": {}})


SAVED = sorted(RAW.glob("*_page.json")) if RAW.exists() else []


# The 2026 app missed these; ESPN's fielder ids get them right (see README, "Known 2026 data quirk").
KNOWN_2026_MISSES = {("1529290", "1122621"): 10}   # Raghu Sharma's caught-and-bowled, credited to "RS Sharma"


@pytest.mark.skipif(not SAVED or not (ROOT_2026 / "Scorecards").exists(),
                    reason="no saved ESPN pages in data/raw or 2026 data")
@pytest.mark.parametrize("path", SAVED, ids=lambda p: p.stem)
def test_saved_page_matches_2026_points(path):
    match = espn_json.parse_match(json.loads(path.read_text()))
    _, stored = legacy_2026.load_match(ROOT_2026 / "Scorecards" / f"{match.match_id}_scorecard.csv")
    res = score_match(match, R)
    diffs = []
    for pid, s in stored.items():
        p = res.points.get(pid)
        got = (p.batting, p.bowling, p.fielding, p.bonus, p.total) if p else None
        extra = KNOWN_2026_MISSES.get((match.match_id, pid), 0)
        if got != (s.batting, s.bowling, s.fielding + extra, s.bonus, s.total + extra):
            diffs.append((pid, p.name if p else "?", got))
    assert diffs == []
