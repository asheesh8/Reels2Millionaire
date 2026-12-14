"use client";
import * as React from "react";
import { useRouter } from "next/navigation";
import { Copy } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/field";
import { useToast } from "@/components/ui/toast";
import { checkCode, startTwoFactor } from "@/lib/auth/actions";
import { SignOut } from "../password/password-form";

type Enrolling = { qr: string; secret: string; backupCodes: string[] };

export function EnrollForm() {
  const router = useRouter();
  const toast = useToast();
  const [password, setPassword] = React.useState("");
  const [enrolling, setEnrolling] = React.useState<Enrolling | null>(null);
  const [code, setCode] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string>();

  async function start(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(undefined);
    const r = await startTwoFactor(password);
    setBusy(false);
    setPassword("");
    if (!r.ok) return setError(r.error);
    setEnrolling({ qr: r.qr, secret: r.secret, backupCodes: r.backupCodes });
  }

  async function verify(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(undefined);
    const r = await checkCode(code);
    setBusy(false);
    if (!r.ok) return setError(r.error);
    toast.success("Two-step sign-in is on.");
    router.replace("/");
    router.refresh();
  }

  const copy = (text: string, label: string) => navigator.clipboard?.writeText(text).then(() => toast.success(`${label} copied`));

  if (!enrolling)
    return (
      <form onSubmit={start} className="flex flex-col gap-4">
        <Field label="Your password again" htmlFor="pw">
          <Input id="pw" type="password" autoComplete="current-password" required autoFocus value={password} onChange={(e) => setPassword(e.target.value)} />
        </Field>
        {error ? <p className="text-sm text-danger" role="alert">{error}</p> : null}
        <Button type="submit" variant="primary" size="lg" loading={busy}>Show my QR code</Button>
        <SignOut />
      </form>
    );

  return (
    <form onSubmit={verify} className="flex flex-col gap-4">
      <ol className="list-decimal space-y-1 pl-5 text-sm text-text-muted">
        <li>Open Google Authenticator, Authy, 1Password or any authenticator app.</li>
        <li>Scan this code (or type the key).</li>
        <li>Enter the six-digit code it shows.</li>
      </ol>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={enrolling.qr} alt="QR code for your authenticator app" width={176} height={176} className="mx-auto rounded-md bg-white p-2" />
      <button type="button" onClick={() => copy(enrolling.secret, "Key")} className="flex max-w-full items-center justify-center gap-2 rounded-md border border-border bg-control px-2 py-1.5 font-mono text-xs">
        <span className="truncate">{enrolling.secret}</span><Copy className="size-3.5 shrink-0" />
      </button>
      <div className="rounded-md border border-border p-3">
        <div className="mb-2 flex items-center justify-between">
          <span className="text-sm font-medium">Backup codes</span>
          <button type="button" onClick={() => copy(enrolling.backupCodes.join("\n"), "Backup codes")} className="flex items-center gap-1 text-xs text-text-muted hover:text-text"><Copy className="size-3" />Copy</button>
        </div>
        <p className="mb-2 text-xs text-text-muted">Save these somewhere safe. Each one gets you in once if you lose your phone.</p>
        <div className="grid grid-cols-2 gap-1 font-mono text-xs">{enrolling.backupCodes.map((c) => <span key={c}>{c}</span>)}</div>
      </div>
      <Field label="Six-digit code" htmlFor="totp">
        <Input id="totp" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9 ]{6,7}" required autoFocus value={code} onChange={(e) => setCode(e.target.value)} className="text-center font-mono text-lg tracking-[0.4em]" />
      </Field>
      {error ? <p className="text-sm text-danger" role="alert">{error}</p> : null}
      <Button type="submit" variant="primary" size="lg" loading={busy}>Turn on and open studio</Button>
      <SignOut />
    </form>
  );
}
