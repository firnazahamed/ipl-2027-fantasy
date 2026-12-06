"""Old league sheets (sic_engine/old_seasons.py): week grids, final tables, owned-only points."""

from sic_engine.history import Import
from sic_engine.old_seasons import SheetSeason, build_sheet_season, final_table, side_column, weeks_from_counts, weeks_from_list


def test_weeks_from_team_counts_and_playoffs():
    rows = [["Team", "Week 1", "Week 2"], ["CSK", 2, 1], ["MI", 1, 2], ["RCB", 1, 1], ["", None, None]]
    assert weeks_from_counts(rows, 6) == [1, 1, 2, 2, 3, 3]      # 4/2 = 2 a week, the rest are playoffs


def test_weeks_from_gameweek_list():
    rows = [["Gameweek", "Match No"], [1, 1], [2, 3], [1, 2]]
    assert weeks_from_list(rows) == [1, 1, 2]
    assert weeks_from_list([["Team", "Week 1"]]) is None


def test_final_table_and_gamble_column():
    rows = [[None], [None, "Owner", "Team", "Points"], [None, "Firi", "Fiery Dragons", 9541.0], [None, "Bhar", "GF", 9368.0], [],
            [None, "Owner", "Match_1", "Gamble "], [None, "Firi", 10, 300.0], [None, "Bhar", 5, -100]]
    assert final_table(rows) == {"Firi": ("Fiery Dragons", 9541), "Bhar": ("GF", 9368)}
    assert side_column([[str(c).strip() if c else c for c in r] for r in rows], "Gamble") == {"Firi": 300, "Bhar": -100}


def test_owned_only_points_are_worked_back_from_the_slot():
    s = SheetSeason(
        year=2020,
        standings=[["Owner", "Team", "Points"], ["Saju", "Wolfpack", 150]],
        points=[["Owner", "Player_id", "Player", "Match_1"], ["Saju", "1", "Cap", 100], ["Saju", "2", "Reg", 40], ["Saju", "3", "Sub", 10]],
        weeks={1: [["Saju"], ["Cap"]] + [["Reg"]] + [["x"]] * 0 + [[""]] * 9 + [["Sub"]]},
        matches=[{"id": "m1", "week": 1}])
    imp = Import()
    imp.rows.setdefault("point_adjustments", [])
    build_sheet_season(s, imp, {})
    raw = {r["player_id"]: r["unsplit"] for r in imp.rows["player_match_points"]}
    assert raw == {"1": 50, "2": 40, "3": 20}                    # captain x2, sub x0.5
    assert imp.rows["owner_match_points"][0]["points"] == 150 and not imp.rows["point_adjustments"]
    assert imp.rows["seasons"][0]["rules"] == {"player_points": "owned"}
