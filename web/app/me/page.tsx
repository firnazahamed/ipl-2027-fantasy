import type { Metadata } from "next";
import Link from "next/link";
import { ActionButton } from "@/components/ActionButton";
import { LogoForm } from "@/components/LogoForm";
import { me } from "@/lib/auth";
import { liveSeason, tradesFor, weekStates } from "@/lib/owner";
import { select } from "@/lib/rest";
import { istTime } from "@/lib/format";
import { getTeamLogo, logoUrl, type SeasonOwner, type Lineup } from "@/lib/data";
import { cancelTrade } from "./actions";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "My team" };

const when = (iso: string | null) => iso ? istTime(iso) : "not set yet";

const STATUS: Record<string, string> = { proposed: "Waiting for the admin", completed: "Approved", declined: "Declined", cancelled: "Cancelled" };

export default async function MyTeam({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const error = (await searchParams).error;
  const who = await me();
  if (!who) {
    return (
      <>
        <header className="page-head"><h1>My team</h1>
          <p className="hero-sub">League members sign in to send their weekly lineup and trades. Everything else on the site is open to all.</p></header>
        {error === "signin" && <p className="result bad">Sign-in didn&apos;t finish. Try again.</p>}
        <a className="primary button-link" href="/auth/sign-in?next=/me">Sign in with Google</a>
      </>
    );
  }
  if (!who.handle) {
    return (
      <>
        <header className="page-head"><h1>My team</h1></header>
        <p className="result bad">{who.email ?? "This Google account"} isn&apos;t linked to an owner. Ask the admin to add it, then sign in again.</p>
        <form action="/auth/sign-out" method="post"><button type="submit">Sign out</button></form>
      </>
    );
  }

  const season = await liveSeason();
  if (!season) {
    return (<><header className="page-head"><h1>{who.handle}</h1><p className="hero-sub">No season is open yet. Lineups open once the draft is loaded.</p></header>
      <form action="/auth/sign-out" method="post"><button type="submit">Sign out</button></form></>);
  }
  const weeks = await weekStates(season.year);
  const openWeeks = weeks.filter((w) => w.open);
  const sent = await select<Lineup>("lineups", { eq: { season: season.year, owner: who.handle }, fresh: true });
  const trades = await tradesFor(season.year, { owner: who.handle });
  const [team] = await select<SeasonOwner>("season_owners", { eq: { season: season.year, owner: who.handle }, fresh: true });
  const current = team?.logo ? logoUrl(team.logo) : await getTeamLogo(season.year, who.handle);
  const crest = team ? await crestFor(team.team_name) : null;

  return (
    <>
      <header className="page-head">
        <h1>{who.handle}</h1>
        <p className="hero-sub">{season.year} season. Signed in as {who.email}.</p>
        <nav className="season-tabs" aria-label="Owner actions">
          <Link href="/me/trade">Propose a trade</Link>
          {who.admin && <Link href="/admin">Admin</Link>}
        </nav>
      </header>
      <div className="stack">
        <section className="panel" aria-labelledby="me-weeks">
          <div className="section-head"><h2 id="me-weeks">Lineups</h2><p className="muted">Each week locks at its first match</p></div>
          {openWeeks.length === 0 && <p className="muted">Every week has locked.</p>}
          <table className="table">
            <thead><tr><th scope="col">Week</th><th scope="col">Locks</th><th scope="col">Your lineup</th><th scope="col"><span className="sr-only">Action</span></th></tr></thead>
            <tbody>
              {weeks.map((w) => {
                const mine = sent.filter((l) => l.week_no === w.week);
                return (
                  <tr key={w.week}>
                    <th scope="row">{w.label}</th>
                    <td className={w.open ? undefined : "muted"}>{w.open ? when(w.lockAt) : "Locked"}</td>
                    <td>{mine.length ? <span className="up">Sent</span> : w.open ? <span className="down">Not sent</span> : <span className="muted">–</span>}</td>
                    <td>{w.open ? <Link href={`/me/lineup?week=${w.week}`}>{mine.length ? "Change" : "Pick"}</Link> : <Link href={`/${season.year}/week/${w.week}`}>View</Link>}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </section>
        <section className="panel" aria-labelledby="me-trades">
          <div className="section-head"><h2 id="me-trades">Your trades</h2><p className="muted">Trades take effect once the admin approves them</p></div>
          {trades.length === 0 ? <p className="muted">No trades yet. <Link href="/me/trade">Propose one</Link>.</p> : (
            <table className="table">
              <thead><tr><th scope="col">In</th><th scope="col">Out</th><th scope="col">From</th><th scope="col">Status</th><th scope="col"><span className="sr-only">Action</span></th></tr></thead>
              <tbody>
                {trades.map((t) => (
                  <tr key={t.id}>
                    <td><span className="in">In</span> {t.inName}</td><td><span className="out">Out</span> {t.outName}</td>
                    <td>Week {t.week_no}</td>
                    <td>{STATUS[t.status] ?? t.status}{t.decision_note && <span className="muted small"> ({t.decision_note})</span>}</td>
                    <td>{t.status === "proposed" && <ActionButton label="Cancel" run={cancelTrade.bind(null, t.id)} />}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
        {team && (
          <section className="panel" aria-labelledby="me-logo">
            <div className="section-head"><h2 id="me-logo">Team logo</h2><p className="muted">{team.team_name}, {season.year}</p></div>
            <LogoForm year={season.year} team={team.team_name} current={current} crest={crest} crestUrl={logoUrl(crest)} />
          </section>
        )}
        <form action="/auth/sign-out" method="post"><button type="submit">Sign out</button></form>
      </div>
    </>
  );
}

/** The league crest drawn for this team name (scripts/make_crests.py), if there is one. */
async function crestFor(team: string): Promise<string | null> {
  const slug = team.toLowerCase().replace(/[^a-z0-9]/g, "-").replace(/^-+|-+$/g, "").replace(/--/g, "-");
  const path = `crests/${slug}.svg`;
  const res = await fetch(logoUrl(path)!, { method: "HEAD", next: { revalidate: 3600 } }).catch(() => null);
  return res?.ok ? path : null;
}
