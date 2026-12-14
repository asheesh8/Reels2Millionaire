import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { isOwner, safeNext } from "@/lib/auth/steps";

/** The emailed sign-in link lands here: swap its code for a session, then the proxy sends the owner to the next step. */
export async function GET(request: NextRequest) {
  const url = request.nextUrl;
  const code = url.searchParams.get("code");
  const next = safeNext(url.searchParams.get("next"));
  if (code) {
    const supabase = await createClient();
    const { data, error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error && isOwner(data.user?.email)) {
      return NextResponse.redirect(new URL(next, url.origin));
    }
    if (!error) await supabase.auth.signOut();
  }
  return NextResponse.redirect(new URL("/login?error=expired", url.origin));
}
