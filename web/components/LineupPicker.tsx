"use client";

import { useMemo, useState, useTransition } from "react";
import type { PickPlayer } from "@/lib/owner";
import { submitLineup, type Result } from "@/app/me/actions";
import { TeamTag } from "@/components/TeamTag";

type Rules = { xi_size: number; max_overseas: number; min_batters: number; min_bowlers: number; min_wicketkeepers: number };
const ROLE: Record<string, string> = { BAT: "Bat", BOWL: "Bowl", AR: "AR", WK: "WK" };
const canBat = (r: string | null) => r === "BAT" || r === "WK" || r === "AR";
const canBowl = (r: string | null) => r === "BOWL" || r === "AR";

export function LineupPicker({ year, week, squad, initialXi, initialC, initialVc, rules, owner, open }:
  { year: number; week: number; squad: PickPlayer[]; initialXi: string[]; initialC: string | null; initialVc: string | null;
    rules: Rules; owner?: string; open: boolean }) {
  const [xi, setXi] = useState<string[]>(initialXi.slice(0, rules.xi_size));
  const [c, setC] = useState<string | null>(initialC && initialXi.includes(initialC) ? initialC : null);
  const [vc, setVc] = useState<string | null>(initialVc && initialXi.includes(initialVc) ? initialVc : null);
  const [result, setResult] = useState<Result | null>(null);
  const [pending, start] = useTransition();
  const byId = useMemo(() => new Map(squad.map((p) => [p.id, p])), [squad]);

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
    if (xi.includes(id)) {
      setXi(xi.filter((x) => x !== id));
      if (c === id) setC(null);
      if (vc === id) setVc(null);
    } else if (xi.length < rules.xi_size) setXi([...xi, id]);
  };
  const makeC = (id: string) => { setResult(null); setC(id); if (vc === id) setVc(null); };
  const makeVc = (id: string) => { setResult(null); setVc(id); if (c === id) setC(null); };
  const save = () => start(async () => {
    const rest = squad.map((p) => p.id).filter((id) => xi.includes(id) && id !== c && id !== vc);
    setResult(await submitLineup(year, week, [c!, vc!, ...rest], owner));
  });

  const row = (p: PickPlayer, inXi: boolean) => (
    <li key={p.id} className={inXi ? "pick on" : "pick"}>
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
          <button type="button" aria-pressed={c === p.id} disabled={!open} onClick={() => makeC(p.id)}>C</button>
          <button type="button" aria-pressed={vc === p.id} disabled={!open} onClick={() => makeVc(p.id)}>VC</button>
        </span>
      )}
    </li>
  );

  return (
    <div className="picker">
      <div className="picker-lists">
        <section className="panel" aria-labelledby="pk-xi">
          <div className="section-head"><h2 id="pk-xi">Playing XI</h2><p className="muted">Tick 11, then pick a captain (1.5×) and vice-captain (1.2×)</p></div>
          {chosen.length ? <ul className="picks">{squad.filter((p) => xi.includes(p.id)).map((p) => row(p, true))}</ul>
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
            <li key={k.label} className={k.ok ? "ok" : "bad"}>
              <span aria-hidden>{k.ok ? "✓" : "✗"}</span><span>{k.label}</span>
              <span className="num">{k.value}{k.need && <span className="muted small"> {k.need}</span>}</span>
            </li>
          ))}
        </ul>
        <button type="button" className="primary" disabled={!ready || pending} onClick={save}>
          {pending ? "Saving…" : `Save week ${week} lineup`}
        </button>
        {!open && <p className="muted small">This week has locked.</p>}
        {result && <p className={result.ok ? "result ok" : "result bad"} role="status">{result.ok ? result.message : result.error}</p>}
      </aside>
    </div>
  );
}
