import { notFound } from "next/navigation";
import { SeasonPage } from "@/components/season";
import { getSeasonBundle, getSeasons } from "@/lib/data";
import { recentResults, seasonView, topScorers } from "@/lib/views";

export async function SeasonScreen({ year }: { year: number }) {
  const [bundle, seasons] = await Promise.all([getSeasonBundle(year), getSeasons()]);
  if (!bundle) notFound();
  return (
    <SeasonPage view={seasonView(bundle)} results={recentResults(bundle, 4)} leaders={topScorers(bundle, 8)}
      years={seasons.map((s) => s.year)} />
  );
}

export function parseYear(raw: string): number {
  const y = Number(raw);
  if (!Number.isInteger(y) || y < 2000 || y > 2100) notFound();
  return y;
}
