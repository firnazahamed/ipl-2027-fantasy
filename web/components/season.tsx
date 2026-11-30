import Link from "next/link";
import type { Leader, ResultCard, SeasonView, StandingRow } from "@/lib/views";
import { ordinal, ownerColour, ownerStyle, pts } from "@/lib/format";
import { Owner } from "./Shell";

export function SeasonHero({ view }: { view: SeasonView }) {
  const [first, second] = view.standings;
  const complete = view.status === "complete";
  const week = view.currentWeek;
  const headline = !first ? `${view.year} is being set up`
    : complete ? `${first.owner} won ${view.year}`
    : view.matchesDone === 0 ? `${view.year} starts soon`
    : `${first.owner} leads after week ${week}`;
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
  return (
    <section className="board" aria-labelledby="board-title">
      <div className="section-head">
        <h2 id="board-title">Table</h2>
        <p className="muted">Week ranks for the last five weeks. Gold is a week win.</p>
      </div>
      <ol className="standings">
        {view.standings.map((s) => (
          <li key={s.owner} className={s.rank === 1 ? "row leader" : "row"}
            style={ownerStyle(s.owner)}>
            <span className="rank" aria-label={`${ordinal(s.rank)} place`}>{s.rank}</span>
            <Owner owner={s.owner} team={s.team} />
            <Movement m={s.movement} />
            <RankSpark ranks={s.rankByMatch} of={view.owners} colour={ownerColour(s.owner)} owner={s.owner} />
            <Form form={s.form} of={view.owners} />
            <span className="points">
              <span className="points-n">{pts(s.points)}</span>
              <span className="gap">
                {s.gapAbove == null ? (view.status === "complete" ? "Champion" : "Leader") : `−${pts(s.gapAbove)}`}
                {s.adjustments !== 0 && <span title="Includes penalties"> *</span>}
              </span>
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

function Movement({ m }: { m: number }) {
  if (!m) return <span className="move" aria-label="No change this week">&nbsp;</span>;
  return (
    <span className={m > 0 ? "move up" : "move down"} aria-label={`${m > 0 ? "Up" : "Down"} ${Math.abs(m)} this week`}>
      {m > 0 ? "▲" : "▼"}{Math.abs(m)}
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
              <span className="result-no">Match {c.match.match_no}</span>
              {c.topPlayer && (
                <span className="result-line">
                  <span>{c.topPlayer.name}</span><span className="num">{pts(c.topPlayer.points)}</span>
                </span>
              )}
              {c.topOwner && (
                <span className="result-line muted">
                  <span>Best owner: {c.topOwner.owner}</span><span className="num">{pts(c.topOwner.points)}</span>
                </span>
              )}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function Leaders({ leaders }: { leaders: Leader[] }) {
  return (
    <section className="panel" aria-labelledby="leaders-title">
      <h2 id="leaders-title">Top scorers</h2>
      <ol className="leaders">
        {leaders.map((l, i) => (
          <li key={l.id}>
            <span className="leader-rank">{i + 1}</span>
            <Link href={`/players/${l.id}`} className="leader-name">{l.name}</Link>
            <span className="leader-owner muted">{l.owner ?? "Unsold"}</span>
            <span className="num">{pts(l.points)}</span>
          </li>
        ))}
      </ol>
    </section>
  );
}

export function SeasonPage({ view, results, leaders, years }:
  { view: SeasonView; results: ResultCard[]; leaders: Leader[]; years: number[] }) {
  return (
    <>
      <SeasonHero view={view} />
      <SeasonTabsRow years={years} active={view.year} />
      <div className="home">
        <StandingsBoard view={view} />
        <div className="stack">
          <Results cards={results} />
          <Leaders leaders={leaders} />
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
