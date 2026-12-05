"""Pure steps of the 2027 scoring job: turn a scored match into database rows, put
fixtures into weeks, and work out each owner's points. No network or database here;
jobs/ingest.py does the fetching and writing.
"""

from __future__ import annotations

from collections import defaultdict
from dataclasses import dataclass
from datetime import date, datetime, timedelta, timezone

from .models import MatchInput, MatchResult
from .rules import LineupRules
from .standings import apply_multiplier, sub_points

IST = timezone(timedelta(hours=5, minutes=30))
PLAYOFF_WORDS = ("qualifier", "eliminator", "final")


# ── Match → player_match_points rows (same shape as the history import) ─────────

def _overs(balls: int) -> str:
    return f"{balls // 6}.{balls % 6}" if balls % 6 else str(balls // 6)


def player_rows(match: MatchInput, result: MatchResult) -> list[dict]:
    """One row per player who took part, with the scorecard detail the website shows."""
    pos: dict[str, int] = {}
    per_team: dict[int, int] = defaultdict(int)
    team_of = {p.player_id: p.team for p in match.players}
    for b in match.batting:
        t = team_of.get(b.player_id, 0)
        per_team[t] += 1
        pos[b.player_id] = per_team[t]
    batted_teams = {team_of.get(b.player_id) for b in match.batting}
    bat = {b.player_id: b for b in match.batting}
    bowl = {w.player_id: w for w in match.bowling}

    rows = []
    for pid, p in result.points.items():
        bd = p.breakdown
        detail: dict = {}
        if pid in bat:
            b = bat[pid]
            detail["bat"] = {"pos": pos[pid], "how": b.dismissal, "r": b.runs, "b": b.balls, "4s": b.fours, "6s": b.sixes,
                             "sr": round(100 * b.runs / b.balls, 2) if b.balls else None,
                             "pts": [bd.get("bat_base", 0), bd.get("bat_pace", 0), bd.get("bat_milestone", 0), bd.get("bat_impact", 0)]}
        elif p.team in batted_teams:
            detail["bat"] = {"pos": 0, "how": "DNB", "r": 0, "b": 0, "4s": 0, "6s": 0, "sr": None, "pts": [0, 0, 0, 0]}
        if pid in bowl and bowl[pid].balls:
            w = bowl[pid]
            detail["bowl"] = {"o": _overs(w.balls), "m": w.maidens, "r": w.runs, "w": w.wickets,
                              "econ": round(w.economy if w.economy is not None else 6 * w.runs / w.balls, 2),
                              "dots": w.dots, "wd": 0, "nb": 0,
                              "pts": [bd.get("bowl_base", 0), bd.get("bowl_pace", 0), bd.get("bowl_milestone", 0), bd.get("bowl_impact", 0)]}
        rows.append({"match_id": match.match_id, "player_id": pid, "team_no": p.team, "batting": p.batting,
                     "bowling": p.bowling, "fielding": p.fielding, "bonus": p.bonus, "breakdown": detail or None})
    return rows


# ── Fixtures → weeks ─────────────────────────────────────────────────────────

@dataclass
class Fixture:
    match_id: str
    starts_at: datetime          # UTC
    title: str                   # "1st Match", "Qualifier 1", "Final"
    team1: str | None
    team2: str | None


def assign_weeks(fixtures: list[Fixture], first_day: date | None = None,
                 min_last_week: int = 5) -> tuple[dict[str, int], dict[int, datetime]]:
    """Weeks run Saturday to Friday on Indian dates, as in 2026; the playoffs are a week
    of their own. A last league week with fewer than `min_last_week` matches joins the
    week before (2026: Sat-Mon before the playoffs went into week 8).
    Returns (week per match, lock time per week = its first match's start)."""
    ordered = sorted(fixtures, key=lambda f: f.starts_at)
    league = [f for f in ordered if not any(w in f.title.lower() for w in PLAYOFF_WORDS)]
    start = first_day or league[0].starts_at.astimezone(IST).date()
    start -= timedelta(days=(start.weekday() - 5) % 7)   # back to that Saturday
    week: dict[str, int] = {}
    for f in league:
        week[f.match_id] = (f.starts_at.astimezone(IST).date() - start).days // 7 + 1
    last = max(week.values(), default=0)
    if last > 1 and sum(1 for w in week.values() if w == last) < min_last_week:
        week = {m: min(w, last - 1) for m, w in week.items()}
        last -= 1
    for f in ordered:
        week.setdefault(f.match_id, last + 1)
    lock: dict[int, datetime] = {}
    for f in ordered:
        w = week[f.match_id]
        if w not in lock or f.starts_at < lock[w]:
            lock[w] = f.starts_at
    return week, lock


# ── Owner points ─────────────────────────────────────────────────────────────

@dataclass
class OwnerWeek:
    owner: str
    xi: list[str]          # C, VC, then the rest
    subs_in: list[str]     # bench players subbed in for the week


def owner_match_rows(match_id: str, totals: dict[str, int], lineups: list[OwnerWeek], rules: LineupRules) -> list[dict]:
    """owner_match_points rows for one match. totals: raw points per player in that match.
    Every owner gets a row (0 if none of their players played), as the history has."""
    rows = []
    for lu in lineups:
        lines: dict[str, int] = {}
        for i, pid in enumerate(lu.xi):
            if pid not in totals:
                continue
            mult = rules.captain_mult if i == 0 else rules.vice_captain_mult if i == 1 else None
            lines[pid] = apply_multiplier(totals[pid], mult) if mult else totals[pid]
        for pid in lu.subs_in:
            if pid in totals:
                lines[pid] = sub_points(totals[pid], rules.sub_mult)
        rows.append({"match_id": match_id, "owner": lu.owner, "points": sum(lines.values()), "lines": lines})
    return rows
