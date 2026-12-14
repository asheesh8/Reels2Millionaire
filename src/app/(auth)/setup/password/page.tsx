import { AuthFrame } from "@/components/auth/frame";
import { PasswordForm } from "./password-form";

export const metadata = { title: "Set your password" };

export default function SetPasswordPage() {
  return (
    <AuthFrame title="Set your password" lead="You'll use it with your email to sign in. At least 12 characters; a long phrase is best.">
      <PasswordForm />
    </AuthFrame>
  );
}
