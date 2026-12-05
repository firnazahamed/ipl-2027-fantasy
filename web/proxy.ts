// Keeps owners signed in: refreshes the Supabase access token shortly before it expires,
// on owner pages only. Public pages never run this, so they stay cached.
import { NextResponse, type NextRequest } from "next/server";
import { AT, RT, cookieOptions, refresh, secondsLeft } from "@/lib/auth";

export async function proxy(request: NextRequest) {
  const at = request.cookies.get(AT)?.value, rt = request.cookies.get(RT)?.value;
  if (!rt || secondsLeft(at) > 120) return NextResponse.next();
  try {
    const t = await refresh(rt);
    // Pass the new token to this request's page as well as storing it.
    request.cookies.set(AT, t.access_token);
    request.cookies.set(RT, t.refresh_token);
    const res = NextResponse.next({ request: { headers: request.headers } });
    res.cookies.set(AT, t.access_token, cookieOptions(t.expires_in));
    res.cookies.set(RT, t.refresh_token, cookieOptions(60 * 60 * 24 * 60));
    return res;
  } catch {
    const res = NextResponse.next();
    res.cookies.delete(AT);
    res.cookies.delete(RT);
    return res;
  }
}

export const config = { matcher: ["/me/:path*", "/admin/:path*"] };
