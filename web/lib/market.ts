// Trades, the unsold pool and price/role statistics. Pure shaping: rows in, views out.
import type { Role, SeasonBundle, SeasonPlayer, Trade, TradeItem } from "./data";

/** Raw points (no multipliers) per player per week. */
export function weeklyRaw(b: SeasonBundle): Map<string, Map<number, number>> {
  const weekOf = new Map(b.matches.map((m) => [m.id, m.week_no]));
  const out = new Map<string, Map<number, number>>();
  for (const p of b.playerPoints) {
    const w = weekOf.get(p.match_id);
    if (w == null) continue;
    const m = out.get(p.player_id) ?? new Map<number, number>();
    m.set(w, (m.get(w) ?? 0) + p.total);
    out.set(p.player_id, m);
  }
  return out;
}

/** Owner of each player in each week (any slot, bench included). */
export function ownedByWeek(b: SeasonBundle): Map<number, Map<string, string>> {
  const out = new Map<number, Map<string, string>>();
  for (const l of b.lineups) {
    const m = out.get(l.week_no) ?? new Map<string, string>();
    m.set(l.player_id, l.owner);
    out.set(l.week_no, m);
  }
  return out;
}

/** Points that actually counted for an owner from one player (captain, vice-captain, sub multipliers included). */
function countedFor(b: SeasonBundle, owner: string, playerId: string, fromWeek: number): number {
  const weekOf = new Map(b.matches.map((m) => [m.id, m.week_no ?? 0]));
  let sum = 0;
  for (const op of b.ownerPoints) {
    if (op.owner !== owner || (weekOf.get(op.match_id) ?? 0) < fromWeek) continue;
    sum += op.lines?.[playerId] ?? 0;
  }
  return sum;
}

export type TradeRow = {
  id: number; week: number | null; kind: Trade["kind"]; with: string | null;
  inId: string; inName: string; outId: string; outName: string;
  gained: number; givenUp: number; net: number; counted: number;
};
export type OwnerTrades = { owner: string; team: string; rows: TradeRow[]; net: number; counted: number };
export type TradesView = {
  year: number; lastWeek: number; owners: OwnerTrades[];
  best: (TradeRow & { owner: string })[]; worst: (TradeRow & { owner: string })[]; total: number;
};

/**
 * Trade impact as the 2026 app counted it: raw points from the effective week to the
 * end of the season, player in minus player out. "Counted" adds what the incoming
 * player actually earned for the owner (only weeks he was in the XI, with multipliers).
 */
export function tradesView(b: SeasonBundle, trades: Trade[], items: TradeItem[]): TradesView {
  const raw = weeklyRaw(b);
  const name = (id: string) => b.players.get(id) ?? id.replace(/^x-/, "").replace(/-/g, " ");
  const after = (id: string, from: number) =>
    [...(raw.get(id) ?? new Map()).entries()].reduce((s, [w, v]) => (w >= from ? s + v : s), 0);
  const lastWeek = Math.max(0, ...b.matches.filter((m) => m.status === "complete").map((m) => m.week_no ?? 0));
  const byTrade = new Map<number, TradeItem[]>();
  for (const i of items) byTrade.set(i.trade_id, [...(byTrade.get(i.trade_id) ?? []), i]);

  const perOwner = new Map<string, TradeRow[]>();
  for (const t of trades) {
    const its = byTrade.get(t.id) ?? [];
    const sides = t.counterparty ? [t.proposer, t.counterparty] : [t.proposer];
    for (const owner of sides) {
      const inn = its.find((i) => i.to_owner === owner), out = its.find((i) => i.from_owner === owner);
      if (!inn || !out) continue;
      const from = t.week_no ?? 1;
      const gained = after(inn.player_id, from), givenUp = after(out.player_id, from);
      perOwner.set(owner, [...(perOwner.get(owner) ?? []), {
        id: t.id, week: t.week_no, kind: t.kind, with: owner === t.proposer ? t.counterparty : t.proposer,
        inId: inn.player_id, inName: name(inn.player_id), outId: out.player_id, outName: name(out.player_id),
        gained, givenUp, net: gained - givenUp, counted: countedFor(b, owner, inn.player_id, from),
      }]);
    }
  }
  const owners = [...b.owners].sort((a, c) => a.owner.localeCompare(c.owner)).map((o) => {
    const rows = perOwner.get(o.owner) ?? [];
    return { owner: o.owner, team: o.team_name, rows,
      net: rows.reduce((s, r) => s + r.net, 0), counted: rows.reduce((s, r) => s + r.counted, 0) };
  });
  const flat = owners.flatMap((o) => o.rows.map((r) => ({ ...r, owner: o.owner })));
  return {
    year: b.season.year, lastWeek, owners, total: trades.length,
    best: [...flat].sort((a, c) => c.net - a.net).slice(0, 5),
    worst: [...flat].sort((a, c) => a.net - c.net).slice(0, 5),
  };
}

export type UnsoldRow = {
  id: string; name: string; team: string | null; role: Role | null; overseas: boolean | null; price: number | null;
  whileUnsold: number; season: number; weeksUnsold: number; pickedUpBy: string | null; soldAtAuction: boolean | null;
};
export type UnsoldView = { year: number; asOfWeek: number; pool: UnsoldRow[]; missed: UnsoldRow[] };

/**
 * The pool is the players flagged as free to pick up (trades keep the flag current, as
 * the old pool sheet was). "While unsold" sums a player's raw points in the weeks no
 * owner had him, which shows the pickups that were there for the taking.
 */
export function unsoldView(b: SeasonBundle, sp: SeasonPlayer[]): UnsoldView {
  const owned = ownedByWeek(b), raw = weeklyRaw(b);
  const weeks = [...owned.keys()].sort((a, c) => a - c);
  const asOfWeek = weeks.at(-1) ?? 0;
  const known = new Map(sp.map((p) => [p.player_id, p]));
  const row = (id: string): UnsoldRow => {
    const p = known.get(id);
    let whileUnsold = 0, weeksUnsold = 0;
    for (const w of weeks) {
      if (owned.get(w)!.has(id)) continue;
      weeksUnsold++;
      whileUnsold += raw.get(id)?.get(w) ?? 0;
    }
    return { id, name: b.players.get(id) ?? id.replace(/^x-/, "").replace(/-/g, " "),
      team: p?.ipl_team ?? null, role: p?.role ?? null, overseas: p?.overseas ?? null, price: p?.price ?? null,
      whileUnsold, weeksUnsold, season: [...(raw.get(id)?.values() ?? [])].reduce((s, v) => s + v, 0),
      pickedUpBy: owned.get(asOfWeek)?.get(id) ?? null, soldAtAuction: p?.sold_at_auction ?? null };
  };
  const pool = sp.filter((p) => p.in_unsold_pool).map((p) => row(p.player_id))
    .sort((a, c) => c.whileUnsold - a.whileUnsold || c.season - a.season || a.name.localeCompare(c.name));
  const missed = [...new Set([...known.keys(), ...raw.keys()])].map(row)
    .filter((r) => r.whileUnsold > 0).sort((a, c) => c.whileUnsold - a.whileUnsold).slice(0, 10);
  return { year: b.season.year, asOfWeek, pool, missed };
}

export type StatRow = {
  id: string; name: string; team: string | null; role: Role | null; price: number | null; overseas: boolean | null;
  batting: number; bowling: number; fielding: number; bonus: number; total: number; matches: number;
  perMatch: number; perPrice: number | null; owner: string | null;
};
export type StatsView = {
  year: number; rows: StatRow[];
  byPrice: { price: number; best: StatRow[]; worst: StatRow[]; count: number; avg: number }[];
  byRole: { role: Role; best: StatRow[]; count: number }[];
  value: StatRow[];
  keepers: { kind: "retained" | "rtm"; rows: (StatRow & { keptBy: string | null; vsTier: number | null })[] }[];
};

export const ROLE_NAME: Record<Role, string> = { BAT: "Batters", BOWL: "Bowlers", AR: "All-rounders", WK: "Wicketkeepers" };

/** The 2026 Statistics page (best and worst per price, best per role) plus value for money. */
export function statsView(b: SeasonBundle, sp: SeasonPlayer[]): StatsView {
  const agg = new Map<string, StatRow>();
  const info = new Map(sp.map((p) => [p.player_id, p]));
  const owned = ownedByWeek(b);
  const last = owned.get(Math.max(0, ...owned.keys()));
  for (const p of b.playerPoints) {
    const s = info.get(p.player_id);
    const r = agg.get(p.player_id) ?? {
      id: p.player_id, name: b.players.get(p.player_id) ?? p.player_id, team: s?.ipl_team ?? null, role: s?.role ?? null,
      price: s?.price ?? null, overseas: s?.overseas ?? null, batting: 0, bowling: 0, fielding: 0, bonus: 0, total: 0,
      matches: 0, perMatch: 0, perPrice: null, owner: last?.get(p.player_id) ?? null,
    };
    r.batting += p.batting; r.bowling += p.bowling; r.fielding += p.fielding; r.bonus += p.bonus;
    r.total += p.total; r.matches++;
    agg.set(p.player_id, r);
  }
  const rows = [...agg.values()].map((r) => ({
    ...r, perMatch: r.matches ? r.total / r.matches : 0, perPrice: r.price ? r.total / r.price : null,
  })).sort((a, c) => c.total - a.total);
  const priced = rows.filter((r) => r.price != null && info.get(r.id)?.sold_at_auction);
  const prices = [...new Set(priced.map((r) => r.price!))].sort((a, c) => c - a);
  const byPrice = prices.map((price) => {
    const tier = priced.filter((r) => r.price === price);
    return { price, count: tier.length, avg: tier.reduce((s, r) => s + r.total, 0) / tier.length,
      best: tier.slice(0, 10), worst: tier.length > 10 ? tier.slice(-5).reverse() : [] };
  });
  const roles: Role[] = ["BAT", "WK", "AR", "BOWL"];
  const byRole = roles.map((role) => {
    const tier = rows.filter((r) => r.role === role);
    return { role, count: tier.length, best: tier.slice(0, 10) };
  }).filter((r) => r.count);
  const value = priced.filter((r) => r.matches >= 5).sort((a, c) => (c.perPrice ?? 0) - (a.perPrice ?? 0)).slice(0, 10);
  // Retentions and RTM: who kept them (week-1 owner) and how they did against others at the same price.
  const first = owned.get(Math.min(...owned.keys()));
  const tierAvg = new Map(byPrice.map((t) => [t.price, t.avg]));
  const keepers = (["retained", "rtm"] as const).map((kind) => ({
    kind,
    rows: sp.filter((p) => p.acquired === kind).map((p) => {
      const r = rows.find((x) => x.id === p.player_id) ?? {
        id: p.player_id, name: b.players.get(p.player_id) ?? p.player_id, team: p.ipl_team, role: p.role, price: p.price,
        overseas: p.overseas, batting: 0, bowling: 0, fielding: 0, bonus: 0, total: 0, matches: 0, perMatch: 0, perPrice: null,
        owner: last?.get(p.player_id) ?? null };
      const avg = r.price != null ? tierAvg.get(r.price) : undefined;
      return { ...r, keptBy: first?.get(p.player_id) ?? null, vsTier: avg != null ? Math.round(r.total - avg) : null };
    }).sort((a, c) => c.total - a.total),
  })).filter((k) => k.rows.length);
  return { year: b.season.year, rows, byPrice, byRole, value, keepers };
}
