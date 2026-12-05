"""Bench substitutions, ported from the 2026 app (get_bench_subs.compute_subs_core and
helpers.is_valid_swap). A bench player who played in the week can replace an XI player
who didn't, scoring at the sub rate, as long as the XI keeps the role minimums (only down
to what it already had) and the overseas cap.

The 2027 difference: the scoring job applies these automatically when a week finishes,
and the admin can block one (sub_overrides), in which case that bench player is
skipped and the next valid one is tried.
"""

from __future__ import annotations

from dataclasses import dataclass

from .rules import LineupRules

BAT = {"BAT", "WK", "AR"}
BOWL = {"BOWL", "AR"}


@dataclass(frozen=True)
class Info:
    role: str | None
    overseas: bool


def counts(xi: list[str], info: dict[str, Info]) -> tuple[int, int, int, int]:
    roles = [info.get(p, Info(None, False)) for p in xi]
    return (sum(r.role in BAT for r in roles), sum(r.role in BOWL for r in roles),
            sum(r.role == "WK" for r in roles), sum(r.overseas for r in roles))


def valid_swap(current: list[str], candidate: list[str], info: dict[str, Info], rules: LineupRules) -> bool:
    a, b = counts(current, info), counts(candidate, info)
    mins = (rules.min_batters, rules.min_bowlers, rules.min_wicketkeepers)
    if any(new < min(cur, t) for cur, new, t in zip(a[:3], b[:3], mins)):
        return False
    return b[3] <= rules.max_overseas


def week_subs(xi: list[str], bench: list[str], played: set[str], raw: dict[str, int],
              info: dict[str, Info], rules: LineupRules, blocked: frozenset[str] = frozenset()) -> list[tuple[str, str]]:
    """[(player out, player in)] for one owner's week. xi in submitted order (C, VC, ...)."""
    no_play = [p for p in xi if p not in played]
    bench_played = sorted((p for p in bench if p in played and p not in blocked), key=lambda p: -raw.get(p, 0))
    if not no_play or not bench_played:
        return []
    current, used_out, subs = list(xi), set(), []
    for p in bench_played:
        for out in no_play:
            if out in used_out:
                continue
            candidate = [p if x == out else x for x in current]
            if valid_swap(current, candidate, info, rules):
                subs.append((out, p))
                current = candidate
                used_out.add(out)
                break
    return subs
