import { notFound, redirect } from "next/navigation";
import { getCurrentYear } from "@/lib/data";

export default async function Matches() {
  const year = await getCurrentYear();
  if (!year) notFound();
  redirect(`/${year}/matches`);
}
