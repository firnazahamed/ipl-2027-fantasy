#!/usr/bin/env python3
"""Who picked whom in which round of a draft, plus that draft's retentions and RTMs, from the draft-day
workbook's "Team wise" sheet (columns: A Pick #, B Picked by, C S. No ("R<n>" for a retention), D Player Name,
I Price, J "RTM"). Fills season_players.draft_owner, draft_round and acquired (migration 012).

    python3 scripts/load_draft_order.py 2026 "../../Summer-2026/Summer is coming - IPL 2026 - Draft day.xlsx" --dry-run
    python3 scripts/load_draft_order.py 2026 "../../Summer-2026/Summer is coming - IPL 2026 - Draft day.xlsx"

Every player must already be in that season's player list (the draft loader or history import puts them there).
Safe to re-run. Needs SUPABASE_URL and SUPABASE_SECRET_KEY in .env. No extra packages: the .xlsx is read directly.
"""

from __future__ import annotations

import argparse
import re
import sys
import zipfile
import xml.etree.ElementTree as ET
from pathlib import Path

REPO = Path(__file__).resolve().parents[1]
sys.path[:0] = [str(REPO / "jobs"), str(REPO)]
from common import Supabase  # noqa: E402

from sic_engine.sheets import Names, _owner  # noqa: E402

NS = {"m": "http://schemas.openxmlformats.org/spreadsheetml/2006/main",
      "r": "http://schemas.openxmlformats.org/officeDocument/2006/relationships"}


def read_sheet(path: Path, name: str) -> list[dict[str, str]]:
    """One worksheet as rows of {column letter: text}, empty cells left out."""
    z = zipfile.ZipFile(path)
    shared = ["".join(t.itertext()) for t in ET.fromstring(z.read("xl/sharedStrings.xml")).findall("m:si", NS)] \
        if "xl/sharedStrings.xml" in z.namelist() else []
    rels = {r.get("Id"): r.get("Target") for r in ET.fromstring(z.read("xl/_rels/workbook.xml.rels"))}
    for s in ET.fromstring(z.read("xl/workbook.xml")).find("m:sheets", NS):
        if s.get("name") != name:
            continue
        target = rels[s.get(f"{{{NS['r']}}}id")].lstrip("/")
        target = target if target.startswith("xl/") else f"xl/{target}"
        rows = []
        for row in ET.fromstring(z.read(target)).iter(f"{{{NS['m']}}}row"):
            cells = {}
            for c in row.findall("m:c", NS):
                v, t = c.find("m:v", NS), c.get("t")
                text = "".join(c.itertext()) if t == "inlineStr" else "" if v is None else shared[int(v.text)] if t == "s" else v.text
                if text.strip():
                    cells[re.match(r"[A-Z]+", c.get("r")).group()] = text.strip()
            rows.append(cells)
        return rows
    sys.exit(f"No sheet called {name!r} in {path.name}.")


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("year", type=int)
    ap.add_argument("xlsx", type=Path)
    ap.add_argument("--sheet", default="Team wise")
    ap.add_argument("--dry-run", action="store_true")
    args = ap.parse_args()

    db = Supabase(dry_run=args.dry_run)
    owners = {o["handle"] for o in db.get("owners", select="handle")}
    listed = {r["player_id"] for r in db.get("season_players", select="player_id", season=args.year)}
    names = Names({p["id"]: p["name"] for p in db.get("players", select="id,name")})

    picks, problems = [], []
    for c in read_sheet(args.xlsx, args.sheet):
        if not (c.get("A") and c.get("B") and c.get("D")) or not re.fullmatch(r"\d+(\.0)?", c["A"]):
            continue
        owner, rnd, name = _owner(c["B"]), int(float(c["A"])), c["D"]
        pid = names.id(name)
        if owner not in owners:
            problems.append(f"unknown owner {c['B']!r}")
        elif pid not in listed:
            problems.append(f"{name} ({owner}, round {rnd}) isn't in the {args.year} player list")
        else:
            acquired = "retained" if c.get("C", "").upper().startswith("R") else "rtm" if c.get("J", "").upper() == "RTM" else None
            picks.append({"player_id": pid, "draft_owner": owner, "draft_round": rnd, "acquired": acquired, "name": name})

    by_owner: dict[str, list[int]] = {}
    for p in picks:
        by_owner.setdefault(p["draft_owner"], []).append(p["draft_round"])
    for o, rounds in sorted(by_owner.items()):
        if sorted(rounds) != list(range(1, len(rounds) + 1)):
            problems.append(f"{o}: rounds {sorted(rounds)} have gaps or repeats")
    if problems:
        sys.exit("Fix these first:\n  " + "\n  ".join(problems))

    print(f"{len(picks)} picks for {len(by_owner)} owners; "
          f"{sum(p['acquired'] == 'retained' for p in picks)} retained, {sum(p['acquired'] == 'rtm' for p in picks)} RTM")
    for p in picks:
        if p["acquired"]:
            print(f"  {p['draft_owner']:7} round {p['draft_round']:2}  {p['acquired']:8}  {p['name']}")
        values = {"draft_owner": p["draft_owner"], "draft_round": p["draft_round"]}
        if p["acquired"]:
            values["acquired"] = p["acquired"]
        db.patch("season_players", values, season=args.year, player_id=p["player_id"])
    print("Dry run: nothing written." if args.dry_run else "Saved.")


if __name__ == "__main__":
    main()
