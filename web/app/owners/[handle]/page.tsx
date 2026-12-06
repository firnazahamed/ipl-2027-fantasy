import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { OwnerCareer } from "@/components/career";
import { career, seasonFacts } from "@/lib/career";
import { getAllBundles, getHonours, getPastStandings } from "@/lib/data";
import { select } from "@/lib/rest";

export const revalidate = 300;
type Props = { params: Promise<{ handle: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return { title: decodeURIComponent((await params).handle) };
}

export default async function OwnerRoute({ params }: Props) {
  const handle = decodeURIComponent((await params).handle);
  const [owner] = await select<{ handle: string }>("owners", { select: "handle", eq: { handle } });
  if (!owner) notFound();
  const [bundles, honours, past] = await Promise.all([getAllBundles(), getHonours(), getPastStandings()]);
  return <OwnerCareer owner={owner.handle} c={career(owner.handle, seasonFacts(bundles, past), honours)} />;
}
