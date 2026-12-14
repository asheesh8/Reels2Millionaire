"use server";
import { headers } from "next/headers";
import QRCode from "qrcode";
import { auth, ensureDb } from "./server";
import { isOwner, ownerEmail } from "./steps";

type Result<T = object> = ({ ok: true } & T) | { ok: false; error: string };

function message(e: unknown, fallback: string) {
  const m = (e as { body?: { message?: string }; message?: string })?.body?.message ?? (e as Error)?.message;
  return m && m.length < 140 ? m : fallback;
}

export async function signIn(email: string, password: string): Promise<Result<{ next: string }>> {
  if (!isOwner(email)) return { ok: false, error: "Wrong email or password." };
  try {
    await ensureDb();
    const r = (await auth.api.signInEmail({ body: { email: ownerEmail(), password }, headers: await headers() })) as { twoFactorRedirect?: boolean };
    return { ok: true, next: r?.twoFactorRedirect ? "/login/verify" : "/setup/2fa" };
  } catch {
    return { ok: false, error: "Wrong email or password." };
  }
}

/** First time or forgot password: emails a one-time link to set a password. Same answer for any email. */
export async function emailPasswordLink(email: string): Promise<Result> {
  if (!process.env.RESEND_API_KEY) return { ok: false, error: "Email isn't set up on this deployment yet." };
  if (!isOwner(email)) return { ok: true };
  try {
    await ensureDb();
    const ctx = await auth.$context;
    const found = await ctx.internalAdapter.findUserByEmail(ownerEmail());
    if (!found) await ctx.internalAdapter.createUser({ email: ownerEmail(), name: "Owner", emailVerified: true }, { method: "admin" });
    await auth.api.requestPasswordReset({ body: { email: ownerEmail(), redirectTo: "/reset" } });
    return { ok: true };
  } catch (e) {
    console.error("emailPasswordLink failed", e);
    return { ok: false, error: "Couldn't send the email. Try again in a minute." };
  }
}

export async function setPasswordFromLink(token: string, newPassword: string): Promise<Result> {
  if (newPassword.length < 12) return { ok: false, error: "Use at least 12 characters." };
  try {
    await ensureDb();
    await auth.api.resetPassword({ body: { token, newPassword } });
    return { ok: true };
  } catch (e) {
    return { ok: false, error: message(e, "That link expired or was already used. Ask for a new one.") };
  }
}

/** Starts authenticator setup. Needs the password again (Better Auth asks for it). */
export async function startTwoFactor(password: string): Promise<Result<{ qr: string; secret: string; backupCodes: string[] }>> {
  try {
    const r = await auth.api.enableTwoFactor({ body: { password, issuer: "Faceless Studio" }, headers: await headers() });
    const uri = (r as { totpURI: string }).totpURI;
    const secret = new URL(uri).searchParams.get("secret") ?? "";
    const qr = await QRCode.toDataURL(uri, { margin: 1, width: 352 });
    return { ok: true, qr, secret, backupCodes: (r as { backupCodes: string[] }).backupCodes };
  } catch (e) {
    return { ok: false, error: message(e, "That password didn't match.") };
  }
}

/** Checks a six-digit code: finishes setup, or finishes sign-in. */
export async function checkCode(code: string, trustDevice = false): Promise<Result> {
  try {
    await auth.api.verifyTOTP({ body: { code: code.replace(/\s+/g, ""), trustDevice }, headers: await headers() });
    return { ok: true };
  } catch (e) {
    return { ok: false, error: message(e, "That code didn't match. Wait for a fresh one and try again.") };
  }
}

export async function checkBackupCode(code: string): Promise<Result> {
  try {
    await auth.api.verifyBackupCode({ body: { code: code.trim() }, headers: await headers() });
    return { ok: true };
  } catch (e) {
    return { ok: false, error: message(e, "That backup code didn't work.") };
  }
}

export async function changePassword(currentPassword: string, newPassword: string): Promise<Result> {
  if (newPassword.length < 12) return { ok: false, error: "Use at least 12 characters." };
  try {
    await auth.api.changePassword({ body: { currentPassword, newPassword, revokeOtherSessions: true }, headers: await headers() });
    return { ok: true };
  } catch (e) {
    return { ok: false, error: message(e, "Current password is wrong.") };
  }
}
