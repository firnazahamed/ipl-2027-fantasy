import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { TradeForm } from "@/components/TradeForm";
import { me } from "@/lib/auth";
import { lineupPage, liveSeason, tradeOptions, weekStates } from "@/lib/owner";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Propose a trade" };

export default async function TradeRoute() {
  const who = await me();
  if (!who?.handle) redirect("/me");
  const season = await liveSeason();
  if (!season) redirect("/me");
  const open = (await weekStates(season.year)).filter((w) => w.open);
  if (!open.length) {
    return (<><header className="page-head"><p className="crumb"><Link href="/me">My team</Link></p><h1>Propose a trade</h1>
      <p className="hero-sub">Every week has locked, so there&apos;s no week left for a trade to take effect.</p></header></>);
  }
  const [squad, options] = await Promise.all([lineupPage(season.year, who.handle, open[0].week), tradeOptions(season.year, open[0].week)]);
  const mine = squad.squad.map((p) => ({ id: p.id, name: p.name, team: p.team, role: p.role, overseas: p.overseas, points: p.seasonPoints }));
  return (
    <>
      <header className="page-head">
        <p className="crumb"><Link href="/me">My team</Link></p>
        <h1>Propose a trade</h1>
        <p className="hero-sub">Swap a player for one from the unsold pool, or replace an injured player. The admin approves each trade before it takes effect.</p>
      </header>
      <TradeForm year={season.year} weeks={open.map((w) => ({ week: w.week, label: w.label }))} mine={mine} pool={options.pool} others={options.others} />
    </>
  );
}
