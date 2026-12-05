#!/usr/bin/env python3
"""Load the auction: who owns whom from week 1, prices, roles, retentions and RTM,
the unsold pool, team names and the Google account each owner signs in with.

Export the auction sheet as CSV with these columns (extra columns are ignored):
    auction.csv   Owner, Player Name, Team, Nationality, Category, Price, Acquired
                  (Acquired: retained / rtm / blank for an auction buy)
    unsold.csv    Player Name, Team, Nationality, Category, Price
    owners.csv    Owner, Team name, Email

    python3 scripts/load_auction.py 2027 --auction auction.csv --unsold unsold.csv --owners owners.csv --dry-run
    python3 scripts/load_auction.py 2027 --auction auction.csv --unsold unsold.csv --owners owners.csv

Players are matched to ESPNcricinfo ids by name (same rules as the history import). A
player ESPN hasn't listed yet gets a placeholder id; the scoring job swaps in the real id
the first time he plays. Safe to re-run before the season starts.
"""

from __future__ import annotations

import argparse
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "jobs"))
from common import Supabase  # noqa: E402

from sic_engine.sheets import ROLES, Names, _pick, _rows  # noqa: E402


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("year", type=int)
    ap.add_argument("--auction", type=Path, required=True)
    ap.add_argument("--unsold", type=Path)
    ap.add_argument("--owners", type=Path)
    ap.add_argument("--dry-run", action="store_true")
    args = ap.parse_args()

    db = Supabase(dry_run=args.dry_run)
    if not db.get("seasons", year=args.year):
        sys.exit(f"No {args.year} season yet. Run scripts/load_fixtures.py first.")
    known = {p["id"]: p["name"] for p in db.get("players", select="id,name")}
    owners = {o["handle"] for o in db.get("owners", select="handle")}
    names = Names(known)
    problems: list[str] = []

    if args.owners:
        rows, so = [], []
        for r in _rows(args.owners):
            h = _pick(r, "Owner")
            if h not in owners:
                problems.append(f"owners.csv: unknown owner {h!r} (add them to the owners table first)")
                continue
            if _pick(r, "Email"):
                rows.append({"handle": h, "email": _pick(r, "Email").lower()})
            so.append({"season": args.year, "owner": h, "team_name": _pick(r, "Team name", "Team") or h})
        for row in rows:
            db.patch("owners", {"email": row["email"]}, handle=row["handle"])
        db.upsert("season_owners", so, "season,owner")

    sp, squad = {}, []
    def player(r: dict, sold: bool) -> str | None:
        name = _pick(r, "Player Name", "Player name", "Name")
        pid = names.id(name)
        if not pid:
            return None
        nat = _pick(r, "Nationality", "Country").lower()
        price = _pick(r, "Price")
        acquired = _pick(r, "Acquired").lower() or None
        sp[pid] = {"season": args.year, "player_id": pid, "ipl_team": _pick(r, "Team").upper() or None,
                   "role": ROLES.get(_pick(r, "Category", "Role").lower()),
                   "overseas": (nat not in ("indian", "india")) if nat else None,
                   "price": float(price) if price.replace(".", "", 1).isdigit() else None,
                   "sold_at_auction": sold, "in_unsold_pool": not sold,
                   "acquired": acquired if acquired in ("retained", "rtm") else None}
        if sp[pid]["role"] is None:
            problems.append(f"{name}: unknown role {_pick(r, 'Category', 'Role')!r}")
        return pid

    for r in _rows(args.auction):
        owner = _pick(r, "Owner")
        if owner not in owners:
            problems.append(f"auction.csv: unknown owner {owner!r} for {_pick(r, 'Player Name')}")
            continue
        pid = player(r, True)
        if pid:
            squad.append({"season": args.year, "owner": owner, "player_id": pid, "from_week": 1,
                          "how": sp[pid]["acquired"] or "auction"})
    for r in _rows(args.unsold) if args.unsold else []:
        player(r, False)

    sizes: dict[str, int] = {}
    for s in squad:
        sizes[s["owner"]] = sizes.get(s["owner"], 0) + 1
    for o, n in sorted(sizes.items()):
        if n != 15:
            problems.append(f"{o} has {n} players (expected 15)")
    if problems:
        print("Check these:\n  " + "\n  ".join(problems))

    db.upsert("players", [{"id": pid, "name": n} for pid, n in names.new.items()], "id")
    db.upsert("season_players", list(sp.values()), "season,player_id")
    db.upsert("squad_players", squad, "season,player_id,from_week")
    print(f"{len(squad)} squad places across {len(sizes)} owners, {sum(not v['sold_at_auction'] for v in sp.values())} in the pool, "
          f"{len(names.new)} players not on ESPN yet (placeholders).")
    if args.dry_run:
        print("Dry run: nothing written.")


if __name__ == "__main__":
    main()
