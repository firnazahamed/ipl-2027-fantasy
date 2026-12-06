import { NextResponse, type NextRequest } from "next/server";
import { AT, PKCE, RT, cookieOptions, exchangeCode, rpc } from "@/lib/auth";
import { WHO, whoValue } from "@/lib/viewer";

/** Back from Google: swap the code for tokens, link the owner by email, go to their page. */
export async function GET(request: NextRequest) {
  const code = request.nextUrl.searchParams.get("code");
  const verifier = request.cookies.get(PKCE)?.value;
  const next = request.nextUrl.searchParams.get("next") ?? "/me";
  const to = (path: string) => new URL(path.startsWith("/") ? path : "/me", request.nextUrl.origin);
  if (!code || !verifier) return NextResponse.redirect(to("/me?error=signin"));
  try {
    const t = await exchangeCode(code, verifier);
    const handle = await rpc<string | null>("claim_owner", {}, t.access_token);
    const res = NextResponse.redirect(to(handle ? next : "/me?error=unknown"));
    res.cookies.set(AT, t.access_token, cookieOptions(t.expires_in));
    res.cookies.set(RT, t.refresh_token, cookieOptions(60 * 60 * 24 * 60));
    res.cookies.delete(PKCE);
    if (handle) {
      const admin = await rpc<boolean>("is_admin", {}, t.access_token).catch(() => false);
      res.cookies.set(WHO, whoValue(handle, admin), { ...cookieOptions(60 * 60 * 24 * 60), httpOnly: false });
    }
    return res;
  } catch {
    return NextResponse.redirect(to("/me?error=signin"));
  }
}
