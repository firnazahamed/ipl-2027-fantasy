import Link from "next/link";
import type { ReactNode } from "react";
import { Owner, SeasonTabs } from "@/components/Shell";
import type { Role } from "@/lib/data";
import { ownerStyle, pts } from "@/lib/format";
import { ROLE_NAME, type StatRow, type StatsView, type TradesView, type UnsoldView } from "@/lib/market";

const KIND: Record<string, string> = { unsold: "From the pool", injury: "Injury replacement", swap: "Swap" };
const ROLE_SHORT: Record<Role, string> = { BAT: "Bat", BOWL: "Bowl", AR: "AR", WK: "WK" };

function Signed({ n }: { n: number }) {
  return <span className={n > 0 ? "up" : n < 0 ? "down" : "muted"}>{n > 0 ? "+" : n < 0 ? "−" : ""}{pts(Math.abs(n))}</span>;
}

function PlayerLink({ id, name }: { id: string; name: string }) {
  return id.startsWith("x-") ? <>{name}</> : <Link href={`/players/${id}`}>{name}</Link>;
}

export function TeamTag({ team }: { team: string | null }) {
  return team ? <span className={`team-tag team-${team.toLowerCase()}`}>{team}</span> : null;
}

function Head({ title, year, years, base, sub, children }:
  { title: string; year: number; years: number[]; base: string; sub: ReactNode; children?: ReactNode }) {
  return (
    <header className="page-head">
      <h1>{title}</h1>
      <p className="hero-sub">{sub}</p>
      {years.length > 1 && <SeasonTabs years={years} active={year} base={base} />}
      {children}
    </header>
  );
}

// ── Trades ───────────────────────────────────────────────────────────────────

export function TradesBody({ view, years }: { view: TradesView; years: number[] }) {
  const ranked = [...view.owners].sort((a, c) => c.net - a.net);
  return (
    <>
      <Head title="Trades" year={view.year} years={years} base="/trades"
        sub={<>{view.total} trades in {view.year}. Impact counts raw points from the week a trade took effect to the end of the season: the player in minus the player out.</>} />
      <div className="split">
        <section className="panel" aria-labelledby="t-owners">
          <div className="section-head"><h2 id="t-owners">Net trade impact</h2><p className="muted">Tap an owner for their trades</p></div>
          <table className="table">
            <thead><tr><th scope="col">Owner</th><th scope="col" className="num">Trades</th><th scope="col" className="num">Net</th>
              <th scope="col" className="num" title="What the incoming players earned while in the XI, multipliers included">Counted</th></tr></thead>
            <tbody>
              {ranked.map((o) => (
                <tr key={o.owner}>
                  <th scope="row"><a href={`#t-${o.owner}`} className="owner-link" style={ownerStyle(o.owner)}>
                    <span className="swatch" style={{ background: "var(--owner)" }} aria-hidden />{o.owner}</a></th>
                  <td className="num">{o.rows.length}</td>
                  <td className="num strong"><Signed n={o.net} /></td>
                  <td className="num">{pts(o.counted)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="muted small">Counted is what the incoming players actually earned while in the XI, with captain and vice-captain multipliers.</p>
        </section>
        <section className="panel" aria-labelledby="t-best">
          <div className="section-head"><h2 id="t-best">Best and worst moves</h2></div>
          <ul className="trade-list">
            {view.best.map((r) => <TradeLine key={`${r.id}-${r.owner}`} r={r} owner={r.owner} />)}
          </ul>
          <ul className="trade-list worst">
            {view.worst.filter((r) => r.net < 0).map((r) => <TradeLine key={`${r.id}-${r.owner}`} r={r} owner={r.owner} />)}
          </ul>
        </section>
      </div>
      <div className="stack">
        {view.owners.map((o) => (
          <section key={o.owner} id={`t-${o.owner}`} className="panel owner-panel" style={ownerStyle(o.owner)} aria-labelledby={`th-${o.owner}`}>
            <div className="section-head">
              <h2 id={`th-${o.owner}`}><Owner owner={o.owner} team={o.team} /></h2>
              <p className="muted">{o.rows.length ? <>Overall <Signed n={o.net} /></> : "No trades"}</p>
            </div>
            {o.rows.length > 0 && (
              <div className="scroll">
                <table className="table trades">
                  <thead><tr>
                    <th scope="col">From</th><th scope="col">In</th><th scope="col">Out</th><th scope="col">Type</th>
                    <th scope="col" className="num">Gained</th><th scope="col" className="num">Given up</th>
                    <th scope="col" className="num">Net</th><th scope="col" className="num">Counted</th>
                  </tr></thead>
                  <tbody>
                    {o.rows.map((r) => (
                      <tr key={r.id}>
                        <td>{r.week ? `Week ${r.week}` : "–"}</td>
                        <td><span className="in">In</span> <PlayerLink id={r.inId} name={r.inName} /></td>
                        <td><span className="out">Out</span> <PlayerLink id={r.outId} name={r.outName} /></td>
                        <td className="muted">{r.kind === "swap" && r.with ? `Swap with ${r.with}` : KIND[r.kind ?? "unsold"]}</td>
                        <td className="num">{pts(r.gained)}</td>
                        <td className="num">{pts(r.givenUp)}</td>
                        <td className="num strong"><Signed n={r.net} /></td>
                        <td className="num">{pts(r.counted)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        ))}
      </div>
    </>
  );
}

function TradeLine({ r, owner }: { r: TradesView["best"][number]; owner: string }) {
  return (
    <li style={ownerStyle(owner)}>
      <span className="who"><span className="swatch" style={{ background: "var(--owner)" }} aria-hidden />{owner}</span>
      <span className="what">{r.inName} for {r.outName} <span className="muted small">W{r.week}</span></span>
      <span className="num strong"><Signed n={r.net} /></span>
    </li>
  );
}

// ── Unsold ───────────────────────────────────────────────────────────────────

export function UnsoldBody({ view, years }: { view: UnsoldView; years: number[] }) {
  return (
    <>
      <Head title="Unsold players" year={view.year} years={years} base="/unsold"
        sub={<>{view.pool.length} players in the pool after week {view.asOfWeek}. Sorted by points scored while nobody owned them.</>} />
      {view.missed.length > 0 && (
        <section className="panel" aria-labelledby="u-missed">
          <div className="section-head"><h2 id="u-missed">Left on the table</h2><p className="muted">Most points scored in weeks nobody owned them</p></div>
          <ol className="missed">
            {view.missed.map((r) => (
              <li key={r.id}>
                <PlayerLink id={r.id} name={r.name} />
                <span className="num strong">{pts(r.whileUnsold)}</span>
                <span className="muted small">{r.weeksUnsold} wk{r.weeksUnsold === 1 ? "" : "s"} unowned{r.pickedUpBy ? `, now ${r.pickedUpBy}'s` : ""}</span>
              </li>
            ))}
          </ol>
        </section>
      )}
      <section className="panel" aria-labelledby="u-pool">
        <div className="section-head"><h2 id="u-pool">The pool</h2><p className="muted">Raw points, no multipliers</p></div>
        <div className="scroll">
          <table className="table pool">
            <thead><tr>
              <th scope="col">Player</th><th scope="col">Team</th><th scope="col">Role</th><th scope="col" className="num">Price</th>
              <th scope="col" className="num">While unsold</th><th scope="col" className="num">Season</th>
            </tr></thead>
            <tbody>
              {view.pool.map((r) => (
                <tr key={r.id}>
                  <th scope="row"><PlayerLink id={r.id} name={r.name} />{r.overseas && <span className="os" title="Overseas"> ✈</span>}</th>
                  <td><TeamTag team={r.team} /></td>
                  <td>{r.role ? ROLE_SHORT[r.role] : "–"}</td>
                  <td className="num">{r.price ?? "–"}</td>
                  <td className="num strong">{pts(r.whileUnsold)}</td>
                  <td className="num">{pts(r.season)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="muted small">✈ overseas. Players replaced through injury leave the league and aren't in the pool.</p>
      </section>
    </>
  );
}

// ── Stats ────────────────────────────────────────────────────────────────────

function StatTable({ rows, caption, showPrice = true }: { rows: StatRow[]; caption?: string; showPrice?: boolean }) {
  return (
    <div className="scroll">
      <table className="table stats">
        {caption && <caption className="muted small">{caption}</caption>}
        <colgroup>
          <col className="c-name" /><col className="c-team" />{showPrice && <col className="c-n" />}
          <col className="c-n" /><col className="c-n" /><col className="c-n" /><col className="c-n" /><col className="c-owner" />
        </colgroup>
        <thead><tr>
          <th scope="col">Player</th><th scope="col">Team</th>{showPrice && <th scope="col" className="num">Price</th>}
          <th scope="col" className="num">Bat</th><th scope="col" className="num">Bowl</th><th scope="col" className="num">Field</th>
          <th scope="col" className="num">Total</th><th scope="col">Owner</th>
        </tr></thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id}>
              <th scope="row"><Link href={`/players/${r.id}`}>{r.name}</Link></th>
              <td><TeamTag team={r.team} /></td>
              {showPrice && <td className="num">{r.price ?? "–"}</td>}
              <td className="num">{pts(r.batting)}</td><td className="num">{pts(r.bowling)}</td>
              <td className="num">{pts(r.fielding + r.bonus)}</td>
              <td className="num strong">{pts(r.total)}</td>
              <td>{r.owner ? <span className="who" style={ownerStyle(r.owner)}><span className="swatch" style={{ background: "var(--owner)" }} aria-hidden />{r.owner}</span> : <span className="muted">Unsold</span>}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function StatsBody({ view, years }: { view: StatsView; years: number[] }) {
  return (
    <>
      <Head title="Statistics" year={view.year} years={years} base="/stats"
        sub="Who earned their price. Raw points, no multipliers; field includes the player-of-the-match and winning-side bonus.">
        <nav className="season-tabs" aria-label="Section">
          <a href="#by-price">By price</a><a href="#by-role">By role</a>{view.keepers.length > 0 && <a href="#keepers">Retentions and RTM</a>}<a href="#value">Value for money</a>
        </nav>
      </Head>
      {view.byPrice.length === 0 && <p className="panel muted">No auction prices recorded for {view.year}.</p>}
      <div className="stack">
        <h2 id="by-price" className="band">By price</h2>
        {view.byPrice.map((t) => (
          <section key={t.price} className="panel" aria-labelledby={`p-${t.price}`}>
            <div className="section-head">
              <h3 id={`p-${t.price}`}>Price {t.price}</h3>
              <p className="muted">{t.count} players, {pts(Math.round(t.avg))} points on average</p>
            </div>
            <StatTable rows={t.best} caption="Best" showPrice={false} />
            {t.worst.length > 0 && <StatTable rows={t.worst} caption="Worst" showPrice={false} />}
          </section>
        ))}
        <h2 id="by-role" className="band">By role</h2>
        {view.byRole.map((r) => (
          <section key={r.role} className="panel" aria-labelledby={`r-${r.role}`}>
            <div className="section-head"><h3 id={`r-${r.role}`}>Best {ROLE_NAME[r.role].toLowerCase()}</h3><p className="muted">{r.count} played</p></div>
            <StatTable rows={r.best} />
          </section>
        ))}
        {view.keepers.length > 0 && <h2 id="keepers" className="band">Retentions and RTM</h2>}
        {view.keepers.length > 0 && (
          <div className="split">
            {view.keepers.map((k) => (
              <section key={k.kind} className="panel" aria-labelledby={`k-${k.kind}`}>
                <div className="section-head">
                  <h3 id={`k-${k.kind}`}>{k.kind === "retained" ? "Retained" : "Right to match"}</h3>
                  <p className="muted">{k.rows.length} players, {pts(k.rows.reduce((t, r) => t + r.total, 0))} points</p>
                </div>
                <div className="scroll">
                  <table className="table keepers">
                    <thead><tr><th scope="col">Player</th><th scope="col">Kept by</th><th scope="col" className="num">Price</th>
                      <th scope="col" className="num">Points</th><th scope="col" className="num" title="Points against the average player sold at the same price">Vs price</th></tr></thead>
                    <tbody>
                      {k.rows.map((r) => (
                        <tr key={r.id}>
                          <th scope="row"><Link href={`/players/${r.id}`}>{r.name}</Link></th>
                          <td>{r.keptBy ? <span className="who" style={ownerStyle(r.keptBy)}><span className="swatch" style={{ background: "var(--owner)" }} aria-hidden />{r.keptBy}</span> : "–"}</td>
                          <td className="num">{r.price ?? "–"}</td>
                          <td className="num strong">{pts(r.total)}</td>
                          <td className="num">{r.vsTier != null ? <Signed n={r.vsTier} /> : "–"}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            ))}
          </div>
        )}
        {view.keepers.length > 0 && <p className="muted small">Vs price: points above or below the average player sold at the same price. Kept by: the owner who had him in week 1.</p>}
        {view.value.length > 0 && (
          <section className="panel" aria-labelledby="value">
            <div className="section-head"><h2 id="value">Value for money</h2><p className="muted">Points per price point, at least five matches</p></div>
            <div className="scroll">
              <table className="table">
                <thead><tr><th scope="col">Player</th><th scope="col" className="num">Price</th><th scope="col" className="num">Points</th><th scope="col" className="num">Per price point</th></tr></thead>
                <tbody>
                  {view.value.map((r) => (
                    <tr key={r.id}><th scope="row"><Link href={`/players/${r.id}`}>{r.name}</Link></th>
                      <td className="num">{r.price}</td><td className="num">{pts(r.total)}</td>
                      <td className="num strong">{Math.round(r.perPrice ?? 0)}</td></tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}
      </div>
    </>
  );
}
