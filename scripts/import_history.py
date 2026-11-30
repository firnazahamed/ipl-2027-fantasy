#!/usr/bin/env python3
"""Import SIC history into Supabase: 2023-2026 match data from the old apps' files, plus
trades, unsold pools, prices and 2019-2025 player history from data/sheets/ (written by
scripts/export_sheets.py) and 2018-2022 final tables from data/past_seasons/ (written by
scripts/export_past_seasons.py). Either folder can be missing; that part is skipped.

Run on your Mac after the migrations (supabase/migrations/001-003) are in place:
    cd ~/Documents/CT/Summer-2027/sic-2027
    python3 scripts/import_history.py --dry-run     # build + check, writes data/import_preview/
    python3 scripts/import_history.py               # upload, then verify the final tables

Reads SUPABASE_URL and SUPABASE_SECRET_KEY from ./.env (never printed).
Safe to re-run: rows are upserted, and imported penalties are replaced.
Needs Python 3.11+ and the old season folders in ~/Documents/CT.
"""

from __future__ import annotations

import argparse
import json
import ssl
import sys
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

REPO = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(REPO))

from sic_engine.history import TABLE_ORDER, build_all, check_tables  # noqa: E402
from sic_engine.history import SEASONS  # noqa: E402
from sic_engine.sheets import acquisitions, build_sheets, past_standings  # noqa: E402

EXTRA_TABLES = ["season_players", "trades", "trade_items", "player_seasons", "past_standings"]

PRIMARY_KEYS = {
    "owners": "handle", "seasons": "year", "season_owners": "season,owner", "players": "id",
    "weeks": "season,week_no", "matches": "id", "player_match_points": "match_id,player_id",
    "lineups": "season,week_no,owner,player_id", "owner_match_points": "match_id,owner",
    "honours": "season,competition,place", "season_players": "season,player_id", "trades": "id",
    "trade_items": "trade_id,player_id", "player_seasons": "player_id,season", "past_standings": "season,owner",
}
BATCH = 500

try:
    import certifi
    SSL_CONTEXT = ssl.create_default_context(cafile=certifi.where())
except ImportError:
    SSL_CONTEXT = ssl.create_default_context()


def load_env() -> dict[str, str]:
    env = {}
    path = REPO / ".env"
    if path.exists():
        for line in path.read_text().splitlines():
            if "=" in line and not line.strip().startswith("#"):
                k, v = line.split("=", 1)
                env[k.strip()] = v.split(" #")[0].strip().strip("'\"")
    return env


class Supabase:
    def __init__(self, url: str, key: str):
        self.base = url.rstrip("/") + "/rest/v1/"
        self.headers = {"apikey": key, "Content-Type": "application/json"}
        if key.startswith("eyJ"):  # legacy JWT-style service_role key
            self.headers["Authorization"] = f"Bearer {key}"

    def request(self, method: str, path: str, body=None, prefer: str | None = None):
        headers = dict(self.headers)
        if prefer:
            headers["Prefer"] = prefer
        data = json.dumps(body).encode() if body is not None else None
        req = urllib.request.Request(self.base + path, data=data, method=method, headers=headers)
        try:
            with urllib.request.urlopen(req, timeout=120, context=SSL_CONTEXT) as resp:
                raw = resp.read()
                return json.loads(raw) if raw else None
        except urllib.error.HTTPError as e:
            sys.exit(f"{method} {path.split('?')[0]} failed: HTTP {e.code}: {e.read().decode()[:500]}")
        except urllib.error.URLError as e:
            if "CERTIFICATE_VERIFY_FAILED" in str(e):
                sys.exit("SSL certificates missing for this Python. Run:  python3 -m pip install certifi")
            sys.exit(f"Could not reach Supabase: {e}")

    def upsert(self, table: str, rows: list[dict]) -> None:
        conflict = urllib.parse.quote(PRIMARY_KEYS[table], safe=",")
        for i in range(0, len(rows), BATCH):
            self.request("POST", f"{table}?on_conflict={conflict}", rows[i:i + BATCH],
                         prefer="resolution=merge-duplicates,return=minimal")


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--dry-run", action="store_true")
    ap.add_argument("--ct", type=Path, default=REPO.parents[1], help="folder holding Summer-2023 ... Summer-2026")
    args = ap.parse_args()

    imp = build_all(args.ct)
    sheets, past = REPO / "data" / "sheets", REPO / "data" / "past_seasons"
    for t in EXTRA_TABLES:
        imp.rows.setdefault(t, [])
    if sheets.exists():
        known = {r["id"]: r["name"] for r in imp.rows["players"]}
        owners = [r["handle"] for r in imp.rows["owners"]]
        import runpy
        settings = {y: runpy.run_path(str(args.ct / rel / "settings.py")) for y, (rel, _) in SEASONS.items()}
        extra = build_sheets(sheets, known, owners, acquisitions(settings))
        imp.rows["players"] += extra.pop("players")
        for t, rows in extra.items():
            imp.rows[t] = rows
    else:
        print("No data/sheets folder: skipping trades, unsold pools, prices and player history.")
    if past.exists():
        imp.rows["past_standings"] = past_standings(past)
    else:
        print("No data/past_seasons folder: skipping 2018-2022 final tables.")
    problems = imp.problems + check_tables(imp)
    print("Rows:", ", ".join(f"{t} {n:,}" for t, n in imp.counts().items()))
    if problems:
        print("\n".join(["Problems:"] + problems))
        sys.exit(1)
    print("Checks: every season's final table reproduces exactly.")

    if args.dry_run:
        out = REPO / "data" / "import_preview"
        out.mkdir(parents=True, exist_ok=True)
        for t, rows in imp.rows.items():
            (out / f"{t}.json").write_text(json.dumps(rows, indent=1))
        print(f"Dry run: wrote {out}. Nothing uploaded.")
        return

    env = load_env()
    url, key = env.get("SUPABASE_URL"), env.get("SUPABASE_SECRET_KEY")
    if not url or not key:
        sys.exit("Add SUPABASE_URL and SUPABASE_SECRET_KEY to .env first.")
    db = Supabase(url, key)

    seasons = ",".join(str(y) for y in imp.expected_tables)
    for table in TABLE_ORDER + EXTRA_TABLES:
        rows = imp.rows[table]
        if table == "point_adjustments":
            db.request("DELETE", f"point_adjustments?season=in.({seasons})&reason=like.*imported%20as%20recorded*")
            db.request("POST", "point_adjustments", rows, prefer="return=minimal")
        elif rows:
            db.upsert(table, rows)
        print(f"  uploaded {table}: {len(rows):,}")

    got = db.request("GET", f"standings?select=season,owner,points&season=in.({seasons})")
    live = {(r["season"], r["owner"]): r["points"] for r in got}
    bad = [f"{s} {o}: database {live.get((s, o))} vs {p}"
           for s, table in imp.expected_tables.items() for o, p in table.items() if live.get((s, o)) != p]
    print("\n".join(["Verify FAILED:"] + bad) if bad else
          f"Verified: the standings view in Supabase matches all {len(imp.expected_tables)} final tables.")
    sys.exit(1 if bad else 0)


if __name__ == "__main__":
    main()
