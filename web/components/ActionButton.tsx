"use client";

import { useState, useTransition } from "react";
import type { Result } from "@/app/me/actions";

/** A button that runs one server action and shows what happened. */
export function ActionButton({ label, run, confirm: ask, tone = "plain" }:
  { label: string; run: () => Promise<Result>; confirm?: string; tone?: "plain" | "primary" | "danger" }) {
  const [result, setResult] = useState<Result | null>(null);
  const [pending, start] = useTransition();
  return (
    <span className="action">
      <button type="button" className={tone} disabled={pending || result?.ok}
        onClick={() => { if (ask && !window.confirm(ask)) return; start(async () => setResult(await run())); }}>
        {pending ? "…" : label}
      </button>
      {result && <span className={result.ok ? "result ok small" : "result bad small"} role="status">{result.ok ? result.message : result.error}</span>}
    </span>
  );
}
