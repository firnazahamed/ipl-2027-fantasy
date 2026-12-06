import { notFound, redirect } from "next/navigation";
import { getCurrentYear } from "@/lib/data";

export default async function Points({ searchParams }: { searchParams: Promise<{ owner?: string; vs?: string }> }) {
  const year = await getCurrentYear();
  if (!year) notFound();
  const q = new URLSearchParams(Object.entries(await searchParams).filter(([, v]) => typeof v === "string") as [string, string][]);
  redirect(`/${year}/points${q.size ? `?${q}` : ""}`);
}
