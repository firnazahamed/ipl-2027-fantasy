"use client";

// The top of the home page for whoever is signed in: their place and gaps, their week, their lineup
// for the next deadline and their players on today. The admin view swaps it for the admin's to-dos.
// Signed out, it's one line inviting owners to sign in.
import Link from "next/link";
import { useEffect, useState } from "react";
import type { SeasonView } from "@/lib/views";
import type { OwnerExtra, PersonalBest } from "@/lib/yours";
import { istTime, ordinal, ownerColour, ownerStyle, pts } from "@/lib/format";
import { TeamLogo } from "./Crest";
import { untilText, useMeStatus, useNow, useViewer, ViewSwitch } from "./Viewer";

// Per-device choices: the rival you picked and the personal-best alerts you've dismissed.
const RIVAL = "sic-rival", SEEN = "sic-pb-seen";
const load = (k: string) => { try { return localStorage.getItem(k); } catch { return null; } };
const save = (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* private window */ } };

export function YourSeason({ view, extras }: { view: SeasonView; extras: Record<string, OwnerExtra> }) {
  const [seen, setSeen] = useState<string[] | null>(null);
  useEffect(() => {
    try { setSeen(JSON.parse(load(SEEN) ?? "[]")); } catch { setSeen([]); }
  }, []);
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
  const mine = extras[viewer.handle];
  const fresh = seen && mine ? mine.bests.filter((b) => !seen.includes(b.key)) : [];
  const dismiss = () => {
    const next = [...(seen ?? []), ...fresh.map((b) => b.key)].slice(-50);
    save(SEEN, JSON.stringify(next)); setSeen(next);
  };
  return (
    <section className="your" style={ownerStyle(viewer.handle)} aria-labelledby="your-title">
      <div className="your-head">
        <h2 id="your-title">{row?.logo ? <TeamLogo src={row.logo} size={30} /> : <span className="swatch" style={{ background: "var(--owner)" }} aria-hidden />}Your season</h2>
        <ViewSwitch viewer={viewer} />
      </div>
      {fresh.length > 0 && (
        <div className="your-pb" role="status">
          <ul>{fresh.map((b) => <li key={b.key}><BestLine b={b} /></li>)}</ul>
          <button type="button" className="ghost" onClick={dismiss}>Got it</button>
        </div>
      )}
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

const KIND = { match: "in one match", week: "in one week", run: "matches at the top of the table" } as const;

function BestLine({ b }: { b: PersonalBest }) {
  const what = b.kind === "run" ? `${b.value} ${KIND.run}` : `${pts(b.value)} points ${KIND[b.kind]}`;
  const prev = b.kind === "run" ? `${b.prev.value} matches` : pts(b.prev.value);
  return (
    <>
      <strong>New personal best: {what}</strong>, in {b.href ? <Link href={b.href}>{b.detail}</Link> : b.detail}.
      {b.prev.value > 0 ? ` Previous best: ${prev} in ${b.prev.detail}.` : " Your first long run at the top."}
      {b.league && <span className="your-record"> A league record.</span>}
    </>
  );
}

type Row = SeasonView["standings"][number];

/** The signed-in owner's rival and "points that got away", as panels beside the table (owner view only). */
export function YourPanels({ view, extras }: { view: SeasonView; extras: Record<string, OwnerExtra> }) {
  const viewer = useViewer();
  const [rivalPick, setRivalPick] = useState<string | null>(null);
  useEffect(() => setRivalPick(load(`${RIVAL}-${view.year}`)), [view.year]);
  if (view.status === "complete" || !viewer || viewer.mode === "admin" || view.matchesDone === 0) return null;
  const i = view.standings.findIndex((r) => r.owner === viewer.handle);
  const me = view.standings[i], mine = extras[viewer.handle];
  if (!me || !mine) return null;
  const rival = view.standings.find((r) => r.owner === rivalPick && r.owner !== me.owner)
    ?? view.standings[i - 1] ?? view.standings[i + 1];
  const pick = (o: string) => { save(`${RIVAL}-${view.year}`, o); setRivalPick(o); };
  return (
    <>
      {rival && extras[rival.owner] && <Rival view={view} me={me} rival={rival} mine={mine} theirs={extras[rival.owner]} onPick={pick} />}
      {mine.misses && mine.misses.weeks.length > 0 && <Misses year={view.year} m={mine.misses} />}
    </>
  );
}

function Rival({ view, me, rival, mine, theirs, onPick }:
  { view: SeasonView; me: Row; rival: Row; mine: OwnerExtra; theirs: OwnerExtra; onPick: (o: string) => void }) {
  const gap = rival.points - me.points;
  const finished = view.weeks.filter((w) => w.total > 0 && w.done === w.total).map((w) => w.week);
  const won = finished.filter((w) => (mine.weeks[w] ?? 0) > (theirs.weeks[w] ?? 0)).length;
  const lost = finished.filter((w) => (mine.weeks[w] ?? 0) < (theirs.weeks[w] ?? 0)).length;
  const cw = view.weeks.find((w) => w.week === view.currentWeek);
  const thisWeek = cw && cw.done > 0 && cw.done < cw.total ? cw.week : null;   // a week in play, with a match done
  const both = mine.finishes.filter((f) => theirs.finishes.some((t) => t.year === f.year));
  const above = both.filter((f) => f.rank < theirs.finishes.find((t) => t.year === f.year)!.rank).length;
  const name = rival.owner;
  return (
    <section className="panel your-panel your-rival" style={ownerStyle(me.owner)} aria-labelledby="rival-title">
      <div className="section-head">
        <h2 id="rival-title">Your rival</h2>
        <label className="sr-only" htmlFor="rival-pick">Pick your rival</label>
        <select id="rival-pick" value={name} onChange={(e) => onPick(e.target.value)}>
          {view.standings.filter((r) => r.owner !== me.owner).map((r) => <option key={r.owner} value={r.owner}>{r.owner}</option>)}
        </select>
      </div>
      <span className="your-big">
        {gap === 0 ? "Level" : pts(Math.abs(gap))}
        {gap !== 0 && <span className="of"> {gap > 0 ? "behind" : "ahead of"} <span className="who"><span className="swatch" style={{ background: ownerColour(name) }} aria-hidden />{name}</span></span>}
      </span>
      <span className="muted small">
        {gap >= 0 ? `${pts(gap + 1)} to pass them.` : `They need ${pts(-gap + 1)} to pass you.`}
        {thisWeek != null && ` Week ${thisWeek} so far: you ${pts(mine.weeks[thisWeek] ?? 0)}, ${name} ${pts(theirs.weeks[thisWeek] ?? 0)}.`}
      </span>
      <span className="muted small">
        {finished.length > 0 && `Weeks this season: you won ${won}, ${name} won ${lost}${won + lost < finished.length ? `, ${finished.length - won - lost} level` : ""}. `}
        {both.length > 0 && `Past seasons: you finished above ${name} ${above} of ${both.length} times.`}
      </span>
      <Link className="more" href={`/${view.year}/points?owner=${encodeURIComponent(me.owner)}&vs=${encodeURIComponent(name)}#h2h`}>Head to head</Link>
    </section>
  );
}

function Misses({ year, m }: { year: number; m: NonNullable<OwnerExtra["misses"]> }) {
  const w = m.weeks.at(-1)!;
  return (
    <section className="panel your-panel" aria-labelledby="miss-title">
      <div className="section-head"><h2 id="miss-title">Points that got away</h2><p className="muted">Week {w.week}</p></div>
      <span className="your-big">{pts(w.bench + w.captain)}<span className="of"> points</span></span>
      <span className="muted small">
        Bench: {pts(w.bench)}{w.benchTop ? `, most from ${w.benchTop.name} (${pts(w.benchTop.points)})` : ""}.{" "}
        {w.better ? `Captain: ${pts(w.captain)} more with ${w.better.c} as captain${w.better.vc ? ` and ${w.better.vc} as vice-captain` : ""}.`
          : "Captain: the best pick you could have made."}
      </span>
      <span className="muted small">
        This season: {pts(m.bench)} on the bench, {pts(m.captain)} from captain picks.
      </span>
      <Link className="more" href={`/${year}/points#misses`}>Everyone&apos;s</Link>
    </section>
  );
}
