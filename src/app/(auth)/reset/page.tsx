import { AuthFrame } from "@/components/auth/frame";
import { ResetForm } from "./reset-form";

export const metadata = { title: "Set your password" };

export default async function ResetPage({ searchParams }: { searchParams: Promise<{ token?: string; error?: string }> }) {
  const sp = await searchParams;
  const bad = !sp.token || sp.error;
  return (
    <AuthFrame step="Step 1 of 2" title="Set your password" lead={bad ? undefined : "You'll use it with your email to sign in. At least 12 characters; a long phrase is best."}>
      {bad ? (
        <div className="flex flex-col gap-3 text-sm">
          <p className="text-danger" role="alert">That link expired or was already used.</p>
          <a href="/login" className="text-text-muted underline-offset-4 hover:underline">Back to sign-in to get a new one</a>
        </div>
      ) : (
        <ResetForm token={sp.token!} />
      )}
    </AuthFrame>
  );
}
