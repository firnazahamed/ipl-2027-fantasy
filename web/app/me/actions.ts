"use server";
// Everything an owner or the admin can change. Each call runs as the signed-in
// owner; the database functions (migration 004) check who is allowed to do what.
import { updateTag } from "next/cache";
import { DbError, rpc } from "@/lib/auth";

export type Result = { ok: true; message: string } | { ok: false; error: string };

async function attempt(fn: () => Promise<unknown>, message: string): Promise<Result> {
  try {
    await fn();
    updateTag("sic");
    return { ok: true, message };
  } catch (e) {
    return { ok: false, error: e instanceof DbError ? e.message : "Something went wrong. Try again." };
  }
}

export async function submitLineup(year: number, week: number, xi: string[], owner?: string): Promise<Result> {
  return attempt(() => rpc("submit_lineup", { p_season: year, p_week: week, p_xi: xi, ...(owner ? { p_owner: owner } : {}) }),
    `Week ${week} lineup saved. You can change it until the week locks.`);
}

export async function proposeTrade(year: number, week: number, out: string, inn: string, kind: "unsold" | "injury", note: string): Promise<Result> {
  return attempt(() => rpc("propose_trade", { p_season: year, p_week: week, p_out: out, p_in: inn, p_kind: kind, p_note: note || null }),
    "Trade sent to the admin. You'll see it here once it's decided.");
}

export async function proposeNewPlayer(year: number, week: number, out: string, kind: "unsold" | "injury", note: string,
  player: { name: string; team: string; role: string; overseas: boolean }): Promise<Result> {
  return attempt(() => rpc("propose_new_player", { p_season: year, p_week: week, p_out: out, p_name: player.name,
    p_team: player.team || null, p_role: player.role, p_overseas: player.overseas, p_kind: kind, p_note: note || null }),
    `Trade sent to the admin. ${player.name.trim()} is on the site now; his points count from the first match he plays.`);
}

export async function cancelTrade(id: number): Promise<Result> {
  return attempt(() => rpc("cancel_trade", { p_trade: id }), "Trade cancelled.");
}

export async function approveTrade(id: number, week: number | null, note: string): Promise<Result> {
  return attempt(() => rpc("approve_trade", { p_trade: id, p_note: note || null, ...(week ? { p_week: week } : {}) }), "Trade approved.");
}

export async function declineTrade(id: number, note: string): Promise<Result> {
  return attempt(() => rpc("decline_trade", { p_trade: id, p_note: note || null }), "Trade declined.");
}

export async function undoSub(year: number, week: number, owner: string, player: string): Promise<Result> {
  return attempt(() => rpc("undo_sub", { p_season: year, p_week: week, p_owner: owner, p_player: player }),
    "Substitution undone. Points update on the scoring job's next run.");
}

export async function restoreSub(year: number, week: number, owner: string, player: string): Promise<Result> {
  return attempt(() => rpc("restore_sub", { p_season: year, p_week: week, p_owner: owner, p_player: player }),
    "Substitution allowed again. The scoring job decides it on its next run.");
}
