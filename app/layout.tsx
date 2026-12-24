import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { ClerkProvider } from "@clerk/nextjs";
import { SpeedInsights } from "@vercel/speed-insights/next";
import { SiteAnalytics } from "@/components/analytics";
import { clerkAppearance } from "@/components/clerk-appearance";
import { TooltipProvider } from "@/components/ui/tooltip";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  // Absolute base for OG/twitter image URLs (Vercel sets the production
  // host; local dev falls back to localhost).
  metadataBase: new URL(
    process.env.VERCEL_PROJECT_PRODUCTION_URL !== undefined
      ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
      : "http://localhost:3000",
  ),
  title: "Idle",
  description:
    "A treasury automation demo for a made-up company, with real market rates.",
};

/**
 * Applies the theme before first paint so neither mode ever flashes: stored
 * preference wins, otherwise the system setting. Runs inline in <head>,
 * hence the string form and suppressHydrationWarning on <html>.
 */
const THEME_INIT = `(function () {
  try {
    var stored = localStorage.getItem("idle-theme");
    var dark = stored === "dark" || (stored !== "light" && matchMedia("(prefers-color-scheme: dark)").matches);
    document.documentElement.classList.toggle("dark", dark);
  } catch (e) {}
})();`;

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT }} />
      </head>
      <body className="min-h-full flex flex-col">
        {/*
          Cache Components: `<ClerkProvider>` lives inside <body>, not around
          <html>, so the shell stays statically prerenderable (Clerk 7 no
          longer forces dynamic rendering). Public routes never call `auth()`,
          so the landing/demo keep their static, cached behavior. Auth entry
          points and the post-auth landing are configured here so redirects
          resolve the same from server helpers and client components.
          New accounts are closed (ADR-15), so Clerk's sign-up and waitlist
          links lead to the demo. Keep both props set: with `signUpUrl`
          missing, <SignIn> turns into a combined sign-in-or-up form.
        */}
        <ClerkProvider
          appearance={clerkAppearance}
          signInUrl="/sign-in"
          signUpUrl="/dashboard"
          waitlistUrl="/dashboard"
          signInFallbackRedirectUrl="/app"
          signUpFallbackRedirectUrl="/dashboard"
          afterSignOutUrl="/"
        >
          <TooltipProvider>{children}</TooltipProvider>
        </ClerkProvider>
        <SiteAnalytics />
        <SpeedInsights />
      </body>
    </html>
  );
}
