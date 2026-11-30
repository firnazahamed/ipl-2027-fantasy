// SIC scoring rules in TypeScript, for the calculator. Mirrors
// sic_engine/scoring.py and config/rules_2027.toml (2027 = 2026 rules).
// preview/check-scoring.tsx checks this against every stored 2026 score.

export const RULES = {
  batting: { run: 1, pace: 1, four: 1, six: 2, duck: -5, milestoneStep: 25, milestones: [0, 10, 20, 30, 50] },
  bowling: { wicket: 25, dot: 1.5, maiden: 30, tightEcon: 9, tightMult: 3, tightRunsPerBall: 1.5,
    looseEcon: 12, looseRunsPerBall: 2, milestones: [0, 0, 10, 20, 30, 50] },
  fielding: { catch: 10, stumping: 10, runOut: 10 },
  bonus: { playerOfMatch: 25, winningTeam: 5 },
  multipliers: { captain: 1.5, viceCaptain: 1.2, sub: 0.5 },
} as const;

export type Part = { label: string; working: string; points: number };

/** Python-style round (half to even), as the engine and numpy use. */
export function roundHalfEven(x: number): number {
  const r = Math.round(x);
  return Math.abs(x % 1) === 0.5 && r % 2 !== 0 ? r - 1 : r;
}

export function oversToBalls(overs: string): number | null {
  const m = /^\s*(\d+)(?:\.(\d))?\s*$/.exec(overs);
  if (!m) return null;
  const part = Number(m[2] ?? 0);
  return part > 5 ? null : Number(m[1]) * 6 + part;
}

export function batting(i: { runs: number; balls: number; fours: number; sixes: number; out: boolean }): Part[] {
  const r = RULES.batting;
  const step = Math.floor(i.runs / r.milestoneStep);
  const milestone = r.milestones[Math.min(step, r.milestones.length - 1)];
  const duck = i.out && i.runs === 0;
  return [
    { label: "Runs", working: `${i.runs} runs`, points: r.run * i.runs },
    { label: "Pace", working: `${i.runs} runs − ${i.balls} balls`, points: r.pace * (i.runs - i.balls) },
    { label: "Milestone", working: step >= 4 ? "100 or more" : step > 0 ? `${step * 25}+ runs` : "under 25 runs", points: milestone },
    { label: "Boundaries", working: `${i.fours} × 1 + ${i.sixes} × 2`, points: r.four * i.fours + r.six * i.sixes },
    ...(duck ? [{ label: "Duck", working: "out for 0", points: r.duck }] : []),
  ];
}

export function economyPoints(balls: number, runs: number, econ: number): { points: number; working: string } {
  const r = RULES.bowling;
  if (!balls) return { points: 0, working: "no balls bowled" };
  if (econ < r.tightEcon) return { points: roundHalfEven(r.tightMult * (balls * r.tightRunsPerBall - runs)),
    working: `economy ${econ.toFixed(2)}: 3 × (${balls} × 1.5 − ${runs})` };
  if (econ <= r.looseEcon) return { points: 0, working: `economy ${econ.toFixed(2)}: 9 to 12 scores 0` };
  return { points: roundHalfEven(balls * r.looseRunsPerBall - runs), working: `economy ${econ.toFixed(2)}: ${balls} × 2 − ${runs}` };
}

export function bowling(i: { balls: number; runs: number; wickets: number; dots: number; maidens: number; econ?: number }): Part[] {
  const r = RULES.bowling;
  const econ = i.econ ?? (i.balls ? (i.runs * 6) / i.balls : 0);
  const pace = economyPoints(i.balls, i.runs, econ);
  return [
    { label: "Wickets", working: `${i.wickets} × 25`, points: r.wicket * i.wickets },
    { label: "Economy", working: pace.working, points: pace.points },
    { label: "Milestone", working: i.wickets >= 2 ? `${Math.min(i.wickets, 5)}${i.wickets >= 5 ? "+" : ""} wickets` : "under 2 wickets",
      points: r.milestones[Math.min(i.wickets, r.milestones.length - 1)] },
    { label: "Dots and maidens", working: `${i.dots} × 1.5 + ${i.maidens} × 30`, points: roundHalfEven(r.dot * i.dots + r.maiden * i.maidens) },
  ];
}

export function fieldingAndBonus(i: { catches: number; stumpings: number; runOuts: number; potm: boolean; won: boolean }): Part[] {
  const f = RULES.fielding, b = RULES.bonus;
  return [
    { label: "Catches", working: `${i.catches} × 10`, points: f.catch * i.catches },
    { label: "Stumpings", working: `${i.stumpings} × 10`, points: f.stumping * i.stumpings },
    { label: "Run-outs", working: `${i.runOuts} × 10`, points: f.runOut * i.runOuts },
    { label: "Player of the match", working: i.potm ? "yes" : "no", points: i.potm ? b.playerOfMatch : 0 },
    { label: "Winning side", working: i.won ? "yes" : "no", points: i.won ? b.winningTeam : 0 },
  ];
}

export const sum = (parts: Part[]) => parts.reduce((s, p) => s + p.points, 0);

export function withRole(total: number, role: "XI" | "C" | "VC" | "SUB"): number {
  const m = RULES.multipliers;
  if (role === "C") return Math.ceil(total * m.captain);
  if (role === "VC") return Math.ceil(total * m.viceCaptain);
  if (role === "SUB") return roundHalfEven(total * m.sub);
  return total;
}
