"use client";

// The admin page's tools: the unsold pool (add a player, edit one, take one out or put him back),
// points corrections, and the switch between the admin's own view and the admin view.
import { useMemo, useState, useTransition } from "react";
import { addPoolPlayer, adjustPoints, removeAdjustment, setPool, updatePlayer, type NewPlayer, type Result } from "@/app/me/actions";
import { IPL_TEAMS, TeamTag } from "./TeamTag";
import { ActionButton } from "./ActionButton";
import { useViewer, ViewSwitch } from "./Viewer";

export type PoolPlayer = { id: string; name: string; team: string | null; role: string | null; overseas: boolean;
  price: number | null; points: number; pool: boolean };

const ROLES = [["BAT", "Batter"], ["BOWL", "Bowler"], ["AR", "All-rounder"], ["WK", "Wicket-keeper"]] as const;

function Said({ r }: { r: Result | null }) {
  return r ? <span className={r.ok ? "result ok small" : "result bad small"} role="status">{r.ok ? r.message : r.error}</span> : null;
}

export function AdminViewSwitch() {
  const viewer = useViewer();
  if (!viewer?.admin) return null;
  return (
    <p className="admin-view">
      <ViewSwitch viewer={viewer} />
      <span className="muted small">{viewer.mode === "admin"
        ? "Admin view: the public pages show everyone the same, with your admin to-dos on the home page."
        : `${viewer.handle}'s view: the public pages pick out your rows, squad and lines.`}</span>
    </p>
  );
}

function PlayerFields({ v, set, withName = false }: { v: NewPlayer; set: (v: NewPlayer) => void; withName?: boolean }) {
  return (
    <div className="calc-fields">
      {withName && (
        <label className="field"><span>Full name</span>
          <input type="text" value={v.name} onChange={(e) => set({ ...v, name: e.target.value })} maxLength={60} autoComplete="off"
            placeholder="As ESPNcricinfo spells it" required />
        </label>
      )}
      <label className="field"><span>IPL team</span>
        <select value={v.team} onChange={(e) => set({ ...v, team: e.target.value })}>
          <option value="">Not known yet</option>
          {IPL_TEAMS.map((t) => <option key={t} value={t}>{t}</option>)}
        </select>
      </label>
      <label className="field"><span>Role</span>
        <select value={v.role} onChange={(e) => set({ ...v, role: e.target.value })} required>
          <option value="">Choose…</option>
          {ROLES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
        </select>
      </label>
      <label className="field"><span>Price (optional)</span>
        <input type="number" inputMode="decimal" min={0} step="any" value={v.price} onChange={(e) => set({ ...v, price: e.target.value })} />
      </label>
      <label className="field check-field">
        <input type="checkbox" checked={v.overseas} onChange={(e) => set({ ...v, overseas: e.target.checked })} /><span>Overseas player</span>
      </label>
    </div>
  );
}

const blank: NewPlayer = { name: "", team: "", role: "", overseas: false, price: "" };

function EditRow({ year, p, done }: { year: number; p: PoolPlayer; done: () => void }) {
  const [v, setV] = useState<NewPlayer>({ name: p.name, team: p.team ?? "", role: p.role ?? "", overseas: p.overseas, price: p.price?.toString() ?? "" });
  const [r, setR] = useState<Result | null>(null);
  const [pending, start] = useTransition();
  return (
    <tr className="editing">
      <td colSpan={6}>
        <form className="admin-edit" onSubmit={(e) => { e.preventDefault(); start(async () => { const x = await updatePlayer(year, p.id, v); setR(x); if (x.ok) done(); }); }}>
          <strong>{p.name}</strong>
          <PlayerFields v={v} set={setV} />
          <span className="action">
            <button type="submit" className="primary" disabled={pending || !v.role}>{pending ? "…" : "Save"}</button>
            <button type="button" onClick={done}>Cancel</button>
            <Said r={r} />
          </span>
        </form>
      </td>
    </tr>
  );
}

export function AdminPool({ year, pool, others }: { year: number; pool: PoolPlayer[]; others: PoolPlayer[] }) {
  const [v, setV] = useState<NewPlayer>(blank);
  const [r, setR] = useState<Result | null>(null);
  const [pending, start] = useTransition();
  const [q, setQ] = useState("");
  const [editing, setEditing] = useState<string | null>(null);
  const shown = useMemo(() => {
    const w = q.toLowerCase().trim();
    const hit = (p: PoolPlayer) => !w || p.name.toLowerCase().includes(w) || (p.team ?? "").toLowerCase() === w;
    // Players out of the pool only show up when searched for, to put one back.
    return [...pool.filter(hit), ...(w ? others.filter(hit) : [])].slice(0, w ? 60 : 15);
  }, [pool, others, q]);
  const add = () => start(async () => { const x = await addPoolPlayer(year, v); setR(x); if (x.ok) setV(blank); });

  return (
    <>
      <form className="admin-add" onSubmit={(e) => { e.preventDefault(); add(); }}>
        <h3 className="badges-sub">Add a player</h3>
        <p className="muted small">A player the site knows from another season keeps his ESPN record. Anyone new is linked to ESPN by
          name the first time he plays, so spell it as ESPNcricinfo does.</p>
        <PlayerFields v={v} set={setV} withName />
        <span className="action">
          <button type="submit" className="primary" disabled={pending || v.name.trim().length < 3 || !v.role}>{pending ? "Adding…" : "Add to the pool"}</button>
          <Said r={r} />
        </span>
      </form>
      <h3 className="badges-sub">In the pool <span className="muted">({pool.length})</span></h3>
      <label className="field search-field"><span>Search</span>
        <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Name or team, e.g. RCB. Finds players outside the pool too" autoComplete="off" />
      </label>
      <div className="scroll">
        <table className="table admin-pool">
          <thead><tr><th scope="col">Player</th><th scope="col">Team</th><th scope="col">Role</th><th scope="col" className="num">Price</th>
            <th scope="col" className="num">Points</th><th scope="col"><span className="sr-only">Actions</span></th></tr></thead>
          <tbody>
            {shown.map((p) => editing === p.id ? <EditRow key={p.id} year={year} p={p} done={() => setEditing(null)} /> : (
              <tr key={p.id} className={p.pool ? undefined : "muted"}>
                <th scope="row">{p.name}{p.overseas && <span className="os" title="Overseas"> ✈</span>}
                  {p.id.startsWith("x-") && <span className="muted small"> new, not on ESPN yet</span>}</th>
                <td>{p.team ? <TeamTag team={p.team} /> : "–"}</td>
                <td>{p.role ?? "–"}</td>
                <td className="num">{p.price ?? "–"}</td>
                <td className="num">{p.points.toLocaleString("en-IN")}</td>
                <td className="admin-pool-actions">
                  <button type="button" onClick={() => setEditing(p.id)}>Edit</button>
                  {p.pool
                    ? <ActionButton label="Take out" run={setPool.bind(null, year, p.id, false)} confirm={`Take ${p.name} out of the unsold pool?`} />
                    : <ActionButton label="Put in pool" run={setPool.bind(null, year, p.id, true)} />}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {!shown.length && <p className="muted small">{q ? "Nobody matches." : "The pool is empty."}</p>}
      {!q && pool.length > shown.length && <p className="muted small">The top {shown.length} by points of {pool.length}. Search to find the rest.</p>}
    </>
  );
}

export type AdjustmentRow = { id: number; owner: string; delta: number; reason: string; created_at: string };

export function AdminAdjust({ year, owners, rows }: { year: number; owners: string[]; rows: AdjustmentRow[] }) {
  const [owner, setOwner] = useState("");
  const [delta, setDelta] = useState("");
  const [reason, setReason] = useState("");
  const [r, setR] = useState<Result | null>(null);
  const [pending, start] = useTransition();
  const n = Number(delta);
  return (
    <>
      <form className="admin-add" onSubmit={(e) => { e.preventDefault(); start(async () => {
        const x = await adjustPoints(year, owner, n, reason); setR(x); if (x.ok) { setDelta(""); setReason(""); } }); }}>
        <div className="calc-fields">
          <label className="field"><span>Owner</span>
            <select value={owner} onChange={(e) => setOwner(e.target.value)} required>
              <option value="">Choose…</option>
              {owners.map((o) => <option key={o} value={o}>{o}</option>)}
            </select>
          </label>
          <label className="field"><span>Points</span>
            <input type="number" inputMode="numeric" step={1} value={delta} onChange={(e) => setDelta(e.target.value)} placeholder="-50 for a penalty" required />
          </label>
          <label className="field wide-field"><span>Reason (shown on the table)</span>
            <input type="text" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={140} placeholder="e.g. late lineup, week 3" required />
          </label>
        </div>
        <span className="action">
          <button type="submit" className="primary" disabled={pending || !owner || !Number.isInteger(n) || n === 0 || reason.trim().length < 3}>
            {pending ? "Saving…" : "Add correction"}</button>
          <Said r={r} />
        </span>
      </form>
      {rows.length > 0 && (
        <ul className="admin-subs">
          {rows.map((a) => (
            <li key={a.id}>
              <span><strong>{a.owner}</strong> <span className={a.delta > 0 ? "up" : "down"}>{a.delta > 0 ? "+" : ""}{a.delta}</span> <span className="muted">{a.reason}</span></span>
              <ActionButton label="Remove" run={removeAdjustment.bind(null, a.id)} confirm={`Remove ${a.owner}'s ${a.delta} (${a.reason})?`} />
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
