/**
 * Server-only entry for organization context. Resolves the signed-in user's
 * identity (Clerk), their memberships, the *active* organization (a cookie,
 * validated against membership on every read — the cookie is a preference,
 * never an authority), pending invitations addressed to their verified
 * emails, and the request origin recorded as the audit trail's "from where".
 *
 * Everything here reads request data (cookies, headers, auth), so callers
 * must sit inside the workspace's Suspense/auth boundary. Mutations live in
 * `actions.ts`.
 */

import "server-only";

import { cache } from "react";
import { cookies, headers } from "next/headers";
import { currentUser } from "@clerk/nextjs/server";
import { getDb } from "@/lib/db";
import { getLedgerForOrg } from "@/lib/ledger/server";
import type { LedgerBackend } from "@/lib/ledger";
import { guardLedger } from "./guard";
import type { OrgRole } from "./roles";
import { describeSource } from "./source";
import {
  listInvitesForEmails,
  listUserOrgs,
  type ActorIdentity,
  type IncomingInvite,
  type OrgSummary,
} from "./service";

export const ACTIVE_ORG_COOKIE = "idle-active-org";

/** The signed-in user, shaped for the org service. Null when signed out. */
export async function requireIdentity(): Promise<
  (ActorIdentity & { readonly emails: readonly string[] }) | null
> {
  const user = await currentUser();
  if (user === null) return null;
  const primary = user.emailAddresses.find(
    (email) => email.id === user.primaryEmailAddressId,
  );
  const verified = user.emailAddresses
    .filter((email) => email.verification?.status === "verified")
    .map((email) => email.emailAddress.toLowerCase());
  return {
    userId: user.id,
    email: (primary?.emailAddress ?? user.emailAddresses[0]?.emailAddress ?? null)
      ?.toLowerCase() ?? null,
    name: user.fullName,
    emails: verified,
    source: await requestSource(),
  };
}

/** "From where" for this request: `"203.0.113.9 · Chrome on macOS"`, or null. */
export async function requestSource(): Promise<string | null> {
  const headerStore = await headers();
  return describeSource(
    headerStore.get("x-forwarded-for"),
    headerStore.get("user-agent"),
  );
}

export interface OrgContext {
  readonly user: ActorIdentity & { readonly emails: readonly string[] };
  /** Every org the user belongs to, oldest membership first. */
  readonly orgs: readonly OrgSummary[];
  /** The org the workspace is showing, or null when the user has none. */
  readonly active: OrgSummary | null;
  /** Open invitations addressed to the user's verified emails. */
  readonly invites: readonly IncomingInvite[];
}

/**
 * Resolve the full workspace context for the signed-in user. The active org
 * is the cookie's choice when it still names a membership, otherwise the
 * oldest membership, otherwise null. Wrapped in React's `cache` so the
 * layout and the page it renders share one resolution per request.
 */
export const getOrgContext = cache(async (): Promise<OrgContext | null> => {
  const user = await requireIdentity();
  if (user === null) return null;
  const db = getDb();
  const [orgs, invites, cookieStore] = await Promise.all([
    listUserOrgs(db, user.userId),
    listInvitesForEmails(db, user.emails),
    cookies(),
  ]);
  const preferred = cookieStore.get(ACTIVE_ORG_COOKIE)?.value;
  const active = orgs.find((org) => org.orgId === preferred) ?? orgs[0] ?? null;
  return { user, orgs, active, invites };
});

/**
 * The active org's ledger, bound to the acting user and guarded by their
 * role: viewers get a read-only surface whose mutations return typed
 * `forbidden` errors. This is the only sanctioned path from workspace code
 * to a persistent ledger.
 */
export function getGuardedLedger(
  org: OrgSummary,
  user: ActorIdentity,
): LedgerBackend {
  return guardLedger(
    getLedgerForOrg(org.orgId, user.email ?? user.userId, user.source ?? undefined),
    org.role satisfies OrgRole,
  );
}
