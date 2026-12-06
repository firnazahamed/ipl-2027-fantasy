import Link from "next/link";
import type { SubsView } from "@/lib/subs";
import type { Honour, Lineup, Match, PastStanding, PlayerPoints } from "@/lib/data";
import type { MatchPlayer, MatchView, OwnerSeason, Record_, SquadView, TitleRow } from "@/lib/views";
import { matchList } from "@/lib/views";
import { ordinal, ownerColour, ownerStyle, pts, SLOT_LABEL } from "@/lib/format";
import { Owner } from "./Shell";
import { Trophy } from "./Trophy";
import { TeamTag } from "@/components/TeamTag";

const SlotTag = ({ slot }: { slot: string | null }) =>
  slot && slot !== "XI" ? <span className={`slot slot-${slot}`} title={SLOT_LABEL[slot]}>{slot}</span> : null;

// ── Match ────────────────────────────────────────────────────────────────────

const OwnerCell = ({ p }: { p: MatchPlayer }) => p.owner
  ? <span className="who"><span className="swatch" style={{ background: ownerColour(p.owner) }} aria-hidden />{p.owner}<SlotTag slot={p.slot} /></span>
  : <span className="muted">Unowned</span>;

const dash = (n: number | null | undefined) => (n ? pts(n) : "–");

function Innings({ no, batters, bowlers, dnb }: { no: number; batters: MatchPlayer[]; bowlers: MatchPlayer[]; dnb: MatchPlayer[] }) {
  const title = no === 1 ? "First innings" : "Second innings";
  return (
    <section className="panel" aria-label={title}>
      <h2>{title}</h2>
      <div className="scroll"><table className="table card">
        <thead><tr><th scope="col">Batter</th><th scope="col">Owner</th><th scope="col" className="num">R</th><th scope="col" className="num">B</th>
          <th scope="col" className="num">4s</th><th scope="col" className="num">6s</th><th scope="col" className="num">SR</th><th scope="col" className="num">Bat pts</th></tr></thead>
        <tbody>
          {batters.map((p) => (
            <tr key={p.id}>
              <th scope="row"><Link href={`/players/${p.id}`}>{p.name}</Link><span className="how">{p.bat!.how}</span></th>
              <td><OwnerCell p={p} /></td>
              <td className="num strong">{p.bat!.r}</td><td className="num">{p.bat!.b}</td><td className="num">{p.bat!["4s"]}</td>
              <td className="num">{p.bat!["6s"]}</td><td className="num muted">{p.bat!.sr?.toFixed(1) ?? "–"}</td>
              <td className="num strong">{pts(p.batting)}</td>
            </tr>
          ))}
        </tbody>
      </table></div>
      {dnb.length > 0 && <p className="muted small dnb">Did not bat: {dnb.map((p) => p.name).join(", ")}</p>}
      <div className="scroll"><table className="table card">
        <thead><tr><th scope="col">Bowler</th><th scope="col">Owner</th><th scope="col" className="num">O</th><th scope="col" className="num">M</th>
          <th scope="col" className="num">R</th><th scope="col" className="num">W</th><th scope="col" className="num">Econ</th><th scope="col" className="num">Dots</th><th scope="col" className="num">Bowl pts</th></tr></thead>
        <tbody>
          {bowlers.map((p) => (
            <tr key={p.id}>
              <th scope="row"><Link href={`/players/${p.id}`}>{p.name}</Link></th>
              <td><OwnerCell p={p} /></td>
              <td className="num">{p.bowl!.o}</td><td className="num">{p.bowl!.m}</td><td className="num">{p.bowl!.r}</td>
              <td className="num strong">{p.bowl!.w}</td><td className="num muted">{p.bowl!.econ?.toFixed(2) ?? "–"}</td>
              <td className="num">{p.bowl!.dots}</td><td className="num strong">{pts(p.bowling)}</td>
            </tr>
          ))}
        </tbody>
      </table></div>
    </section>
  );
}

export function MatchBody({ view }: { view: MatchView }) {
  const m = view.match;
  const all = view.teams.flatMap((t) => t.players);
  const potm = all.find((p) => p.potm);
  const hasCard = all.some((p) => p.bat || p.bowl);
  const innings = [1, 2].map((no) => ({
    no,
    batters: all.filter((p) => p.teamNo === no && p.bat && p.bat.how !== "DNB").sort((a, b) => (a.bat!.pos ?? 99) - (b.bat!.pos ?? 99)),
    dnb: all.filter((p) => p.teamNo === no && p.bat?.how === "DNB"),
    bowlers: all.filter((p) => p.teamNo !== no && p.bowl).sort((a, b) => b.bowl!.w - a.bowl!.w || a.bowl!.r - b.bowl!.r),
  }));
  return (
    <>
      <header className="page-head">
        <p className="crumb"><Link href={`/${m.season}/matches`}>{m.season} matches</Link>{m.week_no != null && <>, <Link href={`/${m.season}/week/${m.week_no}`}>week {m.week_no}</Link></>}</p>
        <h1>Match {m.match_no}</h1>
        <p className="hero-sub">
          {m.status === "abandoned" ? "No result. Nobody scored points."
            : <>{m.winner_team_no ? `Won by the side batting ${m.winner_team_no === 1 ? "first" : "second"}. ` : "No winner recorded. "}
              {potm && <>Player of the match: <Link href={`/players/${potm.id}`}>{potm.name}</Link> ({pts(potm.total)} points).</>}</>}
        </p>
      </header>
      <div className="split">
        <div className="stack">
          {hasCard && innings.map((i) => (i.batters.length || i.bowlers.length) ? <Innings key={i.no} {...i} /> : null)}
          {all.length > 0 && (
            <section className="panel" aria-labelledby="sic-points">
              <div className="section-head"><h2 id="sic-points">SIC points</h2><p className="muted">{view.ownedOnly
                ? `Owned players only: the ${m.season} sheet kept their points, not full scorecards`
                : "Before captain and vice-captain multipliers"}</p></div>
              <div className="scroll"><table className="table">
                <thead><tr><th scope="col">Player</th><th scope="col">Owner</th><th scope="col" className="num">Bat</th>
                  <th scope="col" className="num">Bowl</th><th scope="col" className="num">Field</th>
                  <th scope="col" className="num">Bonus</th><th scope="col" className="num">Total</th></tr></thead>
                <tbody>
                  {[...all].sort((a, b) => b.total - a.total).map((p) => (
                    <tr key={p.id}>
                      <th scope="row"><Link href={`/players/${p.id}`}>{p.name}</Link>{p.potm && <span className="potm" title="Player of the match">POTM</span>}</th>
                      <td><OwnerCell p={p} /></td>
                      <td className="num">{p.unsplit ? "–" : dash(p.batting)}</td><td className="num">{p.unsplit ? "–" : dash(p.bowling)}</td>
                      <td className="num">{p.unsplit ? "–" : dash(p.fielding)}</td><td className="num">{p.unsplit ? "–" : dash(p.bonus)}</td>
                      <td className="num strong">{pts(p.total)}</td>
                    </tr>
                  ))}
                </tbody>
              </table></div>
            </section>
          )}
        </div>
        <aside className="stack">
          <section className="panel" aria-labelledby="owners-match">
            <h2 id="owners-match">Owners this match</h2>
            <ol className="tally">
              {view.weekRanks.map((r) => (
                <li key={r.owner}><Owner owner={r.owner} /><span className="num">{pts(r.points)}</span></li>
              ))}
            </ol>
            <p className="muted small">Includes captain, vice-captain and sub multipliers.</p>
          </section>
        </aside>
      </div>
    </>
  );
}

// ── Season match list ────────────────────────────────────────────────────────

export function MatchListBody({ year, weeks }: { year: number; weeks: ReturnType<typeof matchList> }) {
  return (
    <>
      <header className="page-head">
        <p className="crumb"><Link href={`/${year}`}>{year}</Link></p>
        <h1>Matches</h1>
        <p className="hero-sub">Every {year} match, with its best player and the owner who gained most.</p>
      </header>
      <div className="stack">
        {weeks.map((w) => (
          <section key={w.week ?? "none"} className="panel" aria-label={w.week != null ? `Week ${w.week}` : "Unscheduled"}>
            <div className="section-head">
              <h2>{w.week != null ? <Link href={`/${year}/week/${w.week}`}>Week {w.week}</Link> : "Playoffs"}</h2>
            </div>
            <div className="scroll"><table className="table matchlist">
              <thead><tr><th scope="col">Match</th><th scope="col">Top scorer</th><th scope="col" className="num">Pts</th>
                <th scope="col">Best owner</th><th scope="col" className="num">Pts</th><th scope="col">Player of the match</th></tr></thead>
              <tbody>
                {w.rows.map((r) => (
                  <tr key={r.match.id}>
                    <th scope="row"><Link href={`/matches/${r.match.id}`}>Match {r.match.match_no}</Link>{r.match.status === "abandoned" && <span className="muted small"> No result</span>}</th>
                    <td>{r.top ? <Link href={`/players/${r.top.id}`}>{r.top.name}</Link> : "–"}</td>
                    <td className="num strong">{r.top ? pts(r.top.points) : ""}</td>
                    <td>{r.best ? <span className="who"><span className="swatch" style={{ background: ownerColour(r.best.owner) }} aria-hidden />{r.best.owner}</span> : "–"}</td>
                    <td className="num">{r.best ? pts(r.best.points) : ""}</td>
                    <td className="muted">{r.potm ?? ""}</td>
                  </tr>
                ))}
              </tbody>
            </table></div>
          </section>
        ))}
      </div>
    </>
  );
}

// ── Player ───────────────────────────────────────────────────────────────────

export function PlayerBody({ name, points, matches, lineups }:
  { name: string; points: PlayerPoints[]; matches: Match[]; lineups: Lineup[] }) {
  const byId = new Map(matches.map((m) => [m.id, m]));
  const seasons = [...new Set(matches.map((m) => m.season))].sort((a, b) => b - a);
  const total = points.reduce((s, p) => s + p.total, 0);
  return (
    <>
      <header className="page-head">
        <h1>{name}</h1>
        <p className="hero-sub">{pts(total)} SIC points in {points.length} matches since {seasons.at(-1) ?? "–"}.</p>
      </header>
      <div className="stack">
        {seasons.map((y) => {
          const rows = points.filter((p) => byId.get(p.match_id)?.season === y)
            .sort((a, b) => byId.get(a.match_id)!.match_no - byId.get(b.match_id)!.match_no);
          const owners = [...new Set(lineups.filter((l) => l.season === y).map((l) => l.owner))];
          const sum = rows.reduce((s, p) => s + p.total, 0);
          return (
            <section key={y} className="panel" aria-labelledby={`p-${y}`}>
              <div className="section-head">
                <h2 id={`p-${y}`}><Link href={`/${y}`}>{y}</Link></h2>
                <p className="muted">{pts(sum)} points in {rows.length} matches{owners.length ? `. Owned by ${owners.join(", ")}.` : ". Not owned."}</p>
              </div>
              <ul className="chips">
                {rows.map((p) => {
                  const m = byId.get(p.match_id)!;
                  const held = lineups.find((l) => l.season === y && l.week_no === m.week_no && l.slot !== "BENCH");
                  return (
                    <li key={p.match_id}>
                      <Link href={`/matches/${p.match_id}`} className={held ? "chip held" : "chip"}
                        style={held ? ownerStyle(held.owner) : undefined}
                        title={`Match ${m.match_no}${held ? `, ${held.owner} (${SLOT_LABEL[held.slot]})` : ""}`}>
                        <span className="chip-no">M{m.match_no}</span>
                        <span className="chip-pts">{p.total}</span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </section>
          );
        })}
        <p className="muted small">A coloured edge means an owner had him in their XI or as a sub that week.</p>
      </div>
    </>
  );
}

// ── Owner ────────────────────────────────────────────────────────────────────

export function OwnerBody({ owner, seasons, honours }: { owner: string; seasons: OwnerSeason[]; honours: Honour[] }) {
  const titles = honours.filter((h) => h.owner === owner && h.place === 1);
  const podiums = honours.filter((h) => h.owner === owner && h.competition === "IPL");
  return (
    <>
      <header className="page-head owner-head" style={ownerStyle(owner)}>
        <h1>{owner}</h1>
        <p className="hero-sub">
          {titles.length ? `${titles.length} title${titles.length > 1 ? "s" : ""} (${titles.map((t) => `${t.competition === "WC" ? "WC " : ""}${t.season}`).join(", ")}). ` : "No titles yet. "}
          {podiums.length} IPL podium{podiums.length === 1 ? "" : "s"} since 2018.
        </p>
        {titles.length > 0 && (
          <ul className="title-shelf" aria-label="Titles">
            {titles.map((t) => <li key={`${t.competition}${t.season}`} className="title-chip"><Trophy />{t.competition === "WC" ? `World Cup ${t.season}` : t.season}</li>)}
          </ul>
        )}
      </header>
      <section className="panel" aria-labelledby="o-seasons">
        <h2 id="o-seasons">Seasons in the app</h2>
        <table className="table">
          <thead><tr><th scope="col">Season</th><th scope="col">Team</th><th scope="col">Finish</th><th scope="col" className="num">Points</th></tr></thead>
          <tbody>
            {seasons.map((s) => (
              <tr key={s.year}>
                <th scope="row"><Link href={`/${s.year}`}>{s.year}</Link></th>
                <td>{s.team}</td>
                <td>{s.rank === 1 && s.complete ? <span className="champ">Champion <Trophy /></span> : `${ordinal(s.rank)} of ${s.of}`}</td>
                <td className="num strong">{pts(s.points)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="muted small">Match-by-match data starts in {seasons.length ? Math.min(...seasons.map((s) => s.year)) : 2020}. Earlier finishes are on the honours page.</p>
      </section>
    </>
  );
}

// ── Squads ───────────────────────────────────────────────────────────────────

export function SquadsBody({ year, view, weeks, teams = new Map(), subs, mode = "cards" }:
  { year: number; view: SquadView; weeks: number[]; teams?: Map<string, string | null>; subs?: SubsView; mode?: "cards" | "compare" }) {
  const base = `/${year}/week/${view.week}`;
  return (
    <>
      <header className="page-head">
        <p className="crumb"><Link href={`/${year}`}>{year}</Link></p>
        <h1>Week {view.week} squads</h1>
        <nav className="season-tabs" aria-label="Week">
          {weeks.map((w) => (
            <Link key={w} href={`/${year}/week/${w}${mode === "compare" ? "?view=compare" : ""}`} aria-current={w === view.week ? "page" : undefined}>W{w}</Link>
          ))}
        </nav>
        <nav className="season-tabs" aria-label="Layout">
          <Link href={base} aria-current={mode === "cards" ? "page" : undefined}>Each owner</Link>
          <Link href={`${base}?view=compare`} aria-current={mode === "compare" ? "page" : undefined}>Compare all</Link>
        </nav>
      </header>
      {mode === "compare" ? <CompareGrid view={view} teams={teams} /> : (
        <div className="squads">
          {view.owners.map((o) => {
            const xi = o.players.filter((p) => p.slot !== "SUB" && p.slot !== "BENCH");
            const subs = o.players.filter((p) => p.slot === "SUB");
            const bench = o.players.filter((p) => p.slot === "BENCH" && !subs.some((s) => s.id === p.id));
            return (
              <section key={o.owner} className="panel squad" style={ownerStyle(o.owner)}>
                <div className="squad-head">
                  <Owner owner={o.owner} team={o.team} />
                  <span className="num big">{pts(o.weekPoints)}</span>
                </div>
                <ul className="squad-list">
                  {xi.map((p) => <SquadRow key={p.id} p={p} team={teams.get(p.id)} />)}
                </ul>
                {subs.length > 0 && <><p className="squad-sep">Subbed in</p><ul className="squad-list">{subs.map((p) => <SquadRow key={p.id} p={p} team={teams.get(p.id)} />)}</ul></>}
                {bench.length > 0 && <><p className="squad-sep">Bench</p><ul className="squad-list bench">{bench.map((p) => <SquadRow key={p.id} p={p} team={teams.get(p.id)} />)}</ul></>}
              </section>
            );
          })}
        </div>
      )}
      {subs && <SubsPanel subs={subs} />}
    </>
  );
}

function SquadRow({ p, team }: { p: SquadView["owners"][number]["players"][number]; team?: string | null }) {
  return (
    <li>
      <Link href={`/players/${p.id}`}>{p.name}</Link>
      {team && <TeamTag team={team} />}
      <SlotTag slot={p.slot === "SUB" || p.slot === "BENCH" ? null : p.slot} />
      <span className="num">{p.played ? pts(p.points) : <span className="muted" title="Did not play this week">–</span>}</span>
    </li>
  );
}

function CompareGrid({ view, teams }: { view: SquadView; teams: Map<string, string | null> }) {
  const owners = [...view.owners].sort((a, b) => a.owner.localeCompare(b.owner));
  const col = (o: SquadView["owners"][number], slots: string[]) => o.players.filter((p) => slots.includes(p.slot));
  const sections: { label: string; rows: string[]; pick: (o: SquadView["owners"][number]) => SquadView["owners"][number]["players"] }[] = [
    { label: "Playing XI", rows: ["C", "VC", "3", "4", "5", "6", "7", "8", "9", "10", "11"], pick: (o) => col(o, ["C", "VC", "XI"]) },
    { label: "Subbed in", rows: ["S1", "S2", "S3", "S4"], pick: (o) => col(o, ["SUB"]) },
    { label: "Bench", rows: ["B1", "B2", "B3", "B4"], pick: (o) => col(o, ["BENCH"]) },
  ];
  return (
    <section className="panel" aria-label="All squads side by side">
      <div className="scroll">
        <table className="table compare">
          <thead><tr><th scope="col" className="sticky"><span className="sr-only">Slot</span></th>
            {owners.map((o) => <th key={o.owner} scope="col" style={ownerStyle(o.owner)}><span className="who"><span className="swatch" style={{ background: "var(--owner)" }} aria-hidden />{o.owner}</span>
              <span className="muted small"> {pts(o.weekPoints)}</span></th>)}
          </tr></thead>
          {sections.map((sec) => {
            const cols = owners.map(sec.pick);
            const n = Math.max(...cols.map((c) => c.length));
            if (!n) return null;
            return (
              <tbody key={sec.label}>
                <tr className="band-row"><th scope="rowgroup" colSpan={owners.length + 1}>{sec.label}</th></tr>
                {Array.from({ length: n }, (_, i) => (
                  <tr key={i}>
                    <th scope="row" className="sticky muted">{sec.rows[i] ?? i + 1}</th>
                    {cols.map((c, j) => {
                      const p = c[i], team = p ? teams.get(p.id) : null;
                      return (
                        <td key={owners[j].owner} className={team ? `cell-team team-${team.toLowerCase()}` : undefined}>
                          {p ? <span className="cell"><span className="cell-name"><Link href={`/players/${p.id}`}>{p.name}</Link>{team && <span className="muted small"> {team}</span>}</span>
                            <span className="cell-pts">{p.played ? pts(p.points) : "–"}</span></span> : ""}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            );
          })}
        </table>
      </div>
      <p className="muted small">Cells are tinted by IPL team. Numbers are the player's raw points that week.</p>
    </section>
  );
}

function SubsPanel({ subs }: { subs: SubsView }) {
  return (
    <section className="panel subs" aria-labelledby="subs-title">
      <div className="section-head">
        <h2 id="subs-title">Bench substitutions</h2>
        <p className="muted">From {subs.played} of {subs.matches} matches this week. A sub scores at half rate.</p>
      </div>
      {subs.suggestions.length === 0 ? <p className="muted">No substitutions: either no XI player has missed out yet, or nobody on a bench has played.</p> : (
        <div className="subs-grid">
          {subs.suggestions.map((s) => (
            <div key={s.owner} className="sub-card" style={ownerStyle(s.owner)}>
              <p className="sub-head"><span className="who"><span className="swatch" style={{ background: "var(--owner)" }} aria-hidden />{s.owner}</span>
                <span className={s.made ? "tag done" : "tag"}>{s.made ? "Made" : "Suggested"}</span></p>
              <ul>
                {s.subs.map((x) => (
                  <li key={x.out}><span className="out">Out</span> {x.out}<br /><span className="in">In</span> {x.in} <span className="up small">+{pts(Math.round(x.raw / 2))}</span></li>
                ))}
              </ul>
              <p className="muted small">XI after: bat {s.check.bat}, bowl {s.check.bowl}, keeper {s.check.wk}, overseas {s.check.overseas}/4</p>
            </div>
          ))}
        </div>
      )}
      {subs.missingRoles.length > 0 && <p className="muted small">No role on record for {subs.missingRoles.join(", ")}, so they don't count towards the XI check.</p>}
    </section>
  );
}

// ── Honours ──────────────────────────────────────────────────────────────────

export function HonoursBody({ honours, titles, records, past = [], years = [] }:
  { honours: Honour[]; titles: TitleRow[]; records: Record_[]; past?: PastStanding[]; years?: number[] }) {
  const medals = [...new Set(honours.map((h) => h.owner))].map((owner) => {
    const c = (place: number) => honours.filter((h) => h.owner === owner && h.place === place).length;
    return { owner, gold: c(1), silver: c(2), bronze: c(3) };
  }).sort((a, b) => b.gold - a.gold || b.silver - a.silver || b.bronze - a.bronze || a.owner.localeCompare(b.owner));
  // Seasons with their own page don't need the summary card as well.
  const pastYears = [...new Set(past.map((p) => p.season))].filter((y) => !years.includes(y)).sort((a, b) => b - a);
  const firstFull = years.length ? Math.min(...years) : null;
  const seasons = [...new Set(honours.map((h) => `${h.season}|${h.competition}`))]
    .map((k) => { const [s, c] = k.split("|"); return { season: Number(s), comp: c }; })
    .sort((a, b) => b.season - a.season || (a.comp === "IPL" ? -1 : 1));
  return (
    <>
      <header className="page-head"><h1>Honours</h1>
        <p className="hero-sub">Every Summer is Coming podium since 2018, plus the two World Cup leagues.</p></header>
      <div className="split">
        <section className="panel" aria-labelledby="h-podiums">
          <h2 id="h-podiums">Podiums</h2>
          <table className="table">
            <thead><tr><th scope="col">Season</th><th scope="col">Winner</th><th scope="col">Second</th><th scope="col">Third</th></tr></thead>
            <tbody>
              {seasons.map(({ season, comp }) => {
                const p = (n: number) => honours.find((h) => h.season === season && h.competition === comp && h.place === n)?.owner;
                return (
                  <tr key={`${season}${comp}`} className={comp === "WC" ? "wc" : undefined}>
                    <th scope="row">{comp === "WC" ? `${season} World Cup` : season}</th>
                    {[1, 2, 3].map((n) => (
                      <td key={n} className={n === 1 && p(n) ? "podium-1" : undefined}>
                        {p(n) && (n === 1 ? <span className="champ"><Owner owner={p(n)!} /><Trophy /></span> : <Owner owner={p(n)!} />)}
                      </td>
                    ))}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </section>
        <aside className="stack">
          <section className="panel" aria-labelledby="h-titles">
            <h2 id="h-titles">Medal table</h2>
            <table className="table medals">
              <thead><tr><th scope="col">Owner</th><th scope="col" className="num">Gold</th><th scope="col" className="num">Silver</th><th scope="col" className="num">Bronze</th></tr></thead>
              <tbody>
                {medals.map((m) => {
                  const t = titles.find((x) => x.owner === m.owner);
                  const won = t ? [...t.titles, ...t.wc.map((y) => `WC ${y}`)] : [];
                  return (
                    <tr key={m.owner}>
                      <th scope="row"><Owner owner={m.owner} />{won.length > 0 && <span className="muted small medal-years">{won.join(", ")}</span>}</th>
                      <td className={m.gold ? "num medal gold" : "num muted"}>{m.gold}</td>
                      <td className={m.silver ? "num medal silver" : "num muted"}>{m.silver}</td>
                      <td className={m.bronze ? "num medal bronze" : "num muted"}>{m.bronze}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            <p className="muted small">IPL and World Cup leagues together.</p>
          </section>
          <section className="panel" aria-labelledby="h-records">
            <h2 id="h-records">Record book</h2>
            <ul className="records">
              {records.map((r) => (
                <li key={r.label}>
                  <span className="muted small">{r.label}</span>
                  <Link href={r.href} className="record-line"><span>{r.who}</span><span className="num big">{pts(r.value)}</span></Link>
                  <span className="muted small">{r.detail}</span>
                </li>
              ))}
            </ul>
            <p className="muted small">From {firstFull ?? 2020}, when match-by-match records begin.</p>
          </section>
        </aside>
      </div>
      <section className="past" aria-labelledby="h-past">
        <h2 id="h-past" className="band">Every season</h2>
        <p className="muted">From {firstFull ?? 2020} each season has its own page. Earlier seasons keep their final table and the race.</p>
        {years.length > 0 && <nav className="season-tabs" aria-label="Seasons with their own page">
          {years.map((y) => <Link key={y} href={`/${y}`}>{y}</Link>)}</nav>}
        <div className="past-grid">
          {pastYears.map((y) => <PastSeason key={y} year={y} rows={past.filter((p) => p.season === y)} />)}
        </div>
        {pastYears.length === 0 && <p className="muted small">The 2018 to 2022 tables load once scripts/export_past_seasons.py has run.</p>}
      </section>
    </>
  );
}

function PastSeason({ year, rows }: { year: number; rows: PastStanding[] }) {
  const sorted = [...rows].sort((a, b) => a.rank - b.rank);
  const n = Math.max(0, ...rows.map((r) => r.cumulative.length));
  const W = 360, H = 150, L = 4, R = 4, T = 6, B = 6;
  const max = Math.max(1, ...rows.flatMap((r) => r.cumulative));
  const x = (i: number) => L + (i * (W - L - R)) / Math.max(1, n - 1);
  const y = (v: number) => T + (1 - v / max) * (H - T - B);
  const winner = sorted[0]?.owner;
  return (
    <section className="panel" aria-labelledby={`past-${year}`}>
      <div className="section-head"><h3 id={`past-${year}`}>{year}</h3><p className="muted">{n ? `${n} matches` : ""}</p></div>
      {n > 1 && (
        <svg viewBox={`0 0 ${W} ${H}`} className="past-race" role="img" aria-label={`${year} race: ${winner} won with ${pts(sorted[0].points)}`}>
          {sorted.slice().reverse().map((r) => (
            <path key={r.owner} d={r.cumulative.map((v, i) => `${i ? "L" : "M"}${x(i).toFixed(1)} ${y(v).toFixed(1)}`).join("")}
              fill="none" stroke={r.rank <= 3 ? ownerColour(r.owner) : "#b4c0b5"} strokeWidth={r.rank === 1 ? 2.5 : 1.5}>
              <title>{`${r.owner}: ${pts(r.points)}`}</title>
            </path>
          ))}
        </svg>
      )}
      <table className="table compact">
        <tbody>
          {sorted.map((r) => (
            <tr key={r.owner} className={r.rank === 1 ? "past-winner" : undefined}>
              <td className="muted num">{r.rank}</td>
              <th scope="row">{r.rank === 1
                ? <span className="champ"><Owner owner={r.owner} team={r.team_name ?? undefined} /><Trophy /></span>
                : <Owner owner={r.owner} team={r.team_name ?? undefined} />}</th>
              <td className="num strong">{pts(r.points)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
