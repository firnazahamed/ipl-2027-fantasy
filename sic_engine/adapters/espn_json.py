"""Adapter for ESPNcricinfo's structured scorecard data.

ESPNcricinfo scorecard pages embed the whole match as JSON in a
<script id="__NEXT_DATA__"> tag. This reads that JSON, which needs no HTML
parsing, and gives player, fielder and Player of the Match IDs directly.
Player IDs are ESPN "objectId"s: the same IDs the 2026 app stored as Player_id.

This is not an official API, so the shape can change without notice. The
adapter checks for the fields it needs and raises ShapeChanged with the
missing path, so a change fails loudly instead of scoring wrongly.
"""

from __future__ import annotations

import json
import re

from ..models import BattingLine, BowlingLine, FieldingCredit, MatchInput, PlayerRef

_NEXT_DATA = re.compile(rb'<script id="__NEXT_DATA__"[^>]*>(.*?)</script>', re.S)


class ShapeChanged(ValueError):
    """ESPN's JSON no longer has a field the adapter relies on."""


def extract_page_json(html: bytes) -> dict:
    m = _NEXT_DATA.search(html)
    if not m:
        raise ShapeChanged("no __NEXT_DATA__ script in the page")
    return json.loads(m.group(1))


def _get(obj, *path):
    cur = obj
    for p in path:
        try:
            cur = cur[p]
        except (KeyError, IndexError, TypeError):
            raise ShapeChanged("missing " + ".".join(map(str, path))) from None
    return cur


def _pid(player: dict) -> str:
    return str(_get(player, "objectId"))


def _fielder_kind(short: str) -> str:
    s = (short or "").lower()
    if "stump" in s:
        return "stumping"
    if "run out" in s:
        return "run_out"
    return "catch"


def player_images(page: dict) -> dict[str, str]:
    """Every player on an ESPN page (scorecard or squad) with a photo: id -> image path.
    Prefers the square headshot. Only player objects count (they carry playing roles or
    batting styles), not teams or grounds, which also have objectIds and images."""
    out: dict[str, str] = {}

    def walk(o) -> None:
        if isinstance(o, dict):
            if "objectId" in o and "longName" in o and ("playingRoles" in o or "battingStyles" in o):
                img = o.get("headshotImageUrl") or o.get("imageUrl")
                if isinstance(img, str) and img.startswith("/"):
                    out[str(o["objectId"])] = img
            for v in o.values():
                walk(v)
        elif isinstance(o, list):
            for v in o:
                walk(v)

    walk(page)
    return out


def match_state(page: dict) -> str:
    """ESPN's match state, e.g. 'POST' once a match has finished."""
    return _get(page, "props", "appPageProps", "data", "match", "state")


def parse_match(page: dict) -> MatchInput:
    data = _get(page, "props", "appPageProps", "data")
    match, content = _get(data, "match"), _get(data, "content")
    innings = _get(content, "innings")

    # Team 1 = side batting first, as in 2026.
    team_no = {}
    for inn in innings:
        tid = _get(inn, "team", "id")
        team_no.setdefault(tid, len(team_no) + 1)

    players = []
    for side in _get(content, "matchPlayers", "teamPlayers"):
        no = team_no.get(_get(side, "team", "id"))
        if no is None:  # side never batted (e.g. washout): number it next
            no = team_no.setdefault(_get(side, "team", "id"), len(team_no) + 1)
        for entry in _get(side, "players"):
            p = _get(entry, "player")
            players.append(PlayerRef(_pid(p), _get(p, "longName"), no))

    batting, bowling, fielding = [], [], []
    for inn in innings:
        for b in _get(inn, "inningBatsmen"):
            if _get(b, "battedType") != "yes":
                continue  # DNB / impact sub: no batting line, as in 2026
            text = ((b.get("dismissalText") or {}).get("long") or "not out").strip()
            batting.append(BattingLine(_pid(_get(b, "player")), int(b["runs"] or 0), int(b["balls"] or 0),
                                       int(b["fours"] or 0), int(b["sixes"] or 0), text))
            if not b.get("isOut"):
                continue
            kind = _fielder_kind((b.get("dismissalText") or {}).get("short"))
            fielders = [f for f in (b.get("dismissalFielders") or []) if not f.get("isSubstitute")]
            if fielders:
                fielding.extend(FieldingCredit(_pid(_get(f, "player")), kind) for f in fielders)
            elif text.startswith("c & b") and b.get("dismissalBowler"):
                fielding.append(FieldingCredit(_pid(b["dismissalBowler"]), "catch"))
        for w in _get(inn, "inningBowlers"):
            if _get(w, "bowledType") != "yes" or not w.get("balls"):
                continue
            bowling.append(BowlingLine(_pid(_get(w, "player")), int(w["balls"]), int(w["conceded"] or 0),
                                       int(w["wickets"] or 0), int(w["dots"] or 0), int(w["maidens"] or 0),
                                       float(w["economy"]) if w.get("economy") is not None else None))

    mom = next((_pid(a["player"]) for a in content.get("matchPlayerAwards") or []
                if a.get("type") == "PLAYER_OF_MATCH"), None)
    winner_id = match.get("winnerTeamId")
    return MatchInput(
        match_id=str(_get(match, "objectId")),
        players=players,
        batting=batting,
        bowling=bowling,
        fielding=fielding,
        player_of_match_id=mom,
        winner_team=team_no.get(winner_id) if winner_id else None,
    )


def _score(side: dict) -> str | None:
    """'224/4 (19.1 ov)' for a chase that ended early, '220/4' for a full innings, None if it never batted."""
    score = side.get("score")
    if not score:
        return None
    m = re.match(r"\s*([\d.]+)/\d+ ov", side.get("scoreInfo") or "")
    return f"{score} ({m.group(1)} ov)" if m else score


def match_summary(match: dict) -> dict:
    """The result line for a match object (from a fixtures page or a scorecard page's data.match).

    Team 1 is the side that batted first, as everywhere else; a match with no innings keeps ESPN's order.
    """
    sides = list(match.get("teams") or [])
    sides.sort(key=lambda s: min(s.get("inningNumbers") or [99]))
    abbr = [((s.get("team") or {}).get("abbreviation") or None) for s in sides]
    ids = [(s.get("team") or {}).get("id") for s in sides]
    ground = match.get("ground") or {}
    winner = match.get("winnerTeamId")
    return {
        "team1": abbr[0] if abbr else None, "team2": abbr[1] if len(abbr) > 1 else None,
        "score1": _score(sides[0]) if sides else None, "score2": _score(sides[1]) if len(sides) > 1 else None,
        "result": (match.get("statusText") or "").strip() or None,
        "venue": ground.get("longName") or ground.get("name") or None,
        "winner_team_no": ids.index(winner) + 1 if winner in ids else None,
        "starts_at": match.get("startTime"),
    }
