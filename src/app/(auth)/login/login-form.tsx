"use client";
import * as React from "react";
import { useRouter } from "next/navigation";
import { MailCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/field";
import { emailPasswordLink, signIn } from "@/lib/auth/actions";

export function LoginForm({ notice, next }: { notice?: string; next?: string }) {
  const router = useRouter();
  const [email, setEmail] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [busy, setBusy] = React.useState<"password" | "link" | null>(null);
  const [error, setError] = React.useState<string | undefined>(notice);
  const [sent, setSent] = React.useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy("password");
    setError(undefined);
    const r = await signIn(email, password);
    setBusy(null);
    if (!r.ok) return setError(r.error);
    const to = r.next === "/login/verify" && next ? `${r.next}?next=${encodeURIComponent(next)}` : r.next;
    router.replace(to);
    router.refresh();
  }

  async function link() {
    if (!email) return setError("Type your email first.");
    setBusy("link");
    setError(undefined);
    const r = await emailPasswordLink(email);
    setBusy(null);
    if (!r.ok) return setError(r.error);
    setSent(true);
  }

  if (sent)
    return (
      <div className="flex flex-col items-center gap-3 py-2 text-center">
        <MailCheck className="size-8 text-accent" />
        <p className="text-sm">If that's the owner's email, a link to set your password is on its way. It works once, for 30 minutes.</p>
        <button onClick={() => setSent(false)} className="text-sm text-text-muted underline-offset-4 hover:text-text hover:underline">Back</button>
      </div>
    );

  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      <Field label="Email" htmlFor="email">
        <Input id="email" type="email" autoComplete="email" required autoFocus value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" />
      </Field>
      <Field label="Password" htmlFor="password">
        <Input id="password" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
      </Field>
      {error ? <p className="text-sm text-danger" role="alert">{error}</p> : null}
      <Button type="submit" variant="primary" size="lg" loading={busy === "password"} disabled={!password}>Sign in</Button>
      <button type="button" onClick={link} disabled={busy !== null} className="text-sm text-text-muted underline-offset-4 hover:text-text hover:underline">
        {busy === "link" ? "Sending…" : "First time, or forgot your password? Email me a link"}
      </button>
    </form>
  );
}
