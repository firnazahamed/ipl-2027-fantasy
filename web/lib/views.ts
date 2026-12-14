// Pure functions that turn loaded rows into what each page shows.
import type { BatLine, BowlLine, Honour, Lineup, Match, SeasonBundle, Slot } from "./data";

const DONE = new Set(["complete", "abandoned"]);

export type StandingRow = {
  rank: number;
  owner: string;
  team: string;
  logo: string | null;          // team logo address
  points: number;
  gapAbove: number | null;      // points behind the owner one place above
  movement: number;             // places gained since the end of the previous week (+ = up)
  lastMatch: number | null;     // points in the latest finished match (null before any)
  matchMove: number;            // places gained since the match before it (+ = up)
  ofLeader: number;             // points as a share of the leader's, 0-1
  rankByMatch: number[];        // rank after each finished match
  form: { week: number; rank: number; points: number }[]; // last 5 finished weeks
  adjustments: number;
};

export type SeasonView = {
  year: number;
  status: string;
  owners: number;
  matchesDone: number;
  matchesTotal: number;
  weeks: { week: number; done: number; total: number }[];
  currentWeek: number | null;
  lastMatchNo: number | null;   // the latest finished match
  ownedOnly: boolean;           // player points for owned players only (2020, 2021)
  standings: StandingRow[];
};

/** The week of the latest finished match: whose squads and lineups count as "now". Falls back to
 *  the latest week with lineups before any match is played. An open week's early lineups don't count. */
export function settledWeek(b: SeasonBundle): number {
  const played = b.matches.filter((m) => DONE.has(m.status) && m.week_no != null).map((m) => m.week_no!);
  return played.length ? Math.max(...played) : Math.max(0, ...b.lineups.map((l) => l.week_no));
}

/** Rank with ties sharing the higher place: 1, 2, 2, 4. */
export function rankOf(values: Map<string, number>): Map<string, number> {
  const sorted = [...values.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  const out = new Map<string, number>();
  sorted.forEach(([k, v], i) => out.set(k, i > 0 && v === sorted[i - 1][1] ? out.get(sorted[i - 1][0])! : i + 1));
  return out;
}

export function seasonView(b: SeasonBundle): SeasonView {
  const owners = b.owners.map((o) => o.owner);
  const team = new Map(b.owners.map((o) => [o.owner, o.team_name]));
  const logo = new Map(b.owners.map((o) => [o.owner, o.logoUrl ?? null]));
  const done = b.matches.filter((m) => DONE.has(m.status));
  const byMatch = new Map<string, Map<string, number>>();
  for (const p of b.ownerPoints) {
    if (!byMatch.has(p.match_id)) byMatch.set(p.match_id, new Map());
    byMatch.get(p.match_id)!.set(p.owner, p.points);
  }

  // Cumulative points and rank after every finished match.
  const running = new Map(owners.map((o) => [o, 0]));
  const rankHistory = new Map(owners.map((o) => [o, [] as number[]]));
  const rankAtWeekEnd = new Map<number, Map<string, number>>();
  const weekPoints = new Map<number, Map<string, number>>();
  for (const m of done) {
    const pts = byMatch.get(m.id);
    for (const o of owners) running.set(o, running.get(o)! + (pts?.get(o) ?? 0));
    const r = rankOf(running);
    for (const o of owners) rankHistory.get(o)!.push(r.get(o)!);
    if (m.week_no != null) {
      rankAtWeekEnd.set(m.week_no, r);
      const wp = weekPoints.get(m.week_no) ?? new Map(owners.map((o) => [o, 0]));
      for (const o of owners) wp.set(o, wp.get(o)! + (pts?.get(o) ?? 0));
      weekPoints.set(m.week_no, wp);
    }
  }

  const adj = new Map(owners.map((o) => [o, 0]));
  for (const a of b.adjustments) adj.set(a.owner, (adj.get(a.owner) ?? 0) + a.delta);
  const totals = new Map(owners.map((o) => [o, running.get(o)! + adj.get(o)!]));
  const rank = rankOf(totals);

  const lastDone = done.at(-1);
  const finishedWeeks = [...weekPoints.keys()].sort((x, y) => x - y);
  const lastWeek = finishedWeeks.at(-1);
  const prevRanks = finishedWeeks.length > 1 ? rankAtWeekEnd.get(finishedWeeks.at(-2)!) : undefined;
  const weekRanks = new Map(finishedWeeks.map((w) => [w, rankOf(weekPoints.get(w)!)]));

  const standings = owners
    .map((o) => ({
      rank: rank.get(o)!,
      owner: o,
      team: team.get(o) ?? o,
      logo: logo.get(o) ?? null,
      points: totals.get(o)!,
      gapAbove: null as number | null,
      movement: prevRanks ? prevRanks.get(o)! - rank.get(o)! : 0,
      lastMatch: lastDone ? byMatch.get(lastDone.id)?.get(o) ?? 0 : null,
      matchMove: rankHistory.get(o)!.length > 1 ? rankHistory.get(o)!.at(-2)! - rank.get(o)! : 0,
      ofLeader: 0,
      rankByMatch: rankHistory.get(o)!,
      form: finishedWeeks.slice(-5).map((w) => ({
        week: w, rank: weekRanks.get(w)!.get(o)!, points: weekPoints.get(w)!.get(o)! })),
      adjustments: adj.get(o)!,
    }))
    .sort((x, y) => x.rank - y.rank || x.owner.localeCompare(y.owner));
  standings.forEach((s, i) => (s.gapAbove = i === 0 ? null : standings[i - 1].points - s.points));
  const top = Math.max(1, standings[0]?.points ?? 1);
  standings.forEach((s) => (s.ofLeader = Math.max(0, s.points) / top));

  const weeks = b.weeks.map((w) => {
    const ms = b.matches.filter((m) => m.week_no === w.week_no);
    return { week: w.week_no, total: ms.length, done: ms.filter((m) => DONE.has(m.status)).length };
  });
  const current = weeks.find((w) => w.done < w.total)?.week ?? lastWeek ?? null;

  return {
    year: b.season.year, status: b.season.status, owners: owners.length,
    matchesDone: done.length, matchesTotal: b.matches.length, weeks, currentWeek: current,
    lastMatchNo: lastDone?.match_no ?? null, ownedOnly: ownedOnly(b), standings,
  };
}

/** Who held a player in a given week, and in which slot. */
export function holders(b: SeasonBundle, week: number | null): Map<string, { owner: string; slot: Slot }> {
  const out = new Map<string, { owner: string; slot: Slot }>();
  if (week == null) return out;
  const order: Slot[] = ["C", "VC", "XI", "SUB", "BENCH"];
  for (const l of b.lineups.filter((l) => l.week_no === week)) {
    const cur = out.get(l.player_id);
    if (!cur || order.indexOf(l.slot) < order.indexOf(cur.slot)) out.set(l.player_id, { owner: l.owner, slot: l.slot });
  }
  return out;
}

export type ResultCard = {
  match: Match;
  topPlayer: { id: string; name: string; points: number; owner: string | null; team: string | null } | null;
  topOwner: { owner: string; team: string; points: number } | null;
};

export function recentResults(b: SeasonBundle, n: number): ResultCard[] {
  const done = b.matches.filter((m) => m.status === "complete").slice(-n).reverse();
  const byWeek = new Map<number | null, ReturnType<typeof holders>>();
  const held = (w: number | null) => byWeek.get(w) ?? byWeek.set(w, holders(b, w)).get(w)!;
  const teams = new Map(b.owners.map((o) => [o.owner, o.team_name || o.owner]));
  return done.map((match) => {
    const pp = b.playerPoints.filter((p) => p.match_id === match.id).sort((x, y) => y.total - x.total)[0];
    const op = b.ownerPoints.filter((p) => p.match_id === match.id).sort((x, y) => y.points - x.points)[0];
    return {
      match,
      topPlayer: pp ? (() => {
        const owner = held(match.week_no).get(pp.player_id)?.owner ?? null;
        return { id: pp.player_id, name: b.players.get(pp.player_id) ?? pp.player_id, points: pp.total,
          owner, team: owner ? teams.get(owner) ?? owner : null };
      })() : null,
      topOwner: op ? { owner: op.owner, team: teams.get(op.owner) ?? op.owner, points: op.points } : null,
    };
  });
}

export type Leader = { id: string; name: string; points: number; matches: number; best: number; owner: string | null };

export function topScorers(b: SeasonBundle, n: number): Leader[] {
  const agg = new Map<string, Leader>();
  for (const p of b.playerPoints) {
    const l = agg.get(p.player_id) ?? { id: p.player_id, name: b.players.get(p.player_id) ?? p.player_id,
      points: 0, matches: 0, best: -Infinity, owner: null };
    l.points += p.total; l.matches += 1; l.best = Math.max(l.best, p.total);
    agg.set(p.player_id, l);
  }
  const held = holders(b, settledWeek(b));
  return [...agg.values()]
    .sort((x, y) => y.points - x.points)
    .slice(0, n)
    .map((l) => ({ ...l, owner: held.get(l.id)?.owner ?? null }));
}

export type MatchView = {
  match: Match;
  weekRanks: { owner: string; points: number }[];
  ownedOnly: boolean;
  teams: { teamNo: number; players: MatchPlayer[] }[];
  loose: MatchPlayer[];                  // players with no side recorded (2019-2021)
  prev: Match | null; next: Match | null;
  season: Match[];                       // every match of the season, for the jump list
};

export type MatchPlayer = { id: string; name: string; batting: number; bowling: number; fielding: number;
  bonus: number; total: number; owner: string | null; slot: Slot | null; potm: boolean; teamNo: number;
  bat: BatLine | null; bowl: BowlLine | null; unsplit: boolean };

export function matchView(b: SeasonBundle, matchId: string): MatchView | null {
  const match = b.matches.find((m) => m.id === matchId);
  if (!match) return null;
  const held = holders(b, match.week_no);
  const rows = b.playerPoints.filter((p) => p.match_id === matchId).map((p) => ({
    id: p.player_id, name: b.players.get(p.player_id) ?? p.player_id,
    batting: p.batting, bowling: p.bowling, fielding: p.fielding, bonus: p.bonus, total: p.total,
    owner: held.get(p.player_id)?.owner ?? null, slot: held.get(p.player_id)?.slot ?? null,
    potm: match.player_of_match === p.player_id, teamNo: p.team_no ?? 0,
    bat: p.breakdown?.bat ?? null, bowl: p.breakdown?.bowl ?? null, unsplit: (p.unsplit ?? 0) !== 0,
  }));
  const teams = [1, 2].map((t) => ({
    teamNo: t, players: rows.filter((r) => r.teamNo === t).sort((x, y) => y.total - x.total) }));
  const weekRanks = b.ownerPoints.filter((p) => p.match_id === matchId)
    .map((p) => ({ owner: p.owner, points: p.points })).sort((x, y) => y.points - x.points);
  const season = [...b.matches].sort((x, y) => x.match_no - y.match_no);
  const i = season.findIndex((m) => m.id === matchId);
  const loose = rows.filter((r) => r.teamNo !== 1 && r.teamNo !== 2);
  return { match, weekRanks, teams, loose, ownedOnly: ownedOnly(b), prev: season[i - 1] ?? null, next: season[i + 1] ?? null, season };
}

/** Seasons whose sheets kept points for owned players only (2020, 2021): no unowned players, no split. */
export const ownedOnly = (b: SeasonBundle) => (b.season.rules as { player_points?: string } | null)?.player_points === "owned";

export type SquadView = {
  week: number;
  owners: { owner: string; team: string; logo: string | null; weekPoints: number;
    players: { id: string; name: string; slot: Slot; points: number; played: number }[] }[];
};

export function squadView(b: SeasonBundle, week: number): SquadView {
  const matchIds = new Set(b.matches.filter((m) => m.week_no === week).map((m) => m.id));
  const pts = new Map<string, { points: number; played: number }>();
  for (const p of b.playerPoints) {
    if (!matchIds.has(p.match_id)) continue;
    const cur = pts.get(p.player_id) ?? { points: 0, played: 0 };
    pts.set(p.player_id, { points: cur.points + p.total, played: cur.played + 1 });
  }
  const ownerWeek = new Map<string, number>();
  for (const p of b.ownerPoints) if (matchIds.has(p.match_id)) ownerWeek.set(p.owner, (ownerWeek.get(p.owner) ?? 0) + p.points);
  const owners = b.owners.map((o) => ({
    owner: o.owner, team: o.team_name, logo: o.logoUrl ?? null, weekPoints: ownerWeek.get(o.owner) ?? 0,
    players: b.lineups.filter((l) => l.week_no === week && l.owner === o.owner)
      .sort((x, y) => x.position - y.position)
      .map((l) => ({ id: l.player_id, name: b.players.get(l.player_id) ?? l.player_id, slot: l.slot,
        points: pts.get(l.player_id)?.points ?? 0, played: pts.get(l.player_id)?.played ?? 0 })),
  })).sort((x, y) => y.weekPoints - x.weekPoints);
  return { week, owners };
}

export type TitleRow = { owner: string; titles: number[]; podiums: number; wc: number[] };

export function titleTable(honours: Honour[]): TitleRow[] {
  const t = new Map<string, TitleRow>();
  for (const h of honours) {
    const row = t.get(h.owner) ?? { owner: h.owner, titles: [], podiums: 0, wc: [] };
    if (h.competition === "IPL") {
      row.podiums += 1;
      if (h.place === 1) row.titles.push(h.season);
    } else if (h.place === 1) row.wc.push(h.season);
    t.set(h.owner, row);
  }
  return [...t.values()].sort((a, b) => b.titles.length - a.titles.length || b.podiums - a.podiums
    || a.owner.localeCompare(b.owner));
}

export type Record_ = { label: string; value: number; who: string; detail: string; href: string };

export function records(bundles: SeasonBundle[]): Record_[] {
  const out: Record_[] = [];
  let bestPlayer = { v: -Infinity, id: "", name: "", m: undefined as Match | undefined };
  let bestOwnerMatch = { v: -Infinity, owner: "", m: undefined as Match | undefined };
  let bestWeek = { v: -Infinity, owner: "", year: 0, week: 0 };
  let bestSeason = { v: -Infinity, owner: "", year: 0 };
  let bestMargin = { v: -Infinity, owner: "", year: 0, over: "" };
  for (const b of bundles) {
    const ms = new Map(b.matches.map((m) => [m.id, m]));
    for (const p of b.playerPoints) if (p.total > bestPlayer.v)
      bestPlayer = { v: p.total, id: p.player_id, name: b.players.get(p.player_id) ?? p.player_id, m: ms.get(p.match_id) };
    const weekly = new Map<string, number>();
    for (const p of b.ownerPoints) {
      if (p.points > bestOwnerMatch.v) bestOwnerMatch = { v: p.points, owner: p.owner, m: ms.get(p.match_id) };
      const w = ms.get(p.match_id)?.week_no;
      if (w != null) weekly.set(`${p.owner}|${w}`, (weekly.get(`${p.owner}|${w}`) ?? 0) + p.points);
    }
    for (const [k, v] of weekly) if (v > bestWeek.v) {
      const [owner, w] = k.split("|");
      bestWeek = { v, owner, year: b.season.year, week: Number(w) };
    }
    if (b.season.status === "complete") {
      const s = seasonView(b).standings;
      if (s[0] && s[0].points > bestSeason.v) bestSeason = { v: s[0].points, owner: s[0].owner, year: b.season.year };
      if (s[1] && s[0].points - s[1].points > bestMargin.v)
        bestMargin = { v: s[0].points - s[1].points, owner: s[0].owner, year: b.season.year, over: s[1].owner };
    }
  }
  if (bestPlayer.m) out.push({ label: "Most points by a player in one match", value: bestPlayer.v, who: bestPlayer.name,
    detail: `${bestPlayer.m.season}, match ${bestPlayer.m.match_no}`, href: `/matches/${bestPlayer.m.id}` });
  if (bestOwnerMatch.m) out.push({ label: "Most points by an owner in one match", value: bestOwnerMatch.v,
    who: bestOwnerMatch.owner, detail: `${bestOwnerMatch.m.season}, match ${bestOwnerMatch.m.match_no}`,
    href: `/matches/${bestOwnerMatch.m.id}` });
  if (bestWeek.year) out.push({ label: "Best week", value: bestWeek.v, who: bestWeek.owner,
    detail: `${bestWeek.year}, week ${bestWeek.week}`, href: `/${bestWeek.year}/week/${bestWeek.week}` });
  if (bestSeason.year) out.push({ label: "Highest winning total", value: bestSeason.v, who: bestSeason.owner,
    detail: String(bestSeason.year), href: `/${bestSeason.year}` });
  if (bestMargin.year) out.push({ label: "Biggest title margin", value: bestMargin.v, who: bestMargin.owner,
    detail: `${bestMargin.year}, over ${bestMargin.over}`, href: `/${bestMargin.year}` });
  return out;
}

export function lineupOwnerByWeek(lineups: Lineup[]): Map<string, Lineup> {
  // key `${season}|${week}` -> the most senior lineup row for this player that week
  const order: Slot[] = ["C", "VC", "XI", "SUB", "BENCH"];
  const out = new Map<string, Lineup>();
  for (const l of lineups) {
    const k = `${l.season}|${l.week_no}`;
    const cur = out.get(k);
    if (!cur || order.indexOf(l.slot) < order.indexOf(cur.slot)) out.set(k, l);
  }
  return out;
}

export type MatchListRow = { match: Match; top: ResultCard["topPlayer"]; best: ResultCard["topOwner"]; potm: string | null };

export function matchList(b: SeasonBundle): { week: number | null; rows: MatchListRow[] }[] {
  const cards = new Map(recentResults(b, b.matches.length).map((c) => [c.match.id, c]));
  const weeks = [...new Set(b.matches.map((m) => m.week_no))];
  return weeks.map((w) => ({
    week: w,
    rows: b.matches.filter((m) => m.week_no === w).map((m) => ({
      match: m, top: cards.get(m.id)?.topPlayer ?? null, best: cards.get(m.id)?.topOwner ?? null,
      potm: m.player_of_match ? b.players.get(m.player_of_match) ?? null : null,
    })),
  }));
}
