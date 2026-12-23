// The standings as a picture, sized for a phone and a WhatsApp chat: /2027/table.png.
// Rebuilt from the same cached data as the home page, so it matches the table on the site.
import { ImageResponse } from "next/og";
import { getSeasonBundle } from "@/lib/data";
import { ownerColour, pts } from "@/lib/format";
import { seasonView, type StandingRow } from "@/lib/views";

export const revalidate = 300;

const W = 1080, PAD = 56, ROW = 92;
const C = { bg: "#f7f9f6", card: "#ffffff", ink: "#10231a", ink2: "#536359", line: "#dde5dd", field: "#1b6a43",
  wash: "#e2efe6", gold: "#a87a0c", goldWash: "#faf0d4", up: "#12804a", down: "#c2362f", track: "#e5ebe4" };

// Static TrueType instances from Google Fonts (the site's Archivo, in its narrow cut, and Instrument Sans).
async function font(family: string, weight: number): Promise<ArrayBuffer> {
  const css = await (await fetch(`https://fonts.googleapis.com/css2?family=${family}:wght@${weight}`)).text();
  const url = css.match(/src: url\((.+?)\) format\('(opentype|truetype)'\)/)?.[1];
  if (!url) throw new Error(`No font file for ${family}`);
  return (await fetch(url)).arrayBuffer();
}
let fonts: Promise<{ name: string; data: ArrayBuffer; weight: 400 | 600 | 700; style: "normal" }[]> | null = null;
const loadFonts = () => (fonts ??= Promise.all([
  font("Archivo+Narrow", 700).then((data) => ({ name: "Display", data, weight: 700 as const, style: "normal" as const })),
  font("Instrument+Sans", 400).then((data) => ({ name: "Body", data, weight: 400 as const, style: "normal" as const })),
  font("Instrument+Sans", 600).then((data) => ({ name: "Body", data, weight: 600 as const, style: "normal" as const })),
]).catch((e) => { fonts = null; throw e; }));

// The renderer reads PNG, JPEG and SVG only: owners' uploaded WebP logos are converted (sharp ships with Next).
async function readableLogo(url: string | null): Promise<string | null> {
  if (!url || !/\.webp(\?|$)/i.test(url)) return url;
  try {
    const [{ default: sharp }, res] = await Promise.all([import("sharp"), fetch(url)]);
    if (!res.ok) return null;
    const png = await sharp(Buffer.from(await res.arrayBuffer())).resize(104, 104).png().toBuffer();
    return `data:image/png;base64,${png.toString("base64")}`;
  } catch {
    return null;
  }
}

const DAY = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata" });

export async function GET(_req: Request, { params }: { params: Promise<{ year: string }> }) {
  const year = Number((await params).year);
  const bundle = Number.isInteger(year) ? await getSeasonBundle(year) : null;
  if (!bundle) return new Response("No such season", { status: 404 });
  const view = seasonView(bundle);
  const rows = await Promise.all(view.standings.map(async (r) => ({ ...r, logo: await readableLogo(r.logo) })));
  const [first, second] = rows;
  const complete = view.status === "complete";
  const played = view.matchesDone > 0;
  const lastDone = bundle.matches.find((m) => m.match_no === view.lastMatchNo);

  const title = !first || !played ? `${year} table`
    : complete ? `${first.owner} won ${year}` : `${first.owner} leads after match ${view.lastMatchNo ?? view.matchesDone}`;
  const sub = first && second && played
    ? `${pts(first.points)} points, ${first.points === second.points ? "level with" : `${pts(first.points - second.points)} ahead of`} ${second.owner}`
    : "";
  const when = complete ? "Final table"
    : played ? `After match ${view.lastMatchNo ?? view.matchesDone} of ${view.matchesTotal}` : "Before the first match";
  const date = lastDone?.starts_at ? DAY.format(new Date(lastDone.starts_at)) : "";

  const H = PAD * 2 + 250 + rows.length * ROW + 24;
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", background: C.bg,
        padding: PAD, fontFamily: "Body", color: C.ink }}>
        <div style={{ display: "flex", justifyContent: "space-between", fontSize: 24, color: C.field, fontWeight: 600 }}>
          <span>Summer is Coming {year}</span>
          <span style={{ color: C.ink2, fontWeight: 400 }}>{[when, date].filter(Boolean).join(", ")}</span>
        </div>
        <div style={{ fontFamily: "Display", fontSize: 72, lineHeight: 1, marginTop: 18 }}>{title}</div>
        <div style={{ fontSize: 28, color: C.ink2, marginTop: 14, height: 36 }}>{sub}</div>
        <div style={{ display: "flex", justifyContent: "flex-end", marginTop: 30, paddingRight: 28, fontSize: 20, color: C.ink2 }}>
          {played && !complete && <span style={{ width: 170, display: "flex", justifyContent: "flex-end" }}>Moved, last match</span>}
          <span style={{ width: 200, display: "flex", justifyContent: "flex-end" }}>Points</span>
        </div>
        <div style={{ display: "flex", flexDirection: "column", marginTop: 8, background: C.card, borderRadius: 24,
          border: `1px solid ${C.line}`, overflow: "hidden" }}>
          {rows.map((r, i) => <Row key={r.owner} r={r} last={i === rows.length - 1} complete={complete} played={played} />)}
        </div>
        <div style={{ display: "flex", justifyContent: "space-between", marginTop: 22, fontSize: 22, color: C.ink2 }}>
          <span>{played && !complete ? "Moved = places gained or lost in the latest match." : ""}</span>
          <span style={{ color: C.field, fontWeight: 600 }}>summer-is-coming.vercel.app</span>
        </div>
      </div>
    ),
    { width: W, height: H, fonts: await loadFonts(),
      headers: { "Cache-Control": "public, max-age=60, s-maxage=300, stale-while-revalidate=600" } },
  );
}

function Row({ r, last, complete, played }: { r: StandingRow; last: boolean; complete: boolean; played: boolean }) {
  const top = r.rank === 1 && played;
  const logo = r.logo;
  return (
    <div style={{ display: "flex", alignItems: "center", height: ROW, paddingRight: 28, position: "relative",
      background: top ? C.goldWash : C.card, borderBottom: last ? "none" : `1px solid ${C.line}` }}>
      <div style={{ width: 8, height: "100%", background: ownerColour(r.owner) }} />
      <div style={{ width: 78, display: "flex", justifyContent: "center", fontFamily: "Display", fontSize: 40,
        color: top ? C.gold : C.ink2 }}>{r.rank}</div>
      {logo
        ? <img src={logo} width={52} height={52} style={{ marginRight: 18, borderRadius: 10 }} alt="" />
        : <div style={{ width: 52, height: 52, marginRight: 18, display: "flex", alignItems: "center", justifyContent: "center" }}>
            <div style={{ width: 18, height: 18, borderRadius: 5, background: ownerColour(r.owner) }} /></div>}
      <div style={{ display: "flex", flexDirection: "column", flex: 1, minWidth: 0 }}>
        <span style={{ fontSize: 32, fontWeight: 600, lineHeight: 1.1 }}>{r.owner}</span>
        <span style={{ fontSize: 22, color: C.ink2, lineHeight: 1.2 }}>{r.team}</span>
      </div>
      {played && !complete && (
        <div style={{ display: "flex", alignItems: "center", justifyContent: "flex-end", width: 170, gap: 14 }}>
          <Move n={r.matchMove} />
          <span style={{ fontSize: 26, color: (r.lastMatch ?? 0) > 0 ? C.up : C.ink2, width: 80, display: "flex",
            justifyContent: "flex-end" }}>{r.lastMatch == null ? "" : r.lastMatch < 0 ? `−${pts(-r.lastMatch)}` : `+${pts(r.lastMatch)}`}</span>
        </div>
      )}
      <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", width: 200 }}>
        <span style={{ fontFamily: "Display", fontSize: 44, lineHeight: 1, color: top ? C.gold : C.ink }}>{pts(r.points)}</span>
        {played && r.gapAbove != null && r.rank > 1 && (
          <span style={{ fontSize: 20, color: C.ink2, marginTop: 4 }}>{pts(r.gapAbove)} behind</span>
        )}
      </div>
      <div style={{ position: "absolute", left: 8, bottom: 0, height: 4, width: `${Math.max(0, r.ofLeader) * 100}%`,
        background: ownerColour(r.owner), opacity: 0.35 }} />
    </div>
  );
}

function Move({ n }: { n: number }) {
  if (!n) return <span style={{ fontSize: 24, color: C.ink2, width: 56, display: "flex", justifyContent: "flex-end" }}>–</span>;
  const up = n > 0;
  return (
    <div style={{ display: "flex", alignItems: "center", justifyContent: "flex-end", width: 56, gap: 6, fontSize: 24,
      fontWeight: 600, color: up ? C.up : C.down }}>
      <svg width="16" height="14" viewBox="0 0 16 14"><path d={up ? "M8 0 L16 14 L0 14 Z" : "M0 0 L16 0 L8 14 Z"} fill={up ? C.up : C.down} /></svg>
      <span>{Math.abs(n)}</span>
    </div>
  );
}
