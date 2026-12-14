import { NextResponse, type NextRequest } from "next/server";
import { createServerClient } from "@supabase/ssr";
import { isOwner, nextStep, STEP_PATH } from "@/lib/auth/steps";

/**
 * Runs before every page. Refreshes the Supabase session and sends anyone who
 * hasn't finished all three proofs (email, password, authenticator code) to
 * the step they're on. Only OWNER_EMAIL can get past the first step.
 */
export async function proxy(request: NextRequest) {
  const url = request.nextUrl;
  const path = url.pathname;

  if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || !process.env.OWNER_EMAIL) {
    return new NextResponse(
      "<!doctype html><meta charset=utf-8><title>Not configured</title><body style=\"font:16px system-ui;max-width:32rem;margin:15vh auto;padding:0 1rem\"><h1>Studio not configured yet</h1><p>Set NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY and OWNER_EMAIL on this deployment.</p>",
      { status: 503, headers: { "content-type": "text/html; charset=utf-8" } },
    );
  }

  let response = NextResponse.next({ request });
  const supabase = createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: (list) => {
        for (const { name, value } of list) request.cookies.set(name, value);
        response = NextResponse.next({ request });
        for (const { name, value, options } of list) response.cookies.set(name, value, options);
      },
    },
  });

  // Auth routes handle their own session work.
  if (path.startsWith("/auth/")) return response;

  // getClaims verifies the token's signature; the level (aal) comes from the verified token.
  const { data: claimsData } = await supabase.auth.getClaims();
  const claims = claimsData?.claims as { sub?: string; email?: string; aal?: string; user_metadata?: { studio_password_set?: boolean } } | undefined;
  const signedIn = !!claims?.sub;

  if (signedIn && !isOwner(claims?.email)) {
    // Someone else's session (shared Supabase project): never let it in.
    await supabase.auth.signOut();
    const to = url.clone();
    to.pathname = "/login";
    to.search = "?denied=1";
    const r = NextResponse.redirect(to);
    for (const c of response.cookies.getAll()) r.cookies.set(c);
    return r;
  }

  let nextLevel: string | null = null;
  if (signedIn) {
    const { data } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
    nextLevel = data?.nextLevel ?? null;
  }
  const step = nextStep({ signedIn, hasPassword: !!claims?.user_metadata?.studio_password_set, currentLevel: claims?.aal ?? null, nextLevel });

  const authPages = Object.values(STEP_PATH);
  const onAuthPage = authPages.some((p) => path === p);
  const allowed = step === "done" ? !onAuthPage || path === STEP_PATH.password : path === STEP_PATH[step];

  if (!allowed) {
    const to = url.clone();
    to.search = "";
    if (step === "done") {
      to.pathname = "/";
    } else {
      to.pathname = STEP_PATH[step];
      if (!onAuthPage && path !== "/") to.searchParams.set("next", path);
    }
    const r = NextResponse.redirect(to);
    for (const c of response.cookies.getAll()) r.cookies.set(c);
    return r;
  }
  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:png|jpg|jpeg|svg|ico|webp|mp4|webm|txt|xml|json|js|css|woff2?)$).*)"],
};
