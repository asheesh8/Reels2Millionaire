"use client";
import * as React from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/field";
import { useToast } from "@/components/ui/toast";
import { changePassword } from "@/lib/auth/actions";

export function PasswordForm() {
  const router = useRouter();
  const toast = useToast();
  const [current, setCurrent] = React.useState("");
  const [pw, setPw] = React.useState("");
  const [again, setAgain] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string>();

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (pw !== again) return setError("The two new passwords don't match.");
    setBusy(true);
    setError(undefined);
    const r = await changePassword(current, pw);
    setBusy(false);
    if (!r.ok) return setError(r.error);
    toast.success("Password changed.");
    router.replace("/");
    router.refresh();
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      <Field label="Current password" htmlFor="cur">
        <Input id="cur" type="password" autoComplete="current-password" required autoFocus value={current} onChange={(e) => setCurrent(e.target.value)} />
      </Field>
      <Field label="New password" htmlFor="pw" hint={pw && pw.length < 12 ? `${12 - pw.length} more characters` : undefined}>
        <Input id="pw" type="password" autoComplete="new-password" minLength={12} required value={pw} onChange={(e) => setPw(e.target.value)} />
      </Field>
      <Field label="Type it again" htmlFor="again">
        <Input id="again" type="password" autoComplete="new-password" minLength={12} required value={again} onChange={(e) => setAgain(e.target.value)} />
      </Field>
      {error ? <p className="text-sm text-danger" role="alert">{error}</p> : null}
      <Button type="submit" variant="primary" size="lg" loading={busy}>Save new password</Button>
      <a href="/" className="text-center text-xs text-text-faint underline-offset-4 hover:underline">Cancel</a>
    </form>
  );
}

export function SignOut() {
  return (
    <button formAction="/auth/signout" formMethod="post" formNoValidate className="text-xs text-text-faint underline-offset-4 hover:underline">Sign out</button>
  );
}
