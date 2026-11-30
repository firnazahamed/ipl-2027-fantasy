import { notFound, redirect } from "next/navigation";
import { getCurrentYear, getSeasonBundle } from "@/lib/data";

export const revalidate = 300;

/** Squads for the current week: the latest week that has lineups. */
export default async function Squads() {
  const year = await getCurrentYear();
  const bundle = year ? await getSeasonBundle(year) : null;
  if (!bundle) notFound();
  const week = Math.max(0, ...bundle.lineups.map((l) => l.week_no)) || bundle.weeks[0]?.week_no;
  if (!week) notFound();
  redirect(`/${year}/week/${week}`);
}
