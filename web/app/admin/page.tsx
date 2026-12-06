import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ActionButton } from "@/components/ActionButton";
import { AdminTrade } from "@/components/AdminTrade";
import { AdminAdjust, AdminPool, AdminViewSwitch, type AdjustmentRow } from "@/components/AdminTools";
import { me, rpc } from "@/lib/auth";
import type { Lineup, SeasonOwner } from "@/lib/data";
import { liveSeason, tradeOptions, tradesFor, weekStates } from "@/lib/owner";
import { select } from "@/lib/rest";
import { restoreSub, undoSub } from "../me/actions";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Admin" };

type Override = { season: number; week_no: number; owner: string; player_id: string };

export default async function Admin() {
  const who = await me();
  if (!who?.admin) redirect("/me");
  const season = await liveSeason();
  if (!season) return <><header className="page-head"><h1>Admin</h1><p className="hero-sub">No season is open.</p></header></>;
  const [weeks, pending, recent, lineups, overrides, owners, players, seasonOwners, adjustments] = await Promise.all([
    weekStates(season.year),
    tradesFor(season.year, { status: "proposed" }),
    tradesFor(season.year),
    select<Lineup>("lineups", { eq: { season: season.year }, fresh: true }),
    select<Override>("sub_overrides", { eq: { season: season.year }, fresh: true }),
    rpc<{ handle: string; email: string | null; signed_in: boolean }[]>("owner_accounts", {}),
    select<{ id: string; name: string }>("players", { select: "id,name" }),
    select<SeasonOwner>("season_owners", { eq: { season: season.year }, fresh: true }),
    select<AdjustmentRow>("point_adjustments", { select: "id,owner,delta,reason,created_at", eq: { season: season.year }, order: ["created_at.desc"], fresh: true }),
  ]);
  const names = new Map(players.map((p) => [p.id, p.name]));
  const open = weeks.filter((w) => w.open).map((w) => ({ week: w.week, label: w.label }));
  const locked = weeks.filter((w) => !w.open).map((w) => w.week);
  const subWeeks = locked.slice(-2);
  const subs = lineups.filter((l) => l.slot === "SUB" && subWeeks.includes(l.week_no));
  // The pool as it stands for the next open week (or the last week, once all have locked).
  const poolWeek = open[0]?.week ?? weeks.at(-1)?.week ?? 1;
  const market = await tradeOptions(season.year, poolWeek);

  return (
    <>
      <header className="page-head"><p className="crumb"><Link href="/me">My team</Link></p><h1>Admin</h1>
        <p className="hero-sub">{season.year}: trades waiting for you, bench subs, the unsold pool, points corrections, and who has signed in.</p>
        <AdminViewSwitch /></header>
      <div className="stack">
        <section className="panel" aria-labelledby="ad-trades">
          <div className="section-head"><h2 id="ad-trades">Trades waiting</h2><p className="muted">{pending.length || "None"}</p></div>
          {pending.map((t) => (
            <div key={t.id} className="admin-row">
              <p><strong>{t.proposer}</strong>: <span className="in">In</span> {t.inName} <span className="out">Out</span> {t.outName}
                <span className="muted"> · {t.kind === "injury" ? "injury replacement" : "from the pool"}, from week {t.week_no}</span>
                {t.note && <span className="muted small"> · “{t.note}”</span>}</p>
              {t.inId.startsWith("x-") && <p className="muted small">{t.inName} is new to the site, typed in by {t.proposer}. Check the spelling
                matches ESPNcricinfo: the scoring job links him to his ESPN record by name the first time he plays.</p>}
              <AdminTrade id={t.id} week={t.week_no} weeks={open} />
            </div>
          ))}
        </section>
        <section className="panel" aria-labelledby="ad-subs">
          <div className="section-head"><h2 id="ad-subs">Bench subs</h2><p className="muted">Made by the scoring job in the last two locked weeks</p></div>
          {subs.length === 0 && overrides.length === 0 && <p className="muted">No substitutions yet.</p>}
          <ul className="admin-subs">
            {subs.map((l) => (
              <li key={`${l.week_no}-${l.owner}-${l.player_id}`}>
                <span>W{l.week_no} · {l.owner}: {names.get(l.player_id) ?? l.player_id} came in</span>
                <ActionButton label="Undo" run={undoSub.bind(null, season.year, l.week_no, l.owner, l.player_id)} />
              </li>
            ))}
            {overrides.map((o) => (
              <li key={`o-${o.week_no}-${o.owner}-${o.player_id}`} className="muted">
                <span>W{o.week_no} · {o.owner}: {names.get(o.player_id) ?? o.player_id} undone</span>
                <ActionButton label="Allow again" run={restoreSub.bind(null, season.year, o.week_no, o.owner, o.player_id)} />
              </li>
            ))}
          </ul>
        </section>
        <section className="panel" aria-labelledby="ad-pool">
          <div className="section-head"><h2 id="ad-pool">Unsold pool</h2><p className="muted">Owners can trade for anyone in it</p></div>
          <AdminPool year={season.year} pool={market.pool} others={market.others} />
        </section>
        <section className="panel" aria-labelledby="ad-adjust">
          <div className="section-head"><h2 id="ad-adjust">Points corrections</h2><p className="muted">Penalties or fixes, added to an owner&apos;s total</p></div>
          <AdminAdjust year={season.year} owners={seasonOwners.map((o) => o.owner).sort()} rows={adjustments} />
        </section>
        <section className="panel" aria-labelledby="ad-owners">
          <div className="section-head"><h2 id="ad-owners">Owners</h2><p className="muted">Pick a lineup for someone, or check who has signed in</p></div>
          <table className="table">
            <thead><tr><th scope="col">Owner</th><th scope="col">Google account</th><th scope="col">Signed in</th><th scope="col"><span className="sr-only">Lineup</span></th></tr></thead>
            <tbody>
              {owners.sort((a, b) => a.handle.localeCompare(b.handle)).map((o) => (
                <tr key={o.handle}><th scope="row">{o.handle}</th><td>{o.email ?? <span className="down">missing</span>}</td>
                  <td>{o.signed_in ? "Yes" : <span className="muted">Not yet</span>}</td>
                  <td>{open[0] && <Link href={`/me/lineup?week=${open[0].week}&owner=${o.handle}`}>Pick week {open[0].week}</Link>}</td></tr>
              ))}
            </tbody>
          </table>
          <p className="muted small">Add or change an email in Supabase (Table Editor, owners, email).</p>
        </section>
        <section className="panel" aria-labelledby="ad-log">
          <div className="section-head"><h2 id="ad-log">All trades this season</h2></div>
          <table className="table">
            <tbody>
              {recent.filter((t) => t.status !== "proposed").slice(0, 30).map((t) => (
                <tr key={t.id}><td>{t.proposer}</td><td><span className="in">In</span> {t.inName}</td><td><span className="out">Out</span> {t.outName}</td>
                  <td>W{t.week_no}</td><td>{t.status}</td></tr>
              ))}
            </tbody>
          </table>
        </section>
      </div>
    </>
  );
}
