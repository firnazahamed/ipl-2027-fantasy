import { NextResponse, type NextRequest } from "next/server";
import { PKCE, authorizeUrl, challengeFor, cookieOptions, newVerifier } from "@/lib/auth";

/** Start Google sign-in: remember a PKCE verifier, send the browser to Supabase Auth. */
export async function GET(request: NextRequest) {
  const verifier = newVerifier();
  const next = request.nextUrl.searchParams.get("next") ?? "/me";
  const back = new URL("/auth/callback", request.nextUrl.origin);
  back.searchParams.set("next", next.startsWith("/") ? next : "/me");
  const res = NextResponse.redirect(authorizeUrl(back.toString(), await challengeFor(verifier)));
  res.cookies.set(PKCE, verifier, cookieOptions(600));
  return res;
}
