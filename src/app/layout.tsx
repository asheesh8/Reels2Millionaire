import type { Metadata, Viewport } from "next";
import { Schibsted_Grotesk, Libre_Caslon_Display, DM_Mono } from "next/font/google";
import { cookies } from "next/headers";
import "./globals.css";
import { Backdrop } from "@/components/ui/backdrop";
import { ToastProvider } from "@/components/ui/toast";
import { StudioProvider } from "@/lib/studio/store";
import { Shell } from "@/components/shell/shell";

const ui = Schibsted_Grotesk({ variable: "--font-ui", subsets: ["latin"], display: "swap" });
const display = Libre_Caslon_Display({ variable: "--font-display", subsets: ["latin"], weight: "400", display: "swap" });
const mono = DM_Mono({ variable: "--font-mono-face", subsets: ["latin"], weight: ["400", "500"], display: "swap" });

export const metadata: Metadata = {
  title: { default: "Faceless Studio", template: "%s · Faceless Studio" },
  description: "Make, review, schedule and post short videos across every channel.",
};

export const viewport: Viewport = {
  themeColor: [{ color: "#8f9cff" }],
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const jar = await cookies();
  const dataTheme = jar.get("theme")?.value === "dark" ? "dark" : "light";
  return (
    <html lang="en" data-theme={dataTheme} className={`${ui.variable} ${display.variable} ${mono.variable} h-full`} suppressHydrationWarning>
      <body className="flex min-h-full flex-col">
        <Backdrop />
        <ToastProvider>
          <StudioProvider>
            <Shell>{children}</Shell>
          </StudioProvider>
        </ToastProvider>
      </body>
    </html>
  );
}
