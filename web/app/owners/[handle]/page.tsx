import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { OwnerBody } from "@/components/pages";
import { getAllBundles, getHonours } from "@/lib/data";
import { select } from "@/lib/rest";
import { ownerSeasons } from "@/lib/views";

export const revalidate = 300;
type Props = { params: Promise<{ handle: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return { title: decodeURIComponent((await params).handle) };
}

export default async function OwnerRoute({ params }: Props) {
  const handle = decodeURIComponent((await params).handle);
  const [owner] = await select<{ handle: string }>("owners", { select: "handle", eq: { handle } });
  if (!owner) notFound();
  const [bundles, honours] = await Promise.all([getAllBundles(), getHonours()]);
  return <OwnerBody owner={owner.handle} seasons={ownerSeasons(bundles, owner.handle)} honours={honours} />;
}
