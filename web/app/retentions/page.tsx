import type { Metadata } from "next";
import { RetentionsBody } from "@/components/Retentions";
import { retentionView } from "@/lib/retentions";

export const revalidate = 300;

export async function generateMetadata(): Promise<Metadata> {
  const v = await retentionView();
  return { title: v ? `${v.to} retentions` : "Retentions" };
}

export default async function RetentionsRoute() {
  return <RetentionsBody view={await retentionView()} />;
}
