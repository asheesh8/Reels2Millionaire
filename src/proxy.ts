import { NextResponse, type NextRequest } from "next/server";
import { auth, configured, ensureDb } from "@/lib/auth/server";
import { ENROLL_PATH, isOwner, LOGIN_PAGES, nextStep } from "@/lib/auth/steps";

/**
 * Runs before every page. Anyone who hasn't signed in with the owner's
 * password AND an authenticator code is sent to the step they're on.
 */
export async function proxy(request: NextRequest) {
  const url = request.nextUrl;
  const path = url.pathname;

  // Better Auth's own endpoints, the Mac's token-checked door and sign-out check access themselves.
  if (path.startsWith("/api/auth/") || path.startsWith("/api/worker/") || path === "/api/media" || path === "/auth/signout") return NextResponse.next();

  if (!configured()) {
    return new NextResponse(
      "<!doctype html><meta charset=utf-8><title>Not configured</title><body style=\"font:16px system-ui;max-width:32rem;margin:15vh auto;padding:0 1rem\"><h1>Studio not configured yet</h1><p>Set DATABASE_URL (Neon), BETTER_AUTH_SECRET and OWNER_EMAIL on this deployment.</p>",
      { status: 503, headers: { "content-type": "text/html; charset=utf-8" } },
    );
  }

  await ensureDb();
  const session = await auth.api.getSession({ headers: request.headers }).catch(() => null);
  const user = session?.user as { email?: string; twoFactorEnabled?: boolean | null } | undefined;
  const signedIn = !!user && isOwner(user.email);
  const step = nextStep({ signedIn, twoFactorEnabled: !!user?.twoFactorEnabled });

  const onLogin = LOGIN_PAGES.includes(path);
  const allowed =
    step === "login" ? onLogin : step === "enroll" ? path === ENROLL_PATH : !onLogin && path !== ENROLL_PATH;

  if (allowed) return NextResponse.next();
  const to = url.clone();
  to.search = "";
  if (step === "done") to.pathname = "/";
  else if (step === "enroll") to.pathname = ENROLL_PATH;
  else {
    to.pathname = "/login";
    if (path !== "/" && !path.startsWith("/setup")) to.searchParams.set("next", path);
  }
  return NextResponse.redirect(to);
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:png|jpg|jpeg|svg|ico|webp|mp4|webm|txt|xml|json|js|css|woff2?)$).*)"],
};
