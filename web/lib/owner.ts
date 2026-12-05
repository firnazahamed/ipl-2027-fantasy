// Data for the signed-in owner pages (My team, lineup, trades, admin).
// Always fresh: these pages show the state an owner is about to change.
import type { Lineup, Match, PlayerPoints, Role, Season, SeasonPlayer, Trade, TradeItem, Week } from "./data";
import { select } from "./rest";

export type SquadRow = { season: number; owner: string; player_id: string; from_week: number; to_week: number | null; how: string };

export type PickPlayer = {
  id: string; name: string; team: string | null; role: Role | null; overseas: boolean;
  games: number | null;          // the player's IPL team's matches that week
  seasonPoints: number;          // raw points so far this season
};

export type WeekState = { week: number; label: string; lockAt: string | null; open: boolean };

export async function liveSeason(): Promise<Season | null> {
  const seasons = await select<Season>("seasons", { order: ["year.desc"], fresh: true });
  return seasons.find((s) => s.status === "live") ?? seasons.find((s) => s.status === "setup") ?? null;
}

export async function weekStates(year: number, now = Date.now()): Promise<WeekState[]> {
  const weeks = await select<Week>("weeks", { eq: { season: year }, order: ["week_no.asc"], fresh: true });
  return weeks.map((w) => ({ week: w.week_no, label: w.label ?? `Week ${w.week_no}`, lockAt: w.lock_at,
    open: !w.lock_at || Date.parse(w.lock_at) > now }));
}

/** The squad an owner may pick from in a week. */
export function squadFor(rows: SquadRow[], owner: string, week: number): string[] {
  return rows.filter((r) => r.owner === owner && r.from_week <= week && (r.to_week == null || r.to_week >= week))
    .map((r) => r.player_id);
}

/** IPL team code per side of each match: from the fixture list, or worked out from who played. */
function teamsOf(matches: Match[], points: PlayerPoints[], sp: Map<string, SeasonPlayer>) {
  const out = new Map<string, string[]>();
  for (const m of matches) {
    if (m.team1 && m.team2) { out.set(m.id, [m.team1, m.team2]); continue; }
    const seen = new Set<string>();
    for (const p of points) if (p.match_id === m.id) { const t = sp.get(p.player_id)?.ipl_team; if (t) seen.add(t); }
    out.set(m.id, [...seen]);
  }
  return out;
}

export async function lineupPage(year: number, owner: string, week: number) {
  const [squadRows, sps, lineups, matches, players] = await Promise.all([
    select<SquadRow>("squad_players", { eq: { season: year }, fresh: true }),
    select<SeasonPlayer>("season_players", { eq: { season: year }, fresh: true }),
    select<Lineup>("lineups", { eq: { season: year, owner }, fresh: true }),
    select<Match>("matches", { eq: { season: year }, fresh: true }),
    select<{ id: string; name: string }>("players", { select: "id,name" }),
  ]);
  const ids = matches.map((m) => m.id);
  const points = ids.length ? await select<PlayerPoints>("player_match_points",
    { select: "match_id,player_id,total", in: { match_id: ids }, fresh: true }) : [];
  const spMap = new Map(sps.map((p) => [p.player_id, p]));
  const names = new Map(players.map((p) => [p.id, p.name]));
  const weekMatches = matches.filter((m) => m.week_no === week);
  const teams = teamsOf(weekMatches, points, spMap);
  const games = new Map<string, number>();
  for (const sides of teams.values()) for (const t of sides) games.set(t, (games.get(t) ?? 0) + 1);
  const seasonPts = new Map<string, number>();
  for (const p of points) seasonPts.set(p.player_id, (seasonPts.get(p.player_id) ?? 0) + p.total);

  const squad = squadFor(squadRows, owner, week);
  const pick = (id: string): PickPlayer => {
    const s = spMap.get(id);
    return { id, name: names.get(id) ?? id, team: s?.ipl_team ?? null, role: s?.role ?? null, overseas: !!s?.overseas,
      games: s?.ipl_team && weekMatches.length ? games.get(s.ipl_team) ?? 0 : null, seasonPoints: seasonPts.get(id) ?? 0 };
  };

  // Start from this week's lineup if sent; otherwise last week's XI, keeping whoever is still in the squad.
  const thisWeek = lineups.filter((l) => l.week_no === week);
  const prevWeek = Math.max(0, ...lineups.filter((l) => l.week_no < week).map((l) => l.week_no));
  const base = thisWeek.length ? thisWeek : lineups.filter((l) => l.week_no === prevWeek);
  const order = (slot: string) => ({ C: 0, VC: 1, XI: 2, SUB: 3, BENCH: 4 }[slot] ?? 5);
  const xi = base.filter((l) => l.slot !== "BENCH" && l.slot !== "SUB" && squad.includes(l.player_id))
    .sort((a, b) => order(a.slot) - order(b.slot) || a.position - b.position).map((l) => l.player_id);

  return {
    squad: squad.map(pick).sort((a, b) => (a.role ?? "").localeCompare(b.role ?? "") || b.seasonPoints - a.seasonPoints),
    xi, captain: thisWeek.length ? xi[0] ?? null : null, vice: thisWeek.length ? xi[1] ?? null : null,
    sent: thisWeek.length > 0, sentAt: thisWeek.map((l) => l.updated_at).sort().at(-1) ?? null,
    fixtures: [...games.entries()].sort((a, b) => a[0].localeCompare(b[0])),
  };
}

export type TradeRow = Trade & { inId: string; inName: string; outId: string; outName: string };

export async function tradesFor(year: number, filter?: { owner?: string; status?: string }) {
  const [trades, players] = await Promise.all([
    select<Trade & { decided_by: string | null; decision_note: string | null; created_at: string }>("trades",
      { eq: { season: year, ...(filter?.owner ? { proposer: filter.owner } : {}), ...(filter?.status ? { status: filter.status } : {}) },
        order: ["created_at.desc"], fresh: true }),
    select<{ id: string; name: string }>("players", { select: "id,name" }),
  ]);
  const names = new Map(players.map((p) => [p.id, p.name]));
  const items = trades.length ? await select<TradeItem>("trade_items", { in: { trade_id: trades.map((t) => t.id) }, fresh: true }) : [];
  return trades.map((t) => {
    const inn = items.find((i) => i.trade_id === t.id && i.to_owner === t.proposer);
    const out = items.find((i) => i.trade_id === t.id && i.from_owner === t.proposer);
    return { ...t, inId: inn?.player_id ?? "", inName: names.get(inn?.player_id ?? "") ?? "?",
      outId: out?.player_id ?? "", outName: names.get(out?.player_id ?? "") ?? "?" };
  });
}

/** Players an owner could bring in: the unsold pool, and (for injuries) anyone not in a squad. */
export async function tradeOptions(year: number, week: number) {
  const [sps, squadRows, players, matches] = await Promise.all([
    select<SeasonPlayer>("season_players", { eq: { season: year }, fresh: true }),
    select<SquadRow>("squad_players", { eq: { season: year }, fresh: true }),
    select<{ id: string; name: string }>("players", { select: "id,name" }),
    select<Match>("matches", { eq: { season: year }, fresh: true }),
  ]);
  const ids = matches.map((m) => m.id);
  const points = ids.length ? await select<PlayerPoints>("player_match_points",
    { select: "player_id,total", in: { match_id: ids }, fresh: true }) : [];
  const pts = new Map<string, number>();
  for (const p of points) pts.set(p.player_id, (pts.get(p.player_id) ?? 0) + p.total);
  const owned = new Set(squadRows.filter((r) => r.from_week <= week && (r.to_week == null || r.to_week >= week)).map((r) => r.player_id));
  const names = new Map(players.map((p) => [p.id, p.name]));
  const opt = (s: SeasonPlayer) => ({ id: s.player_id, name: names.get(s.player_id) ?? s.player_id, team: s.ipl_team,
    role: s.role, overseas: !!s.overseas, price: s.price, points: pts.get(s.player_id) ?? 0, pool: s.in_unsold_pool });
  const free = sps.filter((s) => !owned.has(s.player_id)).map(opt).sort((a, b) => b.points - a.points || a.name.localeCompare(b.name));
  return { pool: free.filter((p) => p.pool), others: free.filter((p) => !p.pool) };
}
