import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { StatsBody } from "@/components/market";
import { getMarketYears, getSeasonBundle, getSeasonPlayers } from "@/lib/data";
import { statsView } from "@/lib/market";
import { parseYear } from "../../_lib/season";

export const revalidate = 300;
type Props = { params: Promise<{ year: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return { title: `${(await params).year} statistics` };
}

export default async function Route({ params }: Props) {
  const year = parseYear((await params).year);
  const [bundle, years] = await Promise.all([getSeasonBundle(year), getMarketYears()]);
  if (!bundle || !years.priced.includes(year)) notFound();
  return <StatsBody view={statsView(bundle, await getSeasonPlayers(year))} years={years.priced} />;
}
