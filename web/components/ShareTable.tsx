"use client";

// "Share table": hands the standings picture (/<year>/table.png) to the phone's share sheet, so it goes
// straight into a WhatsApp group. Where sharing files isn't supported (most computers) it downloads instead.
// The picture is fetched ahead of the tap, because iPhones only allow sharing straight after a tap.
import { useEffect, useRef, useState } from "react";

export function ShareTable({ year, matchNo }: { year: number; matchNo: number | null }) {
  const file = useRef<Promise<File> | null>(null);
  const [state, setState] = useState<"idle" | "busy" | "again" | "error">("idle");
  const name = `SIC ${year} table${matchNo ? ` after match ${matchNo}` : ""}.png`;

  const load = () => (file.current ??= fetch(`/${year}/table.png`, { cache: "no-store" })
    .then((r) => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.blob(); })
    .then((b) => new File([b], name, { type: "image/png" }))
    .catch((e) => { file.current = null; throw e; }));

  useEffect(() => {
    const t = setTimeout(() => { load().catch(() => {}); }, 1200);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [year, matchNo]);

  async function share() {
    setState("busy");
    let f: File;
    try { f = await load(); } catch { setState("error"); return; }
    if (navigator.canShare?.({ files: [f] })) {
      try {
        await navigator.share({ files: [f] });
        setState("idle");
      } catch (e) {
        // Cancelled, or the phone wanted a fresh tap because the picture took a moment to arrive.
        setState((e as Error).name === "NotAllowedError" ? "again" : "idle");
      }
      return;
    }
    const a = document.createElement("a");
    a.href = URL.createObjectURL(f);
    a.download = f.name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
    setState("idle");
  }

  return (
    <button type="button" className="share-table" onClick={share} disabled={state === "busy"}
      title="Share a picture of the table, or download it">
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"
        strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M12 3v12" /><path d="m7 8 5-5 5 5" /><path d="M5 13v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6" /></svg>
      {state === "busy" ? "Getting picture…" : state === "again" ? "Ready, tap to share" : state === "error" ? "Try again" : "Share table"}
    </button>
  );
}
