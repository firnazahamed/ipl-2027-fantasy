"use client";

import { useMemo, useState, useTransition } from "react";
import { proposeTrade, type Result } from "@/app/me/actions";

type Opt = { id: string; name: string; team: string | null; role: string | null; overseas: boolean; points: number; price?: number | null };

export function TradeForm({ year, weeks, mine, pool, others }:
  { year: number; weeks: { week: number; label: string }[]; mine: Opt[]; pool: Opt[]; others: Opt[] }) {
  const [week, setWeek] = useState(weeks[0]?.week ?? 1);
  const [kind, setKind] = useState<"unsold" | "injury">("unsold");
  const [out, setOut] = useState("");
  const [inn, setIn] = useState("");
  const [q, setQ] = useState("");
  const [note, setNote] = useState("");
  const [result, setResult] = useState<Result | null>(null);
  const [pending, start] = useTransition();
  const list = kind === "unsold" ? pool : [...pool, ...others];
  const shown = useMemo(() => {
    const w = q.toLowerCase().trim();
    return list.filter((p) => !w || p.name.toLowerCase().includes(w) || (p.team ?? "").toLowerCase() === w).slice(0, 40);
  }, [list, q]);
  const pick = list.find((p) => p.id === inn);
  const ready = out && inn && week;

  return (
    <form className="trade-form" onSubmit={(e) => { e.preventDefault(); start(async () => setResult(await proposeTrade(year, week, out, inn, kind, note))); }}>
      <fieldset className="panel">
        <legend>Trade</legend>
        <div className="calc-fields">
          <label className="field"><span>From week</span>
            <select value={week} onChange={(e) => setWeek(Number(e.target.value))}>
              {weeks.map((w) => <option key={w.week} value={w.week}>{w.label}</option>)}
            </select>
          </label>
          <label className="field"><span>Player out</span>
            <select value={out} onChange={(e) => setOut(e.target.value)} required>
              <option value="">Choose…</option>
              {mine.map((p) => <option key={p.id} value={p.id}>{p.name} ({p.role ?? "?"}{p.team ? `, ${p.team}` : ""})</option>)}
            </select>
          </label>
        </div>
        <div className="season-tabs" role="radiogroup" aria-label="Trade type">
          <button type="button" role="radio" aria-checked={kind === "unsold"} aria-pressed={kind === "unsold"} onClick={() => { setKind("unsold"); setIn(""); }}>From the unsold pool</button>
          <button type="button" role="radio" aria-checked={kind === "injury"} aria-pressed={kind === "injury"} onClick={() => { setKind("injury"); setIn(""); }}>Injury replacement</button>
        </div>
        <p className="muted small">{kind === "unsold"
          ? "The player you let go goes back into the pool."
          : "For an injured player: he leaves the league instead of going into the pool, and you can pick anyone not in a squad."}</p>
      </fieldset>
      <fieldset className="panel">
        <legend>Player in {pick && <span className="muted">: {pick.name}</span>}</legend>
        <label className="field search-field"><span>Search</span>
          <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Name or team, e.g. RCB" autoComplete="off" />
        </label>
        <div className="scroll">
          <table className="table pool-pick">
            <thead><tr><th scope="col"><span className="sr-only">Pick</span></th><th scope="col">Player</th><th scope="col">Team</th><th scope="col">Role</th><th scope="col" className="num">Points</th></tr></thead>
            <tbody>
              {shown.map((p) => (
                <tr key={p.id} className={p.id === inn ? "picked" : undefined} onClick={() => setIn(p.id)}>
                  <td><input type="radio" name="in" checked={p.id === inn} onChange={() => setIn(p.id)} aria-label={p.name} /></td>
                  <th scope="row">{p.name}{p.overseas && <span className="os"> ✈</span>}</th>
                  <td>{p.team ? <span className={`team-tag team-${p.team.toLowerCase()}`}>{p.team}</span> : "–"}</td>
                  <td>{p.role ?? "–"}</td>
                  <td className="num">{p.points.toLocaleString("en-IN")}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {list.length > shown.length && <p className="muted small">Showing {shown.length} of {list.length}. Search to narrow it down.</p>}
      </fieldset>
      <label className="field"><span>Note for the admin (optional)</span>
        <input type="text" value={note} onChange={(e) => setNote(e.target.value)} maxLength={200} placeholder="e.g. ruled out for the season" />
      </label>
      <button type="submit" className="primary" disabled={!ready || pending}>{pending ? "Sending…" : "Send for approval"}</button>
      {result && <p className={result.ok ? "result ok" : "result bad"} role="status">{result.ok ? result.message : result.error}</p>}
    </form>
  );
}
