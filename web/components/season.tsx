import Link from "next/link";
import type { CSSProperties } from "react";
import type { PointsView } from "@/lib/points";
import type { Leader, ResultCard, SeasonView, StandingRow } from "@/lib/views";
import { Avatar } from "./Avatar";
import { TeamTag } from "./market";
import { Expand } from "./Expand";
import { Trophy } from "./Trophy";
import { RaceChart, RankChart } from "./points";
import { ordinal, ownerColour, ownerStyle, pts } from "@/lib/format";
import { Owner } from "./Shell";

export function SeasonHero({ view }: { view: SeasonView }) {
  const [first, second] = view.standings;
  const complete = view.status === "complete";
  const headline = !first ? `${view.year} is being set up`
    : complete ? `${first.owner} won ${view.year}`
    : view.matchesDone === 0 ? `${view.year} starts soon`
    : `${first.owner} leads after match ${view.lastMatchNo ?? view.matchesDone}`;
  const margin = first && second ? first.points - second.points : 0;
  return (
    <section className="hero" aria-labelledby="hero-title">
      <h1 id="hero-title">{headline}</h1>
      {first && second && view.matchesDone > 0 && (
        <p className="hero-sub">
          {pts(first.points)} points, {margin === 0 ? "level with" : `${pts(margin)} ahead of`} {second.owner}.
          {!complete && ` ${view.matchesDone} of ${view.matchesTotal} matches played.`}
        </p>
      )}
      <Progress view={view} />
    </section>
  );
}

function Progress({ view }: { view: SeasonView }) {
  return (
    <div className="progress" role="img"
      aria-label={`${view.matchesDone} of ${view.matchesTotal} matches played across ${view.weeks.length} weeks`}>
      {view.weeks.map((w) => (
        <Link key={w.week} href={`/${view.year}/week/${w.week}`} className="progress-week"
          title={`Week ${w.week}: ${w.done} of ${w.total} matches played`}>
          <span className="progress-track">
            <span className="progress-fill" style={{ width: `${w.total ? (100 * w.done) / w.total : 0}%` }} />
          </span>
          <span className="progress-label">W{w.week}</span>
        </Link>
      ))}
    </div>
  );
}

/** Rank after each match, 1st at the top. One series per row, so no legend. */
export function RankSpark({ ranks, of, colour, owner }: { ranks: number[]; of: number; colour: string; owner: string }) {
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

export function Form({ form, of }: { form: StandingRow["form"]; of: number }) {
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
  return (
    <section className="board" aria-labelledby="board-title">
      <div className="section-head">
        <h2 id="board-title">Table</h2>
        {played && <p className="muted">After match {view.lastMatchNo ?? view.matchesDone}. The bar shows each total against the leader&apos;s.</p>}
      </div>
      <div className="row row-head" aria-hidden>
        <span /><span />
        <span className="num">Last match</span>
        <span>Place by match</span>
        <span>Last 5 weeks</span>
        <span className="num">Points</span>
      </div>
      <ol className="standings">
        {view.standings.map((s, i) => (
          <li key={s.owner} className={`row${s.rank === 1 ? " leader" : ""}${s.rank <= 3 && played ? ` p${s.rank}` : ""}`}
            style={{ ...ownerStyle(s.owner), "--i": i, "--share": s.ofLeader } as CSSProperties}>
            <span className="rank" aria-label={`${ordinal(s.rank)} place`}>{s.rank}</span>
            <span className="who-cell">
              <Owner owner={s.owner} team={s.team} />
              {played && <span className="share" aria-hidden><span /></span>}
            </span>
            <LastMatch points={s.lastMatch} move={s.matchMove} />
            <RankSpark ranks={s.rankByMatch} of={view.owners} colour={ownerColour(s.owner)} owner={s.owner} />
            <Form form={s.form} of={view.owners} />
            <span className="points">
              <span className="points-n">{pts(s.points)}</span>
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

export function Results({ cards }: { cards: ResultCard[] }) {
  return (
    <section className="panel" aria-labelledby="results-title">
      <h2 id="results-title">Latest matches</h2>
      <ul className="results">
        {cards.map((c) => (
          <li key={c.match.id}>
            <Link href={`/matches/${c.match.id}`} className="result">
              <span className="result-no">
                Match {c.match.match_no}
                {c.match.team1 && c.match.team2 && <span className="fixture"><TeamTag team={c.match.team1} /> <TeamTag team={c.match.team2} /></span>}
              </span>
              {c.topPlayer && (
                <span className="result-line">
                  <span>{c.topPlayer.name}</span><span className="num">{pts(c.topPlayer.points)}</span>
                </span>
              )}
              {c.topOwner && (
                <span className="result-line muted">
                  <span className="who"><span className="swatch" style={{ background: ownerColour(c.topOwner.owner) }} aria-hidden />Best owner: {c.topOwner.owner}</span>
                  <span className="num">{pts(c.topOwner.points)}</span>
                </span>
              )}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function Leaders({ leaders, images, ownedOnly = false }: { leaders: Leader[]; images: Map<string, string>; ownedOnly?: boolean }) {
  return (
    <section className="panel" aria-labelledby="leaders-title">
      <div className="section-head"><h2 id="leaders-title">Top scorers</h2>{ownedOnly && <p className="muted">Owned players only</p>}</div>
      <ol className="leaders">
        {leaders.map((l, i) => (
          <li key={l.id}>
            <span className="leader-rank">{i + 1}</span>
            <Link href={`/players/${l.id}`} className="leader-name"><Avatar name={l.name} image={images.get(l.id)} size="sm" />{l.name}</Link>
            <span className="leader-owner">
              {l.owner ? <span className="who"><span className="swatch" style={{ background: ownerColour(l.owner) }} aria-hidden />{l.owner}</span>
                : <span className="muted">Unsold</span>}
            </span>
            <span className="num">{pts(l.points)}</span>
          </li>
        ))}
      </ol>
    </section>
  );
}

export function SeasonPage({ view, race, results, leaders, images, years }:
  { view: SeasonView; race: PointsView; results: ResultCard[]; leaders: Leader[]; images: Map<string, string>; years: number[] }) {
  return (
    <>
      <SeasonHero view={view} />
      <SeasonTabsRow years={years} active={view.year} />
      <div className="home">
        <StandingsBoard view={view} />
        <div className="stack">
          {race.matches.length > 1 && (
            <section className="panel" aria-labelledby="race-title">
              <div className="section-head">
                <h2 id="race-title">The race</h2>
                <Expand title={`The race, ${view.year}`}>
                  <RaceChart view={race} all big />
                  <h3 className="sheet-sub">Place in the table after each match</h3>
                  <RankChart view={race} />
                  <p className="sheet-foot"><Link href={`/${view.year}/points`} className="more">Everything on the points page</Link></p>
                </Expand>
              </div>
              <RaceChart view={race} all />
            </section>
          )}
          <Results cards={results} />
          <Leaders leaders={leaders} images={images} ownedOnly={view.ownedOnly} />
        </div>
      </div>
    </>
  );
}

function SeasonTabsRow({ years, active }: { years: number[]; active: number }) {
  return (
    <nav className="season-tabs" aria-label="Season">
      {years.map((y) => (
        <Link key={y} href={`/${y}`} aria-current={y === active ? "page" : undefined}>{y}</Link>
      ))}
    </nav>
  );
}
