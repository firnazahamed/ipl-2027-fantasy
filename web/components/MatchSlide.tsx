"use client";

import { useEffect, useLayoutEffect, useRef, type ReactNode } from "react";

const useBrowserLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

/** Slides a match page in from the side it came from: from the right when moving to a later match,
 *  from the left for an earlier one (prev/next, the jump list or the back button alike). */
export function MatchSlide({ season, no, children }: { season: number; no: number; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useBrowserLayoutEffect(() => {
    let last: { season: number; no: number } | null = null;
    try {
      last = JSON.parse(sessionStorage.getItem("sic-last-match") ?? "null");
      sessionStorage.setItem("sic-last-match", JSON.stringify({ season, no }));
    } catch { return; }
    const el = ref.current;
    if (!el || !last || last.season !== season || last.no === no || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const dir = no > last.no ? 1 : -1;
    el.animate([{ opacity: 0, transform: `translateX(${dir * 36}px)` }, { opacity: 1, transform: "none" }],
      { duration: 340, easing: "cubic-bezier(.2,.8,.2,1)" });
  }, [season, no]);
  return <div ref={ref} className="match-slide">{children}</div>;
}
