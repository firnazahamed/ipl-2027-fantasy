// An owner's whole career: the strip of headline numbers, finish by season, personal records and badges.
// Seasons with match data (2019 on) come from their bundles; 2018 from its final table and running totals.
// The practice season never counts.
import type { Honour, PastStanding, SeasonBundle } from "./data";
import { ordinal } from "./format";
import { seasonView } from "./views";

const DONE = new Set(["complete", "abandoned"]);
export const isPractice = (b: SeasonBundle) => (b.season as { notes?: string | null }).notes === "practice";

/** One season as the career pages see it: final ranks, rank after every match, and (2019 on) match and week points. */
export type SeasonFacts = {
  year: number; full: boolean; complete: boolean;
  owners: string[]; team: Map<string, string>; rank: Map<string, number>; points: Map<string, number>;
  rankByMatch: Map<string, number[]>;                       // rank after each finished match
  matchPoints: { owner: string; points: number; matchId: string; matchNo: number; label: string }[];
  weekPoints: { owner: string; week: number; points: number }[];  // finished weeks only
  weekWinners: { week: number; owners: string[] }[];
};

export function fromBundle(b: SeasonBundle): SeasonFacts {
  const v = seasonView(b);
  const owners = v.standings.map((s) => s.owner);
  const done = b.matches.filter((m) => DONE.has(m.status));
  const byId = new Map(done.map((m) => [m.id, m]));
  const matchPoints = b.ownerPoints.filter((p) => byId.has(p.match_id)).map((p) => {
    const m = byId.get(p.match_id)!;
    return { owner: p.owner, points: p.points, matchId: m.id, matchNo: m.match_no,
      label: m.team1 && m.team2 ? `${m.team1} v ${m.team2}` : `match ${m.match_no}` };
  });
  const finished = new Set(b.weeks.map((w) => w.week_no).filter((w) => {
    const ms = b.matches.filter((m) => m.week_no === w);
    return ms.length > 0 && ms.every((m) => DONE.has(m.status));
  }));
  const wk = new Map<string, number>();
  for (const p of matchPoints) {
    const w = byId.get(p.matchId)!.week_no;
    if (w != null && finished.has(w)) wk.set(`${w}|${p.owner}`, (wk.get(`${w}|${p.owner}`) ?? 0) + p.points);
  }
  const weekPoints = [...wk].map(([k, points]) => ({ week: Number(k.split("|")[0]), owner: k.split("|")[1], points }));
  const weekWinners = [...finished].sort((a, c) => a - c).map((w) => {
    const rows = weekPoints.filter((r) => r.week === w);
    const top = Math.max(...rows.map((r) => r.points));
    return { week: w, owners: rows.length ? rows.filter((r) => r.points === top).map((r) => r.owner) : [] };
  });
  return {
    year: v.year, full: true, complete: v.status === "complete",
    owners, team: new Map(v.standings.map((s) => [s.owner, s.team])),
    rank: new Map(v.standings.map((s) => [s.owner, s.rank])), points: new Map(v.standings.map((s) => [s.owner, s.points])),
    rankByMatch: new Map(v.standings.map((s) => [s.owner, s.rankByMatch])),
    matchPoints, weekPoints, weekWinners,
  };
}

function fromPast(year: number, rows: PastStanding[]): SeasonFacts {
  const owners = rows.map((r) => r.owner);
  const n = Math.max(0, ...rows.map((r) => r.cumulative?.length ?? 0));
  const rankByMatch = new Map(owners.map((o) => [o, [] as number[]]));
  for (let i = 0; i < n; i++) {
    const at = rows.map((r) => ({ o: r.owner, p: r.cumulative?.[i] ?? r.cumulative?.at(-1) ?? 0 }));
    for (const x of at) rankByMatch.get(x.o)!.push(1 + at.filter((y) => y.p > x.p).length);
  }
  return {
    year, full: false, complete: true, owners, team: new Map(rows.map((r) => [r.owner, r.team_name ?? ""])),
    rank: new Map(rows.map((r) => [r.owner, r.rank])), points: new Map(rows.map((r) => [r.owner, r.points])),
    rankByMatch, matchPoints: [], weekPoints: [], weekWinners: [],
  };
}

export function seasonFacts(bundles: SeasonBundle[], past: PastStanding[]): SeasonFacts[] {
  const real = bundles.filter((b) => !isPractice(b));
  const have = new Set(real.map((b) => b.season.year));
  const pastYears = [...new Set(past.map((p) => p.season))].filter((y) => !have.has(y));
  return [...real.map(fromBundle), ...pastYears.map((y) => fromPast(y, past.filter((p) => p.season === y)))]
    .sort((a, b) => a.year - b.year);
}

// ── The career ──────────────────────────────────────────────────────────────

export type CareerSeason = { year: number; team: string; rank: number; of: number; points: number; complete: boolean; page: boolean };
export type CareerRecord = { label: string; value: string; detail: string; href?: string; leagueBest: boolean };
export type Badge = { id: string; name: string; what: string; detail: string | null };
export type Medal = { season: number; competition: "IPL" | "WC"; place: number };
export type Career = {
  seasons: CareerSeason[];                 // newest first
  leagueYears: number[];                   // every season in the league's history, oldest first
  strip: { played: number; of: number; titles: number; wcTitles: number; podiums: number; avg: number | null;
    best: { rank: number; years: number[] } | null; worst: { rank: number; years: number[] } | null; points: number };
  medals: Medal[];
  records: CareerRecord[];
  badges: Badge[];                         // earned
  toEarn: Badge[];                         // not yet: name and what it takes
};

type Stat = { value: number; detail: string; href?: string };

/** Per owner, the personal bests the records list shows, so the league best can be marked. */
function bests(facts: SeasonFacts[], owner: string) {
  let match: Stat | null = null, week: Stat | null = null, season: Stat | null = null;
  let run = null as Stat | null;   // set inside a callback, so not narrowed to null
  let weeksWon = 0;
  const wonBySeason = new Map<number, number>();
  for (const f of facts) {
    for (const p of f.matchPoints) if (p.owner === owner && (!match || p.points > match.value))
      match = { value: p.points, detail: `${f.year}, match ${p.matchNo}: ${p.label}`, href: `/matches/${p.matchId}` };
    for (const w of f.weekPoints) if (w.owner === owner && (!week || w.points > week.value))
      week = { value: w.points, detail: `${f.year}, week ${w.week}`, href: `/${f.year}/week/${w.week}` };
    const won = f.weekWinners.filter((w) => w.owners.includes(owner)).length;
    weeksWon += won;
    if (won) wonBySeason.set(f.year, won);
    const ranks = f.rankByMatch.get(owner) ?? [];
    let len = 0, start = 0;
    ranks.forEach((r, i) => {
      len = r === 1 ? len + 1 : 0;
      if (len === 1) start = i + 1;
      if (len > 0 && (!run || len > run.value))
        run = { value: len, detail: `${f.year}, matches ${start} to ${i + 1}`, href: f.full ? `/${f.year}/points` : undefined };
    });
    const pts = f.points.get(owner);
    if (f.full && pts != null && f.complete && (!season || pts > season.value))
      season = { value: pts, detail: `${f.year}, finished ${ordinal(f.rank.get(owner)!)}`, href: `/${f.year}` };
  }
  const topSeason = [...wonBySeason].sort((a, b) => b[1] - a[1] || b[0] - a[0])[0];
  return { match, week, run, season, weeksWon,
    weeksDetail: topSeason ? `Most in a season: ${topSeason[1]} in ${topSeason[0]}` : "None yet" };
}

const pts = (n: number) => n.toLocaleString("en-IN");

export function career(owner: string, facts: SeasonFacts[], honours: Honour[]): Career {
  const mine = facts.filter((f) => f.rank.has(owner));
  const seasons: CareerSeason[] = mine.map((f) => ({ year: f.year, team: f.team.get(owner) ?? "", rank: f.rank.get(owner)!,
    of: f.owners.length, points: f.points.get(owner) ?? 0, complete: f.complete, page: f.full })).reverse();
  const done = seasons.filter((s) => s.complete);
  const ranks = done.map((s) => s.rank);
  const pick = (r: number) => ({ rank: r, years: done.filter((s) => s.rank === r).map((s) => s.year).sort() });
  const medals = honours.filter((h) => h.owner === owner && h.place <= 3)
    .map((h) => ({ season: h.season, competition: h.competition, place: h.place }))
    .sort((a, b) => a.place - b.place || b.season - a.season);

  // Records, marked when they are the best in the league.
  const all = [...new Set(facts.flatMap((f) => f.owners))];
  const everyone = new Map(all.map((o) => [o, bests(facts, o)]));
  const me = everyone.get(owner)!;
  const top = (k: "match" | "week" | "run" | "season") => Math.max(0, ...[...everyone.values()].map((b) => b[k]?.value ?? 0));
  const topWeeks = Math.max(0, ...[...everyone.values()].map((b) => b.weeksWon));
  const records: CareerRecord[] = [];
  if (me.match) records.push({ label: "Biggest match", value: pts(me.match.value), detail: me.match.detail, href: me.match.href, leagueBest: me.match.value === top("match") });
  if (me.week) records.push({ label: "Best week", value: pts(me.week.value), detail: me.week.detail, href: me.week.href, leagueBest: me.week.value === top("week") });
  if (me.season) records.push({ label: "Best season", value: pts(me.season.value), detail: me.season.detail, href: me.season.href, leagueBest: me.season.value === top("season") });
  records.push({ label: "Weeks won", value: String(me.weeksWon), detail: me.weeksDetail, leagueBest: me.weeksWon > 0 && me.weeksWon === topWeeks });
  if (me.run) records.push({ label: "Longest at the top", value: `${me.run.value} match${me.run.value === 1 ? "" : "es"}`, detail: me.run.detail, href: me.run.href, leagueBest: me.run.value === top("run") });

  // Badges.
  const leagueYears = facts.map((f) => f.year);
  const B = (id: string, name: string, what: string, detail: string | null): Badge => ({ id, name, what, detail });
  const earned: Badge[] = [], toEarn: Badge[] = [];
  const add = (b: Badge) => (b.detail ? earned : toEarn).push(b);
  const titles = done.filter((s) => s.rank === 1).map((s) => s.year).sort();
  // Seasons running = next to each other in the league's history.
  const pairs = titles.flatMap((y) => {
    const prev = leagueYears[leagueYears.indexOf(y) - 1];
    return prev != null && titles.includes(prev) ? [`${prev} and ${y}`] : [];
  });
  add(B("b2b", "Back to back", "Win the title two seasons running", pairs.join("; ") || null));
  const comebacks = mine.filter((f) => f.complete && f.rank.get(owner)! <= 3).flatMap((f) => {
    const r = f.rankByMatch.get(owner) ?? [];
    const half = r[Math.floor(r.length / 2) - 1];
    return half && half > f.owners.length / 2 ? [`${f.year}: ${ordinal(half)} at halfway, finished ${ordinal(f.rank.get(owner)!)}`] : [];
  });
  add(B("comeback", "Comeback", "Finish on the podium after being in the bottom half at halfway", comebacks.join("; ") || null));
  const close = mine.filter((f) => f.complete && f.rank.get(owner)! > 1).flatMap((f) => {
    const r = f.rankByMatch.get(owner) ?? [];
    const from = Math.floor(r.length * 0.75);
    const i = r.findIndex((x, j) => j >= from && x === 1);
    return i >= 0 ? [`${f.year}: top after match ${i + 1} of ${r.length}, finished ${ordinal(f.rank.get(owner)!)}`] : [];
  });
  add(B("close", "So close", "Lead the table in the last quarter of a season and not win it", close.join("; ") || null));
  const front = mine.flatMap((f) => {
    const n = (f.rankByMatch.get(owner) ?? []).filter((x) => x === 1).length;
    return n >= 30 ? [`${f.year}: ${n} matches at the top`] : [];
  });
  add(B("front", "Front-runner", "Top of the table for 30 matches or more in a season", front.join("; ") || null));
  const bridesmaid = done.filter((s) => s.rank === 2).map((s) => s.year).sort();
  add(B("bridesmaid", "Bridesmaid", "Finish second twice", bridesmaid.length >= 2 ? bridesmaid.join(", ") : null));
  const steady = done.length >= 5 && done.every((s) => s.rank <= Math.ceil(s.of / 2));
  add(B("steady", "Mr Consistent", "Top half in every season, five seasons or more", steady ? `Top half in all ${done.length}` : null));
  const swings = [...done].sort((a, b) => a.year - b.year).flatMap((s, i, arr) =>
    i > 0 && Math.abs(s.rank - arr[i - 1].rank) >= 8 ? [`${arr[i - 1].year} ${ordinal(arr[i - 1].rank)} to ${s.year} ${ordinal(s.rank)}`] : []);
  add(B("swing", "Big swing", "Move eight places or more from one season to the next", swings.join("; ") || null));
  add(B("iron", "Iron man", "Play every season since the league began",
    leagueYears.every((y) => seasons.some((s) => s.year === y)) ? `All ${leagueYears.length} seasons, ${leagueYears[0]} to ${leagueYears.at(-1)}` : null));
  add(B("hitter", "Big hitter", "Hold the league record for points in one match",
    me.match && me.match.value === top("match") ? `${pts(me.match.value)} in ${me.match.detail}` : null));
  add(B("weekly", "Week winner", "Win more weeks than anyone",
    me.weeksWon > 0 && me.weeksWon === topWeeks ? `${me.weeksWon} weeks won` : null));
  const spoons = done.filter((s) => s.rank === s.of).map((s) => s.year).sort();
  add(B("spoon", "Wooden spoon", "Finish last", spoons.length ? spoons.join(", ") : null));

  return {
    seasons, leagueYears, medals, records, badges: earned, toEarn,
    strip: {
      played: seasons.length, of: leagueYears.length,
      titles: honours.filter((h) => h.owner === owner && h.place === 1 && h.competition === "IPL").length,
      wcTitles: honours.filter((h) => h.owner === owner && h.place === 1 && h.competition === "WC").length,
      podiums: honours.filter((h) => h.owner === owner && h.place <= 3 && h.competition === "IPL").length,
      avg: ranks.length ? Math.round((ranks.reduce((a, b) => a + b, 0) / ranks.length) * 10) / 10 : null,
      best: ranks.length ? pick(Math.min(...ranks)) : null, worst: ranks.length ? pick(Math.max(...ranks)) : null,
      points: seasons.reduce((a, s) => a + s.points, 0),
    },
  };
}
