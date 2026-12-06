"use client";

import { useRouter } from "next/navigation";

/** Jump to any match of the season. */
export function MatchJump({ current, matches }: { current: string; matches: { id: string; label: string }[] }) {
  const router = useRouter();
  return (
    <label className="match-jump"><span className="sr-only">Go to match</span>
      <select value={current} onChange={(e) => router.push(`/matches/${e.target.value}`)}>
        {matches.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
      </select>
    </label>
  );
}
