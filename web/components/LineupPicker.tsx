"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState, useTransition } from "react";
import type { PickPlayer } from "@/lib/owner";
import { submitLineup, type Result } from "@/app/me/actions";
import { TeamTag } from "@/components/TeamTag";

type Rules = { xi_size: number; max_overseas: number; min_batters: number; min_bowlers: number; min_wicketkeepers: number };
const ROLE: Record<string, string> = { BAT: "Bat", BOWL: "Bowl", AR: "AR", WK: "WK" };
const canBat = (r: string | null) => r === "BAT" || r === "WK" || r === "AR";
const canBowl = (r: string | null) => r === "BOWL" || r === "AR";
const useBrowserLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;
const calm = () => typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches;

export function LineupPicker({ year, week, squad, initialXi, initialC, initialVc, rules, owner, open }:
  { year: number; week: number; squad: PickPlayer[]; initialXi: string[]; initialC: string | null; initialVc: string | null;
    rules: Rules; owner?: string; open: boolean }) {
  const [xi, setXi] = useState<string[]>(initialXi.slice(0, rules.xi_size));
  const [c, setC] = useState<string | null>(initialC && initialXi.includes(initialC) ? initialC : null);
  const [vc, setVc] = useState<string | null>(initialVc && initialXi.includes(initialVc) ? initialVc : null);
  const [result, setResult] = useState<Result | null>(null);
  const [pending, start] = useTransition();
  const byId = useMemo(() => new Map(squad.map((p) => [p.id, p])), [squad]);
  // Motion: the player you tick slides between the XI and the bench (and the others close up), the
  // check counts tick, a check that fails shakes once, C/VC pop, and Save shows a tick when it lands.
  const [touched, setTouched] = useState(false);
  const [popped, setPopped] = useState<string | null>(null);
  const [savedFlash, setSavedFlash] = useState(false);
  const listRef = useRef<HTMLDivElement>(null);
  const before = useRef<Map<string, DOMRect> | null>(null);
  const moved = useRef<string | null>(null);
  const snapshot = (id: string) => {
    if (calm() || !listRef.current) return;
    before.current = new Map([...listRef.current.querySelectorAll<HTMLElement>("li[data-id]")].map((el) => [el.dataset.id!, el.getBoundingClientRect()]));
    moved.current = id;
  };
  useBrowserLayoutEffect(() => {
    const prev = before.current;
    if (!prev || !listRef.current) return;
    before.current = null;
    for (const el of listRef.current.querySelectorAll<HTMLElement>("li[data-id]")) {
      const a = prev.get(el.dataset.id!), b = el.getBoundingClientRect();
      if (!a) continue;
      const dx = a.left - b.left, dy = a.top - b.top;
      if (!dx && !dy) continue;
      const mine = el.dataset.id === moved.current;
      el.animate([{ transform: `translate(${dx}px, ${dy}px)`, ...(mine ? { boxShadow: "0 8px 22px -10px rgb(20 40 30 / .45)" } : {}) },
        { transform: "none", boxShadow: "none" }], { duration: mine ? 420 : 300, easing: "cubic-bezier(.2,.8,.2,1)" });
      if (mine) el.animate([{ backgroundColor: "var(--field-wash)" }, { backgroundColor: "transparent" }], { duration: 900, delay: 300 });
    }
  }, [xi, c, vc]);
  useEffect(() => {
    if (!result?.ok) return;
    setSavedFlash(true);
    const t = setTimeout(() => setSavedFlash(false), 2400);
    return () => clearTimeout(t);
  }, [result]);

  const chosen = xi.map((id) => byId.get(id)!).filter(Boolean);
  const checks = [
    { label: "Picked", value: `${chosen.length}/${rules.xi_size}`, ok: chosen.length === rules.xi_size },
    { label: "Can bat", value: String(chosen.filter((p) => canBat(p.role)).length), ok: chosen.filter((p) => canBat(p.role)).length >= rules.min_batters, need: `${rules.min_batters}+` },
    { label: "Can bowl", value: String(chosen.filter((p) => canBowl(p.role)).length), ok: chosen.filter((p) => canBowl(p.role)).length >= rules.min_bowlers, need: `${rules.min_bowlers}+` },
    { label: "Keeper", value: String(chosen.filter((p) => p.role === "WK").length), ok: chosen.filter((p) => p.role === "WK").length >= rules.min_wicketkeepers, need: `${rules.min_wicketkeepers}+` },
    { label: "Overseas", value: String(chosen.filter((p) => p.overseas).length), ok: chosen.filter((p) => p.overseas).length <= rules.max_overseas, need: `max ${rules.max_overseas}` },
    { label: "Captain", value: c ? byId.get(c)?.name.split(" ").at(-1) ?? "" : "–", ok: !!c },
    { label: "Vice-captain", value: vc ? byId.get(vc)?.name.split(" ").at(-1) ?? "" : "–", ok: !!vc },
  ];
  const ready = checks.every((k) => k.ok) && open;

  const toggle = (id: string) => {
    setResult(null);
    setTouched(true);
    snapshot(id);
    if (xi.includes(id)) {
      setXi(xi.filter((x) => x !== id));
      if (c === id) setC(null);
      if (vc === id) setVc(null);
    } else if (xi.length < rules.xi_size) setXi([...xi, id]);
  };
  const makeC = (id: string) => { setResult(null); setTouched(true); setPopped(`${id}:C`); snapshot(id); setC(id); if (vc === id) setVc(null); };
  const makeVc = (id: string) => { setResult(null); setTouched(true); setPopped(`${id}:VC`); snapshot(id); setVc(id); if (c === id) setC(null); };
  // The XI in its saved order: captain, vice-captain, then everyone else in the order the owner arranges.
  const rest = xi.filter((id) => id !== c && id !== vc);
  const ordered = [c, vc, ...rest].filter((id): id is string => !!id && byId.has(id));
  const save = () => start(async () => setResult(await submitLineup(year, week, [c!, vc!, ...rest], owner)));

  // Reordering: drag the handle (mouse or touch), or focus it and use the arrow keys.
  const [dragging, setDragging] = useState<string | null>(null);
  const moveTo = (id: string, to: number, animate = true) => {
    const from = rest.indexOf(id);
    to = Math.max(0, Math.min(rest.length - 1, to));
    if (from < 0 || from === to) return;
    const next = rest.filter((x) => x !== id);
    next.splice(to, 0, id);
    setResult(null); setTouched(true);
    if (animate) snapshot(id);
    setXi([...xi.filter((x) => x === c || x === vc), ...next]);
  };
  const onHandleDown = (e: React.PointerEvent<HTMLButtonElement>, id: string) => {
    if (!open || e.button > 0) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    setDragging(id);
  };
  const onHandleMove = (e: React.PointerEvent<HTMLButtonElement>, id: string) => {
    if (dragging !== id || !listRef.current) return;
    // Its new place: how many of the other rows have their middle above the pointer.
    const others = [...listRef.current.querySelectorAll<HTMLElement>("li[data-movable]")].filter((el) => el.dataset.id !== id);
    const to = others.filter((el) => { const b = el.getBoundingClientRect(); return e.clientY > b.top + b.height / 2; }).length;
    moveTo(id, to, false);
  };
  const onHandleKey = (e: React.KeyboardEvent<HTMLButtonElement>, id: string) => {
    if (e.key !== "ArrowUp" && e.key !== "ArrowDown") return;
    e.preventDefault();
    moveTo(id, rest.indexOf(id) + (e.key === "ArrowUp" ? -1 : 1));
  };

  const row = (p: PickPlayer, inXi: boolean) => {
    const movable = inXi && p.id !== c && p.id !== vc;
    return (
    <li key={p.id} data-id={p.id} data-movable={movable || undefined}
      className={[inXi ? "pick on" : "pick", dragging === p.id ? "dragging" : ""].join(" ").trim()}>
      {inXi && (movable
        ? <button type="button" className="pick-handle" disabled={!open} aria-label={`Move ${p.name}: drag, or use the up and down arrow keys`}
            title="Drag to reorder" onPointerDown={(e) => onHandleDown(e, p.id)} onPointerMove={(e) => onHandleMove(e, p.id)}
            onPointerUp={() => setDragging(null)} onPointerCancel={() => setDragging(null)} onKeyDown={(e) => onHandleKey(e, p.id)}>
            <svg viewBox="0 0 10 16" width="10" height="16" aria-hidden><circle cx="3" cy="3" r="1.4" /><circle cx="7" cy="3" r="1.4" />
              <circle cx="3" cy="8" r="1.4" /><circle cx="7" cy="8" r="1.4" /><circle cx="3" cy="13" r="1.4" /><circle cx="7" cy="13" r="1.4" /></svg>
          </button>
        : <span className="pick-handle pinned" title="Captain and vice-captain stay at the top" aria-hidden />)}
      <label className="pick-main">
        <input type="checkbox" checked={inXi} disabled={!open || (!inXi && xi.length >= rules.xi_size)} onChange={() => toggle(p.id)} />
        <span className="pick-name">{p.name}{p.overseas && <span className="os" title="Overseas"> ✈</span>}</span>
      </label>
      <span className="pick-meta">
        {p.team && <TeamTag team={p.team} />}
        <span className="pick-role">{p.role ? ROLE[p.role] : "?"}</span>
        {p.games != null && <span className={`games g${Math.min(p.games, 3)}`} title={`${p.games} game${p.games === 1 ? "" : "s"} this week`}>{p.games}g</span>}
        <span className="pick-pts" title="Points so far this season">{p.seasonPoints.toLocaleString("en-IN")}</span>
      </span>
      {inXi && (
        <span className="pick-roles" role="group" aria-label={`Captaincy for ${p.name}`}>
          <button type="button" aria-pressed={c === p.id} disabled={!open} onClick={() => makeC(p.id)}
            className={popped === `${p.id}:C` ? "popped" : undefined}>C</button>
          <button type="button" aria-pressed={vc === p.id} disabled={!open} onClick={() => makeVc(p.id)}
            className={popped === `${p.id}:VC` ? "popped" : undefined}>VC</button>
        </span>
      )}
    </li>
    );
  };

  return (
    <div className={touched ? "picker touched" : "picker"}>
      <div className="picker-lists" ref={listRef}>
        <section className="panel" aria-labelledby="pk-xi">
          <div className="section-head"><h2 id="pk-xi">Playing XI</h2><p className="muted">Tick 11, pick a captain (1.5×) and vice-captain (1.2×), then drag to set the order</p></div>
          {chosen.length ? <ul className="picks xi">{ordered.map((id) => row(byId.get(id)!, true))}</ul>
            : <p className="muted">Nobody picked yet. Tick players from the bench below.</p>}
        </section>
        <section className="panel" aria-labelledby="pk-bench">
          <div className="section-head"><h2 id="pk-bench">Bench</h2><p className="muted">Bench players come in at half points for anyone in your XI who doesn&apos;t play</p></div>
          <ul className="picks bench">{squad.filter((p) => !xi.includes(p.id)).map((p) => row(p, false))}</ul>
        </section>
      </div>
      <aside className="panel picker-side" aria-label="Lineup check">
        <ul className="checks">
          {checks.map((k) => (
            <li key={`${k.label}-${k.ok}`} className={k.ok ? "ok" : "bad"}>
              <span aria-hidden>{k.ok ? "✓" : "✗"}</span><span>{k.label}</span>
              <span className="num"><span key={k.value} className="tick-val">{k.value}</span>{k.need && <span className="muted small"> {k.need}</span>}</span>
            </li>
          ))}
        </ul>
        <button type="button" className={savedFlash ? "primary saved" : "primary"} disabled={!ready || pending} onClick={save}>
          {pending ? "Saving…" : savedFlash ? <><svg className="saved-tick" viewBox="0 0 16 16" width="16" height="16" aria-hidden>
            <path d="M3 8.5l3.2 3.2L13 5" pathLength={1} /></svg>Saved</> : `Save week ${week} lineup`}
        </button>
        {!open && <p className="muted small">This week has locked.</p>}
        {result && <p className={result.ok ? "result ok" : "result bad"} role="status">{result.ok ? result.message : result.error}</p>}
      </aside>
    </div>
  );
}
