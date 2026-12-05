import Link from "next/link";
import type { ReactNode } from "react";
import { ownerColour } from "@/lib/format";

export function Shell({ years, children }: { years: number[]; children: ReactNode }) {
  return (
    <div className="shell">
      <header className="masthead">
        <Link href="/" className="wordmark" aria-label="Summer is Coming, home">
          Summer is Coming
        </Link>
        <nav aria-label="Main" className="main-nav">
          <Link href="/">Table</Link>
          <Link href="/points">Points</Link>
          <Link href="/matches">Matches</Link>
          <Link href="/squads">Squads</Link>
          <Link href="/trades">Trades</Link>
          <Link href="/unsold">Unsold</Link>
          <Link href="/players">Players</Link>
          <Link href="/stats">Stats</Link>
          <Link href="/honours">Honours</Link>
          <Link href="/calculator">Calculator</Link>
          <Link href="/me" className="nav-me">My team</Link>
        </nav>
      </header>
      <main>{children}</main>
      <footer className="footer">
        <span>Seasons</span>
        {years.map((y) => (
          <Link key={y} href={`/${y}`}>{y}</Link>
        ))}
      </footer>
    </div>
  );
}

export function Owner({ owner, team, size = "md" }: { owner: string; team?: string; size?: "md" | "lg" }) {
  return (
    <Link href={`/owners/${owner}`} className={`owner owner-${size}`}>
      <span className="swatch" style={{ background: ownerColour(owner) }} aria-hidden />
      <span className="owner-text">
        <span className="owner-name">{owner}</span>
        {team && <span className="owner-team">{team}</span>}
      </span>
    </Link>
  );
}

export function SeasonTabs({ years, active, base = "" }: { years: number[]; active: number; base?: string }) {
  return (
    <nav className="season-tabs" aria-label="Season">
      {years.map((y) => (
        <Link key={y} href={`/${y}${base}`} aria-current={y === active ? "page" : undefined}>{y}</Link>
      ))}
    </nav>
  );
}
