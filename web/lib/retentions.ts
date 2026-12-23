// Retention options for the next draft. Each owner may keep one player from last season's squad:
//   * only the squad at the end of the season counts: for each round of last season's draft, the player who
//     held that slot after all trades (unsold swaps and injury replacements);
//   * a player who went out injured stays an option alongside his replacement, unless he ended the season in
//     another squad, so no player is ever an option for two owners;
//   * he costs last season's price (before any retention markup) + 3, and the owner gives up that round's pick;
//   * a player retained in both of the last two drafts can't be retained a third time (RTM only).
// Draft rounds come from season_players.draft_owner / draft_round (migration 012, scripts/load_draft_order.py).
import { cache } from "react";
import { getPlayers, getSeasons, getSeasonBundle, type Season } from "./data";
import { select } from "./rest";

export const RETAIN_MARKUP = 3;

type SP = { player_id: string; price: number | null; acquired: string | null; ipl_team: string | null;
  draft_owner?: string | null; draft_round?: number | null };

export type Option = {
  id: string; name: string; team: string | null; price: number | null; nextPrice: number | null;
  rtmOnly: boolean;                 // retained in both of the last two drafts
  priceFrom?: string;               // no price of his own: priced as the player he replaced
};
export type Step = { week: number | null; kind: string; out: string; in: string; outId: string };
export type Slot = { round: number; how: "draft" | "retained" | "rtm"; pick: Option; path: Step[]; options: Option[] };
export type OwnerOptions = { owner: string; team: string; slots: Slot[] };
export type RetentionView = { from: number; to: number; owners: OwnerOptions[] } | null;

export const retentionView = cache(async (): Promise<RetentionView> => {
  const seasons = (await getSeasons()).filter((s) => (s as Season & { notes?: string | null }).notes !== "practice");
  for (const s of seasons) {
    const rows = await select<SP>("season_players", { eq: { season: s.year } });
    if (rows.some((r) => r.draft_round != null)) return build(s.year, rows);
  }
  return null;
});

async function build(year: number, rows: SP[]): Promise<RetentionView> {
  const [bundle, prev, trades, names] = await Promise.all([
    getSeasonBundle(year),
    select<SP>("season_players", { select: "player_id,acquired", eq: { season: year - 1 } }),
    select<{ id: number; week_no: number | null; proposer: string; note: string | null }>("trades",
      { select: "id,week_no,proposer,note", eq: { season: year, status: "completed" }, order: ["week_no.asc", "id.asc"] }),
    getPlayers(),
  ]);
  const items = trades.length
    ? await select<{ trade_id: number; player_id: string; from_owner: string | null; to_owner: string | null }>("trade_items",
        { in: { trade_id: trades.map((t) => t.id) } })
    : [];
  const sp = new Map(rows.map((r) => [r.player_id, r]));
  const retainedBefore = new Set(prev.filter((r) => r.acquired === "retained").map((r) => r.player_id));
  const name = (id: string) => names.get(id) ?? id;
  const option = (id: string): Option => {
    const r = sp.get(id);
    // His price before any retention markup: retained players are listed at their retention price (base + 3),
    // RTM picks at the auction price (the owner paid + 3 on top), so neither carries the +3 forward.
    const paid = r?.price != null ? r.price - (r.acquired === "retained" ? RETAIN_MARKUP : 0) : null;
    return { id, name: name(id), team: r?.ipl_team ?? null, price: paid,
      nextPrice: paid != null ? paid + RETAIN_MARKUP : null,
      rtmOnly: r?.acquired === "retained" && retainedBefore.has(id) };
  };

  // Walk each owner's slots through the season's trades, in order.
  const slots = new Map<string, Slot[]>();
  for (const r of rows) {
    if (!r.draft_owner || r.draft_round == null) continue;
    const list = slots.get(r.draft_owner) ?? [];
    list.push({ round: r.draft_round, how: r.acquired === "retained" ? "retained" : r.acquired === "rtm" ? "rtm" : "draft",
      pick: option(r.player_id), path: [], options: [] });
    slots.set(r.draft_owner, list);
  }
  const holder = new Map<string, string>();   // `${owner}|${round}` -> player now in that slot
  for (const [o, list] of slots) for (const s of list) holder.set(`${o}|${s.round}`, s.pick.id);
  for (const t of trades) {
    const mine = items.filter((i) => i.trade_id === t.id);
    const out = mine.find((i) => i.from_owner === t.proposer), inn = mine.find((i) => i.to_owner === t.proposer);
    if (!out || !inn) continue;
    const slot = (slots.get(t.proposer) ?? []).find((s) => holder.get(`${t.proposer}|${s.round}`) === out.player_id);
    if (!slot) continue;
    holder.set(`${t.proposer}|${slot.round}`, inn.player_id);
    slot.path.push({ week: t.week_no, kind: /injur/i.test(t.note ?? "") ? "Injury replacement" : "Unsold swap",
      out: name(out.player_id), in: name(inn.player_id), outId: out.player_id });
  }
  // Who ended the season in a squad, and the last slot each injured player went out of.
  const final = new Set(holder.values());
  const injuredOut = new Map<string, Slot>();
  for (const list of slots.values()) for (const s of list) for (const p of s.path)
    if (p.kind === "Injury replacement") {
      const prev = injuredOut.get(p.outId);
      const at = (x: Slot) => x.path.find((q) => q.outId === p.outId && q.kind === p.kind)!.week ?? 0;
      if (!prev || at(prev) <= (p.week ?? 0)) injuredOut.set(p.outId, s);
    }
  for (const [o, list] of slots) {
    for (const s of list) {
      const end = option(holder.get(`${o}|${s.round}`)!);
      // A late signing with no price of his own (an injury replacement) takes the price of the player he replaced.
      if (end.price == null && s.path.length) {
        const replaced = option(s.path.at(-1)!.outId);
        end.price = replaced.price;
        end.nextPrice = replaced.nextPrice;
        end.priceFrom = replaced.name;
      }
      const injured = [...new Set(s.path.filter((p) => p.kind === "Injury replacement").map((p) => p.outId))]
        .filter((id) => !final.has(id) && injuredOut.get(id) === s).map(option);
      s.options = [...injured, end];
    }
    list.sort((a, b) => a.round - b.round);
  }

  const team = new Map((bundle?.owners ?? []).map((o) => [o.owner, o.team_name]));
  const owners = [...slots.keys()].sort((a, b) => a.localeCompare(b))
    .map((owner) => ({ owner, team: team.get(owner) ?? owner, slots: slots.get(owner)! }));
  return { from: year, to: year + 1, owners };
}
