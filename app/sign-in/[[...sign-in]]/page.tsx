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
 *
 * Sign-in only, for accounts that already exist: no combined sign-up, no
 * transfer of an unknown social login into a new account, and no footer link
 * to a sign-up or waitlist form (ADR-15). Clerk's dashboard setting is what
 * finally refuses new accounts; this keeps the page from offering one.
 */
export default function SignInPage() {
  return (
    <AuthScreen>
      <SignIn
        withSignUp={false}
        transferable={false}
        appearance={{ elements: { footerAction: { display: "none" } } }}
      />
    </AuthScreen>
  );
}
