import type { Metadata } from "next";
import { parseYear, SeasonScreen } from "../_lib/season";

export const revalidate = 300;
type Props = { params: Promise<{ year: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return { title: (await params).year };
}

export default async function SeasonRoute({ params }: Props) {
  return <SeasonScreen year={parseYear((await params).year)} />;
}
