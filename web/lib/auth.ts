// Google sign-in through Supabase Auth, with plain fetch (no SDK), and calls to the
// database as the signed-in owner. Tokens live in httpOnly cookies; proxy.ts refreshes them.
import { cookies } from "next/headers";

export const AT = "sic_at";       // access token (about an hour)
export const RT = "sic_rt";       // refresh token (rotates on each refresh)
export const PKCE = "sic_pkce";   // code verifier during the Google round trip

const base = () => {
  const url = process.env.SUPABASE_URL, key = process.env.SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) throw new Error("Set SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY.");
  return { url: url.replace(/\/$/, ""), key };
};

export const cookieOptions = (maxAge: number) => ({
  httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax" as const, path: "/", maxAge,
});

// ── PKCE ─────────────────────────────────────────────────────────────────────

const b64url = (bytes: ArrayBuffer | Uint8Array) =>
  Buffer.from(bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes)).toString("base64url");

export function newVerifier(): string {
  return b64url(crypto.getRandomValues(new Uint8Array(48)));
}

export async function challengeFor(verifier: string): Promise<string> {
  return b64url(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier)));
}

export function authorizeUrl(redirectTo: string, challenge: string): string {
  const { url } = base();
  const q = new URLSearchParams({ provider: "google", redirect_to: redirectTo, code_challenge: challenge,
    code_challenge_method: "s256" });
  return `${url}/auth/v1/authorize?${q}`;
}

// ── Tokens ───────────────────────────────────────────────────────────────────

export type Tokens = { access_token: string; refresh_token: string; expires_in: number; user?: { email?: string } };

async function tokenRequest(grant: "pkce" | "refresh_token", body: Record<string, string>): Promise<Tokens> {
  const { url, key } = base();
  const res = await fetch(`${url}/auth/v1/token?grant_type=${grant}`, {
    method: "POST", headers: { apikey: key, "Content-Type": "application/json" }, body: JSON.stringify(body), cache: "no-store",
  });
  if (!res.ok) throw new Error(`Sign-in failed (${res.status}): ${(await res.text()).slice(0, 200)}`);
  return res.json() as Promise<Tokens>;
}

export const exchangeCode = (code: string, verifier: string) =>
  tokenRequest("pkce", { auth_code: code, code_verifier: verifier });
export const refresh = (refreshToken: string) => tokenRequest("refresh_token", { refresh_token: refreshToken });

/** Seconds until the access token expires (negative if expired). No signature check: the database does that. */
export function secondsLeft(token: string | undefined): number {
  if (!token) return -1;
  try {
    const payload = JSON.parse(Buffer.from(token.split(".")[1], "base64url").toString());
    return (payload.exp ?? 0) - Date.now() / 1000;
  } catch {
    return -1;
  }
}

export async function accessToken(): Promise<string | null> {
  const t = (await cookies()).get(AT)?.value;
  return t && secondsLeft(t) > 0 ? t : null;
}

// ── Calls as the signed-in owner ─────────────────────────────────────────────

export class DbError extends Error {}

/** Call a database function as the signed-in owner. Throws DbError with the database's message. */
export async function rpc<T = unknown>(fn: string, args: Record<string, unknown>, token?: string | null): Promise<T> {
  const { url, key } = base();
  const t = token ?? (await accessToken());
  if (!t) throw new DbError("Your sign-in has expired. Sign in again.");
  const res = await fetch(`${url}/rest/v1/rpc/${fn}`, {
    method: "POST", cache: "no-store",
    headers: { apikey: key, Authorization: `Bearer ${t}`, "Content-Type": "application/json" },
    body: JSON.stringify(args),
  });
  const text = await res.text();
  if (!res.ok) {
    let msg = text;
    try { msg = (JSON.parse(text) as { message?: string }).message ?? text; } catch { /* keep text */ }
    throw new DbError(msg);
  }
  return (text ? JSON.parse(text) : null) as T;
}

export type Me = { handle: string | null; email: string | null; admin: boolean };

/** Who is signed in. handle is null for a Google account that isn't one of the league's. */
export async function me(): Promise<Me | null> {
  const t = await accessToken();
  if (!t) return null;
  let email: string | null = null;
  try { email = JSON.parse(Buffer.from(t.split(".")[1], "base64url").toString()).email ?? null; } catch { /* ignore */ }
  const handle = await rpc<string | null>("claim_owner", {}, t).catch(() => null);
  const admin = handle ? await rpc<boolean>("is_admin", {}, t).catch(() => false) : false;
  return { handle, email, admin };
}
