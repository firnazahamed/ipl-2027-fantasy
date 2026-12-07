import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PointsBody } from "@/components/points";
import { getSeasonBundle } from "@/lib/data";
import { pointsView } from "@/lib/points";
import { misses } from "@/lib/yours";
import { parseYear } from "../../_lib/season";

export const revalidate = 300;
type Props = { params: Promise<{ year: string }>; searchParams: Promise<{ owner?: string; vs?: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return { title: `${(await params).year} points` };
}

export default async function PointsRoute({ params, searchParams }: Props) {
  const year = parseYear((await params).year);
  const bundle = await getSeasonBundle(year);
  if (!bundle) notFound();
  const q = await searchParams;
  return <PointsBody view={pointsView(bundle, q.owner, q.vs)} misses={misses(bundle)} />;
}
