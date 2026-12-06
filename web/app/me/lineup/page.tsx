import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { LineupPicker } from "@/components/LineupPicker";
import { me } from "@/lib/auth";
import { lineupPage, liveSeason, weekStates } from "@/lib/owner";
import { TeamTag } from "@/components/TeamTag";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Pick your lineup" };

export default async function LineupRoute({ searchParams }: { searchParams: Promise<{ week?: string; owner?: string }> }) {
  const q = await searchParams;
  const who = await me();
  if (!who?.handle) redirect("/me");
  const season = await liveSeason();
  if (!season) redirect("/me");
  const weeks = await weekStates(season.year);
  const week = weeks.find((w) => w.week === Number(q.week)) ?? weeks.find((w) => w.open);
  if (!week) redirect("/me");
  // The admin can pick for another owner (?owner=Srini).
  const owner = who.admin && q.owner ? q.owner : who.handle;
  const data = await lineupPage(season.year, owner, week.week);
  const r = season.rules?.lineup ?? {};
  const rules = { xi_size: r.xi_size ?? 11, max_overseas: r.max_overseas ?? 4, min_batters: r.min_batters ?? 6,
    min_bowlers: r.min_bowlers ?? 5, min_wicketkeepers: r.min_wicketkeepers ?? 1 };
  const locks = week.lockAt ? new Intl.DateTimeFormat("en-US", { weekday: "long", hour: "numeric", minute: "2-digit",
    timeZone: "America/Los_Angeles", timeZoneName: "short" }).format(new Date(week.lockAt)) : null;

  return (
    <>
      <header className="page-head">
        <p className="crumb"><Link href="/me">My team</Link></p>
        <h1>{week.label}{owner !== who.handle ? `: ${owner}` : ""}</h1>
        <p className="hero-sub">
          {week.open ? (locks ? `Locks ${locks}, when the week's first match starts.` : "Open.") : "Locked."}{" "}
          {data.sent ? "You've sent a lineup for this week; saving again replaces it." : "Starting from last week's XI."}
        </p>
        {data.fixtures.length > 0 && (
          <ul className="fixtures" aria-label="Matches per team this week">
            {data.fixtures.map(([team, n]) => (
              <li key={team} className={`g${Math.min(n, 3)}`}><TeamTag team={team} /><strong>{n}</strong></li>
            ))}
          </ul>
        )}
      </header>
      {data.squad.length === 0 ? <p className="muted">No squad on record for {owner} in {week.label}.</p> : (
        <LineupPicker year={season.year} week={week.week} squad={data.squad} initialXi={data.xi} initialC={data.captain}
          initialVc={data.vice} rules={rules} owner={owner !== who.handle ? owner : undefined} open={week.open} />
      )}
    </>
  );
}
