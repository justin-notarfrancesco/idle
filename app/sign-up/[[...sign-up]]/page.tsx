import type { Metadata } from "next";
import { SignUp } from "@clerk/nextjs";
import { AuthScreen } from "@/components/auth-screen";

export const metadata: Metadata = {
  title: "Create your account · Idle",
  robots: { index: false, follow: false },
};

/**
 * Catch-all (`[[...sign-up]]`) so Clerk can own its multi-step routes
 * (verification, tasks) under `/sign-up/*` without a route per step.
 */
export default function SignUpPage() {
  return (
    <AuthScreen>
      <SignUp />
    </AuthScreen>
  );
}
