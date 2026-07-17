/**
 * Billing persistence: the `organization_billing` row and how Stripe
 * subscription state lands on it. Environment-free like `lib/orgs/service.ts`
 * — every function takes a `Db` handle, so the integration suite points the
 * module at a scratch database.
 *
 * Invariants:
 *
 * - **No row means Starter.** Rows exist only for organizations that started
 *   a checkout; plan resolution treats absence as the free plan.
 * - **Only the webhook promotes.** `applySubscriptionUpdate` is the single
 *   writer of `plan` (plus operators flipping an org to `scale` by hand). A
 *   checkout success redirect never grants anything.
 * - **`scale` is sticky.** It is sales-assigned, not subscription-derived, so
 *   subscription churn updates the Stripe columns but never touches the plan.
 * - **Plan changes are audited** under the same org row lock as every other
 *   org mutation, keeping the audit sequence dense.
 */

import { and, eq } from "drizzle-orm";
import type { Db } from "@/lib/db/client";
import { organizationBilling, organizationMembers } from "@/lib/db/schema";
import { appendAuditEvents, lockOrganizationRow } from "@/lib/ledger/postgres";
import { PLANS, isPlanId, planForSubscriptionStatus, type PlanId } from "./plans";

export interface OrgBilling {
  readonly orgId: string;
  readonly stripeCustomerId: string;
  readonly stripeSubscriptionId: string | null;
  readonly plan: PlanId;
  readonly subscriptionStatus: string | null;
  readonly currentPeriodEnd: string | null;
  readonly cancelAtPeriodEnd: boolean;
}

function rowToBilling(row: typeof organizationBilling.$inferSelect): OrgBilling {
  return {
    orgId: row.orgId,
    stripeCustomerId: row.stripeCustomerId,
    stripeSubscriptionId: row.stripeSubscriptionId,
    plan: isPlanId(row.plan) ? row.plan : "starter",
    subscriptionStatus: row.subscriptionStatus,
    currentPeriodEnd: row.currentPeriodEnd?.toISOString() ?? null,
    cancelAtPeriodEnd: row.cancelAtPeriodEnd,
  };
}

/** The org's billing row, or null when it has never touched Stripe. */
export async function getOrgBilling(
  db: Db,
  orgId: string,
): Promise<OrgBilling | null> {
  const [row] = await db
    .select()
    .from(organizationBilling)
    .where(eq(organizationBilling.orgId, orgId));
  return row === undefined ? null : rowToBilling(row);
}

/** The org's effective plan. No billing row — the common case — is Starter. */
export async function getOrgPlan(db: Db, orgId: string): Promise<PlanId> {
  return (await getOrgBilling(db, orgId))?.plan ?? "starter";
}

/**
 * Plans of every organization the user owns — what the org-creation gate
 * feeds to `canCreateAnotherOrg`. Orgs without a billing row count as Starter.
 */
export async function listOwnedOrgPlans(
  db: Db,
  userId: string,
): Promise<PlanId[]> {
  const rows = await db
    .select({ plan: organizationBilling.plan })
    .from(organizationMembers)
    .leftJoin(
      organizationBilling,
      eq(organizationBilling.orgId, organizationMembers.orgId),
    )
    .where(
      and(
        eq(organizationMembers.userId, userId),
        eq(organizationMembers.role, "owner"),
      ),
    );
  return rows.map((row) =>
    row.plan !== null && isPlanId(row.plan) ? row.plan : "starter",
  );
}

/** Where a resolved org id for a webhook event came from. */
export async function findOrgIdByCustomer(
  db: Db,
  stripeCustomerId: string,
): Promise<string | null> {
  const [row] = await db
    .select({ orgId: organizationBilling.orgId })
    .from(organizationBilling)
    .where(eq(organizationBilling.stripeCustomerId, stripeCustomerId));
  return row?.orgId ?? null;
}

/**
 * Record the org's Stripe customer, exactly once. On a race the first insert
 * wins and the caller gets the surviving id back (a customer created by the
 * losing request is orphaned in Stripe — harmless, and rare enough to accept).
 */
export async function ensureBillingCustomer(
  db: Db,
  orgId: string,
  stripeCustomerId: string,
): Promise<OrgBilling> {
  await db
    .insert(organizationBilling)
    .values({ orgId, stripeCustomerId })
    .onConflictDoNothing();
  const billing = await getOrgBilling(db, orgId);
  if (billing === null) {
    throw new Error(`No billing row for organization ${orgId} after insert`);
  }
  return billing;
}

export interface SubscriptionUpdateInput {
  readonly orgId: string;
  readonly stripeCustomerId: string;
  readonly stripeSubscriptionId: string;
  /** Raw Stripe subscription status (`active`, `canceled`, …). */
  readonly status: string;
  readonly currentPeriodEnd: Date | null;
  readonly cancelAtPeriodEnd: boolean;
  /** Audit "who": the checkout initiator when known, otherwise Stripe. */
  readonly actorLabel?: string;
  readonly now?: Date;
}

export interface SubscriptionUpdateResult {
  readonly previousPlan: PlanId;
  readonly plan: PlanId;
  readonly changed: boolean;
}

/**
 * Land a subscription's state on the billing row and, when the effective
 * plan moved, write the audit event. Idempotent: replaying the same event
 * converges on the same row and appends nothing new.
 */
export async function applySubscriptionUpdate(
  db: Db,
  input: SubscriptionUpdateInput,
): Promise<SubscriptionUpdateResult> {
  const now = input.now ?? new Date();
  return db.transaction(async (tx) => {
    await lockOrganizationRow(tx, input.orgId);
    const [existing] = await tx
      .select()
      .from(organizationBilling)
      .where(eq(organizationBilling.orgId, input.orgId));
    const previousPlan: PlanId =
      existing !== undefined && isPlanId(existing.plan) ? existing.plan : "starter";
    // `scale` is sales-assigned; subscription churn never reassigns it.
    const plan: PlanId =
      previousPlan === "scale"
        ? "scale"
        : planForSubscriptionStatus(input.status);
    const values = {
      stripeCustomerId: input.stripeCustomerId,
      stripeSubscriptionId: input.stripeSubscriptionId,
      plan,
      subscriptionStatus: input.status,
      currentPeriodEnd: input.currentPeriodEnd,
      cancelAtPeriodEnd: input.cancelAtPeriodEnd,
      updatedAt: now,
    };
    if (existing === undefined) {
      await tx
        .insert(organizationBilling)
        .values({ orgId: input.orgId, ...values });
    } else {
      await tx
        .update(organizationBilling)
        .set(values)
        .where(eq(organizationBilling.orgId, input.orgId));
    }
    const changed = plan !== previousPlan;
    if (changed) {
      await appendAuditEvents(tx, input.orgId, [
        {
          timestamp: now.toISOString(),
          actor: input.actorLabel ?? "Stripe",
          kind: "org",
          description:
            plan === "growth"
              ? `Plan upgraded to ${PLANS.growth.name}`
              : `Plan changed to ${PLANS[plan].name} — subscription ${input.status}`,
          refId: `sub:${input.stripeSubscriptionId}`,
        },
      ]);
    }
    return { previousPlan, plan, changed };
  });
}
