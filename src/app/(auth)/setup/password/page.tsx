import { AuthFrame } from "@/components/auth/frame";
import { PasswordForm } from "./password-form";

export const metadata = { title: "Change password" };

export default function ChangePasswordPage() {
  return (
    <AuthFrame title="Change your password" lead="Type your current password, then the new one. Other devices get signed out.">
      <PasswordForm />
    </AuthFrame>
  );
}
