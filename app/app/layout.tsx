import { Suspense } from "react";
import { auth } from "@clerk/nextjs/server";
import { WorkspaceShell } from "@/components/workspace-shell";
import { WorkspaceBoot } from "@/components/workspace-boot";

/**
 * The authenticated workspace, gated by a resource-based check.
 *
 * `auth.protect()` reads cookies (runtime data), so under Cache Components it
 * must sit inside a Suspense boundary — otherwise it blocks the whole route
 * from prerendering. Wrapping the gate (and the shell it renders) in Suspense
 * makes the auth check a dynamic hole that runs at request time: signed-out
 * document requests are redirected to sign-in before any workspace chrome
 * renders, and signed-in users stream straight into their shell. This is also
 * Clerk Core 3's recommended pattern — protect at the resource, not via a
 * middleware path matcher.
 */
async function AuthedWorkspace({ children }: { children: React.ReactNode }) {
  await auth.protect();
  return <WorkspaceShell>{children}</WorkspaceShell>;
}

export default function WorkspaceLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <Suspense fallback={<WorkspaceBoot />}>
      <AuthedWorkspace>{children}</AuthedWorkspace>
    </Suspense>
  );
}
