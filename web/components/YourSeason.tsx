"use client";

// The top of the home page for whoever is signed in: their place and gaps, their week, their lineup
// for the next deadline and their players on today. The admin view swaps it for the admin's to-dos.
// Signed out, it's one line inviting owners to sign in.
import Link from "next/link";
import type { SeasonView } from "@/lib/views";
import { istTime, ordinal, ownerStyle, pts } from "@/lib/format";
import { untilText, useMeStatus, useNow, useViewer, ViewSwitch } from "./Viewer";

export function YourSeason({ view }: { view: SeasonView }) {
  const viewer = useViewer();
  const s = useMeStatus();
  const now = useNow();
  if (view.status === "complete") return null;
  if (!viewer) {
    return (
      <p className="your-signin">
        League member? <a href={`/auth/sign-in?next=/${view.year}`}>Sign in</a> to see your place, your lineup deadline and your players on today, right here.
      </p>
    );
  }
  if (s && s.year !== view.year) return null;   // an older season's page

  const w = s?.week ?? null;
  const left = w?.lockAt ? Date.parse(w.lockAt) - now : null;
  const lock = w?.lockAt && left != null && left > 0 ? `locks in ${untilText(w.lockAt, now)} (${istTime(w.lockAt)})` : "open";

  if (viewer.mode === "admin") {
    const a = s?.adminInfo;
    return (
      <section className="your admin" aria-labelledby="your-title">
        <div className="your-head">
          <h2 id="your-title">Admin view</h2>
          <ViewSwitch viewer={viewer} />
        </div>
        {!a ? <p className="muted">{s === null ? <><a href={`/auth/sign-in?next=/${view.year}`}>Sign in again</a> to see the admin to-dos.</> : "Loading…"}</p> : (
          <div className="your-grid">
            <div className="your-cell">
              <span className="your-label">Trades waiting</span>
              <span className="your-big">{a.tradesWaiting}</span>
              {a.newPlayers > 0 && <span className="muted small">{a.newPlayers} new player{a.newPlayers > 1 ? "s" : ""} to check</span>}
            </div>
            {w && (
              <div className="your-cell wide">
                <span className="your-label">{w.label} lineups, {lock}</span>
                <span className="your-big">{a.owners - a.missing.length}<span className="of"> of {a.owners} sent</span></span>
                {a.missing.length > 0 && <span className="muted small">Not yet: {a.missing.join(", ")}</span>}
              </div>
            )}
            <div className="your-actions"><Link href="/admin" className="primary button-link">Open admin</Link></div>
          </div>
        )}
      </section>
    );
  }

  const i = view.standings.findIndex((r) => r.owner === viewer.handle);
  const row = view.standings[i];
  const above = i > 0 ? view.standings[i - 1] : null, below = view.standings[i + 1] ?? null;
  const lastWeek = row?.form.at(-1);
  const played = view.matchesDone > 0;
  return (
    <section className="your" style={ownerStyle(viewer.handle)} aria-labelledby="your-title">
      <div className="your-head">
        <h2 id="your-title"><span className="swatch" style={{ background: "var(--owner)" }} aria-hidden />Your season</h2>
        <ViewSwitch viewer={viewer} />
      </div>
      <div className="your-grid">
        {row && played && (
          <div className="your-cell">
            <span className="your-label">Place</span>
            <span className="your-big">{ordinal(row.rank)}<span className="of"> of {view.owners}</span></span>
            <span className="muted small">
              {above ? `${pts(above.points - row.points)} behind ${above.owner}` : "Leading"}
              {below ? `, ${pts(row.points - below.points)} ahead of ${below.owner}` : ""}
            </span>
          </div>
        )}
        {lastWeek && (
          <div className="your-cell">
            <span className="your-label">Week {lastWeek.week}</span>
            <span className="your-big">{pts(lastWeek.points)}</span>
            <span className="muted small">{ordinal(lastWeek.rank)} of {view.owners} that week</span>
          </div>
        )}
        {w && (
          <div className={`your-cell wide${!w.sent && left != null && left > 0 && left < 6 * 3600_000 ? " urgent" : ""}`}>
            <span className="your-label">{w.label} lineup, {lock}</span>
            {w.sent
              ? <span className="your-status"><span className="up">Sent</span> <Link href={`/me/lineup?week=${w.week}`}>Change it</Link></span>
              : <span className="your-status"><span className="down">Not sent</span> <Link href={`/me/lineup?week=${w.week}`} className="primary button-link">Pick lineup</Link></span>}
            {!w.sent && <span className="muted small">Miss it and last week&apos;s XI plays.</span>}
          </div>
        )}
        {s && s.today.length > 0 && (
          <div className="your-cell wide">
            <span className="your-label">Your players on today</span>
            <ul className="your-today">
              {s.today.map((p) => (
                <li key={p.id}>
                  <Link href={`/players/${p.id}`}>{p.name}</Link>
                  {p.slot && p.slot !== "XI" && <span className={`slot slot-${p.slot}`}>{p.slot === "BENCH" ? "Bench" : p.slot}</span>}
                  <span className="muted small"> {p.team} v {p.vs}{p.startsAt && p.status === "scheduled" ? `, ${istTime(p.startsAt, {})}` : p.status === "live" ? ", live now" : ""}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
        {s === undefined && <p className="muted small">Loading your lineup…</p>}
        {s === null && <p className="small"><a href={`/auth/sign-in?next=/${view.year}`}>Sign in again</a> to see your lineup and today&apos;s players.</p>}
      </div>
      <p className="your-links small"><Link href={`/owners/${viewer.handle}`}>Your owner page</Link> <Link href="/me">My team</Link>
        <Link href={`/${view.year}/points?owner=${encodeURIComponent(viewer.handle)}#race`}>Your points</Link></p>
    </section>
  );
}
