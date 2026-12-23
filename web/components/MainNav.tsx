"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useViewer } from "./Viewer";

// Each link is current for its own page and the same page in any season (/2026/points).
// `season`: the link stays in the season being viewed (/2024/... -> /2024/matches): "all" for pages every
// season has, "market"/"priced" for pages only seasons with a draft list (and prices) have.
const LINKS: { href: string; label: string; match: RegExp; season?: "all" | "market" | "priced" }[] = [
  { href: "/", label: "Table", match: /^\/(\d{4})?$/, season: "all" },
  { href: "/points", label: "Points", match: /^\/(\d{4}\/)?points/, season: "all" },
  { href: "/matches", label: "Matches", match: /^\/((\d{4}\/)?matches)/, season: "all" },
  { href: "/squads", label: "Squads", match: /^\/(squads|\d{4}\/(week|squads))/, season: "all" },
  { href: "/trades", label: "Trades", match: /^\/(\d{4}\/)?trades/, season: "market" },
  { href: "/unsold", label: "Unsold", match: /^\/(\d{4}\/)?unsold/, season: "market" },
  { href: "/players", label: "Players", match: /^\/players/ },
  { href: "/stats", label: "Stats", match: /^\/(\d{4}\/)?stats/, season: "priced" },
  { href: "/retentions", label: "Retentions", match: /^\/retentions/ },
  { href: "/honours", label: "Honours", match: /^\/(honours|owners)/ },
  { href: "/calculator", label: "Calculator", match: /^\/calculator/ },
];

export function MainNav({ years, market }: { years: number[]; market: { all: number[]; priced: number[] } }) {
  const path = usePathname() ?? "/";
  const y = Number(path.match(/^\/(\d{4})(?:\/|$)/)?.[1]);
  const has = { all: years, market: market.all, priced: market.priced };
  const viewer = useViewer();
  const href = (l: (typeof LINKS)[number]) => {
    const h = l.season && has[l.season].includes(y) ? (l.href === "/" ? `/${y}` : `/${y}${l.href}`) : l.href;
    // Signed-in owners land on the points page with their own line picked out.
    return l.href === "/points" && viewer?.mode === "owner" ? `${h}?owner=${encodeURIComponent(viewer.handle)}` : h;
  };
  const me = /^\/(me|admin)/.test(path);
  return (
    <>
      <nav aria-label="Main" className="main-nav">
        {LINKS.map((l) => (
          <Link key={l.href} href={href(l)} aria-current={l.match.test(path) ? "page" : undefined}>{l.label}</Link>
        ))}
      </nav>
      <Link href="/me" className="nav-me" aria-current={me ? "page" : undefined}>My team</Link>
    </>
  );
}
