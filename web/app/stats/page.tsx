import { notFound, redirect } from "next/navigation";
import { getMarketYears } from "@/lib/data";

export default async function Latest() {
  const year = (await getMarketYears()).priced[0];
  if (!year) notFound();
  redirect(`/${year}/stats`);
}
