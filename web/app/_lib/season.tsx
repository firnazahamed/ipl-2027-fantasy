import { notFound } from "next/navigation";
import { SeasonPage } from "@/components/season";
import { getPlayerImages, getSeasonBundle, getSeasons } from "@/lib/data";
import { pointsView } from "@/lib/points";
import { recentResults, seasonView, topScorers } from "@/lib/views";

export async function SeasonScreen({ year }: { year: number }) {
  const [bundle, seasons, images] = await Promise.all([getSeasonBundle(year), getSeasons(), getPlayerImages()]);
  if (!bundle) notFound();
  return (
    <SeasonPage view={seasonView(bundle)} race={pointsView(bundle)} results={recentResults(bundle, 4)}
      leaders={topScorers(bundle, 8)} images={images}
      years={seasons.map((s) => s.year)} />
  );
}

export function parseYear(raw: string): number {
  const y = Number(raw);
  if (!Number.isInteger(y) || y < 2000 || y > 2100) notFound();
  return y;
}
