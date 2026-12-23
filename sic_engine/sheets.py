"""Rows from the Google Sheets export (scripts/export_sheets.py -> data/sheets/).

Adds what the old apps kept in Sheets rather than in files:
  * season_players: IPL team, role, overseas, price, whether the player was
    drafted, and whether he is in the unsold pool (the pool sheet as it stood at the end)
  * trades + trade_items: every trade logged in 2024-2026
  * player_seasons: points and owners per season for 2019-2025 (the old
    "history" sheets that fed the player profile page)

Names are matched to the ESPNcricinfo ids already in the database. A handful of
spellings differ between sheets and scorecards; ALIASES fixes those. Players who
never appeared in a 2023-2026 scorecard get a stable made-up id ("x-<slug>").
"""

from __future__ import annotations

import csv
import re
from pathlib import Path

# Sheet spelling -> scorecard spelling (lower case). Checked by hand.
ALIASES = {
    # 2023-2025 draft price lists
    "abdul p a": "abdul basith", "abhinav sadarangani": "abhinav manohar", "bhagath verma": "bhagath varma",
    "fazal haq farooqi": "fazalhaq farooqi", "joshua little": "josh little", "ks bharat": "srikar bharat",
    "kumar kartikeya singh": "kumar kartikeya", "m. siddharth": "manimaran siddharth",
    "mukesh chowdhary": "mukesh choudhary", "n. jagadeesan": "narayan jagadeesan", "r sai kishore": "sai kishore",
    "r sonu yadav": "sonu yadav", "raj angad bawa": "raj bawa", "sai sudarshan": "sai sudharsan",
    "shahbaz ahamad": "shahbaz ahmed", "yudhvir charak": "yudhvir singh",
    "allah ghazanfar": "am ghazanfar", "alzarri jopeph": "alzarri joseph", "aman khan": "aman hakim khan",
    "ankit singh rajpoot": "ankit rajpoot", "avanish rao aravelly": "aravelly avanish",
    "dilshan madhushanka": "dilshan madushanka", "fazalhaq farroqi": "fazalhaq farooqi",
    "gurkeerat singh": "gurkeerat singh mann", "gurnoor singh brar": "gurnoor brar",
    "jake fraser-mcgurk": "jake fraser mcgurk", "kunal rathore": "kunal singh rathore",
    "lhuan-dre pretorius": "lhuan dre pretorius", "lungisani ngidi": "lungi ngidi",
    "mathew short": "matthew short", "mitch marsh": "mitchell marsh", "mohammad izhar": "mohd izhar",
    "naveen-ul-haq": "naveen ul haq", "nitish reddy": "nitish kumar reddy", "pravin dubey": "praveen dubey",
    "rasikh dar": "rasikh salam", "rasikh salam dar": "rasikh salam",
    "ravisrinivasan sai kishore": "sai kishore", "rituraj gaekwad": "ruturaj gaikwad",
    "shahbaz ahmad": "shahbaz ahmed", "shahrukh khan": "m shahrukh khan", "shamar jospeh": "shamar joseph",
    "smaran ravichandran": "ravichandran smaran", "steve smith": "steven smith",
    "swastik chhikara": "swastik chikara", "tanush kotiyan": "tanush kotian",
    "tom kohler-cadmore": "tom kohler cadmore", "vaibhav suryavanshi": "vaibhav sooryavanshi",
    # 2026 draft-day sheet
    "r smaran": "ravichandran smaran", "tejasvi singh": "tejasvi dahiya", "mitch owen": "mitchell owen",
    "viijayakanth viyaskanth": "vijayakanth viyaskanth", "vishwanath pratap singh": "vishwanath singh",
    "vyshak vijaykumar": "vijaykumar vyshak", "wanindu hasaranga de silva": "wanindu hasaranga",
    "yudhvir singh charak": "yudhvir singh",
    # 2019 sheet spellings
    "rashid khan arman": "rashid khan", "harpreet bhar": "harpreet brar", "m.ashwin": "murugan ashwin",
    "mujeeb zadran": "mujeeb ur rahman", "kuldeep singh yadav": "kuldeep yadav", "varun cv": "varun chakravarthy",
    "colin de grandhomme": "colin de grandhomme", "barinder singh sran": "barinder sran",
    "carlos brathwaite": "carlos brathwaite", "billy stanlake": "billy stanlake",
}

ROLES = {"batter": "BAT", "batsman": "BAT", "bat": "BAT", "bowler": "BOWL", "bowl": "BOWL",
         "all-rounder": "AR", "all rounder": "AR", "allrounder": "AR", "ar": "AR",
         "wicketkeeper": "WK", "wicket-keeper": "WK", "wicket keeper": "WK", "wk": "WK"}

TRADE_KINDS = {"unsold": "unsold", "injury": "injury", "inter": "swap"}


def _rows(path: Path) -> list[dict[str, str]]:
    if not path.exists():
        return []
    with path.open(newline="") as f:
        return [{(k or "").strip(): (v or "").strip() for k, v in r.items()} for r in csv.DictReader(f)]


def _pick(row: dict[str, str], *names: str) -> str:
    low = {k.lower(): v for k, v in row.items()}
    for n in names:
        if low.get(n.lower()):
            return low[n.lower()]
    for k, v in low.items():  # "Price 2024", "2026 Price"
        if any(n.lower() in k for n in names) and v:
            return v
    return ""


def _slug(name: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-")


def week_no(text: str) -> int | None:
    m = re.search(r"\d+", text or "")
    return int(m.group()) if m else None


class Names:
    """Sheet name -> player id, creating made-up ids for players never seen in a scorecard."""

    def __init__(self, players: dict[str, str]):
        self.by_name = {}
        for pid, name in players.items():
            self.by_name.setdefault(name.strip().lower(), pid)
        self.new: dict[str, str] = {}  # id -> display name

    def id(self, name: str) -> str | None:
        name = " ".join(name.split())
        if not name or name in ("-", "nan") or name.isdigit():  # a blank name with the row number in its place
            return None
        key = name.lower()
        key = ALIASES.get(key, key)
        if key in self.by_name:
            return self.by_name[key]
        pid = "x-" + _slug(name)
        self.by_name[key] = pid
        self.new[pid] = name
        return pid


def season_players(sheets: Path, names: Names, acquired: dict[tuple[int, str], str] | None = None) -> list[dict]:
    """IPL team, role, overseas and price per season. The price list (drafted)
    wins over the unsold sheet when a player is on both."""
    out: dict[tuple[int, str], dict] = {}
    pool: set[tuple[int, str]] = set()
    for year in (2023, 2024, 2025, 2026):
        sources = [(sheets / f"{year}_price_list" / "price_list.csv", True),
                   (sheets / f"{year}_unsold" / "Unsold_players.csv", False)]
        for path, sold in sources:
            for r in _rows(path):
                pid = names.id(_pick(r, "Player Name", "Player_name", "Name"))
                if pid and not sold:
                    pool.add((year, pid))
                if not pid or (year, pid) in out:
                    continue
                nat = _pick(r, "Nationality", "Country").lower()
                price = _pick(r, "Price")
                out[(year, pid)] = {
                    "season": year, "player_id": pid,
                    "ipl_team": _pick(r, "Team").upper() or None,
                    "role": ROLES.get(_pick(r, "Category", "Role").lower()),
                    "overseas": (nat not in ("indian", "india")) if nat else None,
                    "price": float(price) if re.fullmatch(r"\d+(\.\d+)?", price) else None,
                    "drafted": sold,
                }
    kept = {(y, names.id(n)): kind for (y, n), kind in (acquired or {}).items()}
    for key, row in out.items():
        row["in_unsold_pool"] = key in pool
        row["acquired"] = kept.get(key)
    return list(out.values())


def acquisitions(settings_by_year: dict[int, dict]) -> dict[tuple[int, str], str]:
    """(year, sheet name) -> "retained" / "rtm", from each old app's settings.py lists.
    The 2026 lists carry a stale TODO comment but are the real 2026 picks: every
    retained player's price went up by 3 (the only 13s and 18s on the price list)."""
    out = {}
    for year, ns in settings_by_year.items():
        for name in ns.get("retentions_list", []):
            out[(year, name)] = "retained"
        for name in ns.get("rtm_list", []):
            out[(year, name)] = "rtm"
    return out


def trades(sheets: Path, names: Names, owners: list[str]) -> tuple[list[dict], list[dict]]:
    """One trade per row of each owner's sheet. An inter-team trade is logged on both
    owners' sheets; the second copy is dropped. Ids are stable so re-imports upsert."""
    trade_rows, items, seen = [], [], set()
    for year in (2024, 2025, 2026):
        for oi, owner in enumerate(owners):
            for r in _rows(sheets / f"{year}_trades" / f"{owner}.csv"):
                p_in = names.id(_pick(r, "Player in"))
                p_out = names.id(_pick(r, "Player out"))
                if not p_in or not p_out:
                    continue
                kind_text = _pick(r, "Transfer type").lower()
                kind = next((v for k, v in TRADE_KINDS.items() if k in kind_text), "unsold")
                with_ = _pick(r, "With")
                other = with_ if kind == "swap" and with_ in owners else None
                wk = week_no(_pick(r, "Trade effective", "Effective"))
                key = (year, wk, frozenset({owner, other or ""}), frozenset({p_in, p_out}))
                if other and key in seen:
                    continue
                seen.add(key)
                seq = week_no(_pick(r, "S.no", "S no", "Sno")) or len(trade_rows) + 1
                tid = year * 10000 + oi * 100 + seq
                trade_rows.append({
                    "id": tid, "season": year, "week_no": wk, "proposer": owner, "counterparty": other,
                    "status": "completed", "kind": kind, "note": _pick(r, "Transfer type") or None,
                })
                items.append({"trade_id": tid, "player_id": p_in, "from_owner": other, "to_owner": owner})
                items.append({"trade_id": tid, "player_id": p_out, "from_owner": owner, "to_owner": other})
    return trade_rows, items


def player_seasons(sheets: Path, names: Names) -> list[dict]:
    """Points and owners per season, 2019-2025, from the old history sheets."""
    out: dict[tuple[str, int], dict] = {}

    def row(pid: str, year: int) -> dict:
        return out.setdefault((pid, year), {"player_id": pid, "season": year, "points": None, "owners": []})

    for r in _rows(sheets / "history_points" / "Sheet1.csv"):
        pid = names.id(r.get("Player", ""))
        for k, v in r.items():
            if pid and k.isdigit() and re.fullmatch(r"-?\d+(\.\d+)?", v.replace(",", "")):
                row(pid, int(k))["points"] = round(float(v.replace(",", "")))
    for r in _rows(sheets / "history_ownership" / "Sheet1.csv"):
        pid = names.id(r.get("Player", ""))
        for k, v in r.items():
            if pid and k.isdigit() and v:
                row(pid, int(k))["owners"] = [o.strip() for o in v.split(",") if o.strip()]
    return sorted(out.values(), key=lambda r: (r["player_id"], r["season"]))


def build_sheets(sheets: Path, players: dict[str, str], owners: list[str],
                 acquired: dict[tuple[int, str], str] | None = None) -> dict[str, list[dict]]:
    """players: existing id -> name. Returns new rows per table (players holds only new ids)."""
    names = Names(players)
    sp = season_players(sheets, names, acquired)
    tr, ti = trades(sheets, names, owners)
    ps = player_seasons(sheets, names)
    return {
        "players": [{"id": pid, "name": n} for pid, n in sorted(names.new.items())],
        "season_players": sp, "trades": tr, "trade_items": ti, "player_seasons": ps,
    }


# Short names the 2018-2019 apps used, mapped to today's handles.
OWNER_NAMES = {"Ashkay": "Ash", "Akshay": "Ash", "Mubb": "Mabbu", "Sid": "Siddhu", "Saj": "Saju"}


def _owner(name: str) -> str:
    name = (name or "").strip()
    return OWNER_NAMES.get(name, name)


def past_standings(folder: Path, years=range(2018, 2023)) -> list[dict]:
    """Final table + running totals per owner, from scripts/export_past_seasons.py output.
    Only for seasons with no match-by-match data in the database."""
    out = []
    for year in years:
        table = _rows(folder / f"{year}_standings.csv")
        if not table:
            continue
        cum: dict[str, list[int]] = {}
        for r in _rows(folder / f"{year}_cumsum.csv"):
            owner = _owner(r.get("Owner", ""))
            cols = sorted((int(re.sub(r"\D", "", k)), v) for k, v in r.items() if re.search(r"\d", k) and v)
            cum[owner] = [round(float(v)) for _, v in cols]
        ranked = sorted(table, key=lambda r: -float(_pick(r, "Points") or 0))
        for i, r in enumerate(ranked, start=1):
            owner = _owner(_pick(r, "Owner"))
            rank = _pick(r, "Standings", "Rank")
            out.append({"season": year, "owner": owner, "team_name": _pick(r, "Team") or None,
                        "rank": int(float(rank)) if rank else i,
                        "points": round(float(_pick(r, "Points") or 0)), "cumulative": cum.get(owner, [])})
    return out
