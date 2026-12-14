/**
 * The studio has exactly one account: the owner's email (OWNER_EMAIL).
 * Getting in takes, in order:
 *   1. email + password (the first password is set from an emailed link)
 *   2. a code from an authenticator app (TOTP), set up right after the first sign-in
 * Every studio page needs both.
 */
export type Step = "login" | "enroll" | "done";

export const LOGIN_PAGES = ["/login", "/login/verify", "/reset"];
export const ENROLL_PATH = "/setup/2fa";
export const CHANGE_PASSWORD_PATH = "/setup/password";

export function ownerEmail() {
  return (process.env.OWNER_EMAIL ?? "").trim().toLowerCase();
}

export function isOwner(email: string | null | undefined) {
  const owner = ownerEmail();
  return !!owner && (email ?? "").trim().toLowerCase() === owner;
}

/** Where a session stands. */
export function nextStep(s: { signedIn: boolean; twoFactorEnabled: boolean }): Step {
  if (!s.signedIn) return "login";
  if (!s.twoFactorEnabled) return "enroll";
  return "done";
}

/** Safe in-app path for `next`: never an absolute or protocol-relative URL. */
export function safeNext(raw: string | null | undefined, fallback = "/") {
  if (!raw || !raw.startsWith("/") || raw.startsWith("//") || raw.startsWith("/\\")) return fallback;
  return raw;
}
