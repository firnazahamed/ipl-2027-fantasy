import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { TradesBody } from "@/components/market";
import { getMarketYears, getSeasonBundle, getTrades } from "@/lib/data";
import { tradesView } from "@/lib/market";
import { parseYear } from "../../_lib/season";

export const revalidate = 300;
type Props = { params: Promise<{ year: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return { title: `${(await params).year} trades` };
}

export default async function Route({ params }: Props) {
  const year = parseYear((await params).year);
  const [bundle, years] = await Promise.all([getSeasonBundle(year), getMarketYears()]);
  if (!bundle || !years.all.includes(year)) notFound();
  const { trades, items } = await getTrades(year);
  return <TradesBody view={tradesView(bundle, trades, items)} years={years.all} />;
}
