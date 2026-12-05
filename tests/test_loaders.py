"""Fixture and auction loaders (scripts/load_fixtures.py, scripts/load_auction.py)."""

import json
import sys
from pathlib import Path

import pytest

REPO = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(REPO / "scripts"))
sys.path.insert(0, str(REPO / "jobs"))
RAW = REPO / "data" / "raw"


@pytest.mark.skipif(not (RAW / "1527674_page.json").exists(), reason="no saved ESPN page")
def test_finds_matches_in_an_espn_page():
    import load_fixtures as lf
    found = {}
    lf.find_matches(json.loads((RAW / "1527674_page.json").read_text()), "1510719", found)
    f = lf.to_fixture(found["1527674"])
    assert (f.title, {f.team1, f.team2}, f.starts_at.isoformat()) == ("1st Match", {"SRH", "RCB"}, "2026-03-28T14:00:00+00:00")
    assert lf.match_no("1st Match", 9) == 1 and lf.match_no("Qualifier 1", 71) == 71


def test_auction_loader(tmp_path, monkeypatch, capsys):
    import load_auction as la
    from test_ingest_job import FakeDb

    (tmp_path / "a.csv").write_text("Owner,Player Name,Team,Nationality,Category,Price,Acquired\n"
                                    "Srini,Virat Kohli,RCB,Indian,Batter,15,rtm\nSrini,New Kid,CSK,Overseas,Bowler,4,\n"
                                    "Nobody,X Y,MI,Indian,Batter,4,\n")
    (tmp_path / "u.csv").write_text("Player Name,Team,Nationality,Category,Price\nYash Dayal,RCB,Indian,Bowler,7\n")
    (tmp_path / "o.csv").write_text("Owner,Team name,Email\nSrini,Jeipomda XI,SRINI@x.com\n")
    db = FakeDb({"seasons": [{"year": 2027}], "players": [{"id": "253802", "name": "Virat Kohli"}, {"id": "1", "name": "Yash Dayal"}],
                 "owners": [{"handle": "Srini"}]})
    monkeypatch.setattr(la, "Supabase", lambda dry_run=False: db)
    monkeypatch.setattr(sys, "argv", ["x", "2027", "--auction", str(tmp_path / "a.csv"), "--unsold", str(tmp_path / "u.csv"),
                                      "--owners", str(tmp_path / "o.csv")])
    la.main()
    out = capsys.readouterr().out
    assert "unknown owner 'Nobody'" in out and "Srini has 2 players" in out
    sp = {r["player_id"]: r for r in db.t["season_players"]}
    assert sp["253802"]["acquired"] == "rtm" and sp["253802"]["sold_at_auction"] and not sp["253802"]["in_unsold_pool"]
    assert sp["x-new-kid"]["overseas"] is True and sp["1"]["in_unsold_pool"] is True
    assert {(r["player_id"], r["how"]) for r in db.t["squad_players"]} == {("253802", "rtm"), ("x-new-kid", "auction")}
    assert db.t["owners"][0]["email"] == "srini@x.com" and db.t["season_owners"][0]["team_name"] == "Jeipomda XI"
