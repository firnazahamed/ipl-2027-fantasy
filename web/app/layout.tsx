import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { Archivo, Instrument_Sans } from "next/font/google";
import { Shell } from "@/components/Shell";
import { getMarketYears, getSeasons } from "@/lib/data";
import { HEAD_SCRIPT } from "@/lib/viewer";
import "./globals.css";

// Archivo narrowed (wdth axis) for headlines and scoreboard numbers; Instrument Sans for everything else.
const display = Archivo({ subsets: ["latin"], axes: ["wdth"], variable: "--font-display" });
const body = Instrument_Sans({ subsets: ["latin"], variable: "--font-body" });

export const metadata: Metadata = {
  title: { default: "Summer is Coming", template: "%s | Summer is Coming" },
  description: "The Summer is Coming fantasy cricket league: table, squads, matches and honours.",
};
export const viewport: Viewport = { themeColor: "#f7f9f6", colorScheme: "light" };

export default async function RootLayout({ children }: { children: ReactNode }) {
  const [seasons, market] = await Promise.all([getSeasons(), getMarketYears()]);
  const years = seasons.map((s) => s.year);
  return (
    <html lang="en" className={`${display.variable} ${body.variable}`} suppressHydrationWarning>
      <head>
        {/* Picks out the signed-in owner's rows before the first paint (lib/viewer.ts). */}
        <script dangerouslySetInnerHTML={{ __html: HEAD_SCRIPT }} />
      </head>
      <body>
        <Shell years={years} market={market}>{children}</Shell>
      </body>
    </html>
  );
}
