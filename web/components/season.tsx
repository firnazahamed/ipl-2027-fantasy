import Link from "next/link";
import type { PointsView } from "@/lib/points";
import type { Leader, ResultCard, SeasonView } from "@/lib/views";
import { Avatar } from "./Avatar";
import { TeamTag } from "./market";
import { Expand } from "./Expand";
import { RaceChart, RankChart } from "./points";
import { ownerColour, pts } from "@/lib/format";
import { StandingsBoard } from "./Standings";
import { YourPanels, YourSeason } from "./YourSeason";
import type { OwnerExtra } from "@/lib/yours";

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

const DAY = new Intl.DateTimeFormat("en-IN", { weekday: "short", day: "numeric", month: "short", timeZone: "Asia/Kolkata" });

/** The last few matches: score, result, top scorer (with his league team) and the league team that scored most. */
export function Results({ cards, year, images }: { cards: ResultCard[]; year: number; images: Map<string, string> }) {
  if (!cards.length) return null;
  return (
    <section className="panel" aria-labelledby="results-title">
      <div className="section-head">
        <h2 id="results-title">Latest matches</h2>
        <Link href={`/${year}/matches`} className="more">All matches</Link>
      </div>
      <ul className="results">
        {cards.map(({ match: m, topPlayer: p, topOwner: o }) => (
          <li key={m.id}>
            <Link href={`/matches/${m.id}`} className="result">
              <span className="result-no">
                <span>Match {m.match_no}</span>
                {m.starts_at && <span>{DAY.format(new Date(m.starts_at))}</span>}
              </span>
              {m.team1 && m.team2 && (
                <span className="result-teams">
                  {([[m.team1, m.score1, 1], [m.team2, m.score2, 2]] as const).map(([team, score, no]) => (
                    <span key={no} className={`result-team${m.winner_team_no === no ? " won" : ""}`}>
                      <TeamTag team={team} /><span>{team}</span><span className="num">{score ?? ""}</span>
                    </span>
                  ))}
                </span>
              )}
              {m.result && <span className="result-text">{m.result}</span>}
              {(p || o) && (
                <span className="result-picks">
                  {p && (
                    <span className="result-line">
                      <span className="result-player">
                        <Avatar name={p.name} image={images.get(p.id)} size="sm" />
                        <span className="result-name">
                          <span>{p.name}</span>
                          <span className="small muted">Top scorer{p.owner ? <> for <span className="who" title={p.owner}><span className="swatch" style={{ background: ownerColour(p.owner) }} aria-hidden />{p.team}</span></> : ", unsold"}</span>
                        </span>
                      </span>
                      <span className="num strong">{pts(p.points)}</span>
                    </span>
                  )}
                  {o && (
                    <span className="result-line">
                      <span className="small muted">Best team <span className="who" title={o.owner}><span className="swatch" style={{ background: ownerColour(o.owner) }} aria-hidden />{o.team}</span></span>
                      <span className="num">{pts(o.points)}</span>
                    </span>
                  )}
                </span>
              )}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function Leaders({ leaders, images, ownedOnly = false, id = "leaders-title" }:
  { leaders: Leader[]; images: Map<string, string>; ownedOnly?: boolean; id?: string }) {
  return (
    <section className="panel" aria-labelledby={id}>
      <div className="section-head"><h2 id={id}>Top scorers</h2>{ownedOnly && <p className="muted">Owned players only</p>}</div>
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

export function SeasonPage({ view, race, results, leaders, images, years, extras }:
  { view: SeasonView; race: PointsView; results: ResultCard[]; leaders: Leader[]; images: Map<string, string>; years: number[];
    extras: Record<string, OwnerExtra> }) {
  return (
    <>
      <SeasonHero view={view} />
      <SeasonTabsRow years={years} active={view.year} />
      <YourSeason view={view} extras={extras} />
      <div className={`home${view.status === "complete" ? "" : " home-live"}`}>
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
          <YourPanels view={view} extras={extras} />
          {/* Signed-in owners get their own panels here, and top scorers move below. */}
          <div className="leaders-side"><Leaders leaders={leaders} images={images} ownedOnly={view.ownedOnly} /></div>
        </div>
      </div>
      <div className="home-below">
        <Results cards={results} year={view.year} images={images} />
        <div className="leaders-below"><Leaders leaders={leaders} images={images} ownedOnly={view.ownedOnly} id="leaders-below" /></div>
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
