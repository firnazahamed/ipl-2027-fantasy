"use client";

import { useEffect, useRef, useState } from "react";

type Series = { owner: string; colour: string; cumulative: number[] };

/** The 2026 app's animated "standings race": bars re-sort after every match. */
export function BarRace({ series, labels }: { series: Series[]; labels: string[] }) {
  const n = labels.length;
  const [i, setI] = useState(n - 1);
  const [playing, setPlaying] = useState(false);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);
  const reduce = typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

  useEffect(() => {
    if (!playing) return;
    timer.current = setInterval(() => setI((v) => {
      if (v >= n - 1) { setPlaying(false); return v; }
      return v + 1;
    }), reduce ? 900 : 450);
    return () => { if (timer.current) clearInterval(timer.current); };
  }, [playing, n, reduce]);

  const rows = series.map((s) => ({ ...s, v: s.cumulative[i] ?? 0 })).sort((a, b) => b.v - a.v);
  const max = Math.max(1, ...series.map((s) => s.cumulative[n - 1] ?? 0));
  const ROW = 30;

  return (
    <figure className="chart bar-race">
      <div className="race-controls">
        <button type="button" className="play primary" onClick={() => { if (i >= n - 1) setI(0); setPlaying((p) => !p); }}
          aria-label={playing ? "Pause" : "Play the season"}>{playing ? "Pause" : i >= n - 1 ? "Replay" : "Play"}</button>
        <label className="race-slider">
          <span className="sr-only">Match</span>
          <input type="range" min={0} max={n - 1} value={i} onChange={(e) => { setPlaying(false); setI(Number(e.target.value)); }} />
        </label>
        <span className="race-at" aria-live="polite">After {labels[i]}</span>
      </div>
      <div className="race-bars" style={{ height: rows.length * ROW }}>
        {series.map((s) => {
          const rank = rows.findIndex((r) => r.owner === s.owner), v = s.cumulative[i] ?? 0;
          return (
            <div key={s.owner} className="race-row" style={{ transform: `translateY(${rank * ROW}px)` }}>
              <span className="race-name">{s.owner}</span>
              <span className="race-track">
                <span className="race-fill" style={{ width: `${(100 * Math.max(0, v)) / max}%`, background: s.colour }} />
              </span>
              <span className="race-val">{v.toLocaleString("en-IN")}</span>
            </div>
          );
        })}
      </div>
    </figure>
  );
}
