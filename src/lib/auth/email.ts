import "server-only";
import { Resend } from "resend";

const FROM = process.env.AUTH_EMAIL_FROM ?? "Faceless Studio <onboarding@resend.dev>";

export async function sendResetEmail(to: string, url: string) {
  const key = process.env.RESEND_API_KEY;
  if (!key) throw new Error("RESEND_API_KEY is not set");
  const { error } = await new Resend(key).emails.send({
    from: FROM,
    to,
    subject: "Set your Faceless Studio password",
    text: `Tap this link to set your studio password (it works once, for 30 minutes):\n\n${url}\n\nDidn't ask for this? Ignore it. Nobody can get in without your authenticator code.`,
    html: `<div style="font-family:system-ui,sans-serif;max-width:28rem;margin:auto;padding:24px">
<h2 style="margin:0 0 12px">Set your studio password</h2>
<p style="color:#444">Tap the button to set your Faceless Studio password. It works once, for 30 minutes.</p>
<p style="margin:24px 0"><a href="${url}" style="background:#5b5bd6;color:#fff;padding:12px 18px;border-radius:10px;text-decoration:none;font-weight:600">Set password</a></p>
<p style="color:#888;font-size:13px">Didn't ask for this? Ignore it. Nobody can get in without your authenticator code.</p></div>`,
  });
  if (error) throw new Error(error.message);
}
