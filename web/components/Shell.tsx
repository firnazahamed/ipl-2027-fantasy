import Link from "next/link";
import type { ReactNode } from "react";
import { ownerColour } from "@/lib/format";
import { MainNav } from "./MainNav";
import { DeadlineBanner } from "./Viewer";

export function Shell({ years, market, children }: { years: number[]; market: { all: number[]; priced: number[] }; children: ReactNode }) {
  return (
    <>
      <header className="masthead">
        <div className="masthead-inner">
          <Link href="/" className="wordmark" aria-label="Summer is Coming, home">
            Summer is Coming
          </Link>
          <MainNav years={years} market={market} />
        </div>
      </header>
      <div className="shell">
        <DeadlineBanner />
        <main>{children}</main>
        <footer className="footer">
          <span className="footer-label">Seasons</span>
          {years.map((y) => (
            <Link key={y} href={`/${y}`}>{y}</Link>
          ))}
        </footer>
      </div>
    </>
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
