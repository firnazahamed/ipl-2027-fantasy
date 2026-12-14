#!/usr/bin/env python3
"""Draws the league's team crests as SVG files in assets/crests/ (one per team name).
Shared shield, owner's colour, one emblem per team. Re-run after editing; then
`python3 scripts/load_crests.py` uploads them and sets them as the teams' logos.
"""

from __future__ import annotations

import math
import re
from pathlib import Path

OUT = Path(__file__).resolve().parents[1] / "assets" / "crests"
SHIELD = "M60 5 L107 18 V56 C107 86 87 105 60 115 C33 105 13 86 13 56 V18 Z"


def leaves(cx: float, cy: float, r: float, a0: float, a1: float, n: int, side: int, fill: str) -> str:
    """A laurel branch: n leaves along an arc, tilted along the curve."""
    out = []
    for i in range(n):
        a = math.radians(a0 + (a1 - a0) * i / (n - 1))
        x, y = cx + r * math.cos(a), cy + r * math.sin(a)
        tilt = math.degrees(a) + 90 + 35 * side
        out.append(f'<ellipse cx="{x:.1f}" cy="{y:.1f}" rx="3.4" ry="7.5" transform="rotate({tilt:.0f} {x:.1f} {y:.1f})" fill="{fill}"/>')
    return "".join(out)


def star(x: float, y: float, r: float, fill: str) -> str:
    s = r * 0.32
    return (f'<path d="M{x} {y - r} L{x + s} {y - s} L{x + r} {y} L{x + s} {y + s} L{x} {y + r} '
            f'L{x - s} {y + s} L{x - r} {y} L{x - s} {y - s} Z" fill="{fill}"/>')


def mirror(d: str) -> str:
    """Mirror a path made of absolute M/L/C commands about x = 60."""
    out, tokens = [], re.findall(r"[A-Za-z]|-?\d*\.?\d+", d)
    i = 0
    while i < len(tokens):
        t = tokens[i]
        if t.isalpha():
            out.append(t)
            i += 1
            continue
        x, y = float(t), float(tokens[i + 1])
        out.append(f"{120 - x:g} {y:g}")
        i += 2
    return " ".join(out)


def emblem(team: str, W: str, D: str, C: str) -> str:
    if team == "Jeipomda XI":
        return (leaves(60, 62, 38, 100, 232, 8, -1, W) + leaves(60, 62, 38, 80, -52, 8, 1, W)
                + f'<g fill="{W}"><rect x="44" y="40" width="9" height="40" rx="2" transform="rotate(26 48.5 60)"/>'
                  f'<rect x="44" y="40" width="9" height="40" rx="2" transform="rotate(-26 48.5 60)"/>'
                  f'<rect x="66" y="40" width="9" height="40" rx="2"/></g>')
    if team == "Fiery Dragons":
        return (f'<path d="M60 18 C68 36 88 44 86 70 C84 90 72 100 60 100 C44 100 32 90 34 70 C36 56 46 50 48 38 '
                f'C54 46 54 54 57 58 C62 46 56 32 60 18 Z" fill="{W}"/>'
                f'<path d="M60 52 C66 62 74 68 72 80 C70 90 64 94 60 94 C52 94 47 88 48 80 C49 72 56 66 60 52 Z" fill="{C}"/>'
                f'<path d="M48 74 C54 66 66 66 72 74 C66 82 54 82 48 74 Z" fill="{W}"/>'
                f'<ellipse cx="60" cy="74" rx="2.6" ry="6" fill="{D}"/>')
    if team == "Come on Ash!":
        wing = "M57 60 C47 52 34 46 20 26 C30 30 36 33 41 35 C34 28 31 23 30 16 C41 25 49 36 57 47 Z"
        return (f'<path d="{wing}" fill="{W}"/><path d="{mirror(wing)}" fill="{W}"/>'
                f'<circle cx="60" cy="36" r="7" fill="{W}"/><path d="M66 34 L74 37 L66 39 Z" fill="{W}"/>'
                f'<circle cx="62" cy="35" r="1.6" fill="{D}"/>'
                f'<ellipse cx="60" cy="58" rx="8" ry="15" fill="{W}"/>'
                f'<path d="M53 68 C50 80 44 88 40 100 C50 94 55 86 57 80 C58 90 60 96 60 104 C62 96 63 88 63 80 '
                f'C65 86 70 94 80 100 C76 88 70 80 67 68 Z" fill="{W}"/>')
    if team == "Kovai Rousers":
        return (f'<g fill="{W}"><circle cx="46" cy="38" r="7"/><circle cx="56" cy="31" r="8"/><circle cx="67" cy="34" r="7"/>'
                f'<circle cx="58" cy="54" r="17"/>'
                f'<path d="M44 60 C40 76 34 92 26 112 H88 C78 90 72 76 70 64 Z"/>'
                f'<path d="M74 48 L92 55 L74 62 Z"/><ellipse cx="74" cy="72" rx="5" ry="9"/></g>'
                f'<circle cx="63" cy="50" r="3.2" fill="{D}"/><path d="M74 55 L90 55" stroke="{D}" stroke-width="1.5"/>'
                f'<path d="M40 84 C50 78 62 78 72 84" stroke="{D}" stroke-width="2" fill="none" stroke-linecap="round"/>')
    if team == "Galactic Federation":
        return (f'<ellipse cx="60" cy="62" rx="40" ry="11" transform="rotate(-18 60 62)" fill="none" stroke="{W}" stroke-width="5"/>'
                f'<circle cx="60" cy="62" r="21" fill="{W}"/>'
                f'<path d="M41 69 C52 68 72 61 80 52" fill="none" stroke="{D}" stroke-width="9" stroke-linecap="round"/>'
                f'<path d="M22.5 74 C40 74 78 60 97.5 50" fill="none" stroke="{W}" stroke-width="5" stroke-linecap="round"/>'
                f'<circle cx="52" cy="56" r="3" fill="{C}"/><circle cx="66" cy="70" r="2" fill="{C}"/>'
                + star(30, 34, 6, W) + star(90, 30, 4.5, W) + star(86, 92, 5, W) + star(36, 92, 3.5, W))
    if team == "J Kullis":
        return (f'<path d="M72 30 V68 C72 92 40 94 38 72" fill="none" stroke="{W}" stroke-width="15" stroke-linecap="round"/>'
                f'<path d="M58 26 H86" stroke="{W}" stroke-width="12" stroke-linecap="round"/>'
                f'<circle cx="38" cy="42" r="12" fill="{W}"/>'
                f'<path d="M31 33 C36 39 36 45 31 51 M45 33 C40 39 40 45 45 51" fill="none" stroke="{D}" stroke-width="1.8" '
                f'stroke-dasharray="2.2 2"/>')
    if team == "Budget Padmanabhans":
        return (f'<g fill="{W}"><ellipse cx="64" cy="68" rx="30" ry="22"/><circle cx="40" cy="62" r="14"/>'
                f'<path d="M44 50 L50 36 L58 50 Z"/><rect x="24" y="58" width="12" height="13" rx="5"/>'
                f'<rect x="44" y="82" width="9" height="14" rx="3"/><rect x="74" y="82" width="9" height="14" rx="3"/>'
                f'<circle cx="68" cy="27" r="10"/></g>'
                f'<path d="M93 64 C101 60 101 70 95 70" fill="none" stroke="{W}" stroke-width="3" stroke-linecap="round"/>'
                f'<rect x="58" y="47" width="16" height="4" rx="2" fill="{D}"/>'
                f'<circle cx="28" cy="64" r="1.6" fill="{D}"/><circle cx="32" cy="64" r="1.6" fill="{D}"/>'
                f'<circle cx="42" cy="57" r="2.2" fill="{D}"/>'
                f'<path d="M64 21 H72 M64 25 H72 M64 21 C70 21 70 29 64 29 L71 34" fill="none" stroke="{D}" '
                f'stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>')
    if team == "The Wolfpack":
        return (f'<path d="M32 22 L50 44 H70 L88 22 L90 58 L80 78 L60 100 L40 78 L30 58 Z" fill="{W}"/>'
                f'<path d="M36 31 L46 45 L38 52 Z M84 31 L74 45 L82 52 Z" fill="{D}"/>'
                f'<path d="M42 60 L54 63 L50 68 Z M78 60 L66 63 L70 68 Z" fill="{D}"/>'
                f'<path d="M53 84 H67 L60 92 Z" fill="{D}"/>'
                f'<path d="M60 66 V84 M46 76 L54 84 M74 76 L66 84" stroke="{C}" stroke-width="2" stroke-linecap="round"/>')
    if team == "Thayir Saadham":
        grains = "".join(f'<ellipse cx="{x}" cy="{y}" rx="2.6" ry="1.4" transform="rotate({r} {x} {y})" fill="{C}"/>'
                         for x, y, r in [(44, 56, 20), (52, 50, -15), (62, 54, 30), (72, 50, -10), (78, 58, 15),
                                         (56, 60, 0), (68, 60, -25), (48, 62, 10)])
        seeds = "".join(f'<circle cx="{x}" cy="{y}" r="1.7" fill="{D}"/>' for x, y in [(58, 46), (66, 44), (50, 56), (74, 55)])
        return (f'<path d="M30 66 C30 50 44 40 60 40 C76 40 90 50 90 66 Z" fill="{W}"/>' + grains + seeds
                + f'<path d="M22 66 H98 C96 88 80 100 60 100 C40 100 24 88 22 66 Z" fill="{W}"/>'
                f'<path d="M22 66 H98" stroke="{D}" stroke-width="3"/>'
                f'<path d="M34 76 C44 84 76 84 86 76" fill="none" stroke="{C}" stroke-width="2.5" stroke-linecap="round"/>'
                f'<path d="M62 42 C64 30 76 24 86 26 C82 36 72 42 62 42 Z" fill="{D}"/>'
                f'<path d="M64 40 L82 28" stroke="{W}" stroke-width="1.2"/>')
    if team == "The Spartacus 11":
        return (f'<path d="M30 40 C34 18 86 18 90 40 C80 32 40 32 30 40 Z" fill="{W}"/>'
                f'<path d="M36 50 C36 32 84 32 84 50 V82 L72 98 V74 H48 V98 L36 82 Z" fill="{W}"/>'
                f'<path d="M42 54 H78 V62 H65 V86 H55 V62 H42 Z" fill="{D}"/>'
                + "".join(f'<path d="M{x} {y1} L{x} {y2}" stroke="{C}" stroke-width="1.6"/>'
                          for x, y1, y2 in [(44, 31, 25), (52, 28, 22), (60, 27, 21), (68, 28, 22), (76, 31, 25)]))
    if team == "Malayoor Mambattiyaans":
        tache = ("M60 50 C55 44 46 40 38 44 C33 47 27 47 22 40 C21 52 33 58 44 54 C51 51 56 52 60 56 "
                 "C64 52 69 51 76 54 C87 58 99 52 98 40 C93 47 87 47 82 44 C74 40 65 44 60 50 Z")
        return (f'<path d="{tache}" fill="{W}"/>'
                f'<path d="M10 120 L44 62 L54 74 L70 52 L110 120 Z" fill="{W}"/>'
                f'<path d="M44 62 L38 70 L46 72 L50 69 Z M70 52 L63 62 L70 66 L76 60 Z" fill="{C}"/>')
    raise KeyError(team)


TEAMS = {  # team name: (owner, colour, deep shade, emblem colour)
    "Jeipomda XI": ("Srini", "#16A34A", "#14532D", "#fff"),
    "Fiery Dragons": ("Firi", "#EAB308", "#713F12", "#fff"),
    "Come on Ash!": ("Ash", "#8B5CF6", "#4C1D95", "#fff"),
    "Kovai Rousers": ("Abhi", "#0EA5E9", "#075985", "#fff"),
    "Galactic Federation": ("Bhar", "#D946EF", "#86198F", "#fff"),
    "J Kullis": ("Jilla", "#3B82F6", "#1E3A8A", "#fff"),
    "Budget Padmanabhans": ("Shar", "#EC4899", "#9D174D", "#fff"),
    "The Wolfpack": ("Saju", "#0D9488", "#134E4A", "#fff"),
    "Thayir Saadham": ("Vaithy", "#65A30D", "#365314", "#fff"),
    "The Spartacus 11": ("Siddhu", "#EA580C", "#9A3412", "#fff"),
    "Malayoor Mambattiyaans": ("Mabbu", "#EF4444", "#991B1B", "#fff"),
}


def slug(team: str) -> str:
    return "".join(c if c.isalnum() else "-" for c in team.lower()).strip("-").replace("--", "-")


def crest(team: str) -> str:
    _, colour, deep, w = TEAMS[team]
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120" role="img" aria-label="{team}">'
            f'<path d="{SHIELD}" fill="{colour}" stroke="{deep}" stroke-width="5" stroke-linejoin="round"/>'
            f'<path d="{SHIELD}" fill="none" stroke="#fff" stroke-opacity=".35" stroke-width="1.5" '
            f'transform="translate(60 60) scale(.86) translate(-60 -60)"/>'
            f'<clipPath id="inside"><path d="{SHIELD}" transform="translate(60 60) scale(.93) translate(-60 -60)"/></clipPath>'
            f'<g clip-path="url(#inside)">{emblem(team, w, deep, colour)}</g></svg>\n')


if __name__ == "__main__":
    OUT.mkdir(parents=True, exist_ok=True)
    for t in TEAMS:
        (OUT / f"{slug(t)}.svg").write_text(crest(t))
        print(f"{slug(t)}.svg  {TEAMS[t][0]}")
