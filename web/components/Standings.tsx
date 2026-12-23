"use client";

// The home table. On a live season it remembers (on this device only) what the table looked like at your
// last visit; when new matches have been played since, rows slide from their old places, points count up
// from what you last saw, and each row shows the places it moved. Nothing moves on a visit with no change.
import { ShareTable } from "./ShareTable";
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import type { SeasonView, StandingRow } from "@/lib/views";
import { ordinal, ownerColour, ownerStyle, pts } from "@/lib/format";
import { Owner } from "./Shell";
import { Trophy } from "./Trophy";

type Seen = { match: number; points: Record<string, number> };
type Since = { matches: number; moves: Record<string, number>; from: Record<string, number>; shift: Record<string, number> };

// useLayoutEffect warns during server rendering; this runs it only in the browser.
const useBrowserLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

function useSinceLastVisit(view: SeasonView) {
  const [since, setSince] = useState<Since | null>(null);
  const [shown, setShown] = useState<Record<string, number> | null>(null);
  const rowRefs = useRef<(HTMLLIElement | null)[]>([]);

  useBrowserLayoutEffect(() => {
    if (view.status !== "live" || !view.lastMatchNo) return;
    const key = `sic-seen-${view.year}`;
    const now: Seen = { match: view.lastMatchNo, points: Object.fromEntries(view.standings.map((s) => [s.owner, s.points])) };
    let before: Seen | null = null;
    try { before = JSON.parse(localStorage.getItem(key) ?? "null"); localStorage.setItem(key, JSON.stringify(now)); } catch { return; }
    if (!before || before.match >= now.match) return;
    const owners = view.standings.map((s) => s.owner);
    if (!owners.every((o) => typeof before!.points[o] === "number")) return;
    const oldOrder = [...owners].sort((a, b) => before!.points[b] - before!.points[a] || a.localeCompare(b));
    const oldRank = (o: string) => 1 + owners.filter((x) => before!.points[x] > before!.points[o]).length;
    const s: Since = { matches: now.match - before.match, moves: {}, from: before.points, shift: {} };
    view.standings.forEach((row, i) => {
      s.moves[row.owner] = oldRank(row.owner) - row.rank;
      s.shift[row.owner] = oldOrder.indexOf(row.owner) - i;      // rows to slide from
    });
    setSince(s);
    if (!matchMedia("(prefers-reduced-motion: reduce)").matches) setShown({ ...before.points });
  }, [view]);

  useEffect(() => {
    if (!since || !shown) return;
    // Slide each moved row from its old place, after the table's own entrance.
    view.standings.forEach((row, i) => {
      const el = rowRefs.current[i], shift = since.shift[row.owner];
      if (el && shift) el.animate([{ transform: `translateY(${shift * el.offsetHeight}px)` }, { transform: "none" }],
        { duration: 700, delay: 650 + i * 30, easing: "cubic-bezier(.2,.8,.2,1)", fill: "backwards" });
    });
    // Count the points up from what you last saw.
    const start = performance.now() + 650, dur = 1100;
    let raf = 0;
    const tick = (t: number) => {
      const k = Math.min(1, Math.max(0, (t - start) / dur)), e = 1 - Math.pow(1 - k, 3);
      setShown(Object.fromEntries(view.standings.map((r) => [r.owner, Math.round(since.from[r.owner] + (r.points - since.from[r.owner]) * e)])));
      if (k < 1) raf = requestAnimationFrame(tick); else setShown(null);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [since]);

  return { since, shown, rowRefs };
}

function RankSpark({ ranks, of, colour, owner }: { ranks: number[]; of: number; colour: string; owner: string }) {
  if (ranks.length < 2) return <span className="spark-empty" />;
  const W = 120, H = 32, pad = 3;
  const x = (i: number) => pad + (i * (W - 2 * pad)) / (ranks.length - 1);
  const y = (r: number) => pad + ((r - 1) * (H - 2 * pad)) / Math.max(1, of - 1);
  const d = ranks.map((r, i) => `${i ? "L" : "M"}${x(i).toFixed(1)} ${y(r).toFixed(1)}`).join("");
  const last = ranks.at(-1)!;
  const best = Math.min(...ranks), worst = Math.max(...ranks);
  return (
    <svg className="spark" viewBox={`0 0 ${W} ${H}`} width={W} height={H} role="img"
      aria-label={`${owner}'s rank by match: started ${ordinal(ranks[0])}, best ${ordinal(best)}, worst ${ordinal(worst)}, now ${ordinal(last)}`}>
      <title>{`Rank by match: best ${ordinal(best)}, worst ${ordinal(worst)}`}</title>
      <line x1={pad} x2={W - pad} y1={y(1)} y2={y(1)} className="spark-top" />
      <path d={d} fill="none" stroke={colour} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
      <circle cx={x(ranks.length - 1)} cy={y(last)} r={3} fill={colour} className="spark-dot" />
    </svg>
  );
}

function Form({ form, of }: { form: StandingRow["form"]; of: number }) {
  return (
    <span className="form" aria-label={`Last ${form.length} weeks: ${form.map((f) => ordinal(f.rank)).join(", ")}`}>
      {form.map((f) => (
        <span key={f.week} className={f.rank === 1 ? "form-w win" : f.rank <= Math.ceil(of / 2) ? "form-w top" : "form-w"}
          title={`Week ${f.week}: ${ordinal(f.rank)} with ${pts(f.points)}`}>
          {f.rank}
        </span>
      ))}
    </span>
  );
}

export function StandingsBoard({ view }: { view: SeasonView }) {
  const played = view.matchesDone > 0;
  const { since, shown, rowRefs } = useSinceLastVisit(view);
  return (
    <section className="board" aria-labelledby="board-title">
      <div className="section-head">
        <h2 id="board-title">Table{played && <span className="board-when">after match {view.lastMatchNo ?? view.matchesDone}</span>}</h2>
        {played && <ShareTable year={view.year} matchNo={view.lastMatchNo} />}
      </div>
      <div className="row row-head" aria-hidden>
        <span /><span />
        <span className="num">Last match</span>
        <span>Place by match</span>
        <span>Last 5 weeks</span>
        <span className="num">Points</span>
      </div>
      {since && (
        <p className="since-note" role="status">
          <span className="since-dot" aria-hidden />
          Since your last visit: {since.matches} new match{since.matches === 1 ? "" : "es"}
        </p>
      )}
      <ol className="standings">
        {view.standings.map((s, i) => (
          <li key={s.owner} data-owner={s.owner} ref={(el) => { rowRefs.current[i] = el; }} className={`row${s.rank === 1 ? " leader" : ""}${s.rank <= 3 && played ? ` p${s.rank}` : ""}`}
            style={{ ...ownerStyle(s.owner), "--i": i, "--share": s.ofLeader } as CSSProperties}>
            <span className="rank" aria-label={`${ordinal(s.rank)} place`}>{s.rank}
              {since?.moves[s.owner] ? <span className={since.moves[s.owner] > 0 ? "since-move up" : "since-move down"}
                title="Places moved since your last visit" style={{ "--i": i } as CSSProperties}>
                {since.moves[s.owner] > 0 ? "▲" : "▼"}{Math.abs(since.moves[s.owner])}</span> : null}
            </span>
            <span className="who-cell">
              <Owner owner={s.owner} team={s.team} logo={s.logo} />
              {played && <span className="share" aria-hidden><span /></span>}
            </span>
            <LastMatch points={s.lastMatch} move={s.matchMove} />
            <RankSpark ranks={s.rankByMatch} of={view.owners} colour={ownerColour(s.owner)} owner={s.owner} />
            <Form form={s.form} of={view.owners} />
            <span className="points">
              <span className="points-n">{pts(shown?.[s.owner] ?? s.points)}</span>
              {(s.gapAbove == null || s.adjustments !== 0) && (
                <span className="gap">
                  {s.gapAbove == null && (view.status === "complete"
                    ? <span className="champion-badge"><Trophy size={12} />Champion</span> : "Leader")}
                  {s.adjustments !== 0 && <span title="Includes penalties"> *</span>}
                </span>
              )}
            </span>
          </li>
        ))}
      </ol>
      {view.standings.some((s) => s.adjustments !== 0) && (
        <p className="muted small">* Includes penalties: {view.standings.filter((s) => s.adjustments)
          .map((s) => `${s.owner} ${s.adjustments}`).join(", ")}.</p>
      )}
    </section>
  );
}

/** Points from the latest match, and places moved because of it. */
function LastMatch({ points, move }: { points: number | null; move: number }) {
  if (points == null) return <span className="last" />;
  return (
    <span className="last">
      <span className={points > 0 ? "last-pts gain" : "last-pts"} aria-label={`${pts(points)} points in the last match`}>
        {points > 0 ? "+" : ""}{pts(points)}
      </span>
      {move === 0
        ? <span className="move" aria-label="No change in place">–</span>
        : <span className={move > 0 ? "move up" : "move down"} aria-label={`${move > 0 ? "Up" : "Down"} ${Math.abs(move)} ${Math.abs(move) === 1 ? "place" : "places"}`}>
            {move > 0 ? "▲" : "▼"}{Math.abs(move)}
          </span>}
    </span>
  );
}

