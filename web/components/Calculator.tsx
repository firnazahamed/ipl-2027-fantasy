"use client";

import { useState, type ReactNode } from "react";
import { batting, bowling, fieldingAndBonus, oversToBalls, sum, withRole, type Part } from "@/lib/scoring";

type Num = number | "";
const n = (v: Num) => (v === "" ? 0 : v);

function NumberField({ label, value, onChange, max, disabled }:
  { label: string; value: Num; onChange: (v: Num) => void; max?: number; disabled?: boolean }) {
  return (
    <label className="field">
      <span>{label}</span>
      <input type="number" inputMode="numeric" min={0} max={max} step={1} value={value} disabled={disabled}
        onChange={(e) => onChange(e.target.value === "" ? "" : Math.max(0, Math.floor(Number(e.target.value))))} />
    </label>
  );
}

function Check({ label, checked, onChange, disabled }: { label: string; checked: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  return (
    <label className="check">
      <input type="checkbox" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
      <span>{label}</span>
    </label>
  );
}

function Breakdown({ title, parts, off }: { title: string; parts: Part[]; off?: string }) {
  return (
    <div className="calc-breakdown">
      <div className="calc-bd-head"><span>{title}</span><span className="num strong">{off ? 0 : sum(parts)}</span></div>
      {off ? <p className="muted small">{off}</p> : (
        <ul>{parts.map((p) => (
          <li key={p.label}><span>{p.label}</span><span className="muted small">{p.working}</span><span className="num">{p.points}</span></li>
        ))}</ul>
      )}
    </div>
  );
}

function Panel({ title, children, toggle }: { title: string; children: ReactNode; toggle?: ReactNode }) {
  return (
    <fieldset className="panel calc-panel">
      <legend>{title}</legend>
      {toggle}
      <div className="calc-fields">{children}</div>
    </fieldset>
  );
}

export function Calculator() {
  const [batted, setBatted] = useState(true);
  const [runs, setRuns] = useState<Num>(45), [balls, setBalls] = useState<Num>(28);
  const [fours, setFours] = useState<Num>(4), [sixes, setSixes] = useState<Num>(2), [out, setOut] = useState(true);
  const [bowled, setBowled] = useState(false);
  const [overs, setOvers] = useState("4"), [conceded, setConceded] = useState<Num>(30);
  const [wickets, setWickets] = useState<Num>(1), [dots, setDots] = useState<Num>(9), [maidens, setMaidens] = useState<Num>(0);
  const [catches, setCatches] = useState<Num>(1), [stumpings, setStumpings] = useState<Num>(0), [runOuts, setRunOuts] = useState<Num>(0);
  const [potm, setPotm] = useState(false), [won, setWon] = useState(true);

  const ballsBowled = oversToBalls(overs);
  const bat = batting({ runs: n(runs), balls: n(balls), fours: n(fours), sixes: n(sixes), out });
  const bowl = bowling({ balls: ballsBowled ?? 0, runs: n(conceded), wickets: n(wickets), dots: n(dots), maidens: n(maidens) });
  const extra = fieldingAndBonus({ catches: n(catches), stumpings: n(stumpings), runOuts: n(runOuts), potm, won });
  const total = (batted ? sum(bat) : 0) + (bowled && ballsBowled ? sum(bowl) : 0) + sum(extra);

  return (
    <div className="calc">
      <div className="calc-inputs">
        <Panel title="Batting" toggle={<Check label="Batted" checked={batted} onChange={setBatted} />}>
          <NumberField label="Runs" value={runs} onChange={setRuns} disabled={!batted} />
          <NumberField label="Balls" value={balls} onChange={setBalls} disabled={!batted} />
          <NumberField label="Fours" value={fours} onChange={setFours} disabled={!batted} />
          <NumberField label="Sixes" value={sixes} onChange={setSixes} disabled={!batted} />
          <Check label="Out (a duck costs 5)" checked={out} onChange={setOut} disabled={!batted} />
        </Panel>
        <Panel title="Bowling" toggle={<Check label="Bowled" checked={bowled} onChange={setBowled} />}>
          <label className="field">
            <span>Overs</span>
            <input type="text" inputMode="decimal" value={overs} disabled={!bowled} aria-invalid={bowled && ballsBowled == null}
              onChange={(e) => setOvers(e.target.value)} placeholder="3.4" />
            {bowled && ballsBowled == null && <span className="field-error">Overs like 3.4: 3 overs and 4 balls</span>}
          </label>
          <NumberField label="Runs conceded" value={conceded} onChange={setConceded} disabled={!bowled} />
          <NumberField label="Wickets" value={wickets} onChange={setWickets} max={10} disabled={!bowled} />
          <NumberField label="Dot balls" value={dots} onChange={setDots} disabled={!bowled} />
          <NumberField label="Maidens" value={maidens} onChange={setMaidens} disabled={!bowled} />
        </Panel>
        <Panel title="Fielding and bonus">
          <NumberField label="Catches" value={catches} onChange={setCatches} />
          <NumberField label="Stumpings" value={stumpings} onChange={setStumpings} />
          <NumberField label="Run-outs" value={runOuts} onChange={setRunOuts} />
          <Check label="Player of the match" checked={potm} onChange={setPotm} />
          <Check label="On the winning side" checked={won} onChange={setWon} />
        </Panel>
      </div>
      <aside className="panel calc-result" aria-live="polite">
        <p className="muted small">SIC points</p>
        <p className="calc-total">{total}</p>
        <dl className="calc-roles">
          <div><dt>As captain</dt><dd className="num">{withRole(total, "C")}</dd></div>
          <div><dt>As vice-captain</dt><dd className="num">{withRole(total, "VC")}</dd></div>
          <div><dt>Subbed in</dt><dd className="num">{withRole(total, "SUB")}</dd></div>
        </dl>
        <Breakdown title="Batting" parts={bat} off={batted ? undefined : "Did not bat"} />
        <Breakdown title="Bowling" parts={bowl} off={!bowled ? "Did not bowl" : ballsBowled == null ? "Check the overs" : undefined} />
        <Breakdown title="Fielding and bonus" parts={extra} />
      </aside>
    </div>
  );
}
