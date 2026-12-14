import { AuthFrame } from "@/components/auth/frame";
import { safeNext } from "@/lib/auth/steps";
import { LoginForm } from "./login-form";

export const metadata = { title: "Sign in" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string; reset?: string }> }) {
  const sp = await searchParams;
  const notice = sp.reset ? "Password saved. Sign in with it now." : undefined;
  const next = sp.next ? safeNext(sp.next) : undefined;
  return (
    <AuthFrame title="Welcome back" lead="Sign in with your email and password. First time here? Get an email link to set your password.">
      <LoginForm notice={notice} next={next} />
    </AuthFrame>
  );
}
