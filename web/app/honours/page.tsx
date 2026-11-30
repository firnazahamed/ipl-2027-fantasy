import type { Metadata } from "next";
import { HonoursBody } from "@/components/pages";
import { getAllBundles, getHonours, getPastStandings } from "@/lib/data";
import { records, titleTable } from "@/lib/views";

export const revalidate = 300;
export const metadata: Metadata = { title: "Honours" };

export default async function HonoursRoute() {
  const [honours, bundles, past] = await Promise.all([getHonours(), getAllBundles(), getPastStandings()]);
  return <HonoursBody honours={honours} titles={titleTable(honours)} records={records(bundles)} past={past}
    years={bundles.map((b) => b.season.year).sort((a, c) => c - a)} />;
}
