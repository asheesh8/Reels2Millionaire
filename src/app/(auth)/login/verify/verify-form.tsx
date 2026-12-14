"use client";
import * as React from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/field";
import { checkBackupCode, checkCode } from "@/lib/auth/actions";
import { safeNext } from "@/lib/auth/steps";

export function VerifyForm() {
  const router = useRouter();
  const params = useSearchParams();
  const [code, setCode] = React.useState("");
  const [backup, setBackup] = React.useState(false);
  const [trust, setTrust] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string>();

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(undefined);
    const r = backup ? await checkBackupCode(code) : await checkCode(code, trust);
    setBusy(false);
    if (!r.ok) return setError(r.error);
    router.replace(safeNext(params.get("next")));
    router.refresh();
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      {backup ? (
        <Field label="Backup code" htmlFor="code">
          <Input id="code" autoComplete="one-time-code" required autoFocus value={code} onChange={(e) => setCode(e.target.value)} className="text-center font-mono" />
        </Field>
      ) : (
        <Field label="Six-digit code" htmlFor="code">
          <Input id="code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9 ]{6,7}" required autoFocus value={code} onChange={(e) => setCode(e.target.value)} className="text-center font-mono text-lg tracking-[0.4em]" />
        </Field>
      )}
      {!backup ? (
        <label className="flex items-center gap-2 text-sm text-text-muted">
          <input type="checkbox" checked={trust} onChange={(e) => setTrust(e.target.checked)} className="size-4 accent-[var(--color-accent)]" />
          Trust this device for 30 days
        </label>
      ) : null}
      {error ? <p className="text-sm text-danger" role="alert">{error}</p> : null}
      <Button type="submit" variant="primary" size="lg" loading={busy}>Open studio</Button>
      <button type="button" onClick={() => { setBackup(!backup); setCode(""); setError(undefined); }} className="text-sm text-text-muted underline-offset-4 hover:text-text hover:underline">
        {backup ? "Use the app code instead" : "Lost your phone? Use a backup code"}
      </button>
      <a href="/login" className="text-center text-xs text-text-faint underline-offset-4 hover:underline">Start over</a>
    </form>
  );
}
