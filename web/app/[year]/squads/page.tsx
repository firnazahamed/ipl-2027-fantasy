import { notFound, redirect } from "next/navigation";
import { getSeasonBundle } from "@/lib/data";
import { parseYear } from "../../_lib/season";

export const revalidate = 300;
type Props = { params: Promise<{ year: string }> };

/** A season's squads: its latest week with lineups (the final week, for a finished season). */
export default async function SeasonSquads({ params }: Props) {
  const year = parseYear((await params).year);
  const bundle = await getSeasonBundle(year);
  if (!bundle) notFound();
  const week = Math.max(0, ...bundle.lineups.map((l) => l.week_no)) || bundle.weeks[0]?.week_no;
  if (!week) notFound();
  redirect(`/${year}/week/${week}`);
}
