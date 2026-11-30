import { notFound } from "next/navigation";
import { getCurrentYear } from "@/lib/data";
import { SeasonScreen } from "./_lib/season";

export const revalidate = 300;

export default async function Home() {
  const year = await getCurrentYear();
  if (!year) notFound();
  return <SeasonScreen year={year} />;
}
