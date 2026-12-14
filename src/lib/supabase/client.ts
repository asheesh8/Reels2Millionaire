"use client";
import { createBrowserClient } from "@supabase/ssr";

let browser: ReturnType<typeof createBrowserClient> | undefined;

/** Supabase client for client components (sign in, 2FA). */
export function supabaseBrowser() {
  browser ??= createBrowserClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!);
  return browser;
}
