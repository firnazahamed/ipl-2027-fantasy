import { notFound, redirect } from "next/navigation";
import { getCurrentYear } from "@/lib/data";

export default async function Points() {
  const year = await getCurrentYear();
  if (!year) notFound();
  redirect(`/${year}/points`);
}
