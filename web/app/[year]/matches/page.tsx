import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { MatchListBody } from "@/components/pages";
import { getSeasonBundle } from "@/lib/data";
import { matchList } from "@/lib/views";
import { parseYear } from "../../_lib/season";

export const revalidate = 300;
type Props = { params: Promise<{ year: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return { title: `${(await params).year} matches` };
}

export default async function MatchesRoute({ params }: Props) {
  const year = parseYear((await params).year);
  const bundle = await getSeasonBundle(year);
  if (!bundle) notFound();
  return <MatchListBody year={year} weeks={matchList(bundle)} />;
}
