"use client";

import { useMemo, useState, useTransition } from "react";
import { proposeNewPlayer, proposeTrade, type Result } from "@/app/me/actions";
import { IPL_TEAMS, TeamTag } from "@/components/TeamTag";

type Opt = { id: string; name: string; team: string | null; role: string | null; overseas: boolean; points: number; price?: number | null };

export function TradeForm({ year, weeks, mine, pool, others }:
  { year: number; weeks: { week: number; label: string }[]; mine: Opt[]; pool: Opt[]; others: Opt[] }) {
  const [week, setWeek] = useState(weeks[0]?.week ?? 1);
  const [kind, setKind] = useState<"unsold" | "injury">("unsold");
  const [out, setOut] = useState("");
  const [inn, setIn] = useState("");
  const [q, setQ] = useState("");
  const [note, setNote] = useState("");
  const [typed, setTyped] = useState(false);   // the player isn't on the site: type him in
  const [nw, setNw] = useState({ name: "", team: "", role: "", overseas: false });
  const [result, setResult] = useState<Result | null>(null);
  const [pending, start] = useTransition();
  const list = kind === "unsold" ? pool : [...pool, ...others];
  const shown = useMemo(() => {
    const w = q.toLowerCase().trim();
    return list.filter((p) => !w || p.name.toLowerCase().includes(w) || (p.team ?? "").toLowerCase() === w).slice(0, 40);
  }, [list, q]);
  const pick = list.find((p) => p.id === inn);
  const ready = out && week && (typed ? nw.name.trim().length >= 3 && nw.role : inn);
  const send = () => start(async () => setResult(typed
    ? await proposeNewPlayer(year, week, out, kind, note, nw)
    : await proposeTrade(year, week, out, inn, kind, note)));

  return (
    <form className="trade-form" onSubmit={(e) => { e.preventDefault(); send(); }}>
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
        <legend>Player in {typed ? (nw.name.trim() && <span className="muted">: {nw.name.trim()} (new)</span>) : pick && <span className="muted">: {pick.name}</span>}</legend>
        {!typed ? (<>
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
                  <td>{p.team ? <TeamTag team={p.team} /> : "–"}</td>
                  <td>{p.role ?? "–"}</td>
                  <td className="num">{p.points.toLocaleString("en-IN")}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {list.length > shown.length && <p className="muted small">Showing {shown.length} of {list.length}. Search to narrow it down.</p>}
          <p className="small">Not in the list? A new signing, say: <button type="button" className="linkish" onClick={() => { setTyped(true); setIn(""); setResult(null); }}>add him by name</button>.</p>
        </>) : (<>
          <p className="muted small">He&apos;s added as a new player. Spell his name as ESPNcricinfo does, so his points are picked up the first time he plays.</p>
          <div className="calc-fields">
            <label className="field"><span>Full name</span>
              <input type="text" value={nw.name} onChange={(e) => setNw({ ...nw, name: e.target.value })} maxLength={60} autoComplete="off" placeholder="e.g. Corbin Bosch" required />
            </label>
            <label className="field"><span>IPL team</span>
              <select value={nw.team} onChange={(e) => setNw({ ...nw, team: e.target.value })}>
                <option value="">Choose…</option>
                {IPL_TEAMS.map((t) => <option key={t} value={t}>{t}</option>)}
              </select>
            </label>
            <label className="field"><span>Role</span>
              <select value={nw.role} onChange={(e) => setNw({ ...nw, role: e.target.value })} required>
                <option value="">Choose…</option>
                <option value="BAT">Batter</option><option value="BOWL">Bowler</option>
                <option value="AR">All-rounder</option><option value="WK">Wicket-keeper</option>
              </select>
            </label>
            <label className="field check-field">
              <input type="checkbox" checked={nw.overseas} onChange={(e) => setNw({ ...nw, overseas: e.target.checked })} /><span>Overseas player</span>
            </label>
          </div>
          <p className="small"><button type="button" className="linkish" onClick={() => { setTyped(false); setResult(null); }}>Back to the list</button></p>
        </>)}
      </fieldset>
      <label className="field"><span>Note for the admin (optional)</span>
        <input type="text" value={note} onChange={(e) => setNote(e.target.value)} maxLength={200} placeholder="e.g. ruled out for the season" />
      </label>
      <button type="submit" className="primary" disabled={!ready || pending}>{pending ? "Sending…" : "Send for approval"}</button>
      {result && <p className={result.ok ? "result ok" : "result bad"} role="status">{result.ok ? result.message : result.error}</p>}
    </form>
  );
}
