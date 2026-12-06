"use client";

// The signed-in owner on the public pages: who they are (from the readable cookie), their live status
// (lineup, today's players, admin to-dos from /api/me), the admin's view switch and the deadline banner.
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState, useSyncExternalStore } from "react";
import type { MeStatus } from "@/app/api/me/route";
import { istTime } from "@/lib/format";
import { VIEW, WHO, parseViewer, type Viewer } from "@/lib/viewer";

const EVENT = "sic-viewer";

function cookie(name: string): string | undefined {
  return document.cookie.match(new RegExp(`(?:^|; )${name}=([^;]*)`))?.[1];
}

const subscribe = (cb: () => void) => { window.addEventListener(EVENT, cb); return () => window.removeEventListener(EVENT, cb); };
const snapshot = () => `${cookie(WHO) ?? ""}|${cookie(VIEW) ?? ""}`;

/** Who is signed in on this browser, or null. Always null during server rendering. */
export function useViewer(): Viewer | null {
  const raw = useSyncExternalStore(subscribe, snapshot, () => "|");
  const [who, view] = raw.split("|");
  return parseViewer(who || undefined, view || undefined);
}

export function setViewMode(mode: "owner" | "admin") {
  document.cookie = `${VIEW}=${mode}; path=/; max-age=${60 * 60 * 24 * 365}; samesite=lax`;
  (window as unknown as { __sicViewer?: () => void }).__sicViewer?.();
  window.dispatchEvent(new Event(EVENT));
}

// ── Status from /api/me, shared by every component on the page ───────────────

let status: MeStatus | null = null;
let fetchedAt = 0;
let inflight: Promise<void> | null = null;
const listeners = new Set<() => void>();

function load(force = false) {
  if (inflight || (!force && Date.now() - fetchedAt < 30_000)) return;
  inflight = fetch("/api/me", { cache: "no-store" })
    .then((r) => (r.ok ? (r.json() as Promise<MeStatus | null>) : null))
    .then((s) => { status = s; fetchedAt = Date.now(); listeners.forEach((l) => l()); })
    .catch(() => {})
    .finally(() => { inflight = null; });
}

/** The signed-in owner's lineup, today's players and admin to-dos. Refreshes on navigation (at most every 30s,
 *  always after a visit to My team or Admin, where things change). undefined while loading; null when signed out
 *  or the sign-in has run out. */
export function useMeStatus(): MeStatus | null | undefined {
  const viewer = useViewer();
  const path = usePathname();
  const [, tick] = useState(0);
  useEffect(() => {
    const l = () => tick((n) => n + 1);
    listeners.add(l);
    return () => { listeners.delete(l); };
  }, []);
  useEffect(() => {
    if (!viewer) return;
    load(/^\/(me|admin)/.test(path ?? ""));
  }, [viewer?.handle, path]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!viewer) return null;
  if (!fetchedAt) return undefined;   // still loading
  return status?.handle === viewer.handle ? status : null;
}

/** Re-renders every minute, for countdowns. */
export function useNow(every = 60_000): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), every); return () => clearInterval(t); }, [every]);
  return now;
}

/** "3h 20m", "2 days 4h", "12m". */
export function untilText(iso: string, now: number): string {
  const mins = Math.max(0, Math.round((Date.parse(iso) - now) / 60_000));
  const d = Math.floor(mins / 1440), h = Math.floor((mins % 1440) / 60), m = mins % 60;
  if (d) return `${d} day${d > 1 ? "s" : ""}${h ? ` ${h}h` : ""}`;
  return h ? `${h}h ${m}m` : `${m}m`;
}

// ── The admin's view switch ──────────────────────────────────────────────────

export function ViewSwitch({ viewer }: { viewer: Viewer }) {
  if (!viewer.admin) return null;
  return (
    <div className="view-switch" role="group" aria-label="View the site as">
      <button type="button" aria-pressed={viewer.mode === "owner"} onClick={() => setViewMode("owner")}>{viewer.handle}</button>
      <button type="button" aria-pressed={viewer.mode === "admin"} onClick={() => setViewMode("admin")}>Admin</button>
    </div>
  );
}

// ── Banner on every page ─────────────────────────────────────────────────────

const SOON = 72 * 3600_000;      // owners: warn from three days out
const ADMIN_SOON = 24 * 3600_000; // admin: chase missing lineups on the last day

/** A missed lineup deadline costs more than anything else, so it follows the owner round the site.
 *  Not on the home page (the "Your season" card says it there) or on My team / Admin. */
export function DeadlineBanner() {
  const viewer = useViewer();
  const s = useMeStatus();
  const now = useNow();
  const path = usePathname() ?? "/";
  if (!viewer || !s || /^\/(\d{4})?$/.test(path) || /^\/(me|admin)/.test(path)) return null;
  const w = s.week, left = w?.lockAt ? Date.parse(w.lockAt) - now : null;

  if (viewer.mode === "admin" && s.adminInfo) {
    const a = s.adminInfo;
    const chase = w && left != null && left > 0 && left < ADMIN_SOON && a.missing.length > 0;
    if (!a.tradesWaiting && !chase) return null;
    return (
      <div className="deadline admin" role="status">
        <p>
          <strong>Admin:</strong>{" "}
          {[a.tradesWaiting ? `${a.tradesWaiting} trade${a.tradesWaiting > 1 ? "s" : ""} waiting` : "",
            chase ? `${a.missing.length} ${w!.label} lineup${a.missing.length > 1 ? "s" : ""} not sent (${a.missing.join(", ")}), locks in ${untilText(w!.lockAt!, now)}` : ""]
            .filter(Boolean).join(". ")}.
        </p>
        <Link href="/admin" className="deadline-go">Open admin</Link>
      </div>
    );
  }

  if (!w || w.sent || !w.lockAt || left == null || left <= 0 || left > SOON) return null;
  return (
    <div className={left < 6 * 3600_000 ? "deadline urgent" : "deadline"} role="status">
      <p>
        <strong>{w.label} lineup not sent.</strong> Locks in {untilText(w.lockAt, now)}, {istTime(w.lockAt)}.
        <span className="muted"> Miss it and last week&apos;s XI plays.</span>
      </p>
      <Link href={`/me/lineup?week=${w.week}`} className="deadline-go">Pick lineup</Link>
    </div>
  );
}
