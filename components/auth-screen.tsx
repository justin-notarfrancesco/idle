/**
 * The frame around Clerk's sign-in / sign-up cards: the idle wordmark, a
 * centered column, and the same legal footer every other surface carries. The
 * card itself is Clerk's, themed via `clerkAppearance` to match the design
 * system; this just provides the surround so the auth screens feel like part
 * of the product rather than a redirect to somewhere else.
 */

import { Suspense } from "react";
import Link from "next/link";
import { SiteFooter } from "@/components/site-footer";

export function AuthScreen({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col">
      <header className="px-6 py-5">
        <Link
          href="/"
          className="inline-flex items-center gap-2 rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
        >
          <span className="text-[15px] font-semibold tracking-tight">idle</span>
          <span
            aria-hidden
            className="mt-1.5 size-1.5 rounded-full bg-chart-1"
          />
        </Link>
      </header>
      <main className="flex flex-1 items-center justify-center px-6 py-10">
        {/*
          Clerk's <SignIn>/<SignUp> read request state (runtime data), so under
          Cache Components they're a dynamic hole: prerender a card-sized
          placeholder, stream the real form in. Keeps the auth routes buildable
          without forcing the whole page dynamic.
        */}
        <div className="w-full max-w-sm">
          <Suspense
            fallback={
              <div className="h-[26rem] w-full animate-pulse rounded-xl border border-border bg-card" />
            }
          >
            {children}
          </Suspense>
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}
