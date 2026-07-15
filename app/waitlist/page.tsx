import type { Metadata } from "next";
import { Waitlist } from "@clerk/nextjs";
import { AuthScreen } from "@/components/auth-screen";

export const metadata: Metadata = {
  title: "Join the waitlist · Idle",
  description:
    "Request early access to Idle — treasury automation for startups. Try the interactive demo now; connect real accounts when it ships.",
};

/**
 * The waitlist join form. Clerk owns the list (dashboard + API expose the
 * count for traction reporting), so this is just the branded surround around
 * Clerk's <Waitlist> card — the same AuthScreen frame the sign-in/up pages
 * use, which supplies the Suspense boundary the widget needs under Cache
 * Components. With waitlist mode enabled in the Clerk dashboard, sign-up is
 * gated here; the landing page and Meridian demo stay public (top of funnel).
 */
export default function WaitlistPage() {
  return (
    <AuthScreen>
      <Waitlist />
    </AuthScreen>
  );
}
