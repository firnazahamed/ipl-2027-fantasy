import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { Barlow_Condensed, IBM_Plex_Sans } from "next/font/google";
import { Shell } from "@/components/Shell";
import { getSeasons } from "@/lib/data";
import "./globals.css";

const display = Barlow_Condensed({ subsets: ["latin"], weight: ["600", "700", "800"], variable: "--font-display" });
const body = IBM_Plex_Sans({ subsets: ["latin"], weight: ["400", "500", "600", "700"], variable: "--font-body" });

export const metadata: Metadata = {
  title: { default: "Summer is Coming", template: "%s | Summer is Coming" },
  description: "The Summer is Coming fantasy cricket league: table, squads, matches and honours.",
};
export const viewport: Viewport = { themeColor: "#0d1526", colorScheme: "dark" };

export default async function RootLayout({ children }: { children: ReactNode }) {
  const years = (await getSeasons()).map((s) => s.year);
  return (
    <html lang="en" className={`${display.variable} ${body.variable}`}>
      <body>
        <Shell years={years}>{children}</Shell>
      </body>
    </html>
  );
}
