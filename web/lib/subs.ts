// Bench substitutions, ported from the 2026 app (get_bench_subs.compute_subs_core + helpers.is_valid_swap).
// A bench player who played can replace an XI player who didn't, scoring at the sub rate,
// as long as the XI keeps 6 who can bat, 5 who can bowl, a keeper, and at most 4 overseas.
import type { Role, SeasonBundle, SeasonPlayer } from "./data";

const canBat = (r?: Role | null) => r === "BAT" || r === "WK" || r === "AR";
const canBowl = (r?: Role | null) => r === "BOWL" || r === "AR";
const isWk = (r?: Role | null) => r === "WK";

type Info = Map<string, { role: Role | null; overseas: boolean | null }>;

export function xiCheck(xi: string[], info: Info) {
  const roles = xi.map((p) => info.get(p)?.role);
  return {
    bat: roles.filter(canBat).length, bowl: roles.filter(canBowl).length, wk: roles.filter(isWk).length,
    overseas: xi.filter((p) => info.get(p)?.overseas).length,
  };
}

function validSwap(current: string[], candidate: string[], info: Info): boolean {
  const a = xiCheck(current, info), b = xiCheck(candidate, info);
  const mins: [number, number, number][] = [[a.bat, b.bat, 6], [a.bowl, b.bowl, 5], [a.wk, b.wk, 1]];
  if (mins.some(([cur, next, t]) => next < Math.min(cur, t))) return false;
  return b.overseas <= 4;
}

export type SubSuggestion = {
  owner: string; team: string;
  subs: { out: string; in: string; raw: number }[];
  check: ReturnType<typeof xiCheck>;
  made: boolean;               // the week's lineups already record these subs
};
export type SubsView = { week: number; suggestions: SubSuggestion[]; missingRoles: string[]; played: number; matches: number };

/**
 * XI and bench as submitted (subs already recorded count as bench), which players have
 * played in the week's completed matches, and their raw points so far.
 */
export function benchSubs(b: SeasonBundle, sp: SeasonPlayer[], week: number): SubsView {
  const info: Info = new Map(sp.filter((p) => p.season === b.season.year).map((p) => [p.player_id, p]));
  const weekMatches = b.matches.filter((m) => m.week_no === week);
  const ids = new Set(weekMatches.map((m) => m.id));
  const played = new Set<string>(), raw = new Map<string, number>();
  for (const p of b.playerPoints) {
    if (!ids.has(p.match_id)) continue;
    played.add(p.player_id);
    raw.set(p.player_id, (raw.get(p.player_id) ?? 0) + p.total);
  }
  const name = (id: string) => b.players.get(id) ?? id;
  const missing = new Set<string>();
  const suggestions: SubSuggestion[] = [];
  for (const o of [...b.owners].sort((x, y) => x.owner.localeCompare(y.owner))) {
    const rows = b.lineups.filter((l) => l.week_no === week && l.owner === o.owner).sort((x, y) => x.position - y.position);
    const xi = rows.filter((l) => l.slot === "C" || l.slot === "VC" || l.slot === "XI").map((l) => l.player_id);
    const bench = rows.filter((l) => l.slot === "BENCH" || l.slot === "SUB").map((l) => l.player_id);
    const recorded = new Set(rows.filter((l) => l.slot === "SUB").map((l) => l.player_id));
    for (const p of [...xi, ...bench]) if (!info.get(p)?.role) missing.add(name(p));
    const noPlay = xi.filter((p) => !played.has(p));
    const benchPlayed = bench.filter((p) => played.has(p)).sort((x, y) => (raw.get(y) ?? 0) - (raw.get(x) ?? 0));
    if (!noPlay.length || !benchPlayed.length) continue;
    let current = [...xi];
    const usedOut = new Set<string>(), subs: SubSuggestion["subs"] = [];
    for (const p of benchPlayed) {
      for (const out of noPlay) {
        if (usedOut.has(out)) continue;
        const candidate = current.map((x) => (x === out ? p : x));
        if (validSwap(current, candidate, info)) {
          subs.push({ out: name(out), in: name(p), raw: raw.get(p) ?? 0 });
          current = candidate; usedOut.add(out);
          break;
        }
      }
    }
    if (subs.length) suggestions.push({ owner: o.owner, team: o.team_name, subs, check: xiCheck(current, info),
      made: recorded.size > 0 && subs.every((s) => [...recorded].some((r) => name(r) === s.in)) });
  }
  return { week, suggestions, missingRoles: [...missing], played: weekMatches.filter((m) => m.status === "complete").length, matches: weekMatches.length };
}
