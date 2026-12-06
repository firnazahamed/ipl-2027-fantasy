"""The result line kept for each match (scorecard page header)."""

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))

from sic_engine.adapters.espn_json import match_summary  # noqa: E402


def side(abbr, tid, inns, score=None, info=None):
    return {"team": {"abbreviation": abbr, "id": tid}, "inningNumbers": inns, "score": score, "scoreInfo": info}


CHASE = {"statusText": "MI won by 6 wickets (with 5 balls remaining)", "winnerTeamId": 2,
         "startTime": "2026-03-29T14:00:00.000Z", "ground": {"longName": "Wankhede Stadium, Mumbai"},
         # ESPN lists the home side second; team 1 must still be the side that batted first.
         "teams": [side("MI", 2, [2], "224/4", "19.1/20 ov, T:221"), side("KKR", 1, [1], "220/4")]}


def test_team_one_batted_first_and_chase_shows_overs():
    s = match_summary(CHASE)
    assert (s["team1"], s["team2"]) == ("KKR", "MI")
    assert (s["score1"], s["score2"]) == ("220/4", "224/4 (19.1 ov)")
    assert s["winner_team_no"] == 2
    assert s["venue"] == "Wankhede Stadium, Mumbai"
    assert s["result"].startswith("MI won")


def test_washout_keeps_espn_order_and_has_no_scores():
    s = match_summary({"statusText": "No result", "teams": [side("RCB", 5, []), side("CSK", 6, [])]})
    assert (s["team1"], s["team2"]) == ("RCB", "CSK")
    assert s["score1"] is None and s["winner_team_no"] is None


def test_backfill_never_overwrites_a_stored_winner():
    from backfill_match_info import changes
    row = {"match_no": 2, "team1": None, "team2": None, "starts_at": None, "winner_team_no": 1}
    patch, warn = changes(row, CHASE)
    assert "winner_team_no" not in patch and warn and "ESPN says MI won" in warn
    assert patch["team1"] == "KKR" and patch["score2"] == "224/4 (19.1 ov)"
    patch, warn = changes({**row, "winner_team_no": None}, CHASE)
    assert patch["winner_team_no"] == 2 and warn is None
