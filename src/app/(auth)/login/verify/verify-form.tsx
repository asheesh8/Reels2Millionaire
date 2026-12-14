"use client";
import * as React from "react";
import { useRouter } from "next/navigation";
import { supabaseBrowser } from "@/lib/supabase/client";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/field";
import { SignOut } from "../../setup/password/password-form";
import { safeNext } from "@/lib/auth/steps";

export function VerifyForm() {
  const router = useRouter();
  const [code, setCode] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string>();

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(undefined);
    const supabase = supabaseBrowser();
    const { data } = await supabase.auth.mfa.listFactors();
    const clean = code.replace(/\s+/g, "");
    // Try each verified authenticator, newest first, so a second phone never locks out the first.
    const factors = [...(data?.totp ?? [])].filter((f) => f.status === "verified").sort((a, b) => b.created_at.localeCompare(a.created_at));
    for (const f of factors) {
      const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId: f.id, code: clean });
      if (!error) {
        router.replace(safeNext(new URLSearchParams(window.location.search).get("next")));
        router.refresh();
        return;
      }
    }
    setBusy(false);
    setError("That code didn't work. Codes change every 30 seconds; wait for the next one and try again.");
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      <Field label="Six-digit code" htmlFor="code">
        <Input id="code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9 ]{6,7}" required autoFocus value={code} onChange={(e) => setCode(e.target.value)} className="text-center font-mono text-lg tracking-[0.4em]" />
      </Field>
      {error ? <p className="text-sm text-danger" role="alert">{error}</p> : null}
      <Button type="submit" variant="primary" size="lg" loading={busy}>Verify</Button>
      <SignOut />
    </form>
  );
}
