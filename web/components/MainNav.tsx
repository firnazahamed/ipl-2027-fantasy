"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

// Each link is current for its own page and the same page in any season (/2026/points).
const LINKS: { href: string; label: string; match: RegExp }[] = [
  { href: "/", label: "Table", match: /^\/(\d{4})?$/ },
  { href: "/points", label: "Points", match: /^\/(\d{4}\/)?points/ },
  { href: "/matches", label: "Matches", match: /^\/((\d{4}\/)?matches)/ },
  { href: "/squads", label: "Squads", match: /^\/(squads|\d{4}\/week)/ },
  { href: "/trades", label: "Trades", match: /^\/(\d{4}\/)?trades/ },
  { href: "/unsold", label: "Unsold", match: /^\/(\d{4}\/)?unsold/ },
  { href: "/players", label: "Players", match: /^\/players/ },
  { href: "/stats", label: "Stats", match: /^\/(\d{4}\/)?stats/ },
  { href: "/honours", label: "Honours", match: /^\/(honours|owners)/ },
  { href: "/calculator", label: "Calculator", match: /^\/calculator/ },
];

export function MainNav() {
  const path = usePathname() ?? "/";
  const me = /^\/(me|admin)/.test(path);
  return (
    <>
      <nav aria-label="Main" className="main-nav">
        {LINKS.map((l) => (
          <Link key={l.href} href={l.href} aria-current={l.match.test(path) ? "page" : undefined}>{l.label}</Link>
        ))}
      </nav>
      <Link href="/me" className="nav-me" aria-current={me ? "page" : undefined}>My team</Link>
    </>
  );
}
