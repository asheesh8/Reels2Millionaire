import { Suspense } from "react";
import { AuthFrame } from "@/components/auth/frame";
import { VerifyForm } from "./verify-form";

export const metadata = { title: "Enter your code" };

export default function VerifyPage() {
  return (
    <AuthFrame step="Step 2 of 2" title="Enter your code" lead="Open your authenticator app and type the six-digit code for Faceless Studio.">
      <Suspense>
        <VerifyForm />
      </Suspense>
    </AuthFrame>
  );
}
