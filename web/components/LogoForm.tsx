"use client";

// My team: change the team logo. The picture is squared and shrunk to 256px in the browser
// (WebP where the browser can make it, else PNG), so uploads stay small whatever the phone camera gives.
import { useRef, useState, useTransition } from "react";
import { restoreCrest, uploadLogo, type Result } from "@/app/me/actions";
import { TeamLogo } from "./Crest";

const SIZE = 256;

async function squared(file: File): Promise<Blob> {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    // Fit the whole picture in the square (no cropping), on a transparent background.
    const scale = Math.min(SIZE / img.naturalWidth, SIZE / img.naturalHeight, 1) || 1;
    const w = Math.round(img.naturalWidth * scale), h = Math.round(img.naturalHeight * scale);
    const canvas = document.createElement("canvas");
    canvas.width = SIZE; canvas.height = SIZE;
    const ctx = canvas.getContext("2d")!;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(img, (SIZE - w) / 2, (SIZE - h) / 2, w, h);
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/webp", 0.9));
    if (blob && blob.type === "image/webp") return blob;
    return await new Promise<Blob>((r, x) => canvas.toBlob((b) => (b ? r(b) : x(new Error("png"))), "image/png"));
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function LogoForm({ year, team, current, crest, crestUrl }:
  { year: number; team: string; current: string | null; crest: string | null; crestUrl: string | null }) {
  const [preview, setPreview] = useState<{ blob: Blob; url: string } | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const [pending, start] = useTransition();
  const input = useRef<HTMLInputElement>(null);
  const shown = preview?.url ?? current;

  const pick = async (f: File | undefined) => {
    setResult(null);
    if (!f) return;
    if (!/^image\/(png|jpeg|webp|gif|heic|heif)$/.test(f.type) && f.type !== "") {
      setResult({ ok: false, error: "Pick a picture: PNG, JPEG or WebP." });
      return;
    }
    try {
      const blob = await squared(f);
      if (preview) URL.revokeObjectURL(preview.url);
      setPreview({ blob, url: URL.createObjectURL(blob) });
    } catch {
      setResult({ ok: false, error: "That picture couldn't be read. Try a PNG or JPEG." });
    }
  };

  const save = () => start(async () => {
    if (!preview) return;
    const form = new FormData();
    form.set("logo", new File([preview.blob], `logo.${preview.blob.type === "image/webp" ? "webp" : "png"}`, { type: preview.blob.type }));
    const r = await uploadLogo(year, form);
    setResult(r);
    if (r.ok) setPreview(null);
  });

  const isCrest = !!crestUrl && current === crestUrl;
  return (
    <div className="logo-form">
      <div className="logo-now">
        {shown ? <TeamLogo src={shown} size={96} /> : <span className="logo-empty" aria-hidden>?</span>}
        <span className="small muted">{preview ? "Preview, not saved yet" : isCrest ? "The league crest" : current ? "Your logo" : "No logo yet"}</span>
      </div>
      <div className="logo-actions">
        <p className="small muted">A square picture works best. It&apos;s shown small next to {team} on the table, squads and your owner page.</p>
        <input ref={input} id="logo-file" type="file" accept="image/png,image/jpeg,image/webp" className="sr-only"
          onChange={(e) => pick(e.target.files?.[0])} />
        <div className="logo-buttons">
          <button type="button" onClick={() => input.current?.click()} disabled={pending}>{preview ? "Pick another" : "Upload a logo"}</button>
          {preview && <button type="button" className="primary" onClick={save} disabled={pending}>{pending ? "Saving…" : "Save logo"}</button>}
          {preview && <button type="button" onClick={() => { URL.revokeObjectURL(preview.url); setPreview(null); }} disabled={pending}>Cancel</button>}
          {!preview && crest && !isCrest && (
            <button type="button" disabled={pending} onClick={() => start(async () => setResult(await restoreCrest(year, crest)))}>Use the league crest</button>
          )}
        </div>
        {result && <p className={result.ok ? "result ok small" : "result bad small"} role="status">{result.ok ? result.message : result.error}</p>}
      </div>
    </div>
  );
}
