"use server";
import { headers } from "next/headers";
import { createClient } from "@/lib/supabase/server";
import { isOwner } from "./steps";

type Result = { ok: true } | { ok: false; error: string };

async function origin() {
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host");
  const proto = h.get("x-forwarded-proto") ?? "https";
  return process.env.NEXT_PUBLIC_APP_URL ?? `${proto}://${host}`;
}

/** First sign-in, or a forgotten password: email a one-time sign-in link. Only the owner's email gets one. */
export async function sendLink(email: string): Promise<Result> {
  // Same answer either way, so the page never confirms which email is the owner's.
  const sent: Result = { ok: true };
  if (!isOwner(email)) return sent;
  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithOtp({
    email: email.trim().toLowerCase(),
    options: { emailRedirectTo: `${await origin()}/auth/callback`, shouldCreateUser: true },
  });
  if (error) return { ok: false, error: error.message.includes("rate") ? "Too many emails just now. Wait a minute and try again." : "Couldn't send the email. Try again in a minute." };
  return sent;
}

export async function signInWithPassword(email: string, password: string): Promise<Result> {
  const bad: Result = { ok: false, error: "That email and password don't match." };
  if (!isOwner(email)) return bad;
  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({ email: email.trim().toLowerCase(), password });
  return error ? bad : { ok: true };
}

/** Save the owner's password and mark it set, then refresh the session so the new mark is in the token. */
export async function savePassword(password: string): Promise<Result> {
  if (password.length < 12) return { ok: false, error: "Use at least 12 characters." };
  const supabase = await createClient();
  const { data: u } = await supabase.auth.getUser();
  if (!u.user || !isOwner(u.user.email)) return { ok: false, error: "Your sign-in expired. Start again from the sign-in page." };
  const { error } = await supabase.auth.updateUser({ password, data: { studio_password_set: true } });
  if (error) {
    if (/weak|pwned|leaked/i.test(error.message)) return { ok: false, error: "That password is too common or was in a data leak. Pick another." };
    if (/same/i.test(error.message)) return { ok: false, error: "That's your current password. Pick a new one." };
    return { ok: false, error: error.message };
  }
  await supabase.auth.refreshSession();
  return { ok: true };
}
