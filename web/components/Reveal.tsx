"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";

/** Plays its children's entrance (CSS on `.reveal.rv-in`) once, when it scrolls into view.
 *  Without JavaScript, or with reduced motion, everything simply shows. Fail-safe: content already on
 *  screen plays at once, and nothing stays hidden for more than a few seconds if the observer never fires. */
export function Reveal({ as: Tag = "div", className, children }: { as?: "div" | "ul"; className?: string; children: ReactNode }) {
  const ref = useRef<HTMLElement>(null);
  const [state, setState] = useState<"" | "rv-armed" | "rv-armed rv-in">("");
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === "undefined" || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const r = el.getBoundingClientRect();
    if (r.top < innerHeight && r.bottom > 0) { setState("rv-armed rv-in"); return; }
    setState("rv-armed");
    const show = () => { setState("rv-armed rv-in"); io.disconnect(); clearTimeout(t); };
    const io = new IntersectionObserver((entries) => { if (entries.some((e) => e.isIntersecting)) show(); }, { threshold: 0.15 });
    io.observe(el);
    const t = setTimeout(show, 4000);
    return () => { io.disconnect(); clearTimeout(t); };
  }, []);
  return <Tag ref={ref as never} className={["reveal", state, className].filter(Boolean).join(" ")}>{children}</Tag>;
}
