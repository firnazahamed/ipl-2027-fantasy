"use client";

import Link from "next/link";
import { useState } from "react";
import type { MatchPlayer } from "@/lib/views";
import { ownerColour, ownerStyle, pts, SLOT_LABEL } from "@/lib/format";
import { TeamTag } from "@/components/TeamTag";

export type ScorecardSide = { teamNo: number; team: string | null; score: string | null; players: MatchPlayer[] };

const SlotTag = ({ slot }: { slot: string | null }) =>
  slot && slot !== "XI" ? <span className={`slot slot-${slot}`} title={SLOT_LABEL[slot]}>{slot}</span> : null;
const n = (v: number | null | undefined) => (v ? pts(v) : "–");
const allOut = (s: string | null) => (s && /^\d+( |$)/.test(s) ? s.replace(/^(\d+)/, "$1 all out") : s);

/** One table for the whole match, like the 2026 app's scorecard: every player's batting, bowling,
 *  fielding and SIC points on one row, in his owner's colour. Tap an owner to pick out his players. */
export function Scorecard({ sides, owners, split }:
  { sides: ScorecardSide[]; owners: { owner: string; points: number }[]; split: boolean }) {
  const [focus, setFocus] = useState<string | null>(null);
  const cols = split ? 18 : 3;
  return (
    <>
      <div className="sc-owners" role="group" aria-label="Pick out one owner's players">
        {owners.map((o) => (
          <button key={o.owner} type="button" className="sc-owner" data-owner={o.owner} style={ownerStyle(o.owner)} aria-pressed={focus === o.owner}
            onClick={() => setFocus(focus === o.owner ? null : o.owner)}>
            <span className="swatch" style={{ background: ownerColour(o.owner) }} aria-hidden />
            <span>{o.owner}</span><span className="num">{pts(o.points)}</span>
          </button>
        ))}
      </div>
      <p className="muted small sc-hint">{focus ? <>Showing {focus}&apos;s players. <button type="button" className="linkish" onClick={() => setFocus(null)}>Show everyone</button></>
        : "Owner totals include captain, vice-captain and sub multipliers. Tap one to pick out their players."}</p>
      <div className="scroll sc-wrap">
        <table className={["table sc", focus ? "focusing" : "", split ? "" : "sc-narrow"].join(" ").trim()}>
          <thead>
            {split && (
              <tr className="sc-groups">
                <th colSpan={3} /><th colSpan={6} scope="colgroup">Batting</th><th colSpan={7} scope="colgroup">Bowling</th>
                <th colSpan={2} scope="colgroup">More points</th>
              </tr>
            )}
            <tr>
              <th scope="col" className="sc-player">Player</th><th scope="col">Owner</th><th scope="col" className="num">Points</th>
              {split && <>
                <th scope="col" className="num">R</th><th scope="col" className="num">B</th><th scope="col" className="num">4s</th>
                <th scope="col" className="num">6s</th><th scope="col" className="num">SR</th><th scope="col" className="num sc-pts">Pts</th>
                <th scope="col" className="num">O</th><th scope="col" className="num">M</th><th scope="col" className="num">R</th>
                <th scope="col" className="num">W</th><th scope="col" className="num">Econ</th><th scope="col" className="num">Dots</th>
                <th scope="col" className="num sc-pts">Pts</th>
                <th scope="col" className="num">Field</th><th scope="col" className="num">Bonus</th>
              </>}
            </tr>
          </thead>
          {sides.map((side) => (
            <tbody key={side.teamNo}>
              {side.teamNo > 0 && (
                <tr className="sc-side"><th colSpan={cols} scope="colgroup">
                  <span className="sc-side-name"><TeamTag team={side.team} />{side.team ?? (side.teamNo === 1 ? "Batting first" : "Batting second")}</span>
                  {side.score && <span className="num">{allOut(side.score)}</span>}
                </th></tr>
              )}
              {side.players.map((p) => (
                <tr key={p.id} data-owner={p.owner ?? ""} className={[p.owner ? "owned" : "", focus && p.owner !== focus ? "dim" : ""].join(" ").trim() || undefined}
                  style={p.owner ? ownerStyle(p.owner) : undefined}>
                  <th scope="row" className="sc-player">
                    <Link href={`/players/${p.id}`}>{p.name}</Link>{p.potm && <span className="potm" title="Player of the match">POTM</span>}
                    {p.bat && <span className="how">{p.bat.how === "DNB" ? "did not bat" : p.bat.how}</span>}
                  </th>
                  <td>{p.owner ? <span className="who">{p.owner}<SlotTag slot={p.slot} /></span> : <span className="muted">–</span>}</td>
                  <td className="num strong sc-total">{pts(p.total)}</td>
                  {split && <>
                    {p.bat && p.bat.how !== "DNB" ? <>
                      <td className="num strong">{p.bat.r}</td><td className="num">{p.bat.b}</td><td className="num">{p.bat["4s"]}</td>
                      <td className="num">{p.bat["6s"]}</td><td className="num muted">{p.bat.sr?.toFixed(1) ?? "–"}</td>
                    </> : <td colSpan={5} className="sc-none" />}
                    <td className="num sc-pts">{n(p.batting)}</td>
                    {p.bowl ? <>
                      <td className="num">{p.bowl.o}</td><td className="num">{p.bowl.m}</td><td className="num">{p.bowl.r}</td>
                      <td className="num strong">{p.bowl.w}</td><td className="num muted">{p.bowl.econ?.toFixed(2) ?? "–"}</td>
                      <td className="num">{p.bowl.dots}</td>
                    </> : <td colSpan={6} className="sc-none" />}
                    <td className="num sc-pts">{n(p.bowling)}</td>
                    <td className="num">{n(p.fielding)}</td><td className="num">{n(p.bonus)}</td>
                  </>}
                </tr>
              ))}
            </tbody>
          ))}
        </table>
      </div>
    </>
  );
}
