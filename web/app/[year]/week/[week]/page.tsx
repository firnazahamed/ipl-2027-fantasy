import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { SquadsBody } from "@/components/pages";
import { getSeasonBundle, getSeasonPlayers } from "@/lib/data";
import { benchSubs } from "@/lib/subs";
import { squadView } from "@/lib/views";
import { parseYear } from "../../../_lib/season";

export const revalidate = 300;
type Props = { params: Promise<{ year: string; week: string }>; searchParams: Promise<{ view?: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const p = await params;
  return { title: `${p.year} week ${p.week} squads` };
}

export default async function WeekRoute({ params, searchParams }: Props) {
  const p = await params;
  const year = parseYear(p.year), week = Number(p.week);
  const [bundle, sp] = await Promise.all([getSeasonBundle(year), getSeasonPlayers(year)]);
  if (!bundle || !bundle.weeks.some((w) => w.week_no === week)) notFound();
  const teams = new Map(sp.map((s) => [s.player_id, s.ipl_team]));
  // Subs need every player's role; seasons before 2026 only have roles for the unsold pool.
  const subs = sp.some((s) => s.sold_at_auction) ? benchSubs(bundle, sp, week) : undefined;
  return <SquadsBody year={year} view={squadView(bundle, week)} weeks={bundle.weeks.map((w) => w.week_no)}
    teams={teams} subs={subs} mode={(await searchParams).view === "compare" ? "compare" : "cards"} />;
}
