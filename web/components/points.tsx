import Link from "next/link";
import type { CSSProperties } from "react";
import type { PointsView } from "@/lib/points";
import type { OwnerMisses } from "@/lib/yours";
import { ownerColour, ownerStyle, pts } from "@/lib/format";
import { BarRace } from "./BarRace";

/** One-hue sequential shading (outfield green), stronger = more points. */
function heat(v: number, max: number): CSSProperties | undefined {
  if (v <= 0 || max <= 0) return undefined;
  return { background: `rgba(27, 106, 67, ${(0.06 + 0.5 * (v / max)).toFixed(3)})` };
}

function niceStep(max: number, target = 5) {
  const raw = max / target, mag = 10 ** Math.floor(Math.log10(raw));
  return [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => raw <= s) ?? 10 * mag;
}

const focusHref = (year: number, owner: string, hash = "race", vs?: string | null) =>
  `/${year}/points?owner=${encodeURIComponent(owner)}${vs ? `&vs=${encodeURIComponent(vs)}` : ""}#${hash}`;

export function OwnerPicker({ view, hash }: { view: PointsView; hash: string }) {
  return (
    <nav className="season-tabs" aria-label="Owner to highlight">
      {view.owners.map((o) => (
        <Link key={o.owner} href={focusHref(view.year, o.owner, hash)} aria-current={o.owner === view.focus ? "page" : undefined}
          style={ownerStyle(o.owner)} className="owner-pill">
          <span className="swatch" style={{ background: ownerColour(o.owner) }} aria-hidden />{o.owner}
        </Link>
      ))}
    </nav>
  );
}

/** Cumulative points by match. Every owner drawn quietly; the chosen owner in colour. */
/** Cumulative points by match. `all`: every owner in their colour (home page); otherwise the
 *  focused owner (and rival) in colour over quiet grey lines. */
export function RaceChart({ view, all = false, big = false }: { view: PointsView; all?: boolean; big?: boolean }) {
  // The home page draws it in a narrow column, so it gets a smaller canvas and keeps its text readable.
  const [W, H, L, R, T, B] = big ? [980, 460, 56, 120, 12, 30] : all ? [400, 280, 50, 92, 10, 26] : [760, 340, 52, 92, 12, 30];
  const n = view.matches.length;
  if (n < 2) return <p className="muted">The chart appears after the second match.</p>;
  const max = Math.max(...view.owners.map((o) => o.cumulative.at(-1) ?? 0), 1);
  const step = niceStep(max);
  const top = Math.ceil(max / step) * step;
  const x = (i: number) => L + (i * (W - L - R)) / (n - 1);
  const y = (v: number) => T + (1 - v / top) * (H - T - B);
  const path = (s: number[]) => s.map((v, i) => `${i ? "L" : "M"}${x(i).toFixed(1)} ${y(v).toFixed(1)}`).join("");
  const ticks = Array.from({ length: Math.round(top / step) + 1 }, (_, i) => i * step);
  // Every 10th match (every 20th on the narrow home chart), never crowding the last one.
  const every = all && !big ? 20 : 10;
  const xTicks = view.matches.map((m, i) => ({ m, i }))
    .filter(({ i }) => i === 0 || i === n - 1 || ((i + 1) % every === 0 && n - 1 - i >= every / 2));

  // End labels: spread so they don't collide (min 13px apart), keeping order.
  const ends = view.owners.map((o) => ({ owner: o.owner, v: o.cumulative.at(-1) ?? 0, y: y(o.cumulative.at(-1) ?? 0) }))
    .sort((a, b) => a.y - b.y);
  for (let i = 1; i < ends.length; i++) ends[i].y = Math.max(ends[i].y, ends[i - 1].y + 13);
  const overflow = ends.at(-1)!.y - (H - B);
  if (overflow > 0) ends.forEach((e) => (e.y -= overflow));

  const focus = view.owners.find((o) => o.owner === view.focus)!;
  return (
    <figure className="chart">
      <svg viewBox={`0 0 ${W} ${H}`} role="img"
        aria-label={`Cumulative points by match. ${focus.owner} finished on ${pts(focus.cumulative.at(-1) ?? 0)}.`}>
        <g className="axis">
          {ticks.map((t) => (
            <g key={t}>
              <line x1={L} x2={W - R} y1={y(t)} y2={y(t)} className="grid" />
              <text x={L - 8} y={y(t) + 4} textAnchor="end">{pts(t)}</text>
            </g>
          ))}
          {xTicks.map(({ m, i }) => <text key={m.id} x={x(i)} y={H - 10} textAnchor="middle">M{m.no}</text>)}
        </g>
        {all && [...view.owners].reverse().map((o) => (
          <a key={o.owner} href={focusHref(view.year, o.owner)} aria-label={`${o.owner}'s points`}>
            <path d={path(o.cumulative)} fill="none" stroke={ownerColour(o.owner)} strokeWidth={o.owner === view.focus ? 3 : 1.75}
              strokeLinejoin="round" strokeLinecap="round" className="race-line draw" pathLength={1} data-owner={o.owner} />
            <path d={path(o.cumulative)} className="race-hit"><title>{`${o.owner}: ${pts(o.cumulative.at(-1) ?? 0)}`}</title></path>
          </a>
        ))}
        {!all && view.owners.filter((o) => o.owner !== view.focus && o.owner !== view.vs).map((o) => (
          <a key={o.owner} href={focusHref(view.year, o.owner)} aria-label={`Highlight ${o.owner}`}>
            <path d={path(o.cumulative)} className="race-quiet draw" pathLength={1} />
            <path d={path(o.cumulative)} className="race-hit"><title>{`${o.owner}: ${pts(o.cumulative.at(-1) ?? 0)}`}</title></path>
          </a>
        ))}
        {!all && view.vs && <path d={path(view.owners.find((o) => o.owner === view.vs)!.cumulative)} fill="none" stroke={ownerColour(view.vs)} strokeWidth={2.5} strokeLinejoin="round" className="draw" pathLength={1} />}
        {!all && <path d={path(focus.cumulative)} fill="none" stroke={ownerColour(focus.owner)} strokeWidth={2.5} strokeLinejoin="round" className="draw" pathLength={1} />}
        {ends.map((e) => (
          <g key={e.owner} className="draw-after">
            {all && <circle cx={W - R + 10} cy={e.y} r={3.5} fill={ownerColour(e.owner)} />}
            <text x={W - R + (all ? 18 : 8)} y={e.y + 4} data-owner={e.owner} className={e.owner === view.focus || e.owner === view.vs ? "end-label focus" : "end-label"}>
              {e.owner} {pts(e.v)}
            </text>
          </g>
        ))}
      </svg>
      <figcaption className="muted small">{all ? "Tap a line to see that owner's points." : "Tap a line or a name above to highlight an owner."}</figcaption>
    </figure>
  );
}

export function WeekTable({ view }: { view: PointsView }) {
  const max = Math.max(...view.owners.flatMap((o) => o.perWeek), 1);
  const best = view.weeks.map((_, i) => Math.max(...view.owners.map((o) => o.perWeek[i])));
  return (
    <div className="scroll">
      <table className="table heat">
        <thead><tr><th scope="col">Owner</th>{view.weeks.map((w) => <th key={w} scope="col" className="num"><Link href={`/${view.year}/week/${w}`}>W{w}</Link></th>)}<th scope="col" className="num">Total</th></tr></thead>
        <tbody>
          {view.owners.map((o) => (
            <tr key={o.owner} data-owner={o.owner}>
              <th scope="row" className="sticky"><span className="who"><span className="swatch" style={{ background: ownerColour(o.owner) }} aria-hidden />{o.owner}</span></th>
              {o.perWeek.map((v, i) => (
                <td key={i} className={v === best[i] && v > 0 ? "num strong" : "num"} style={heat(v, max)}
                  title={v === best[i] && v > 0 ? "Week winner" : undefined}>{pts(v)}</td>
              ))}
              <td className="num strong">{pts(o.total)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Points left on the bench and lost to captain picks, worst first. Finished weeks only. */
export function MissesTable({ year, rows }: { year: number; rows: OwnerMisses[] }) {
  const sorted = [...rows].sort((a, b) => b.bench + b.captain - (a.bench + a.captain) || a.owner.localeCompare(b.owner));
  return (
    <div className="scroll">
      <table className="table">
        <thead><tr><th scope="col">Owner</th><th scope="col" className="num">On the bench</th><th scope="col" className="num">Captain picks</th>
          <th scope="col" className="num">Total</th><th scope="col">Worst week</th></tr></thead>
        <tbody>
          {sorted.map((o) => {
            const worst = [...o.weeks].sort((a, b) => b.bench + b.captain - (a.bench + a.captain))[0];
            return (
              <tr key={o.owner} data-owner={o.owner}>
                <th scope="row"><span className="who"><span className="swatch" style={{ background: ownerColour(o.owner) }} aria-hidden />{o.owner}</span></th>
                <td className="num">{pts(o.bench)}</td>
                <td className="num">{pts(o.captain)}</td>
                <td className="num strong">{pts(o.bench + o.captain)}</td>
                <td className="small">{worst ? <><Link href={`/${year}/week/${worst.week}`}>Week {worst.week}</Link>: {pts(worst.bench + worst.captain)}
                  {worst.benchTop ? <span className="muted">, {worst.benchTop.name} {pts(worst.benchTop.points)} on the bench</span> : null}</> : "–"}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export function MatchTable({ view }: { view: PointsView }) {
  const max = Math.max(...view.owners.flatMap((o) => o.perMatch), 1);
  return (
    <div className="scroll">
      <table className="table heat dense">
        <thead><tr><th scope="col" className="sticky">Owner</th>{view.matches.map((m) => <th key={m.id} scope="col" className="num"><Link href={`/matches/${m.id}`}>{m.no}</Link></th>)}</tr></thead>
        <tbody>
          {view.owners.map((o) => (
            <tr key={o.owner} data-owner={o.owner}>
              <th scope="row" className="sticky">{o.owner}</th>
              {o.perMatch.map((v, i) => <td key={i} className="num" style={heat(v, max)}>{v || ""}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function FocusBreakdown({ view }: { view: PointsView }) {
  const fp = view.focusPlayers;
  const total = fp.reduce((s, p) => s + p.total, 0);
  return (
    <div className="scroll">
      <table className="table heat">
        <thead><tr><th scope="col">Player</th><th scope="col" className="num">Capt.</th>{view.weeks.map((w) => <th key={w} scope="col" className="num">W{w}</th>)}<th scope="col" className="num">Total</th><th scope="col" className="num">Share</th></tr></thead>
        <tbody>
          {fp.map((p) => {
            const max = Math.max(...fp.flatMap((q) => q.perWeek), 1);
            return (
              <tr key={p.id}>
                <th scope="row" className="sticky"><Link href={`/players/${p.id}`}>{p.name}</Link></th>
                <td className="num muted">{p.captained ? `${p.captained}w` : ""}</td>
                {p.perWeek.map((v, i) => <td key={i} className="num" style={heat(v, max)}>{v || ""}</td>)}
                <td className="num strong">{pts(p.total)}</td>
                <td className="num muted">{total ? `${Math.round((100 * p.total) / total)}%` : ""}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

const MIX = [
  { key: "bat", label: "Batting", colour: "#338ced" },
  { key: "bowl", label: "Bowling", colour: "#e76624" },
  { key: "field", label: "Fielding", colour: "#00a888" },
  { key: "bonus", label: "Bonus", colour: "#d28e05" },
] as const;

/** Top scorers' points split by how they were earned (raw points, no multipliers). */
export function PointsMix({ view, n = 15 }: { view: PointsView; n?: number }) {
  const top = view.players.slice(0, n);
  const max = Math.max(...top.map((p) => MIX.reduce((s, m) => s + Math.max(0, p[m.key]), 0)), 1);
  return (
    <figure className="chart mix">
      <ul className="legend" aria-label="Legend">
        {MIX.map((m) => <li key={m.key}><span className="swatch" style={{ background: m.colour }} aria-hidden />{m.label}</li>)}
      </ul>
      <ol className="mix-rows">
        {top.map((p) => (
          <li key={p.id}>
            <Link href={`/players/${p.id}`} className="mix-name">{p.name}</Link>
            <span className="mix-bar" role="img"
              aria-label={`${p.name}: ${MIX.map((m) => `${m.label.toLowerCase()} ${p[m.key]}`).join(", ")}`}>
              {MIX.map((m) => {
                const v = Math.max(0, p[m.key]);
                return v > 0 ? (
                  <span key={m.key} className="mix-seg" title={`${m.label}: ${pts(p[m.key])}`}
                    style={{ width: `${(100 * v) / max}%`, background: m.colour }} />
                ) : null;
              })}
            </span>
            <span className="num strong">{pts(p.total)}</span>
          </li>
        ))}
      </ol>
      <figcaption className="muted small">Raw SIC points, without captain or vice-captain multipliers.</figcaption>
    </figure>
  );
}

export function PlayerTable({ view, limit = 40 }: { view: PointsView; limit?: number }) {
  const rest = view.players.length - limit;
  return (
    <>
      <PlayerRows view={view} from={0} to={limit} />
      {rest > 0 && <details><summary>Show the other {rest} players</summary><PlayerRows view={view} from={limit} to={view.players.length} /></details>}
    </>
  );
}

function PlayerRows({ view, from, to }: { view: PointsView; from: number; to: number }) {
  const max = Math.max(1, ...view.players.flatMap((p) => p.perWeek));
  return (
    <div className="scroll">
      <table className="table heat players-wide">
        <thead><tr><th scope="col">#</th><th scope="col" className="sticky">Player</th><th scope="col">Owner</th><th scope="col" className="num">M</th>
          <th scope="col" className="num">Bat</th><th scope="col" className="num">Bowl</th><th scope="col" className="num">Field</th>
          <th scope="col" className="num">Bonus</th><th scope="col" className="num">Total</th>
          {view.weeks.map((w) => <th key={w} scope="col" className="num">W{w}</th>)}</tr></thead>
        <tbody>
          {view.players.slice(from, to).map((p, j) => { const i = from + j; return (
            <tr key={p.id}>
              <td className="muted">{i + 1}</td>
              <th scope="row" className="sticky"><Link href={`/players/${p.id}`}>{p.name}</Link></th>
              <td>{p.owner ? <span className="who"><span className="swatch" style={{ background: ownerColour(p.owner) }} aria-hidden />{p.owner}</span> : <span className="muted">Unsold</span>}</td>
              <td className="num">{p.matches}</td>
              {p.unsplit ? <><td className="num muted">–</td><td className="num muted">–</td><td className="num muted">–</td><td className="num muted">–</td></>
                : <><td className="num">{pts(p.bat)}</td><td className="num">{pts(p.bowl)}</td><td className="num">{pts(p.field)}</td><td className="num">{pts(p.bonus)}</td></>}
              <td className="num strong">{pts(p.total)}</td>
              {p.perWeek.map((v, w) => <td key={w} className="num" style={heat(v, max)}>{v || ""}</td>)}
            </tr>
          ); })}
        </tbody>
      </table>
    </div>
  );
}


/** Rank after every match: the old app's "standings progression" chart. */
export function RankChart({ view }: { view: PointsView }) {
  const W = 760, H = 300, L = 30, R = 92, T = 12, B = 30;
  const n = view.matches.length, k = view.owners.length;
  if (n < 2) return null;
  const x = (i: number) => L + (i * (W - L - R)) / (n - 1);
  const y = (r: number) => T + ((r - 1) * (H - T - B)) / Math.max(1, k - 1);
  const path = (s: number[]) => s.map((v, i) => `${i ? "L" : "M"}${x(i).toFixed(1)} ${y(v).toFixed(1)}`).join("");
  const xTicks = view.matches.map((m, i) => ({ m, i })).filter(({ i }) => i === 0 || (i + 1) % 10 === 0 || i === n - 1);
  const hot = new Set([view.focus, view.vs].filter(Boolean) as string[]);
  const final = [...view.ranks.entries()].sort((a, b) => a[1][n - 1] - b[1][n - 1]);
  return (
    <figure className="chart">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Rank after each match. ${view.focus} finished ${view.ranks.get(view.focus)![n - 1]}.`}>
        <g className="axis">
          {Array.from({ length: k }, (_, r) => <text key={r} x={L - 8} y={y(r + 1) + 4} textAnchor="end">{r + 1}</text>)}
          {xTicks.map(({ m, i }) => <text key={m.id} x={x(i)} y={H - 10} textAnchor="middle">M{m.no}</text>)}
        </g>
        {final.filter(([o]) => !hot.has(o)).map(([o, r]) => (
          <a key={o} href={focusHref(view.year, o, "ranks", view.vs)} aria-label={`Highlight ${o}`}>
            <path d={path(r)} className="race-quiet" /><path d={path(r)} className="race-hit"><title>{o}</title></path>
          </a>
        ))}
        {final.filter(([o]) => hot.has(o)).map(([o, r]) => (
          <path key={o} d={path(r)} fill="none" stroke={ownerColour(o)} strokeWidth={2.5} strokeLinejoin="round" />
        ))}
        {final.map(([o, r]) => (
          <text key={o} x={W - R + 8} y={y(r[n - 1]) + 4} className={hot.has(o) ? "end-label focus" : "end-label"}>{r[n - 1]}. {o}</text>
        ))}
      </svg>
    </figure>
  );
}

/** Two owners side by side: where the gap opened and closed. */
export function HeadToHead({ view }: { view: PointsView }) {
  const a = view.owners.find((o) => o.owner === view.focus)!;
  const b = view.vs ? view.owners.find((o) => o.owner === view.vs) : undefined;
  if (!b) {
    return (
      <>
        <p className="muted">Pick a second owner to compare with {a.owner}.</p>
        <VsPicker view={view} />
      </>
    );
  }
  const gap = a.cumulative.map((v, i) => v - b.cumulative[i]);
  const weeksA = view.weeks.filter((_, i) => a.perWeek[i] > b.perWeek[i]).length;
  const weeksB = view.weeks.filter((_, i) => b.perWeek[i] > a.perWeek[i]).length;
  const matchesA = a.perMatch.filter((v, i) => v > b.perMatch[i]).length, matchesB = b.perMatch.filter((v, i) => v > a.perMatch[i]).length;
  const swing = a.perMatch.map((v, i) => ({ i, d: v - b.perMatch[i] })).sort((x, y) => Math.abs(y.d) - Math.abs(x.d))[0];
  const W = 760, H = 160, L = 52, R = 12, T = 10, B = 24, n = gap.length;
  const lim = Math.max(1, ...gap.map(Math.abs));
  const x = (i: number) => L + (i * (W - L - R)) / Math.max(1, n - 1);
  const y = (v: number) => T + ((lim - v) / (2 * lim)) * (H - T - B);
  return (
    <>
      <VsPicker view={view} />
      <dl className="figures h2h">
        <div><dt>Gap now</dt><dd>{gap[n - 1] >= 0 ? `${a.owner} +${pts(gap[n - 1])}` : `${b.owner} +${pts(-gap[n - 1])}`}</dd></div>
        <div><dt>Weeks won</dt><dd>{a.owner} {weeksA}, {b.owner} {weeksB}</dd></div>
        <div><dt>Matches won</dt><dd>{a.owner} {matchesA}, {b.owner} {matchesB}</dd></div>
        {swing && <div><dt>Biggest swing</dt><dd>M{view.matches[swing.i].no}: {swing.d >= 0 ? a.owner : b.owner} +{pts(Math.abs(swing.d))}</dd></div>}
      </dl>
      <figure className="chart">
        <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Points gap between ${a.owner} and ${b.owner} after each match`}>
          <line x1={L} x2={W - R} y1={y(0)} y2={y(0)} className="axis-zero" />
          <text x={L - 8} y={y(lim) + 8} textAnchor="end" className="axis-note" fill={ownerColour(a.owner)}>{a.owner}</text>
          <text x={L - 8} y={y(-lim)} textAnchor="end" className="axis-note" fill={ownerColour(b.owner)}>{b.owner}</text>
          <path d={gap.map((v, i) => `${i ? "L" : "M"}${x(i).toFixed(1)} ${y(v).toFixed(1)}`).join("")} fill="none" stroke="var(--ink)" strokeWidth={2} />
        </svg>
        <figcaption className="muted small">Above the line, {a.owner} is ahead; below it, {b.owner} is.</figcaption>
      </figure>
    </>
  );
}

function VsPicker({ view }: { view: PointsView }) {
  return (
    <nav className="season-tabs" aria-label="Compare with">
      <span className="muted small">Compare {view.focus} with</span>
      {view.owners.filter((o) => o.owner !== view.focus).map((o) => (
        <Link key={o.owner} href={focusHref(view.year, view.focus, "h2h", o.owner)} aria-current={o.owner === view.vs ? "page" : undefined}
          style={ownerStyle(o.owner)} className="owner-pill">
          <span className="swatch" style={{ background: ownerColour(o.owner) }} aria-hidden />{o.owner}
        </Link>
      ))}
    </nav>
  );
}

export function FocusByMatch({ view }: { view: PointsView }) {
  const fp = view.focusPlayers;
  const max = Math.max(1, ...fp.flatMap((p) => p.perMatch));
  return (
    <details>
      <summary>Match by match</summary>
      <div className="scroll">
        <table className="table heat dense">
          <thead><tr><th scope="col" className="sticky">Player</th>{view.matches.map((m) => <th key={m.id} scope="col" className="num"><Link href={`/matches/${m.id}`}>{m.no}</Link></th>)}</tr></thead>
          <tbody>
            {fp.map((p) => (
              <tr key={p.id}>
                <th scope="row" className="sticky"><Link href={`/players/${p.id}`}>{p.name}</Link></th>
                {p.perMatch.map((v, i) => <td key={i} className="num" style={heat(v, max)}>{v || ""}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  );
}

export function PointsBody({ view, misses }: { view: PointsView; misses: OwnerMisses[] | null }) {
  return (
    <>
      <header className="page-head">
        <p className="crumb"><Link href={`/${view.year}`}>{view.year}</Link></p>
        <h1>Points</h1>
        <p className="hero-sub">How every owner's total was built, week by week and match by match.</p>
      </header>
      <div className="stack">
        <section className="panel" id="race" aria-labelledby="race-title">
          <div className="section-head"><h2 id="race-title">The race</h2><p className="muted">Cumulative points after each match</p></div>
          <OwnerPicker view={view} hash="race" />
          <RaceChart view={view} />
        </section>
        <section className="panel" id="replay" aria-labelledby="replay-title">
          <div className="section-head"><h2 id="replay-title">Replay the season</h2><p className="muted">Press play, or drag to any match</p></div>
          <BarRace labels={view.matches.map((m) => `match ${m.no}`)}
            series={view.owners.map((o) => ({ owner: o.owner, colour: ownerColour(o.owner), cumulative: o.cumulative }))} />
        </section>
        <section className="panel" id="ranks" aria-labelledby="ranks-title">
          <div className="section-head"><h2 id="ranks-title">Place in the table</h2><p className="muted">Rank after each match</p></div>
          <RankChart view={view} />
        </section>
        <section className="panel" id="h2h" aria-labelledby="h2h-title">
          <div className="section-head"><h2 id="h2h-title">Head to head</h2><p className="muted">{view.vs ? `${view.focus} against ${view.vs}` : "Two owners, match by match"}</p></div>
          <HeadToHead view={view} />
        </section>
        <section className="panel" aria-labelledby="weeks-title">
          <div className="section-head"><h2 id="weeks-title">Points by week</h2><p className="muted">Bold is the week's winner</p></div>
          <WeekTable view={view} />
        </section>
        {misses && misses.some((m) => m.weeks.length) && (
          <section className="panel" id="misses" aria-labelledby="misses-title">
            <div className="section-head"><h2 id="misses-title">Points that got away</h2>
              <p className="muted">Raw points scored on the bench, and the extra a better captain{view.year >= 2026 ? " and vice-captain" : ""} pick would have given. Finished weeks only.</p></div>
            <MissesTable year={view.year} rows={misses} />
          </section>
        )}
        <section className="panel" id="breakdown" aria-labelledby="bd-title">
          <div className="section-head"><h2 id="bd-title">Where {view.focus}'s points came from</h2><p className="muted">After captain, vice-captain and sub multipliers</p></div>
          <OwnerPicker view={view} hash="breakdown" />
          <FocusBreakdown view={view} />
          <FocusByMatch view={view} />
        </section>
        <section className="panel" aria-labelledby="players-title">
          <div className="section-head"><h2 id="players-title">Every player</h2><p className="muted">Raw points, no multipliers. Owner is who had him at the end.</p></div>
          <PointsMix view={view} />
          <PlayerTable view={view} />
        </section>
        <section className="panel" aria-labelledby="matches-title">
          <div className="section-head"><h2 id="matches-title">Points by match</h2><p className="muted">Scroll sideways. Tap a match number for its scorecard.</p></div>
          <MatchTable view={view} />
        </section>
      </div>
    </>
  );
}
