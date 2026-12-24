"use server";

/**
 * Server actions for organization management. Every action is an untrusted
 * entry point (Next.js Server Actions guide): it re-authenticates, re-reads
 * the caller's membership from the database, and checks `can(role, …)`
 * before touching anything — the UI hiding a button is never the boundary.
 *
 * Nothing here invites a new person: Idle is fictional and takes no new
 * accounts (ADR-15).
 */

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { canCreateAnotherOrg, entitlementsFor } from "@/lib/billing/plans";
import { getOrgPlan, listOwnedOrgPlans } from "@/lib/billing/service";
import { getDb } from "@/lib/db";
import { checkRateLimit, rateLimitMessage } from "@/lib/observability";
import { can, isOrgRole, type OrgRole } from "./roles";
import {
  acceptInvite,
  createOrganization,
  declineInvite,
  getMembership,
  removeMember,
  revokeInvite,
  updateMemberRole,
  type OrgServiceError,
} from "./service";
import { ACTIVE_ORG_COOKIE, requireIdentity } from "./server";

export type ActionResult =
  | { readonly ok: true }
  | { readonly ok: false; readonly message: string };

export type CreateOrgFormState =
  | { readonly status: "idle" }
  | { readonly status: "created" }
  | { readonly status: "error"; readonly message: string };

const SERVICE_ERROR_MESSAGE: Record<OrgServiceError, string> = {
  already_member: "That address already belongs to a member of this organization.",
  already_invited: "There's already a pending invitation for that address.",
  invite_not_found: "That invitation no longer exists.",
  invite_not_pending: "That invitation is no longer open.",
  email_mismatch: "This invitation was addressed to a different email.",
  member_not_found: "That member no longer exists.",
  last_owner: "An organization needs at least one owner.",
  seat_limit:
    "This organization's plan is out of seats, and plans can't be upgraded in this demo.",
};

function fail(message: string): { ok: false; message: string } {
  return { ok: false, message };
}

/**
 * Spend against the caller's rate budget (ADR-14): the exhausted-budget
 * sentence, or null to proceed.
 */
async function overLimit(
  userId: string,
): Promise<string | null> {
  const limit = await checkRateLimit("org_write", userId);
  return limit.ok ? null : rateLimitMessage(limit.retryAfterSeconds);
}

/** Re-render every workspace surface (switcher, members, activity). */
function revalidateWorkspace(): void {
  revalidatePath("/app", "layout");
}

async function setActiveOrgCookie(orgId: string): Promise<void> {
  const cookieStore = await cookies();
  cookieStore.set(ACTIVE_ORG_COOKIE, orgId, {
    path: "/",
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    maxAge: 60 * 60 * 24 * 365,
  });
}

// ---------------------------------------------------------------------------
// Create / switch

export async function createOrgAction(
  _prev: CreateOrgFormState,
  formData: FormData,
): Promise<CreateOrgFormState> {
  const user = await requireIdentity();
  if (user === null) return { status: "error", message: "Sign in first." };
  const limited = await overLimit(user.userId);
  if (limited !== null) return { status: "error", message: limited };
  const name = String(formData.get("name") ?? "").trim();
  if (name.length < 2 || name.length > 64) {
    return {
      status: "error",
      message: "Give the organization a name between 2 and 64 characters.",
    };
  }
  // Plan gate: free accounts own one organization; any paid org lifts the
  // cap. A best-effort check (not under a lock) — it guards a business
  // limit, not an invariant.
  if (!canCreateAnotherOrg(await listOwnedOrgPlans(getDb(), user.userId))) {
    return {
      status: "error",
      message:
        "The Starter plan includes one organization, and plans can't be upgraded in this demo.",
    };
  }
  const orgId = await createOrganization(getDb(), { name, owner: user });
  await setActiveOrgCookie(orgId);
  revalidateWorkspace();
  return { status: "created" };
}

export async function switchOrgAction(orgId: string): Promise<ActionResult> {
  const user = await requireIdentity();
  if (user === null) return fail("Sign in first.");
  const limited = await overLimit(user.userId);
  if (limited !== null) return fail(limited);
  const membership = await getMembership(getDb(), orgId, user.userId);
  if (membership === null) return fail("You're not a member of that organization.");
  await setActiveOrgCookie(orgId);
  revalidateWorkspace();
  return { ok: true };
}

// ---------------------------------------------------------------------------
// Invitations

// There is no action that sends an invitation. A Clerk invitation lets its
// recipient create an account even while sign-ups are closed, and Idle takes
// no new accounts (ADR-15). Invitations that already exist can still be
// revoked, accepted or declined.

export async function revokeInviteAction(
  orgId: string,
  inviteId: string,
): Promise<ActionResult> {
  const user = await requireIdentity();
  if (user === null) return fail("Sign in first.");
  const limited = await overLimit(user.userId);
  if (limited !== null) return fail(limited);
  const membership = await getMembership(getDb(), orgId, user.userId);
  if (membership === null || !can(membership.role, "invite_members")) {
    return fail("Only owners and admins can revoke invitations.");
  }
  const result = await revokeInvite(getDb(), { orgId, inviteId, actor: user });
  if (!result.ok) return fail(SERVICE_ERROR_MESSAGE[result.error]);
  revalidateWorkspace();
  return { ok: true };
}

export async function acceptInviteAction(inviteId: string): Promise<ActionResult> {
  const user = await requireIdentity();
  if (user === null) return fail("Sign in first.");
  const limited = await overLimit(user.userId);
  if (limited !== null) return fail(limited);
  const result = await acceptInvite(getDb(), {
    inviteId,
    user,
    getSeatLimit: async (orgId) =>
      entitlementsFor(await getOrgPlan(getDb(), orgId)).maxSeats,
  });
  if (!result.ok) return fail(SERVICE_ERROR_MESSAGE[result.error]);
  await setActiveOrgCookie(result.value.orgId);
  revalidateWorkspace();
  return { ok: true };
}

export async function declineInviteAction(inviteId: string): Promise<ActionResult> {
  const user = await requireIdentity();
  if (user === null) return fail("Sign in first.");
  const limited = await overLimit(user.userId);
  if (limited !== null) return fail(limited);
  const result = await declineInvite(getDb(), { inviteId, user });
  if (!result.ok) return fail(SERVICE_ERROR_MESSAGE[result.error]);
  revalidateWorkspace();
  return { ok: true };
}

// ---------------------------------------------------------------------------
// Members

export async function updateMemberRoleAction(
  orgId: string,
  targetUserId: string,
  role: string,
): Promise<ActionResult> {
  const user = await requireIdentity();
  if (user === null) return fail("Sign in first.");
  const limited = await overLimit(user.userId);
  if (limited !== null) return fail(limited);
  const membership = await getMembership(getDb(), orgId, user.userId);
  if (membership === null || !can(membership.role, "manage_members")) {
    return fail("Only owners can change roles.");
  }
  if (!isOrgRole(role)) return fail("Unknown role.");
  const result = await updateMemberRole(getDb(), {
    orgId,
    targetUserId,
    role: role satisfies OrgRole,
    actor: user,
  });
  if (!result.ok) return fail(SERVICE_ERROR_MESSAGE[result.error]);
  revalidateWorkspace();
  return { ok: true };
}

export async function removeMemberAction(
  orgId: string,
  targetUserId: string,
): Promise<ActionResult> {
  const user = await requireIdentity();
  if (user === null) return fail("Sign in first.");
  const limited = await overLimit(user.userId);
  if (limited !== null) return fail(limited);
  const membership = await getMembership(getDb(), orgId, user.userId);
  const removingSelf = targetUserId === user.userId;
  if (
    membership === null ||
    (!removingSelf && !can(membership.role, "manage_members"))
  ) {
    return fail("Only owners can remove members.");
  }
  const result = await removeMember(getDb(), { orgId, targetUserId, actor: user });
  if (!result.ok) return fail(SERVICE_ERROR_MESSAGE[result.error]);
  revalidateWorkspace();
  return { ok: true };
}
