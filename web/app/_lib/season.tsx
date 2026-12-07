import { notFound } from "next/navigation";
import { SeasonPage } from "@/components/season";
import { seasonFacts } from "@/lib/career";
import { getAllBundles, getPastStandings, getPlayerImages, getSeasonBundle, getSeasons } from "@/lib/data";
import { pointsView } from "@/lib/points";
import { recentResults, seasonView, topScorers } from "@/lib/views";
import { ownerExtras } from "@/lib/yours";

export async function SeasonScreen({ year }: { year: number }) {
  const [bundle, seasons, images] = await Promise.all([getSeasonBundle(year), getSeasons(), getPlayerImages()]);
  if (!bundle) notFound();
  const view = seasonView(bundle);
  // The signed-in card only shows on a season still running; only then is the whole history needed.
  const extras = view.status === "complete" ? {}
    : await Promise.all([getAllBundles(), getPastStandings()]).then(([all, past]) => ownerExtras(bundle, seasonFacts(all, past)));
  return (
    <SeasonPage view={view} race={pointsView(bundle)} results={recentResults(bundle, 4)}
      leaders={topScorers(bundle, 8)} images={images} extras={extras}
      years={seasons.map((s) => s.year)} />
  );
}

export function parseYear(raw: string): number {
  const y = Number(raw);
  if (!Number.isInteger(y) || y < 2000 || y > 2100) notFound();
  return y;
}
