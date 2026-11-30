import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { UnsoldBody } from "@/components/market";
import { getMarketYears, getSeasonBundle, getSeasonPlayers } from "@/lib/data";
import { unsoldView } from "@/lib/market";
import { parseYear } from "../../_lib/season";

export const revalidate = 300;
type Props = { params: Promise<{ year: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return { title: `${(await params).year} unsold players` };
}

export default async function Route({ params }: Props) {
  const year = parseYear((await params).year);
  const [bundle, years] = await Promise.all([getSeasonBundle(year), getMarketYears()]);
  if (!bundle || !years.all.includes(year)) notFound();
  return <UnsoldBody view={unsoldView(bundle, await getSeasonPlayers(year))} years={years.all} />;
}
