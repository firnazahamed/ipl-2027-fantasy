"""Load the 2023-2025 draft price lists into season_players, so those seasons get a Stats page.

The lists come from the old apps' storage buckets (summer-is-coming-<year>/…price_list.csv), saved to
data/sheets/<year>_price_list/price_list.csv. Only season_players (and any player new to the site) is
written; nothing else from the history import is touched.

    python3 scripts/load_old_prices.py --dry-run
    python3 scripts/load_old_prices.py
"""

from __future__ import annotations

import argparse
import runpy
import sys
from collections import Counter
from pathlib import Path

REPO = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(REPO))

from jobs.common import Supabase  # noqa: E402
from sic_engine.history import SEASONS  # noqa: E402
from sic_engine.sheets import Names, acquisitions, season_players  # noqa: E402

YEARS = (2023, 2024, 2025)


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--dry-run", action="store_true")
    ap.add_argument("--ct", type=Path, default=REPO.parents[1], help="folder holding Summer-2023 ... Summer-2026")
    args = ap.parse_args()
    db = Supabase()
    names = Names({p["id"]: p["name"] for p in db.get("players", select="id,name")})
    settings = {y: runpy.run_path(str(args.ct / rel / "settings.py")) for y, (rel, _) in SEASONS.items() if y in YEARS}
    rows = [r for r in season_players(REPO / "data" / "sheets", names, acquisitions(settings)) if r["season"] in YEARS]
    for y in YEARS:
        mine = [r for r in rows if r["season"] == y]
        print(f"{y}: {len(mine)} players, {sum(r['drafted'] for r in mine)} on the draft list, "
              f"prices {sorted(Counter(r['price'] for r in mine if r['drafted']).items(), reverse=True)}, "
              f"roles missing {sum(r['role'] is None for r in mine)}, "
              f"retained/RTM {sum(bool(r['acquired']) for r in mine)}")
    new = sorted(names.new.items())
    print(f"{len(new)} names not matched to a player on the site (they'd get x- placeholder ids):")
    for pid, n in new:
        print("  ", n)
    if args.dry_run:
        return
    db.upsert("players", [{"id": pid, "name": n} for pid, n in new], "id")
    db.upsert("season_players", rows, "season,player_id")
    print(f"Uploaded {len(rows)} season_players rows. The site shows them within 5 minutes.")


if __name__ == "__main__":
    main()
