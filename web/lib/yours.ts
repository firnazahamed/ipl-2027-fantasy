// What the "Your season" card needs for each owner beyond the table: weekly points (for the rival
// tracker), past finishes, bench and captain misses, and personal bests set this season. Worked out
// for every owner on the server so the page stays cached; the card picks out whoever is signed in.
import type { SeasonBundle } from "./data";
import { fromBundle, type SeasonFacts } from "./career";
import { ownedOnly } from "./views";

const DONE = new Set(["complete", "abandoned"]);

// ── Bench and captain misses ────────────────────────────────────────────────

export type WeekMiss = {
  week: number;
  bench: number;                                   // raw points of players who sat on the bench all week
  benchTop: { name: string; points: number } | null;
  captain: number;                                 // extra points the best captain (and vice-captain) would have given
  better: { c: string; vc: string | null } | null; // that better pick, when it differs
};
export type OwnerMisses = { owner: string; weeks: WeekMiss[]; bench: number; captain: number };

const median = (xs: number[]) => {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)];
};

/** Finished weeks only. Null for seasons without full player points or a recorded bench (before 2022). */
export function misses(b: SeasonBundle): OwnerMisses[] | null {
  if (ownedOnly(b) || !b.lineups.some((l) => l.slot === "BENCH")) return null;
  const done = b.matches.filter((m) => DONE.has(m.status));
  const weekOf = new Map(done.map((m) => [m.id, m.week_no]));
  const finished = b.weeks.map((w) => w.week_no).filter((w) => {
    const ms = b.matches.filter((m) => m.week_no === w);
    return ms.length > 0 && ms.every((m) => DONE.has(m.status));
  });

  // Raw points per player per week, and per player per match.
  const raw = new Map<string, number>(), rawMatch = new Map<string, number>();
  for (const p of b.playerPoints) {
    const w = weekOf.get(p.match_id);
    if (w == null) continue;
    raw.set(`${w}|${p.player_id}`, (raw.get(`${w}|${p.player_id}`) ?? 0) + p.total);
    rawMatch.set(`${p.match_id}|${p.player_id}`, p.total);
  }
  const at = (w: number, id: string) => raw.get(`${w}|${id}`) ?? 0;

  // The season's multipliers, read from what the captains actually scored (rules changed over the years).
  const slotOf = new Map(b.lineups.map((l) => [`${l.week_no}|${l.owner}|${l.player_id}`, l.slot]));
  const ratios: Record<"C" | "VC", number[]> = { C: [], VC: [] };
  for (const op of b.ownerPoints) {
    const w = weekOf.get(op.match_id);
    if (w == null || !op.lines) continue;
    for (const [id, v] of Object.entries(op.lines)) {
      const slot = slotOf.get(`${w}|${op.owner}|${id}`);
      const r = rawMatch.get(`${op.match_id}|${id}`) ?? 0;
      if ((slot === "C" || slot === "VC") && r >= 20) ratios[slot].push(v / r);
    }
  }
  const round1 = (x: number | null, d: number) => (x == null ? d : Math.round(x * 10) / 10);
  const cx = round1(median(ratios.C), 1.5) - 1, vx = ratios.VC.length ? round1(median(ratios.VC), 1.2) - 1 : 0;
  const name = (id: string) => b.players.get(id) ?? id;

  return b.owners.map(({ owner }) => {
    const weeks: WeekMiss[] = finished.flatMap((w) => {
      const mine = b.lineups.filter((l) => l.week_no === w && l.owner === owner);
      if (!mine.length) return [];
      const bench = mine.filter((l) => l.slot === "BENCH").map((l) => ({ id: l.player_id, points: at(w, l.player_id) }))
        .sort((x, y) => y.points - x.points);
      const picked = mine.filter((l) => l.slot === "C" || l.slot === "VC" || l.slot === "XI")
        .map((l) => ({ id: l.player_id, slot: l.slot, points: at(w, l.player_id) })).sort((x, y) => y.points - x.points);
      const c = picked.find((p) => p.slot === "C"), v = picked.find((p) => p.slot === "VC");
      const actual = cx * (c?.points ?? 0) + vx * (v?.points ?? 0);
      const [b1, b2] = picked;
      const best = cx * (b1?.points ?? 0) + (vx ? vx * (b2?.points ?? 0) : 0);
      const captain = Math.max(0, Math.round(best - actual));
      return [{
        week: w,
        bench: bench.reduce((s, p) => s + Math.max(0, p.points), 0),
        benchTop: bench[0] && bench[0].points > 0 ? { name: name(bench[0].id), points: bench[0].points } : null,
        captain,
        better: captain > 0 && b1 ? { c: name(b1.id), vc: vx && b2 ? name(b2.id) : null } : null,
      }];
    });
    return { owner, weeks, bench: weeks.reduce((s, w) => s + w.bench, 0), captain: weeks.reduce((s, w) => s + w.captain, 0) };
  });
}

// ── Personal bests ──────────────────────────────────────────────────────────

export type PersonalBest = {
  key: string;                         // stable id, so a dismissed alert stays dismissed
  kind: "match" | "week" | "run";
  value: number;
  detail: string;                      // where this season's best came from
  href?: string;
  prev: { value: number; detail: string };
  league: boolean;                     // also the best anyone has ever done
};

type Best = { value: number; detail: string; href?: string; key: string };

function bestsIn(f: SeasonFacts, owner: string): Record<"match" | "week" | "run", Best | null> {
  let match: Best | null = null, week: Best | null = null, run: Best | null = null;
  for (const p of f.matchPoints) if (p.owner === owner && (!match || p.points > match.value))
    match = { value: p.points, detail: `${f.year} match ${p.matchNo}, ${p.label}`, href: `/matches/${p.matchId}`, key: `match-${p.matchId}` };
  for (const w of f.weekPoints) if (w.owner === owner && (!week || w.points > week.value))
    week = { value: w.points, detail: `${f.year} week ${w.week}`, href: `/${f.year}/week/${w.week}`, key: `week-${f.year}-${w.week}` };
  let len = 0, start = 0;
  (f.rankByMatch.get(owner) ?? []).forEach((r, i) => {
    len = r === 1 ? len + 1 : 0;
    if (len === 1) start = i + 1;
    if (len > 0 && (!run || len > run.value))
      run = { value: len, detail: `${f.year}, matches ${start} to ${i + 1}`, key: `run-${f.year}-${start}` };
  });
  return { match, week, run };
}

/** Bests from this season that beat everything the owner did before. Owners new to the league get none. */
function personalBests(current: SeasonFacts, history: SeasonFacts[]): Map<string, PersonalBest[]> {
  const owners = current.owners;
  const everyone = [...new Set([...owners, ...history.flatMap((f) => f.owners)])];
  const past = new Map(everyone.map((o) => [o, history.map((f) => bestsIn(f, o))]));
  const now = new Map(owners.map((o) => [o, bestsIn(current, o)]));
  const top = (o: string, k: "match" | "week" | "run") =>
    (past.get(o) ?? []).reduce<Best | null>((acc, x) => (x[k] && (!acc || x[k]!.value > acc.value) ? x[k] : acc), null);
  const out = new Map<string, PersonalBest[]>();
  for (const o of owners) {
    if (!history.some((f) => f.owners.includes(o))) continue;
    const list: PersonalBest[] = [];
    for (const k of ["match", "week", "run"] as const) {
      const cur = now.get(o)![k], prev = top(o, k);
      if (!cur || (prev && cur.value <= prev.value) || (k === "run" && cur.value < 3)) continue;
      if (!prev && k !== "run") continue;
      const others = everyone.filter((x) => x !== o).map((x) => Math.max(top(x, k)?.value ?? 0, now.get(x)?.[k]?.value ?? 0));
      list.push({ key: cur.key, kind: k, value: cur.value, detail: cur.detail, href: cur.href,
        prev: prev ? { value: prev.value, detail: prev.detail } : { value: 0, detail: "" },
        league: cur.value > Math.max(top(o, k)?.value ?? 0, ...others) });
    }
    if (list.length) out.set(o, list);
  }
  return out;
}

// ── Everything for the card ─────────────────────────────────────────────────

export type OwnerExtra = {
  weeks: Record<number, number>;               // points per week this season, the week in play included
  finishes: { year: number; rank: number }[];  // final places in earlier, finished seasons
  misses: OwnerMisses | null;
  bests: PersonalBest[];
};

export function ownerExtras(b: SeasonBundle, history: SeasonFacts[]): Record<string, OwnerExtra> {
  const year = b.season.year;
  const earlier = history.filter((f) => f.year < year);
  const weekOf = new Map(b.matches.map((m) => [m.id, m.week_no]));
  const miss = new Map((misses(b) ?? []).map((m) => [m.owner, m]));
  const pbs = personalBests(fromBundle(b), earlier);
  const out: Record<string, OwnerExtra> = {};
  for (const { owner } of b.owners) {
    const weeks: Record<number, number> = {};
    for (const p of b.ownerPoints) {
      const w = weekOf.get(p.match_id);
      if (p.owner === owner && w != null) weeks[w] = (weeks[w] ?? 0) + p.points;
    }
    out[owner] = {
      weeks,
      finishes: earlier.filter((f) => f.complete && f.rank.has(owner)).map((f) => ({ year: f.year, rank: f.rank.get(owner)! })),
      misses: miss.get(owner) ?? null,
      bests: pbs.get(owner) ?? [],
    };
  }
  return out;
}
