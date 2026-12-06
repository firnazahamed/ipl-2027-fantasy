import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ProfileBody } from "@/components/players";
import { getAllBundles, getAllSeasonPlayers, getPlayerExtras, getPlayers } from "@/lib/data";
import { playerProfile } from "@/lib/profile";

export const revalidate = 300;
type Props = { params: Promise<{ id: string }> };
const valid = (id: string) => /^(\d+|x-[a-z0-9-]+)$/.test(id);

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const id = (await params).id;
  return { title: valid(id) ? (await getPlayers()).get(id) ?? "Player" : "Player" };
}

export default async function PlayerRoute({ params }: Props) {
  const id = (await params).id;
  if (!valid(id)) notFound();
  const [players, bundles, sp, extras] = await Promise.all([getPlayers(), getAllBundles(), getAllSeasonPlayers(), getPlayerExtras(id)]);
  const name = players.get(id);
  if (!name) notFound();
  return <ProfileBody p={playerProfile(id, name, bundles, sp, extras.history, extras.image)} />;
}
