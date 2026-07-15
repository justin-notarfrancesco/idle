import type { Metadata } from "next";
import { SignIn } from "@clerk/nextjs";
import { AuthScreen } from "@/components/auth-screen";

export const metadata: Metadata = {
  title: "Sign in · Idle",
  // The auth screens are private surfaces — keep them out of search results.
  robots: { index: false, follow: false },
};

/**
 * Catch-all (`[[...sign-in]]`) so Clerk can own its multi-step routes (email
 * verification, factor-two, etc.) under `/sign-in/*` without a route per step.
 */
export default function SignInPage() {
  return (
    <AuthScreen>
      <SignIn />
    </AuthScreen>
  );
}
