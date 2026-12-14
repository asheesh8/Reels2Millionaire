import { StudioProvider } from "@/lib/studio/store";
import { Shell } from "@/components/shell/shell";

/** Everything behind sign-in. The proxy only lets the owner here after password and authenticator code. */
export default function StudioLayout({ children }: { children: React.ReactNode }) {
  return (
    <StudioProvider>
      <Shell>{children}</Shell>
    </StudioProvider>
  );
}
