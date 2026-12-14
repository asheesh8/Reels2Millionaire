import { AuthFrame } from "@/components/auth/frame";
import { LoginForm } from "./login-form";

export const metadata = { title: "Sign in" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ error?: string; denied?: string }> }) {
  const sp = await searchParams;
  const notice = sp.denied ? "That account can't open the studio." : sp.error === "expired" ? "That link expired or was already used. Ask for a new one." : undefined;
  return (
    <AuthFrame title="Welcome back" lead="Sign in with your password. First time here? Get an email link instead.">
      <LoginForm notice={notice} />
    </AuthFrame>
  );
}
