import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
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
    "Treasury automation for startups — live market rates, T-bill ladders, and transfer controls. Try the interactive demo.",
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
        <TooltipProvider>{children}</TooltipProvider>
      </body>
    </html>
  );
}
