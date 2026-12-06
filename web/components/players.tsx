import Link from "next/link";
import { TeamTag } from "@/components/market";
import { Avatar } from "@/components/Avatar";
import { SLOT_LABEL, ordinal, ownerColour, ownerStyle, pts } from "@/lib/format";
import { ROLE_NAME } from "@/lib/market";
import type { Profile, ProfileMatch, ProfileSeason } from "@/lib/profile";

const MIX = [
  { key: "batting", label: "Batting", colour: "#338ced" },
  { key: "bowling", label: "Bowling", colour: "#e76624" },
  { key: "fielding", label: "Fielding", colour: "#00a888" },
  { key: "bonus", label: "Bonus", colour: "#d28e05" },
] as const;

function OwnerTag({ owner }: { owner: string }) {
  return (
    <Link href={`/owners/${owner}`} className="who" style={ownerStyle(owner)}>
      <span className="swatch" style={{ background: "var(--owner)" }} aria-hidden />{owner}
    </Link>
  );
}

function SeasonChart({ seasons }: { seasons: ProfileSeason[] }) {
  const list = [...seasons].sort((a, c) => a.year - c.year).filter((s) => s.points != null);
  if (list.length < 2) return null;
  const max = Math.max(1, ...list.map((s) => s.points ?? 0));
  const W = 640, H = 220, top = 24, bottom = 44, slot = W / list.length, bw = Math.min(46, slot * 0.6);
  const y = (v: number) => top + (H - top - bottom) * (1 - Math.max(0, v) / max);
  return (
    <figure className="chart season-chart">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`SIC points by season: ${list.map((s) => `${s.year} ${s.points}`).join(", ")}`}>
        <line x1={0} x2={W} y1={H - bottom} y2={H - bottom} className="axis" />
        {list.map((s, i) => {
          const x = i * slot + (slot - bw) / 2, owner = s.owners[0];
          return (
            <g key={s.year}>
              <title>{`${s.year}: ${pts(s.points ?? 0)} points${s.owners.length ? `, ${s.owners.join(" & ")}` : ", unowned"}`}</title>
              <rect x={x} y={y(s.points ?? 0)} width={bw} height={Math.max(2, H - bottom - y(s.points ?? 0))} rx={4}
                fill={owner ? ownerColour(owner) : "#b4c0b5"} />
              <text x={x + bw / 2} y={y(s.points ?? 0) - 6} textAnchor="middle" className="bar-value">{pts(s.points ?? 0)}</text>
              <text x={x + bw / 2} y={H - bottom + 17} textAnchor="middle" className="bar-label">{s.year}</text>
              <text x={x + bw / 2} y={H - bottom + 33} textAnchor="middle" className="bar-sub">{s.owners.length ? s.owners.join(", ") : "–"}</text>
            </g>
          );
        })}
      </svg>
      <figcaption className="muted small">Bars take the colour of the owner who had him (the first one, if he moved). Grey is unowned.</figcaption>
    </figure>
  );
}

function Mix({ s }: { s: ProfileSeason }) {
  const parts = MIX.map((m) => ({ ...m, v: Math.max(0, s.split[m.key]) }));
  const total = parts.reduce((t, p) => t + p.v, 0);
  if (!total) return null;
  return (
    <div className="mix-one">
      <div className="mix-bar" aria-hidden>
        {parts.filter((p) => p.v).map((p) => <span key={p.key} className="mix-seg" style={{ width: `${(100 * p.v) / total}%`, background: p.colour }} />)}
      </div>
      <ul className="legend">
        {parts.map((p) => (
          <li key={p.key}><span className="swatch" style={{ background: p.colour }} aria-hidden />{p.label} <strong>{pts(s.split[p.key])}</strong></li>
        ))}
      </ul>
    </div>
  );
}

function SeasonStats({ s }: { s: ProfileSeason }) {
  const b = s.bat, w = s.bowl;
  const overs = `${Math.floor(w.balls / 6)}${w.balls % 6 ? `.${w.balls % 6}` : ""}`;
  return (
    <dl className="figures">
      {b.inns > 0 && <>
        <div><dt>Runs</dt><dd>{pts(b.runs)}</dd></div>
        <div><dt>Innings</dt><dd>{b.inns}</dd></div>
        <div><dt>Average</dt><dd>{b.outs ? (b.runs / b.outs).toFixed(1) : "–"}</dd></div>
        <div><dt>Strike rate</dt><dd>{b.balls ? ((100 * b.runs) / b.balls).toFixed(1) : "–"}</dd></div>
        <div><dt>Highest</dt><dd>{b.best}</dd></div>
        <div><dt>4s / 6s</dt><dd>{b.fours} / {b.sixes}</dd></div>
      </>}
      {w.balls > 0 && <>
        <div><dt>Wickets</dt><dd>{w.wickets}</dd></div>
        <div><dt>Overs</dt><dd>{overs}</dd></div>
        <div><dt>Economy</dt><dd>{((6 * w.runs) / w.balls).toFixed(2)}</dd></div>
        <div><dt>Best</dt><dd>{w.best ? `${w.best[0]}/${w.best[1]}` : "–"}</dd></div>
        <div><dt>Dot balls</dt><dd>{w.dots}</dd></div>
      </>}
    </dl>
  );
}

const batText = (r: ProfileMatch) => r.bat ? `${r.bat.r}${r.bat.how === "not out" ? "*" : ""} (${r.bat.b})` : "–";
const bowlText = (r: ProfileMatch) => r.bowl ? `${r.bowl.w}/${r.bowl.r} (${r.bowl.o})` : "–";

function MatchTable({ rows }: { rows: ProfileMatch[] }) {
  return (
    <div className="scroll">
      <table className="table profile-matches">
        <thead><tr>
          <th scope="col">Match</th><th scope="col">Against</th><th scope="col">Batting</th><th scope="col">Bowling</th>
          <th scope="col" className="num">Bat</th><th scope="col" className="num">Bowl</th><th scope="col" className="num">Field</th>
          <th scope="col" className="num">Total</th><th scope="col">Held by</th>
        </tr></thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.matchId}>
              <th scope="row"><Link href={`/matches/${r.matchId}`}>M{r.matchNo}</Link></th>
              <td>{r.opponent ? <TeamTag team={r.opponent} /> : "–"}{r.won != null && <span className={r.won ? "res up" : "res down"}>{r.won ? "W" : "L"}</span>}</td>
              <td title={r.bat?.how}>{batText(r)}</td>
              <td>{bowlText(r)}</td>
              {r.unsplit ? <td className="num muted" colSpan={3} title="The old sheet kept the total only">total only</td> : <>
              <td className="num">{r.batting}</td><td className="num">{r.bowling}</td>
              <td className="num">{r.fielding + r.bonus}{r.potm && <span className="potm-tag" title="Player of the match"> ★</span>}</td></>}
              <td className="num strong">{r.total}</td>
              <td>{r.owner ? <span className="who" style={ownerStyle(r.owner)}><span className="swatch" style={{ background: "var(--owner)" }} aria-hidden />{r.owner}
                {r.slot && r.slot !== "XI" && <span className="muted small"> {SLOT_LABEL[r.slot]}</span>}</span> : <span className="muted">–</span>}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function RoleRank({ r }: { r: NonNullable<Profile["roleRank"]> }) {
  const share = r.of > 1 ? (r.of - r.rank) / (r.of - 1) : 1;
  const band = share >= 2 / 3 ? "rank-high" : share >= 1 / 3 ? "rank-mid" : "rank-low";
  const role = ROLE_NAME[r.role].toLowerCase();
  return (
    <span className={`tag ${band}`} title={`By raw SIC points in ${r.year}, among ${role} who played`}>
      {ordinal(r.rank)} of {r.of} {role} in {r.year}
    </span>
  );
}

export function ProfileBody({ p }: { p: Profile }) {
  const recent = p.seasons.filter((s) => s.source === "matches");
  return (
    <>
      <header className="page-head profile-head" style={p.currentOwner ? ownerStyle(p.currentOwner) : undefined}>
        <p className="crumb"><Link href="/players">Players</Link></p>
        <div className="profile-top">
        <Avatar name={p.name} image={p.image} size="lg" />
        <div className="profile-title">
        <h1>{p.name}</h1>
        <p className="tags">
          {p.role && <span className="tag">{ROLE_NAME[p.role].replace(/s$/, "")}</span>}
          {p.team && <TeamTag team={p.team} />}
          {p.overseas != null && <span className="tag">{p.overseas ? "Overseas" : "Indian"}</span>}
          {p.price != null && <span className="tag">Price {p.price}</span>}
          {p.currentOwner && p.latestYear && <span className="tag owned">{p.latestYear}: <OwnerTag owner={p.currentOwner} /></span>}
          {p.roleRank && <RoleRank r={p.roleRank} />}
        </p>
        </div>
        </div>
        <p className="hero-sub">
          {p.seasons.some((s) => s.points != null)
            ? `${pts(p.career.points)} SIC points across ${p.seasons.filter((s) => s.points != null).length} season${p.seasons.filter((s) => s.points != null).length === 1 ? "" : "s"}. `
            : "No points on record: the old history sheet kept points for fewer players than it kept owners. "}
          {p.career.seasonsOwned ? `Owned in ${p.career.seasonsOwned} season${p.career.seasonsOwned === 1 ? "" : "s"} by ${p.career.owners.length} owner${p.career.owners.length === 1 ? "" : "s"}.` : "Never owned."}
        </p>
      </header>
      <div className="stack">
        {p.best && (
          <p className="best-game">
            <span className="muted">Best game</span>{" "}
            <strong>{p.best.total} points</strong> in <Link href={`/matches/${p.best.matchId}`}>{p.best.year} match {p.best.matchNo}</Link>
            {p.best.opponent && <> against {p.best.opponent}</>}: {[p.best.bat && batText(p.best), p.best.bowl && bowlText(p.best)].filter(Boolean).join(", ")}
            {p.best.owner && <>, for {p.best.owner}</>}
          </p>
        )}
        <section className="panel" aria-labelledby="pr-seasons">
          <div className="section-head"><h2 id="pr-seasons">Season by season</h2><p className="muted">Raw points, no multipliers</p></div>
          <SeasonChart seasons={p.seasons} />
          <div className="scroll">
            <table className="table">
              <thead><tr><th scope="col">Season</th><th scope="col">Team</th><th scope="col" className="num">Price</th><th scope="col">Owned by</th>
                <th scope="col" className="num">Matches</th><th scope="col" className="num">Points</th></tr></thead>
              <tbody>
                {p.seasons.map((s) => (
                  <tr key={s.year}>
                    <th scope="row">{s.source === "matches" ? <a href={`#pr-${s.year}`}>{s.year}</a> : s.year}</th>
                    <td><TeamTag team={s.team} /></td>
                    <td className="num">{s.price ?? "–"}</td>
                    <td>{s.owners.length ? <span className="owner-list">{s.owners.map((o) => <OwnerTag key={o} owner={o} />)}</span> : <span className="muted">Unowned</span>}</td>
                    <td className="num">{s.source === "matches" ? s.matches : "–"}</td>
                    <td className="num strong">{s.points != null ? pts(s.points) : "–"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="muted small">Seasons without their own page come from the old history sheet, which kept season totals only.
            For 2020 and 2021 the season total is the history sheet&apos;s; the matches listed are those he played for an owner.</p>
        </section>
        {recent.map((s, i) => (
          <section key={s.year} id={`pr-${s.year}`} className="panel" aria-labelledby={`prh-${s.year}`}>
            <div className="section-head"><h2 id={`prh-${s.year}`}>{s.year}</h2>
              <p className="muted">{pts(s.points ?? 0)} points in {s.matches} matches</p></div>
            <Mix s={s} />
            <SeasonStats s={s} />
            {i === 0 ? <MatchTable rows={s.rows} /> : (
              <details><summary>Match by match</summary><MatchTable rows={s.rows} /></details>
            )}
          </section>
        ))}
        {recent.length > 0 && <p className="muted small">★ player of the match. Field includes the player-of-the-match and winning-side bonus. Held by: whose squad he was in that week.</p>}
      </div>
    </>
  );
}
