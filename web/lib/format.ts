// Owner identity colours: the league's 2026 hues (swatches and chart lines on the light theme).
// Eleven hues can't all be told apart by colour alone, so a colour is only ever
// shown next to the owner's name, never as the only way to identify them.
export const OWNER_COLOURS: Record<string, string> = {
  Mabbu: "#EF4444", Siddhu: "#EA580C", Bhar: "#CA8A04", Srini: "#16A34A", Saju: "#0D9488",
  Abhi: "#0EA5E9", Jilla: "#3B82F6", Ash: "#8B5CF6", Firi: "#D946EF", Shar: "#EC4899", Vaithy: "#65A30D",
};
export const ownerColour = (o: string) => OWNER_COLOURS[o] ?? "#93A0B8";

const nf = new Intl.NumberFormat("en-IN");
export const pts = (n: number) => nf.format(n);

export function ordinal(n: number): string {
  const s = ["th", "st", "nd", "rd"], v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]);
}

export const SLOT_LABEL: Record<string, string> = { C: "Captain", VC: "Vice-captain", XI: "XI", SUB: "Sub", BENCH: "Bench" };

/** Inline style that exposes an owner's colour to CSS as var(--owner). */
export const ownerStyle = (o: string) => ({ "--owner": ownerColour(o) }) as import("react").CSSProperties;

/** A player's ESPN headshot, square, at the given CSS width (served at 2x). */
export const photoUrl = (path: string, w: 80 | 160 = 160) =>
  `https://img1.hscicdn.com/image/upload/f_auto,t_ds_square_w_${w * 2},q_50${path}`;

export function initials(name: string): string {
  const parts = name.replace(/[^A-Za-z ]/g, " ").split(/\s+/).filter(Boolean);
  return ((parts[0]?.[0] ?? "") + (parts.length > 1 ? parts.at(-1)![0] : parts[0]?.[1] ?? "")).toUpperCase();
}

/** A time in India (the league runs on Indian time), e.g. "Sat 28 Mar, 7:30 pm IST". */
export const istTime = (iso: string, opts: Intl.DateTimeFormatOptions = { weekday: "short", day: "numeric", month: "short" }) =>
  `${new Intl.DateTimeFormat("en-IN", { ...opts, hour: "numeric", minute: "2-digit", hour12: true, timeZone: "Asia/Kolkata" })
    .format(new Date(iso)).replace(/\b(am|pm)\b/i, (m) => m.toLowerCase())} IST`;
