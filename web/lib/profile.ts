// Player profile and the player search list. Pure shaping: rows in, views out.
import type { BatLine, BowlLine, Lineup, PlayerSeason, Role, SeasonBundle, SeasonPlayer, Slot } from "./data";
import { ownedOnly, settledWeek } from "./views";

/** IPL team on each side of a match, worked out from the players' season teams. */
export function matchTeams(b: SeasonBundle, sp: SeasonPlayer[]): Map<string, [string | null, string | null]> {
  const team = new Map(sp.filter((p) => p.season === b.season.year).map((p) => [p.player_id, p.ipl_team]));
  const votes = new Map<string, Map<number, Map<string, number>>>();
  for (const p of b.playerPoints) {
    const t = team.get(p.player_id);
    if (!t || !p.team_no) continue;
    const m = votes.get(p.match_id) ?? new Map<number, Map<string, number>>();
    const side = m.get(p.team_no) ?? new Map<string, number>();
    side.set(t, (side.get(t) ?? 0) + 1);
    m.set(p.team_no, side);
    votes.set(p.match_id, m);
  }
  const top = (s?: Map<string, number>) => (s ? [...s.entries()].sort((a, c) => c[1] - a[1])[0]?.[0] ?? null : null);
  const out = new Map<string, [string | null, string | null]>();
  for (const m of b.matches) {
    const v = votes.get(m.id);
    out.set(m.id, [m.team1 ?? top(v?.get(1)), m.team2 ?? top(v?.get(2))]);
  }
  return out;
}

export type ProfileMatch = {
  matchId: string; matchNo: number; week: number | null; opponent: string | null; won: boolean | null; potm: boolean;
  bat?: BatLine; bowl?: BowlLine; batting: number; bowling: number; fielding: number; bonus: number; total: number;
  owner: string | null; slot: Slot | null;
  unsplit: boolean;                  // total only (2020-2021 sheets)
};
export type ProfileSeason = {
  year: number; points: number | null; matches: number; owners: string[]; source: "matches" | "sheet";
  team: string | null; price: number | null;
  rows: ProfileMatch[];
  split: { batting: number; bowling: number; fielding: number; bonus: number };
  bat: { inns: number; runs: number; balls: number; fours: number; sixes: number; best: number; fifties: number; outs: number };
  bowl: { balls: number; runs: number; wickets: number; dots: number; maidens: number; best: [number, number] | null };
};
export type Profile = {
  id: string; name: string; role: Role | null; team: string | null; overseas: boolean | null; price: number | null;
  latestYear: number | null; currentOwner: string | null;
  seasons: ProfileSeason[];          // newest first, 2019 onwards
  career: { points: number; seasonsOwned: number; owners: string[] };
  best: (ProfileMatch & { year: number }) | null;
  image: string | null;              // ESPN image path, if we have one
  roleRank: { year: number; role: Role; rank: number; of: number } | null; // raw points among that role, latest season played
};

const balls = (o: string) => { const [a, b = "0"] = String(o).split("."); return Number(a) * 6 + Number(b); };

export function playerProfile(id: string, name: string, bundles: SeasonBundle[], sp: SeasonPlayer[], history: PlayerSeason[],
  image: string | null = null): Profile {
  const mine = sp.filter((p) => p.player_id === id).sort((a, c) => c.season - a.season);
  const seasons = new Map<number, ProfileSeason>();
  const empty = (year: number, source: ProfileSeason["source"]): ProfileSeason => {
    const s = mine.find((p) => p.season === year);
    return { year, points: null, matches: 0, owners: [], source, team: s?.ipl_team ?? null, price: s?.price ?? null, rows: [],
      split: { batting: 0, bowling: 0, fielding: 0, bonus: 0 },
      bat: { inns: 0, runs: 0, balls: 0, fours: 0, sixes: 0, best: 0, fifties: 0, outs: 0 },
      bowl: { balls: 0, runs: 0, wickets: 0, dots: 0, maidens: 0, best: null } };
  };

  for (const b of bundles) {
    const year = b.season.year;
    const mine = b.playerPoints.filter((p) => p.player_id === id);
    const held = new Map<number, Lineup>(b.lineups.filter((l) => l.player_id === id).map((l) => [l.week_no, l]));
    if (!mine.length && !held.size) continue;
    const s = empty(year, "matches");
    s.owners = [...new Set([...held.values()].map((l) => l.owner))];
    const teams = matchTeams(b, sp);
    const byId = new Map(b.matches.map((m) => [m.id, m]));
    for (const p of mine) {
      const m = byId.get(p.match_id);
      if (!m) continue;
      const sides = teams.get(m.id) ?? [null, null];
      const l = m.week_no != null ? held.get(m.week_no) : undefined;
      const bat = p.breakdown?.bat, bowl = p.breakdown?.bowl;
      s.rows.push({
        matchId: m.id, matchNo: m.match_no, week: m.week_no, potm: m.player_of_match === id,
        opponent: p.team_no === 1 ? sides[1] : p.team_no === 2 ? sides[0] : null,
        won: m.winner_team_no && p.team_no ? m.winner_team_no === p.team_no : null,
        bat: bat && bat.how !== "DNB" ? bat : undefined, bowl, batting: p.batting, bowling: p.bowling, fielding: p.fielding, bonus: p.bonus, total: p.total,
        owner: l?.owner ?? null, slot: l?.slot ?? null, unsplit: (p.unsplit ?? 0) !== 0,
      });
      s.split.batting += p.batting; s.split.bowling += p.bowling; s.split.fielding += p.fielding; s.split.bonus += p.bonus;
      if (bat && bat.how !== "DNB") {
        s.bat.inns++; s.bat.runs += bat.r; s.bat.balls += bat.b; s.bat.fours += bat["4s"]; s.bat.sixes += bat["6s"];
        s.bat.best = Math.max(s.bat.best, bat.r); if (bat.r >= 50) s.bat.fifties++; if (bat.how !== "not out") s.bat.outs++;
      }
      if (bowl) {
        s.bowl.balls += balls(bowl.o); s.bowl.runs += bowl.r; s.bowl.wickets += bowl.w; s.bowl.dots += bowl.dots; s.bowl.maidens += bowl.m;
        const cur = s.bowl.best;
        if (!cur || bowl.w > cur[0] || (bowl.w === cur[0] && bowl.r < cur[1])) s.bowl.best = [bowl.w, bowl.r];
      }
    }
    s.rows.sort((a, c) => c.matchNo - a.matchNo);
    s.matches = s.rows.length;
    s.points = s.rows.reduce((t, r) => t + r.total, 0);
    seasons.set(year, s);
  }
  // Seasons before match data (and any the database doesn't cover) come from the old history sheets.
  for (const h of history) {
    if (seasons.has(h.season)) {
      const s = seasons.get(h.season)!;
      if (!s.owners.length) s.owners = h.owners;
      // Owned-only seasons (2020, 2021) list just the matches he played for an owner; the
      // history sheet has his whole season, so its total wins.
      const b = bundles.find((x) => x.season.year === h.season);
      if (b && ownedOnly(b) && h.points != null) s.points = h.points;
      continue;
    }
    if (h.points == null && !h.owners.length) continue;
    const s = empty(h.season, "sheet");
    s.points = h.points; s.owners = h.owners;
    seasons.set(h.season, s);
  }

  const list = [...seasons.values()].sort((a, c) => c.year - a.year);
  const latest = list[0];
  const latestBundle = bundles.find((b) => b.season.year === latest?.year);
  const lastWeek = latestBundle ? settledWeek(latestBundle) : 0;
  const currentOwner = latestBundle?.lineups.find((l) => l.player_id === id && l.week_no === lastWeek)?.owner ?? null;
  const allRows = list.flatMap((s) => s.rows.map((r) => ({ ...r, year: s.year })));
  const top = mine[0];
  return {
    id, name, role: top?.role ?? null, team: top?.ipl_team ?? null, overseas: top?.overseas ?? null, price: top?.price ?? null,
    latestYear: latest?.year ?? null, currentOwner, seasons: list,
    career: {
      points: list.reduce((t, s) => t + (s.points ?? 0), 0),
      seasonsOwned: list.filter((s) => s.owners.length).length,
      owners: [...new Set(list.flatMap((s) => s.owners))],
    },
    best: allRows.sort((a, c) => c.total - a.total)[0] ?? null,
    image,
    roleRank: roleRank(id, list, bundles, sp),
  };
}

export type IndexRow = {
  id: string; name: string; team: string | null; role: Role | null; overseas: boolean | null;
  latestYear: number | null; latestPoints: number; owner: string | null; career: number; seasons: number;
};

/** Every player the league has a record of, for the search page. */
export function playerIndex(players: Map<string, string>, bundles: SeasonBundle[], sp: SeasonPlayer[], history: PlayerSeason[]): IndexRow[] {
  const rows = new Map<string, IndexRow & { years: Set<number> }>();
  const row = (id: string) => {
    let r = rows.get(id);
    if (!r) {
      r = { id, name: players.get(id) ?? id, team: null, role: null, overseas: null, latestYear: null, latestPoints: 0,
        owner: null, career: 0, seasons: 0, years: new Set() };
      rows.set(id, r);
    }
    return r;
  };
  const covered = new Set(bundles.map((b) => b.season.year));
  for (const b of [...bundles].sort((a, c) => a.season.year - c.season.year)) {
    const y = b.season.year;
    const lastWeek = Math.max(0, ...b.lineups.map((l) => l.week_no));
    for (const p of b.playerPoints) {
      const r = row(p.player_id);
      r.career += p.total; r.years.add(y);
      if (r.latestYear !== y) { r.latestYear = y; r.latestPoints = 0; r.owner = null; }
      r.latestPoints += p.total;
    }
    for (const l of b.lineups) {
      const r = row(l.player_id);
      r.years.add(y);
      if (r.latestYear == null || r.latestYear < y) { r.latestYear = y; r.latestPoints = 0; r.owner = null; }
      if (l.week_no === lastWeek && r.latestYear === y) r.owner = l.owner;
    }
  }
  for (const h of history) {
    if (covered.has(h.season)) continue;
    const r = row(h.player_id);
    r.career += h.points ?? 0; r.years.add(h.season);
    if (r.latestYear == null) r.latestYear = h.season;
  }
  for (const p of [...sp].sort((a, c) => a.season - c.season)) {
    const r = row(p.player_id);
    r.team = p.ipl_team ?? r.team; r.role = p.role ?? r.role; r.overseas = p.overseas ?? r.overseas;
  }
  return [...rows.values()].map(({ years, ...r }) => ({ ...r, seasons: years.size }))
    .filter((r) => players.has(r.id))
    .sort((a, c) => (c.latestYear ?? 0) - (a.latestYear ?? 0) || c.latestPoints - a.latestPoints || c.career - a.career);
}

/** Where the player's raw points put him among players of the same role who played that season. */
function roleRank(id: string, list: ProfileSeason[], bundles: SeasonBundle[], sp: SeasonPlayer[]): Profile["roleRank"] {
  const season = list.find((s) => s.source === "matches" && s.matches > 0);
  const b = season && bundles.find((x) => x.season.year === season.year);
  const role = season && sp.find((p) => p.season === season.year && p.player_id === id)?.role;
  if (!season || !b || !role) return null;
  const sameRole = new Set(sp.filter((p) => p.season === season.year && p.role === role).map((p) => p.player_id));
  const totals = new Map<string, number>();
  for (const p of b.playerPoints) if (sameRole.has(p.player_id)) totals.set(p.player_id, (totals.get(p.player_id) ?? 0) + p.total);
  const mine = totals.get(id);
  if (mine == null) return null;
  return { year: season.year, role, rank: 1 + [...totals.values()].filter((t) => t > mine).length, of: totals.size };
}
