import { NextResponse } from "next/server";
import { me } from "@/lib/auth";
import type { Lineup, Match, SeasonOwner } from "@/lib/data";
import { liveSeason, squadFor, weekStates, type SquadRow } from "@/lib/owner";
import { select } from "@/lib/rest";

export const dynamic = "force-dynamic";

export type MeStatus = {
  handle: string;
  admin: boolean;
  year: number | null;
  /** The next week still open for lineups, and whether this owner has sent one. */
  week: { week: number; label: string; lockAt: string | null; sent: boolean } | null;
  /** This owner's players in today's matches (Indian date). */
  today: { id: string; name: string; slot: string | null; team: string; vs: string; startsAt: string | null; status: string }[];
  myTrades: number;
  adminInfo: { tradesWaiting: number; newPlayers: number; owners: number; missing: string[] } | null;
};

const istDate = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(d);

/** What the banner and the home card need about the signed-in owner. Never cached. */
export async function GET() {
  const who = await me();
  if (!who?.handle) return NextResponse.json(null, { headers: { "Cache-Control": "no-store" } });
  const owner = who.handle;
  const season = await liveSeason();
  const base: MeStatus = { handle: owner, admin: who.admin, year: season?.year ?? null, week: null, today: [], myTrades: 0, adminInfo: null };
  if (!season) return NextResponse.json(base, { headers: { "Cache-Control": "no-store" } });
  const year = season.year;

  const [weeks, lineups, matches, squads, trades, owners] = await Promise.all([
    weekStates(year),
    select<Lineup>("lineups", { select: "week_no,owner,player_id,slot", eq: { season: year }, fresh: true }),
    select<Match>("matches", { eq: { season: year }, fresh: true }),
    select<SquadRow>("squad_players", { eq: { season: year }, fresh: true }),
    select<{ id: number; proposer: string; status: string }>("trades", { select: "id,proposer,status", eq: { season: year, status: "proposed" }, fresh: true }),
    select<SeasonOwner>("season_owners", { eq: { season: year }, fresh: true }),
  ]);

  const next = weeks.find((w) => w.open) ?? null;
  const sentBy = (week: number) => new Set(lineups.filter((l) => l.week_no === week).map((l) => l.owner));
  if (next) base.week = { week: next.week, label: next.label, lockAt: next.lockAt, sent: sentBy(next.week).has(owner) };
  base.myTrades = trades.filter((t) => t.proposer === owner).length;

  // Today's matches and this owner's players in them, with the slot from the lineup that counts that week.
  const today = istDate(new Date());
  const todays = matches.filter((m) => m.starts_at && istDate(new Date(m.starts_at)) === today && m.week_no != null);
  if (todays.length) {
    const ids = [...new Set(todays.flatMap((m) => squadFor(squads, owner, m.week_no!)))];
    const [sps, players] = ids.length ? await Promise.all([
      select<{ player_id: string; ipl_team: string | null }>("season_players", { select: "player_id,ipl_team", eq: { season: year }, in: { player_id: ids }, fresh: true }),
      select<{ id: string; name: string }>("players", { select: "id,name", in: { id: ids } }),
    ]) : [[], []];
    const team = new Map(sps.map((s) => [s.player_id, s.ipl_team]));
    const name = new Map(players.map((p) => [p.id, p.name]));
    const mine = lineups.filter((l) => l.owner === owner);
    for (const m of todays.sort((a, b) => (a.starts_at ?? "").localeCompare(b.starts_at ?? ""))) {
      const wk = Math.max(0, ...mine.filter((l) => l.week_no <= m.week_no!).map((l) => l.week_no));
      const slots = new Map(mine.filter((l) => l.week_no === wk).map((l) => [l.player_id, l.slot]));
      for (const id of squadFor(squads, owner, m.week_no!)) {
        const t = team.get(id);
        if (!t || (t !== m.team1 && t !== m.team2)) continue;
        base.today.push({ id, name: name.get(id) ?? id, slot: slots.get(id) ?? null, team: t,
          vs: (t === m.team1 ? m.team2 : m.team1) ?? "", startsAt: m.starts_at, status: m.status });
      }
    }
    const order = { C: 0, VC: 1, XI: 2, SUB: 3, BENCH: 4 } as Record<string, number>;
    base.today.sort((a, b) => (a.startsAt ?? "").localeCompare(b.startsAt ?? "") || (order[a.slot ?? ""] ?? 5) - (order[b.slot ?? ""] ?? 5));
  }

  if (who.admin) {
    const pendingIds = trades.map((t) => t.id);
    const items = pendingIds.length
      ? await select<{ player_id: string }>("trade_items", { select: "player_id", in: { trade_id: pendingIds }, fresh: true }) : [];
    const sent = next ? sentBy(next.week) : new Set<string>();
    base.adminInfo = {
      tradesWaiting: trades.length,
      newPlayers: items.filter((i) => i.player_id.startsWith("x-")).length,
      owners: owners.length,
      missing: next ? owners.map((o) => o.owner).filter((o) => !sent.has(o)).sort() : [],
    };
  }
  return NextResponse.json(base, { headers: { "Cache-Control": "no-store" } });
}
