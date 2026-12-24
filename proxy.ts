/**
 * Route protection. In Next.js 16 this file is `proxy.ts` (the renamed,
 * Node.js-runtime successor to `middleware.ts`); Clerk 7 detects it natively
 * on Next 16+.
 *
 * `clerkMiddleware()` runs so that `auth()` works in Server Components, Route
 * Handlers, and Server Functions. The actual gating of `/app` is a
 * resource-based check — `await auth.protect()` in `app/app/layout.tsx` —
 * which is Clerk Core 3's recommended approach over middleware path matching
 * (path matchers can drift from how Next routes requests and leave protected
 * resources reachable). The public surfaces — landing, `/share`, the Meridian
 * demo, and the sign-in page — never call `auth()`, so they stay public
 * and, on the landing/demo, statically cached.
 */

import { clerkMiddleware } from "@clerk/nextjs/server";

// `signInUrl`/`signUpUrl` here are what server-side `auth.protect()` reads to
// build its redirect (the `<ClerkProvider>` props only steer client-side
// navigation), so a signed-out hit to `/app` lands on our own branded
// `/sign-in` rather than Clerk's hosted portal.
export default clerkMiddleware({
  signInUrl: "/sign-in",
  // New accounts are closed (ADR-15); anything asking to sign up gets the demo.
  signUpUrl: "/dashboard",
});

export const config = {
  matcher: [
    // Run on everything except Next internals and static assets…
    "/((?!_next|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest)).*)",
    // …and always on API routes.
    "/(api|trpc)(.*)",
  ],
};
