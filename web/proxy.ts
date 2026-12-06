// Keeps owners signed in: refreshes the Supabase access token shortly before it expires,
// on owner pages and the status call only. Public pages never run this, so they stay cached.
// Also keeps the readable "who" cookie (lib/viewer.ts) in step with the sign-in.
import { NextResponse, type NextRequest } from "next/server";
import { AT, RT, cookieOptions, refresh, rpc, secondsLeft } from "@/lib/auth";
import { WHO, whoValue } from "@/lib/viewer";

const LONG = 60 * 60 * 24 * 60;

export async function proxy(request: NextRequest) {
  let at = request.cookies.get(AT)?.value;
  const rt = request.cookies.get(RT)?.value;
  // A readable cookie is plain JSON once decoded; anything else (an older, double-encoded one) is set again.
  const hasWho = request.cookies.get(WHO)?.value.startsWith("{") ?? false;
  if (!rt && !at) {
    if (!request.cookies.has(WHO)) return NextResponse.next();
    const res = NextResponse.next();
    res.cookies.delete(WHO);
    return res;
  }

  let fresh: { access_token: string; refresh_token: string; expires_in: number } | null = null;
  if (rt && secondsLeft(at) <= 120) {
    try {
      fresh = await refresh(rt);
      at = fresh.access_token;
      // Pass the new token to this request's page as well as storing it.
      request.cookies.set(AT, fresh.access_token);
      request.cookies.set(RT, fresh.refresh_token);
    } catch {
      const res = NextResponse.next();
      res.cookies.delete(AT);
      res.cookies.delete(RT);
      res.cookies.delete(WHO);
      return res;
    }
  }

  // Signed in before the "who" cookie existed: set it now.
  let who: string | null = null;
  if (!hasWho && at && secondsLeft(at) > 0) {
    const handle = await rpc<string | null>("claim_owner", {}, at).catch(() => null);
    if (handle) who = whoValue(handle, await rpc<boolean>("is_admin", {}, at).catch(() => false));
  }

  const res = fresh ? NextResponse.next({ request: { headers: request.headers } }) : NextResponse.next();
  if (fresh) {
    res.cookies.set(AT, fresh.access_token, cookieOptions(fresh.expires_in));
    res.cookies.set(RT, fresh.refresh_token, cookieOptions(LONG));
  }
  if (who) res.cookies.set(WHO, who, { ...cookieOptions(LONG), httpOnly: false });
  return res;
}

export const config = { matcher: ["/me/:path*", "/admin/:path*", "/api/me"] };
