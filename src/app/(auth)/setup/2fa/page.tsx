import { AuthFrame } from "@/components/auth/frame";
import { EnrollForm } from "./enroll-form";

export const metadata = { title: "Set up 2FA" };

export default function EnrollPage() {
  return (
    <AuthFrame step="Step 3 of 3" title="Turn on two-step sign-in" lead="Your social accounts will live here, so a code from your phone is required every time you sign in.">
      <EnrollForm />
    </AuthFrame>
  );
}
