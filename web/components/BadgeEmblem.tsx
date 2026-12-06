import type { CSSProperties, ReactNode } from "react";

// Rosette emblems for the owner-page badges: one icon and one colour each.
// Gold is kept for the one badge about winning (back to back), as everywhere else on the site.

const TINT: Record<string, string> = {
  b2b: "var(--sun-deep)", comeback: "#15803d", close: "#c2410c", front: "#0f766e", bridesmaid: "#64748b",
  steady: "#0e7490", swing: "#7c3aed", iron: "#475569", hitter: "#b91c1c", weekly: "#1d4ed8", spoon: "#92400e",
};

// 24x24 line icons, drawn with the badge's colour.
const ICON: Record<string, ReactNode> = {
  b2b: <>
    <path d="M3.5 6h6v2.6a3 3 0 0 1-6 0zM14.5 6h6v2.6a3 3 0 0 1-6 0z" />
    <path d="M6.5 11.6v3.4M17.5 11.6v3.4M4.5 18h4M15.5 18h4M6.5 15v3M17.5 15v3" />
  </>,
  comeback: <><path d="M4 18l5.5-5.5 3 3L20 8" /><path d="M14.5 8H20v5.5" /></>,
  close: <><circle cx="12" cy="12" r="8" /><circle cx="12" cy="12" r="4" /><path d="M16.5 5.5l-3 3" /><circle cx="15.6" cy="8.6" r="0.6" /></>,
  front: <><path d="M6 21V4" /><path d="M6 5h11l-2.6 3.5L17 12H6" /></>,
  bridesmaid: <><circle cx="12" cy="9" r="5" /><path d="M9.2 13.2 7.5 20l3-1.6L12 21M14.8 13.2 16.5 20l-3-1.6" /><path d="M10.6 7.6c.3-.8 2.6-.9 2.6.5 0 1.2-2.8 1.8-2.8 2.9h2.9" /></>,
  steady: <><path d="M3 12h18" /><path d="M6 9v6M10 9v6M14 9v6M18 9v6" /></>,
  swing: <path d="M3 15l4.5-8 4 11 4.5-12 5 7" />,
  iron: <><path d="M12 3l7 3v5.5c0 4.6-3 7.8-7 9.5-4-1.7-7-4.9-7-9.5V6z" /><path d="M9 12l2.2 2.2L15.5 10" /></>,
  hitter: <><path d="M4.5 19.5l8.8-8.8 2 2-8.8 8.8a1.4 1.4 0 0 1-2-2z" /><path d="M15.3 8.7 19 5" /><circle cx="18" cy="16.5" r="2.4" /></>,
  weekly: <><rect x="4" y="5.5" width="16" height="14.5" rx="2" /><path d="M4 10h16M8.5 3.5v4M15.5 3.5v4" /><path d="M12 12.2l1 2 2.2.3-1.6 1.5.4 2.2-2-1-2 1 .4-2.2-1.6-1.5 2.2-.3z" /></>,
  spoon: <><ellipse cx="8.5" cy="8" rx="3.6" ry="4.8" transform="rotate(-40 8.5 8)" /><path d="M11.2 10.9 19.5 20" /></>,
};

/** A scalloped rosette: n bumps between radii r1 and r2. */
function rosette(cx: number, cy: number, r1: number, r2: number, n = 14) {
  const pts: string[] = [];
  for (let i = 0; i < n * 2; i++) {
    const a = (Math.PI * i) / n - Math.PI / 2, r = i % 2 ? r1 : r2;
    pts.push(`${(cx + r * Math.cos(a)).toFixed(2)},${(cy + r * Math.sin(a)).toFixed(2)}`);
  }
  return `M${pts.join("L")}Z`;
}
const EDGE = rosette(28, 28, 24.5, 27.5);

export function BadgeEmblem({ id, locked = false }: { id: string; locked?: boolean }) {
  const tint = locked ? "var(--quiet)" : TINT[id] ?? "var(--field)";
  return (
    <svg className={locked ? "emblem locked" : "emblem"} viewBox="0 0 56 56" width={56} height={56} aria-hidden
      style={{ "--tint": tint } as CSSProperties}>
      <path d={EDGE} className="emblem-edge" />
      <circle cx="28" cy="28" r="19.5" className="emblem-face" />
      <g transform="translate(13 13) scale(1.25)" className="emblem-icon">{ICON[id]}</g>
    </svg>
  );
}
