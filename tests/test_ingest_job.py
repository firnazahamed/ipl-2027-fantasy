"""The whole scoring job (jobs/ingest.py) against an in-memory database holding 2026.

Two 2026 matches are reset to "scheduled" and re-scored from their saved ESPN pages;
every owner's points must come back as the 2026 app had them. Needs the 2026 folder,
data/sheets (roles) and data/raw pages; skipped otherwise.
"""

import copy
import json
import os
import sys
from collections import defaultdict
from datetime import datetime, timedelta, timezone
from pathlib import Path

import pytest

REPO = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(REPO / "jobs"))

from sic_engine.history import SEASONS, build_all  # noqa: E402
from sic_engine.sheets import Names, season_players  # noqa: E402

CT = Path(os.environ.get("SIC_CT_DIR", REPO.parents[1]))
RAW, SHEETS = REPO / "data" / "raw", REPO / "data" / "sheets"
MATCHES = ["1527674", "1529290"]
ready = (CT / SEASONS[2026][0] / "settings.py").exists() and SHEETS.exists() and all((RAW / f"{m}_page.json").exists() for m in MATCHES)
pytestmark = pytest.mark.skipif(not ready, reason="needs the 2026 folder, data/sheets and data/raw pages")

KEYS = {"players": ("id",), "player_match_points": ("match_id", "player_id"), "owner_match_points": ("match_id", "owner"),
        "lineups": ("season", "week_no", "owner", "player_id"), "matches": ("id",)}


class FakeDb:
    """The parts of jobs.common.Supabase the job uses, over plain lists."""

    def __init__(self, tables):
        self.t = tables
        self.dry_run = False
        self.writes = []

    def _match(self, row, filters):
        for col, v in filters.items():
            if isinstance(v, tuple):
                op, arg = v
                if op == "in" and str(row.get(col)) not in {str(a) for a in arg}:
                    return False
            elif str(row.get(col)) != str(v):
                return False
        return True

    def get(self, table, **f):
        f.pop("select", None)
        order = f.pop("order", None)
        rows = [copy.deepcopy(r) for r in self.t.get(table, []) if self._match(r, f)]
        if order:
            col = order.split(".")[0]
            rows.sort(key=lambda r: r.get(col) or 0)
        return rows

    def upsert(self, table, rows, on_conflict):
        keys = on_conflict.split(",")
        idx = {tuple(str(r[k]) for k in keys): r for r in self.t.setdefault(table, [])}
        for r in rows:
            k = tuple(str(r[c]) for c in keys)
            if k in idx:
                idx[k].update(copy.deepcopy(r))
            else:
                new = copy.deepcopy(r)
                if table == "player_match_points":
                    new["total"] = new["batting"] + new["bowling"] + new["fielding"] + new["bonus"]
                self.t[table].append(new)
                idx[k] = new
        if table == "player_match_points":
            for r in self.t[table]:
                r["total"] = r["batting"] + r["bowling"] + r["fielding"] + r["bonus"]
        self.writes.append((table, len(rows)))

    def patch(self, table, values, **eq):
        for r in self.t.get(table, []):
            if self._match(r, eq):
                r.update(values)

    def delete(self, table, **eq):
        self.t[table] = [r for r in self.t.get(table, []) if not self._match(r, eq)]

    def insert(self, table, row):
        self.t.setdefault(table, []).append(row)
        return row


@pytest.fixture(scope="module")
def stored():
    rows = build_all(CT, [2026]).rows
    names = {p["id"]: p["name"] for p in rows["players"]}
    rows["season_players"] = [r for r in season_players(SHEETS, Names(names)) if r["season"] == 2026]
    for p in rows["player_match_points"]:
        p["total"] = p["batting"] + p["bowling"] + p["fielding"] + p["bonus"]
    return rows


def fake_fetch(url):
    mid = url.rstrip("/").split("/")[-1]
    page = (RAW / f"{mid}_page.json").read_text()
    return f'<script id="__NEXT_DATA__" type="application/json">{page}</script>'.encode()


def test_rescoring_two_matches_reproduces_2026(stored):
    import ingest  # jobs/ingest.py

    t = copy.deepcopy(stored)
    t["seasons"][0]["status"] = "live"
    t["seasons"][0]["espn_series_id"] = "1510719"
    t["squad_players"], t["sub_overrides"], t["ingest_runs"] = [], [], []
    start = datetime(2026, 3, 1, tzinfo=timezone.utc)
    for m in t["matches"]:
        m["starts_at"] = (start + timedelta(days=m["match_no"])).isoformat()
        if m["id"] in MATCHES:
            m["status"] = "scheduled"
    t["player_match_points"] = [p for p in t["player_match_points"] if p["match_id"] not in MATCHES]
    t["owner_match_points"] = [r for r in t["owner_match_points"] if r["match_id"] not in MATCHES]
    for w in t["weeks"]:
        w["lock_at"] = start.isoformat()

    db = FakeDb(t)
    out = ingest.run(db, datetime(2026, 7, 1, tzinfo=timezone.utc), fetch=fake_fetch)
    assert out["matches_scored"] == 2, out["log"]

    # Player points: as stored, apart from the fielding catch the 2026 app missed.
    want = {(p["match_id"], p["player_id"]): p["total"] for p in stored["player_match_points"] if p["match_id"] in MATCHES}
    got = {(p["match_id"], p["player_id"]): p["total"] for p in t["player_match_points"] if p["match_id"] in MATCHES}
    diff = {k: (got.get(k), v) for k, v in want.items() if got.get(k) != v}
    assert diff == {("1529290", "1122621"): (49, 39)}

    # Owner points for every 2026 match: identical, except the one week-2 sub the 2026
    # admin decided differently (the job applies the rule; the admin can undo it).
    before = {(r["match_id"], r["owner"]): r["points"] for r in stored["owner_match_points"]}
    after = {(r["match_id"], r["owner"]): r["points"] for r in t["owner_match_points"]}
    week = {m["id"]: m["week_no"] for m in stored["matches"]}
    changed = {(week[m], o) for (m, o), p in after.items() if before.get((m, o)) != p}
    assert changed <= {(2, "Mabbu")}, changed
    assert len(after) == 74 * 11

    # Scorecard detail in the shape the website reads.
    row = next(p for p in t["player_match_points"] if p["match_id"] == "1527674" and (p.get("breakdown") or {}).get("bowl"))
    assert set(row["breakdown"]["bowl"]) >= {"o", "m", "r", "w", "econ", "dots", "pts"}
    assert any((p.get("breakdown") or {}).get("bat", {}).get("how") == "DNB" for p in t["player_match_points"] if p["match_id"] == "1527674")
    m = next(m for m in t["matches"] if m["id"] == "1527674")
    assert m["status"] == "complete" and {m["team1"], m["team2"]} == {"SRH", "RCB"}

    # A second run changes nothing.
    db.writes.clear()
    again = ingest.run(db, datetime(2026, 7, 1, tzinfo=timezone.utc), fetch=fake_fetch)
    assert again["matches_scored"] == 0 and again["owner_rows_changed"] == 0


def test_missing_lineup_carries_over_with_trades(stored):
    import ingest

    prev = [l for l in stored["lineups"] if l["week_no"] == 3 and l["owner"] == "Srini"]
    squad = [l["player_id"] for l in prev]
    out_player = next(l["player_id"] for l in prev if l["slot"] == "C")
    squad = [p for p in squad if p != out_player] + ["new-guy"]
    rows = ingest.carried_lineup(prev, squad, "Srini", 2026, 4)
    slots = {r["player_id"]: r["slot"] for r in rows}
    assert slots["new-guy"] == "C" and out_player not in slots and len(rows) == len(prev)
    assert "SUB" not in slots.values()
