import { NextResponse } from "next/server";
import { auth } from "@/lib/auth/server";

export async function POST(req: Request) {
  const res = NextResponse.redirect(new URL("/login", req.url), 303);
  try {
    const r = await auth.api.signOut({ headers: req.headers, asResponse: true });
    for (const c of r.headers.getSetCookie()) res.headers.append("set-cookie", c);
  } catch {
    // Already signed out.
  }
  return res;
}
