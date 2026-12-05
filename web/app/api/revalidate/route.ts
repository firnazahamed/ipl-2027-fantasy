import { revalidateTag } from "next/cache";
import { NextResponse, type NextRequest } from "next/server";

/** The scoring job calls this after it writes, so pages show new points straight away. */
export async function POST(request: NextRequest) {
  const secret = process.env.REVALIDATE_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ ok: false }, { status: 401 });
  }
  revalidateTag("sic", { expire: 0 });
  return NextResponse.json({ ok: true });
}
