"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import type { Role } from "@/lib/data";
import type { IndexRow } from "@/lib/profile";

const ROLES: { key: Role | ""; label: string }[] = [
  { key: "", label: "All" }, { key: "BAT", label: "Batters" }, { key: "WK", label: "Keepers" },
  { key: "AR", label: "All-rounders" }, { key: "BOWL", label: "Bowlers" },
];
const SHOW = 60;
const fold = (s: string) => s.toLowerCase().normalize("NFD").replace(/[^a-z0-9 ]/g, "");

export function PlayerSearch({ rows, colours, latest }: { rows: IndexRow[]; colours: Record<string, string>; latest: number }) {
  const [q, setQ] = useState("");
  const [role, setRole] = useState<Role | "">("");
  const [team, setTeam] = useState("");
  const [owned, setOwned] = useState(false);
  const teams = useMemo(() => [...new Set(rows.map((r) => r.team).filter(Boolean) as string[])].sort(), [rows]);
  const hits = useMemo(() => {
    const words = fold(q).split(/\s+/).filter(Boolean);
    return rows.filter((r) => (!role || r.role === role) && (!team || r.team === team) && (!owned || (r.owner && r.latestYear === latest))
      && words.every((w) => fold(r.name).split(" ").some((part) => part.startsWith(w))));
  }, [rows, q, role, team, owned]);

  return (
    <div className="search">
      <div className="search-bar">
        <label className="field search-field">
          <span>Find a player</span>
          <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Name, e.g. kohli" autoComplete="off" />
        </label>
        <label className="field">
          <span>Team</span>
          <select value={team} onChange={(e) => setTeam(e.target.value)}>
            <option value="">Any</option>
            {teams.map((t) => <option key={t}>{t}</option>)}
          </select>
        </label>
        <label className="check"><input type="checkbox" checked={owned} onChange={(e) => setOwned(e.target.checked)} /><span>Owned in {latest}</span></label>
      </div>
      <nav className="season-tabs" aria-label="Role">
        {ROLES.map((r) => (
          <button key={r.key} type="button" aria-pressed={role === r.key} onClick={() => setRole(r.key)}>{r.label}</button>
        ))}
      </nav>
      <p className="muted small" aria-live="polite">{hits.length} player{hits.length === 1 ? "" : "s"}{hits.length > SHOW ? `, showing the first ${SHOW}` : ""}</p>
      <div className="scroll">
        <table className="table search-table">
          <thead><tr>
            <th scope="col">Player</th><th scope="col">Team</th><th scope="col">Role</th>
            <th scope="col" className="num">Latest season</th><th scope="col">Owner</th><th scope="col" className="num">All seasons</th>
          </tr></thead>
          <tbody>
            {hits.slice(0, SHOW).map((r) => (
              <tr key={r.id}>
                <th scope="row"><Link href={`/players/${r.id}`}>{r.name}</Link>{r.overseas && <span className="os" title="Overseas"> ✈</span>}</th>
                <td>{r.team ? <span className={`team-tag team-${r.team.toLowerCase()}`}>{r.team}</span> : "–"}</td>
                <td>{r.role ?? "–"}</td>
                <td className="num">{r.latestYear ? <>{r.latestPoints.toLocaleString("en-IN")} <span className="muted small">{r.latestYear}</span></> : "–"}</td>
                <td>{r.owner ? <span className="who"><span className="swatch" style={{ background: colours[r.owner] ?? "#93A0B8" }} aria-hidden />{r.owner}</span> : <span className="muted">–</span>}</td>
                <td className="num strong">{r.career.toLocaleString("en-IN")}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {hits.length === 0 && <p className="muted">No player matches. Try part of a surname.</p>}
    </div>
  );
}
