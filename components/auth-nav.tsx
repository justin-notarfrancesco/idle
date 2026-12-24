"use client";

/**
 * The signed-in/out affordance for public surfaces (landing header, demo top
 * bar). It reads auth state client-side via `useAuth()` so it never forces the
 * page it sits on to render dynamically — the landing and the demo stay static
 * and cached. Signed out, it offers the demo, plus sign-in for accounts that
 * already exist (new ones are closed: ADR-15); signed in, it points to the
 * workspace and shows Clerk's user menu.
 *
 * It never gates the demo, which stays open to everyone.
 */

import Link from "next/link";
import { useAuth, UserButton } from "@clerk/nextjs";
import { DEMO_URL } from "@/components/site-footer";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export function AuthNav({ variant = "full" }: { variant?: "full" | "compact" }) {
  const { isLoaded, isSignedIn } = useAuth();

  // Hold a stable width until Clerk resolves so the top bar doesn't jump.
  if (!isLoaded) {
    return <div aria-hidden className="h-7 w-16" />;
  }

  if (isSignedIn) {
    return (
      <div className="flex items-center gap-2">
        <Link
          href="/app"
          data-testid="auth-nav-workspace"
          className={cn(buttonVariants({ variant: "outline", size: "sm" }))}
        >
          {variant === "compact" ? "Workspace" : "Open workspace"}
        </Link>
        <UserButton />
      </div>
    );
  }

  if (variant === "compact") {
    return (
      <Link
        href="/sign-in"
        data-testid="auth-nav-signin"
        className={cn(buttonVariants({ variant: "ghost", size: "sm" }))}
      >
        Sign in
      </Link>
    );
  }

  return (
    <div className="flex items-center gap-2">
      <Link
        href="/sign-in"
        data-testid="auth-nav-signin"
        className={cn(buttonVariants({ variant: "ghost", size: "sm" }))}
      >
        Sign in
      </Link>
      <Link
        href={DEMO_URL}
        data-testid="auth-nav-demo"
        className={cn(buttonVariants({ variant: "default", size: "sm" }))}
      >
        Open the demo
      </Link>
    </div>
  );
}
