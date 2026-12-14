import Link from "next/link";
import type { CSSProperties } from "react";
import type { Career, CareerSeason, Medal } from "@/lib/career";
import { ordinal, ownerColour, ownerStyle, pts } from "@/lib/format";
import { TeamLogo } from "./Crest";
import { Trophy } from "./Trophy";
import { BadgeEmblem } from "./BadgeEmblem";
import { Reveal } from "./Reveal";

const PLACE = ["", "gold", "silver", "bronze"] as const;
const PLACE_NAME = ["", "Winner", "Second", "Third"];

function MedalIcon({ place }: { place: number }) {
  return (
    <svg className={`medal-icon ${PLACE[place]}`} viewBox="0 0 24 28" width={26} height={30} aria-hidden>
      <path d="M7 1h4l3 8h-4zM17 1h-4l-3 8h4z" className="ribbon" />
      <circle cx="12" cy="17.5" r="8.5" className="disc" />
      <text x="12" y="21.4" textAnchor="middle" className="disc-no">{place}</text>
    </svg>
  );
}

function Cabinet({ medals }: { medals: Medal[] }) {
  if (!medals.length) return null;
  return (
    <ul className="cabinet" aria-label="Trophy cabinet">
      {medals.map((m) => (
        <li key={`${m.competition}${m.season}`} className={`cabinet-item ${PLACE[m.place]}`}>
          <MedalIcon place={m.place} />
          <span className="cabinet-text">
            <strong>{m.competition === "WC" ? `World Cup ${m.season}` : m.season}</strong>
            <span>{PLACE_NAME[m.place]}</span>
          </span>
        </li>
      ))}
    </ul>
  );
}

function Strip({ c }: { c: Career }) {
  const s = c.strip;
  const years = (y: number[]) => (y.length > 3 ? `${y.length} times` : y.join(", "));
  return (
    <dl className="career-strip">
      <div><dt>Seasons</dt><dd>{s.played}<span className="of"> of {s.of}</span></dd></div>
      <div className={s.titles ? "won" : undefined}><dt>Titles</dt><dd>{s.titles}{s.wcTitles > 0 && <span className="of"> + {s.wcTitles} WC</span>}</dd></div>
      <div><dt>Podiums</dt><dd>{s.podiums}</dd></div>
      <div><dt>Average finish</dt><dd>{s.avg ?? "–"}</dd></div>
      <div><dt>Best</dt><dd>{s.best ? ordinal(s.best.rank) : "–"}{s.best && <span className="sub">{years(s.best.years)}</span>}</dd></div>
      <div><dt>Worst</dt><dd>{s.worst ? ordinal(s.worst.rank) : "–"}{s.worst && <span className="sub">{years(s.worst.years)}</span>}</dd></div>
      <div><dt>Career points</dt><dd>{pts(s.points)}</dd></div>
    </dl>
  );
}

/** Finish in every season, 1st at the top: the rollercoaster. */
function FinishChart({ owner, c }: { owner: string; c: Career }) {
  // From the owner's first season on, so a newer owner's chart isn't mostly empty.
  const first = Math.min(...c.seasons.map((s) => s.year));
  const years = c.leagueYears.filter((y) => y >= first);
  const by = new Map(c.seasons.map((s) => [s.year, s]));
  const max = Math.max(2, ...c.seasons.map((s) => s.of));
  const W = 560, H = 230, L = 50, R = 8, T = 24, B = 48, P = 24;   // P: room for the end dots
  const x = (i: number) => L + P + (years.length > 1 ? (i * (W - L - R - 2 * P)) / (years.length - 1) : (W - L - R - 2 * P) / 2);
  const y = (r: number) => T + ((r - 1) * (H - T - B)) / (max - 1);
  // Line segments between seasons next to each other that the owner played.
  const segs: string[] = [];
  years.forEach((yr, i) => {
    const a = by.get(years[i - 1]), b = by.get(yr);
    if (i > 0 && a && b) segs.push(`M${x(i - 1)},${y(a.rank)}L${x(i)},${y(b.rank)}`);
  });
  const mid = Math.ceil(max / 2);
  const summary = c.seasons.slice().reverse().map((s) => `${s.year} ${ordinal(s.rank)}`).join(", ");
  return (
    <figure className="chart finish-chart" style={ownerStyle(owner)}>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${owner}'s finish each season: ${summary}`}>
        {[1, mid, max].map((r) => (
          <g key={r}>
            <line x1={L} x2={W - R} y1={y(r)} y2={y(r)} className="grid" />
            <text x={L - 12} y={y(r) + 4} textAnchor="end" className="axis-label">{ordinal(r)}</text>
          </g>
        ))}
        {segs.map((d, i) => <path key={d} d={d} pathLength={1} className="finish-line" style={{ "--i": i } as CSSProperties} />)}
        {years.map((yr, i) => {
          const s = by.get(yr);
          return (
            <g key={yr}>
              <text x={x(i)} y={H - 8} textAnchor="middle" className={s ? "axis-label" : "axis-label missed"}>{yr}</text>
              {s && (
                <g className={["finish-dot", s.rank === 1 && s.complete ? "won" : "", s.complete ? "" : "live"].join(" ").trim()}
                  style={{ "--i": i } as CSSProperties}>
                  <title>{`${yr}: ${ordinal(s.rank)} of ${s.of}${s.complete ? "" : " so far"}, ${pts(s.points)} points`}</title>
                  <circle cx={x(i)} cy={y(s.rank)} r={13} />
                  <text x={x(i)} y={y(s.rank) + 4.5} textAnchor="middle">{s.rank}</text>
                </g>
              )}
            </g>
          );
        })}
      </svg>
    </figure>
  );
}

function SeasonTable({ seasons }: { seasons: CareerSeason[] }) {
  return (
    <div className="scroll"><table className="table">
      <thead><tr><th scope="col">Season</th><th scope="col">Team</th><th scope="col">Finish</th><th scope="col" className="num">Points</th></tr></thead>
      <tbody>
        {seasons.map((s) => (
          <tr key={s.year}>
            <th scope="row"><Link href={s.page ? `/${s.year}` : `/honours#past-${s.year}`}>{s.year}</Link></th>
            <td>{s.team || "–"}</td>
            <td>{s.rank === 1 && s.complete ? <span className="champ">Champion <Trophy /></span> : `${ordinal(s.rank)} of ${s.of}${s.complete ? "" : " so far"}`}</td>
            <td className="num strong">{pts(s.points)}</td>
          </tr>
        ))}
      </tbody>
    </table></div>
  );
}

export function OwnerCareer({ owner, c, logo }: { owner: string; c: Career; logo?: string | null }) {
  const s = c.strip;
  const partial = c.seasons.filter((x) => !x.page).map((x) => x.year);
  const full = c.seasons.filter((x) => x.page).map((x) => x.year);
  const firstFull = full.length ? Math.min(...full) : null;
  return (
    <>
      <header className="page-head owner-head" style={ownerStyle(owner)}>
        <h1>{logo && <TeamLogo src={logo} size={64} className="owner-crest" />}{owner}</h1>
        {c.seasons[0]?.team && <p className="owner-team-line">{c.seasons[0].team}</p>}
        <p className="hero-sub">
          {s.titles + s.wcTitles ? `${s.titles + s.wcTitles} title${s.titles + s.wcTitles > 1 ? "s" : ""}. ` : "No titles yet. "}
          {s.podiums} IPL podium{s.podiums === 1 ? "" : "s"} in {s.played} season{s.played === 1 ? "" : "s"}.
        </p>
        <Cabinet medals={c.medals} />
      </header>
      <Strip c={c} />
      <div className="split owner-split">
        <div className="stack">
          <section className="panel" aria-labelledby="o-finish">
            <div className="section-head"><h2 id="o-finish">The rollercoaster</h2><p className="muted">Finish in every season, 1st at the top</p></div>
            <FinishChart owner={owner} c={c} />
            <SeasonTable seasons={c.seasons} />
            {partial.length > 0 && <p className="muted small">{partial.join(", ")}: final table only, no match-by-match records.</p>}
          </section>
        </div>
        <aside className="stack">
          <section className="panel" aria-labelledby="o-records">
            <div className="section-head"><h2 id="o-records">Personal records</h2></div>
            <ul className="records">
              {c.records.map((r) => (
                <li key={r.label}>
                  <span className="muted small">{r.label}{r.leagueBest && <span className="league-best">League record</span>}</span>
                  {r.href ? <Link href={r.href} className="record-line"><span className="num big">{r.value}</span></Link>
                    : <span className="record-line"><span className="num big">{r.value}</span></span>}
                  <span className="muted small">{r.detail}</span>
                </li>
              ))}
            </ul>
            <p className="muted small">{firstFull ? `From ${firstFull}, when match-by-match records begin. ` : ""}Points include captain and sub multipliers.</p>
          </section>
        </aside>
      </div>
      <section className="panel badges-panel" aria-labelledby="o-badges">
        <div className="section-head"><h2 id="o-badges">Badges</h2><p className="muted">{c.badges.length} of {c.badges.length + c.toEarn.length} earned</p></div>
        {c.badges.length > 0 ? (
          <Reveal as="ul" className="badges">
            {c.badges.map((b, i) => (
              <li key={b.id} className={`badge badge-${b.id}`} style={{ "--i": i } as CSSProperties}>
                <BadgeEmblem id={b.id} />
                <span className="badge-text">
                  <strong>{b.name}</strong>
                  <span className="badge-what">{b.what}</span>
                  <span className="badge-detail">{b.detail}</span>
                </span>
              </li>
            ))}
          </Reveal>
        ) : <p className="muted">No badges yet.</p>}
        {c.toEarn.length > 0 && (
          <>
            <h3 className="badges-sub">Still to earn</h3>
            <ul className="badges locked">
              {c.toEarn.map((b) => (
                <li key={b.id} className="badge">
                  <BadgeEmblem id={b.id} locked />
                  <span className="badge-text"><strong>{b.name}</strong><span className="badge-what">{b.what}</span></span>
                </li>
              ))}
            </ul>
          </>
        )}
      </section>
    </>
  );
}
