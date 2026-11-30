from pathlib import Path

from sic_engine.sheets import Names, acquisitions, past_standings, player_seasons, season_players, trades, week_no


def write(p: Path, text: str) -> None:
    p.parent.mkdir(parents=True, exist_ok=True)
    p.write_text(text)


def test_week_no_handles_every_spelling():
    assert [week_no(s) for s in ["Week4", "Week 4 ", "4th week", "Eff. week 2", ""]] == [4, 4, 4, 2, None]


def test_names_use_aliases_and_make_stable_ids():
    n = Names({"1": "Vaibhav Sooryavanshi", "2": "Mitchell Marsh"})
    assert n.id("Vaibhav  Suryavanshi") == "1" and n.id("mitch marsh") == "2"
    assert n.id("Dale Steyn") == "x-dale-steyn" and n.new == {"x-dale-steyn": "Dale Steyn"}
    assert n.id("-") is None


def test_inter_team_trade_logged_twice_is_kept_once(tmp_path):
    hdr = "S.no,Transfer type,Player in,Player out,With,Trade effective\n"
    write(tmp_path / "2024_trades/Saju.csv", hdr + "6,Inter-team trade,Rishabh Pant,MS Dhoni,Siddhu,Week 4\n7,,,,,\n")
    write(tmp_path / "2024_trades/Siddhu.csv", hdr + "6,Inter-team trade,MS Dhoni,Rishabh Pant,Saju,Week 4\n"
          "1,Unsold trade,Ishant Sharma,Trent Boult,Unsold,Week 1\n")
    n = Names({"10": "Rishabh Pant", "11": "MS Dhoni", "12": "Ishant Sharma", "13": "Trent Boult"})
    rows, items = trades(tmp_path, n, ["Saju", "Siddhu"])
    assert [(t["proposer"], t["counterparty"], t["kind"], t["week_no"]) for t in rows] == \
        [("Saju", "Siddhu", "swap", 4), ("Siddhu", None, "unsold", 1)]
    assert {(i["player_id"], i["from_owner"], i["to_owner"]) for i in items if i["trade_id"] == rows[0]["id"]} == \
        {("10", "Siddhu", "Saju"), ("11", "Saju", "Siddhu")}


def test_price_list_wins_over_unsold_sheet(tmp_path):
    write(tmp_path / "2026_price_list/price_list.csv", "Player Name,Team,Nationality,Category,Price\nA B,csk,Overseas,Wicketkeeper,7\n")
    write(tmp_path / "2026_unsold/Unsold_players.csv", "S. No,Player Name,Team,Nationality,Category,2026 Price\n"
          "1,A B,CSK,Overseas,Wicketkeeper,7\n2,C D,MI,Indian,Bowler,4\n")
    rows = {r["player_id"]: r for r in season_players(tmp_path, Names({"1": "A B"}), {(2026, "A B"): "retained"})}
    assert rows["1"] == {"season": 2026, "player_id": "1", "ipl_team": "CSK", "role": "WK", "overseas": True,
                         "price": 7.0, "sold_at_auction": True,
                         "in_unsold_pool": True, "acquired": "retained"}
    assert rows["x-c-d"]["sold_at_auction"] is False and rows["x-c-d"]["overseas"] is False


def test_history_and_past_tables(tmp_path):
    write(tmp_path / "history_points/Sheet1.csv", "Player,2025,2019\nA B,1,567,-\n".replace("1,567", '"1,567"'))
    write(tmp_path / "history_ownership/Sheet1.csv", "Player,2019,2025\nA B,,\"Firi, Srini\"\n")
    got = player_seasons(tmp_path, Names({"1": "A B"}))
    assert got == [{"player_id": "1", "season": 2025, "points": 1567, "owners": ["Firi", "Srini"]}]
    write(tmp_path / "p/2018_standings.csv", "Standings,Owner,Team,Points\n1,Ashkay,X,900.0\n2,Mubb ,Y,800\n")
    write(tmp_path / "p/2018_cumsum.csv", "Owner,1,2\nAshkay,400.0,900\nMubb,500,800\n")
    assert past_standings(tmp_path / "p")[0] == {"season": 2018, "owner": "Ash", "team_name": "X", "rank": 1,
                                                 "points": 900, "cumulative": [400, 900]}
    assert past_standings(tmp_path / "p")[1]["owner"] == "Mabbu" and past_standings(tmp_path / "p")[1]["cumulative"] == [500, 800]


def test_acquisitions_from_settings():
    got = acquisitions({2026: {"retentions_list": ["A"], "rtm_list": ["B"]}, 2025: {}})
    assert got == {(2026, "A"): "retained", (2026, "B"): "rtm"}
