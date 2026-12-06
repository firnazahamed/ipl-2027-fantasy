"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";

const useBrowserLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;
const fmt = (n: number) => n.toLocaleString("en-IN");

/** A number that counts up from zero the first time it scrolls into view. The server renders the real
 *  value, so it reads correctly without JavaScript, with reduced motion, and to screen readers. */
export function CountUp({ value, ms = 900 }: { value: number; ms?: number }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [shown, setShown] = useState(value);
  useBrowserLayoutEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === "undefined" || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let raf = 0;
    const run = () => {
      const start = performance.now();
      const tick = (t: number) => {
        const k = Math.min(1, (t - start) / ms);
        setShown(Math.round(value * (1 - Math.pow(1 - k, 3))));
        if (k < 1) raf = requestAnimationFrame(tick);
      };
      raf = requestAnimationFrame(tick);
    };
    setShown(0);
    const io = new IntersectionObserver((e) => { if (e.some((x) => x.isIntersecting)) { io.disconnect(); clearTimeout(t); run(); } }, { threshold: 0.3 });
    io.observe(el);
    const t = setTimeout(() => { io.disconnect(); setShown(value); }, 4000);   // never stuck at zero
    return () => { io.disconnect(); clearTimeout(t); cancelAnimationFrame(raf); };
  }, [value, ms]);
  return <span ref={ref} aria-label={fmt(value)}><span aria-hidden>{fmt(shown)}</span></span>;
}
