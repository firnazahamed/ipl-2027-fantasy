// Shaping for the Points page: the old app's Points and Plots tabs in one place.
import type { SeasonBundle } from "./data";
import { seasonView } from "./views";

const DONE = new Set(["complete", "abandoned"]);

export type PointsView = {
  year: number;
  owners: { owner: string; team: string; total: number; perWeek: number[]; perMatch: number[]; cumulative: number[] }[];
  weeks: number[];
  matches: { id: string; no: number; week: number | null }[];
  focus: string;
  vs: string | null;
  ranks: Map<string, number[]>;     // rank after each match (1 = top)
  focusPlayers: { id: string; name: string; total: number; perWeek: number[]; perMatch: number[]; matches: number; captained: number }[];
  players: { id: string; name: string; bat: number; bowl: number; field: number; bonus: number; unsplit: number; total: number; matches: number;
    owner: string | null; perWeek: number[] }[];
};

export function pointsView(b: SeasonBundle, focusOwner?: string, vsOwner?: string): PointsView {
  const standings = seasonView(b).standings;
  const order = standings.map((s) => s.owner);
  const focus = focusOwner && order.includes(focusOwner) ? focusOwner : order[0];
  const vs = vsOwner && order.includes(vsOwner) && vsOwner !== focus ? vsOwner : null;
  const matches = b.matches.filter((m) => DONE.has(m.status)).map((m) => ({ id: m.id, no: m.match_no, week: m.week_no }));
  const weeks = b.weeks.map((w) => w.week_no);
  const pts = new Map<string, number>();
  for (const p of b.ownerPoints) pts.set(`${p.owner}|${p.match_id}`, p.points);

  const owners = standings.map((s) => {
    const perMatch = matches.map((m) => pts.get(`${s.owner}|${m.id}`) ?? 0);
    let run = 0;
    const cumulative = perMatch.map((v) => (run += v));
    const perWeek = weeks.map((w) => matches.reduce((acc, m, i) => acc + (m.week === w ? perMatch[i] : 0), 0));
    return { owner: s.owner, team: s.team, total: s.points, perWeek, perMatch, cumulative };
  });

  // Where the focus owner's points came from, after captain / VC / sub multipliers.
  const weekOf = new Map(matches.map((m) => [m.id, m.week]));
  const matchIndex = new Map(matches.map((m, i) => [m.id, i]));
  const fp = new Map<string, { total: number; perWeek: number[]; perMatch: number[]; matches: number }>();
  for (const p of b.ownerPoints) {
    if (p.owner !== focus || !p.lines) continue;
    const wi = weeks.indexOf(weekOf.get(p.match_id) ?? -1), mi = matchIndex.get(p.match_id);
    for (const [pid, v] of Object.entries(p.lines)) {
      const cur = fp.get(pid) ?? { total: 0, perWeek: weeks.map(() => 0), perMatch: matches.map(() => 0), matches: 0 };
      cur.total += v; cur.matches += 1;
      if (wi >= 0) cur.perWeek[wi] += v;
      if (mi != null) cur.perMatch[mi] += v;
      fp.set(pid, cur);
    }
  }
  const captained = new Map<string, number>();
  for (const l of b.lineups) if (l.owner === focus && l.slot === "C") captained.set(l.player_id, (captained.get(l.player_id) ?? 0) + 1);
  const focusPlayers = [...fp.entries()]
    .map(([id, v]) => ({ id, name: b.players.get(id) ?? id, ...v, captained: captained.get(id) ?? 0 }))
    .sort((x, y) => y.total - x.total);

  // Every player's raw SIC points (no multipliers), for the table and scatter.
  const lastWeek = Math.max(0, ...b.lineups.map((l) => l.week_no));
  const ownerAtEnd = new Map<string, string>();
  for (const l of b.lineups) if (l.week_no === lastWeek) ownerAtEnd.set(l.player_id, l.owner);
  const agg = new Map<string, PointsView["players"][number]>();
  for (const p of b.playerPoints) {
    const a = agg.get(p.player_id) ?? { id: p.player_id, name: b.players.get(p.player_id) ?? p.player_id,
      bat: 0, bowl: 0, field: 0, bonus: 0, unsplit: 0, total: 0, matches: 0, owner: ownerAtEnd.get(p.player_id) ?? null,
      perWeek: weeks.map(() => 0) };
    const wi = weeks.indexOf(weekOf.get(p.match_id) ?? -1);
    if (wi >= 0) a.perWeek[wi] += p.total;
    a.bat += p.batting; a.bowl += p.bowling; a.field += p.fielding; a.bonus += p.bonus; a.unsplit += p.unsplit ?? 0;
    a.total += p.total; a.matches += 1;
    agg.set(p.player_id, a);
  }
  const players = [...agg.values()].sort((x, y) => y.total - x.total);

  // Rank after each match, ties sharing the higher place (as the old app's cumulative ranking).
  const ranks = new Map<string, number[]>(owners.map((o) => [o.owner, []]));
  matches.forEach((_, i) => {
    for (const o of owners) ranks.get(o.owner)!.push(1 + owners.filter((x) => x.cumulative[i] > o.cumulative[i]).length);
  });

  return { year: b.season.year, owners, weeks, matches, focus, vs, ranks, focusPlayers, players };
}
