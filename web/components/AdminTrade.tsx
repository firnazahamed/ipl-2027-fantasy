"use client";

import { useState, useTransition } from "react";
import { approveTrade, declineTrade, type Result } from "@/app/me/actions";

/** One pending trade on the admin's page: approve (optionally for a later week) or decline. */
export function AdminTrade({ id, week, weeks }: { id: number; week: number | null; weeks: { week: number; label: string }[] }) {
  const [note, setNote] = useState("");
  const [moveTo, setMoveTo] = useState<number | "">("");
  const [result, setResult] = useState<Result | null>(null);
  const [pending, start] = useTransition();
  const done = result?.ok;
  return (
    <div className="admin-trade">
      <input type="text" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Note (optional)" aria-label="Note" disabled={done} />
      <select value={moveTo} onChange={(e) => setMoveTo(e.target.value ? Number(e.target.value) : "")} aria-label="Effective week" disabled={done}>
        <option value="">From week {week ?? "?"}</option>
        {weeks.filter((w) => w.week !== week).map((w) => <option key={w.week} value={w.week}>Move to {w.label}</option>)}
      </select>
      <button type="button" className="primary" disabled={pending || done}
        onClick={() => start(async () => setResult(await approveTrade(id, moveTo || null, note)))}>Approve</button>
      <button type="button" className="danger" disabled={pending || done}
        onClick={() => start(async () => setResult(await declineTrade(id, note)))}>Decline</button>
      {result && <span className={result.ok ? "result ok small" : "result bad small"} role="status">{result.ok ? result.message : result.error}</span>}
    </div>
  );
}
