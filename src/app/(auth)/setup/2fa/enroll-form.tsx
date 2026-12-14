"use client";
import * as React from "react";
import { useRouter } from "next/navigation";
import { Copy } from "lucide-react";
import { supabaseBrowser } from "@/lib/supabase/client";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/field";
import { useToast } from "@/components/ui/toast";
import { SignOut } from "../password/password-form";

type Enrolling = { factorId: string; qr: string; secret: string };

export function EnrollForm() {
  const router = useRouter();
  const toast = useToast();
  const [enrolling, setEnrolling] = React.useState<Enrolling | null>(null);
  const [code, setCode] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string>();
  const started = React.useRef(false);

  React.useEffect(() => {
    if (started.current) return;
    started.current = true;
    (async () => {
      const supabase = supabaseBrowser();
      // A half-finished setup from earlier would block a new one; clear it.
      const { data: list } = await supabase.auth.mfa.listFactors();
      for (const f of list?.all ?? []) if (f.status === "unverified") await supabase.auth.mfa.unenroll({ factorId: f.id });
      const { data, error } = await supabase.auth.mfa.enroll({ factorType: "totp", friendlyName: `Studio ${new Date().toISOString().slice(0, 10)}`, issuer: "Faceless Studio" });
      if (error || !data) return setError(error?.message ?? "Couldn't start. Reload the page.");
      setEnrolling({ factorId: data.id, qr: data.totp.qr_code, secret: data.totp.secret });
    })();
  }, []);

  async function verify(e: React.FormEvent) {
    e.preventDefault();
    if (!enrolling) return;
    setBusy(true);
    setError(undefined);
    const { error } = await supabaseBrowser().auth.mfa.challengeAndVerify({ factorId: enrolling.factorId, code: code.replace(/\s+/g, "") });
    setBusy(false);
    if (error) return setError("That code didn't match. Wait for a fresh one and try again.");
    toast.success("Two-step sign-in is on.");
    router.replace("/");
    router.refresh();
  }

  if (!enrolling) return <div className="flex flex-col gap-3">{error ? <p className="text-sm text-danger" role="alert">{error}</p> : <p className="text-sm text-text-muted">Getting your code ready…</p>}</div>;

  return (
    <form onSubmit={verify} className="flex flex-col gap-4">
      <ol className="list-decimal space-y-1 pl-5 text-sm text-text-muted">
        <li>Open Google Authenticator, Authy, 1Password or any authenticator app.</li>
        <li>Scan this code (or type the key).</li>
        <li>Enter the six-digit code it shows.</li>
      </ol>
      {/* The QR is an SVG data URI from Supabase; it never leaves this page. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={enrolling.qr} alt="QR code for your authenticator app" width={176} height={176} className="mx-auto rounded-md bg-white p-2" />
      <button type="button" onClick={() => navigator.clipboard?.writeText(enrolling.secret).then(() => toast.success("Key copied"))} className="flex max-w-full items-center justify-center gap-2 rounded-md border border-border bg-control px-2 py-1.5 font-mono text-xs">
        <span className="truncate">{enrolling.secret}</span><Copy className="size-3.5 shrink-0" />
      </button>
      <Field label="Six-digit code" htmlFor="totp">
        <Input id="totp" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9 ]{6,7}" required autoFocus value={code} onChange={(e) => setCode(e.target.value)} className="text-center font-mono text-lg tracking-[0.4em]" />
      </Field>
      {error ? <p className="text-sm text-danger" role="alert">{error}</p> : null}
      <Button type="submit" variant="primary" size="lg" loading={busy}>Turn on and open studio</Button>
      <SignOut />
    </form>
  );
}
