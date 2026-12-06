import { NextResponse, type NextRequest } from "next/server";
import { AT, RT } from "@/lib/auth";
import { WHO } from "@/lib/viewer";

export async function POST(request: NextRequest) {
  const res = NextResponse.redirect(new URL("/me", request.nextUrl.origin), 303);
  res.cookies.delete(AT);
  res.cookies.delete(RT);
  res.cookies.delete(WHO);
  return res;
}
