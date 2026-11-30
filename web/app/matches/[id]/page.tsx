import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { MatchBody } from "@/components/pages";
import { getSeasonBundle, type Match } from "@/lib/data";
import { select } from "@/lib/rest";
import { matchView } from "@/lib/views";

export const revalidate = 300;
type Props = { params: Promise<{ id: string }> };

async function findMatch(id: string) {
  if (!/^\d+$/.test(id)) return null;
  const [m] = await select<Match>("matches", { eq: { id } });
  return m ?? null;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const m = await findMatch((await params).id);
  return { title: m ? `${m.season} match ${m.match_no}` : "Match" };
}

export default async function MatchRoute({ params }: Props) {
  const m = await findMatch((await params).id);
  const bundle = m ? await getSeasonBundle(m.season) : null;
  const view = m && bundle ? matchView(bundle, m.id) : null;
  if (!view) notFound();
  return <MatchBody view={view} />;
}
