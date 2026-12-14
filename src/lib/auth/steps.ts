/**
 * The studio has exactly one account: the owner's email (OWNER_EMAIL).
 * Getting in takes three proofs, in order:
 *   1. the email (a sign-in link the first time; afterwards email + password)
 *   2. a password the owner sets on first sign-in
 *   3. a code from an authenticator app (TOTP), set up right after the password
 * Every page except the sign-in pages needs all three (Supabase AAL2).
 */
export type Step = "login" | "password" | "enroll" | "verify" | "done";

export const STEP_PATH: Record<Exclude<Step, "done">, string> = {
  login: "/login",
  password: "/setup/password",
  enroll: "/setup/2fa",
  verify: "/login/verify",
};

export function ownerEmail() {
  return (process.env.OWNER_EMAIL ?? "").trim().toLowerCase();
}

export function isOwner(email: string | null | undefined) {
  const owner = ownerEmail();
  return !!owner && (email ?? "").trim().toLowerCase() === owner;
}

/** Where a session stands. `hasPassword` comes from user_metadata, set when the owner saves a password here. */
export function nextStep(s: { signedIn: boolean; hasPassword: boolean; currentLevel: string | null; nextLevel: string | null }): Step {
  if (!s.signedIn) return "login";
  // Once an authenticator exists, its code always comes before anything else (a sign-in link alone is not enough).
  if (s.nextLevel === "aal2" && s.currentLevel !== "aal2") return "verify";
  if (!s.hasPassword) return "password";
  if (s.nextLevel !== "aal2") return "enroll";
  return "done";
}

/** Safe in-app path for `next`: never an absolute or protocol-relative URL. */
export function safeNext(raw: string | null | undefined, fallback = "/") {
  if (!raw || !raw.startsWith("/") || raw.startsWith("//") || raw.startsWith("/\\")) return fallback;
  return raw;
}
