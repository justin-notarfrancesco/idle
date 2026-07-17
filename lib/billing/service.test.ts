/**
 * Integration tests for billing persistence, against a REAL Postgres — same
 * harness as `lib/orgs/service.test.ts`: they run only when
 * `TEST_DATABASE_URL` is set, apply migrations idempotently, and never
 * truncate — each test provisions its own organizations.
 */

import { migrate } from "drizzle-orm/node-postgres/migrator";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Pool } from "pg";
import { createDb, type Db } from "@/lib/db/client";
import { createPostgresLedgerBackend } from "@/lib/ledger/postgres";
import { createOrganization, type ActorIdentity } from "@/lib/orgs/service";
import {
  applySubscriptionUpdate,
  ensureBillingCustomer,
  findOrgIdByCustomer,
  getOrgBilling,
  getOrgPlan,
  listOwnedOrgPlans,
} from "./service";

const url = process.env.TEST_DATABASE_URL;

let counter = 0;
function person(prefix: string): ActorIdentity & { emails: readonly string[] } {
  const n = ++counter;
  const email = `${prefix}-billing-${n}-${process.pid}@example.com`;
  return {
    userId: `user_billing_${prefix}_${n}_${process.pid}`,
    email,
    name: `${prefix} ${n}`,
    emails: [email],
    source: null,
  };
}

let customerCounter = 0;
function customerId(): string {
  return `cus_test_${++customerCounter}_${process.pid}_${Date.now()}`;
}

describe.skipIf(url === undefined)("billing service", () => {
  let db: Db;
  let pool: Pool;

  beforeAll(async () => {
    ({ db, pool } = createDb({ connectionString: url! }));
    await migrate(db, { migrationsFolder: "drizzle" });
  });

  afterAll(async () => {
    await pool.end();
  });

  it("an org with no billing row is on Starter", async () => {
    const owner = person("owner");
    const orgId = await createOrganization(db, { name: "Fresh Co", owner });
    expect(await getOrgBilling(db, orgId)).toBeNull();
    expect(await getOrgPlan(db, orgId)).toBe("starter");
    expect(await listOwnedOrgPlans(db, owner.userId)).toEqual(["starter"]);
  });

  it("ensureBillingCustomer records the customer once and keeps the first on a replay", async () => {
    const owner = person("owner");
    const orgId = await createOrganization(db, { name: "Customer Co", owner });
    const first = customerId();
    const billing = await ensureBillingCustomer(db, orgId, first);
    expect(billing.stripeCustomerId).toBe(first);
    expect(billing.plan).toBe("starter");

    const replay = await ensureBillingCustomer(db, orgId, customerId());
    expect(replay.stripeCustomerId).toBe(first);
    expect(await findOrgIdByCustomer(db, first)).toBe(orgId);
  });

  it("an active subscription upgrades to Growth and audits the change once", async () => {
    const owner = person("owner");
    const orgId = await createOrganization(db, { name: "Upgrade Co", owner });
    const cus = customerId();
    const update = {
      orgId,
      stripeCustomerId: cus,
      stripeSubscriptionId: `sub_${cus}`,
      status: "active",
      currentPeriodEnd: new Date("2026-08-16T00:00:00Z"),
      cancelAtPeriodEnd: false,
      actorLabel: owner.email!,
    };

    const result = await applySubscriptionUpdate(db, update);
    expect(result).toEqual({ previousPlan: "starter", plan: "growth", changed: true });
    expect(await getOrgPlan(db, orgId)).toBe("growth");
    expect(await listOwnedOrgPlans(db, owner.userId)).toEqual(["growth"]);

    // Replay (Stripe retries): same row, no second audit event.
    const replay = await applySubscriptionUpdate(db, update);
    expect(replay.changed).toBe(false);

    const ledger = createPostgresLedgerBackend(db, { orgId, actor: "test" });
    const { auditLog } = await ledger.getSnapshot();
    const planEvents = auditLog.filter((event) =>
      event.description.includes("Growth"),
    );
    expect(planEvents).toHaveLength(1);
    expect(planEvents[0]).toMatchObject({
      kind: "org",
      actor: owner.email,
      refId: `sub:sub_${cus}`,
    });

    const billing = await getOrgBilling(db, orgId);
    expect(billing).toMatchObject({
      plan: "growth",
      subscriptionStatus: "active",
      cancelAtPeriodEnd: false,
      currentPeriodEnd: "2026-08-16T00:00:00.000Z",
    });
  });

  it("a canceled subscription drops back to Starter and audits the downgrade", async () => {
    const owner = person("owner");
    const orgId = await createOrganization(db, { name: "Churn Co", owner });
    const cus = customerId();
    const base = {
      orgId,
      stripeCustomerId: cus,
      stripeSubscriptionId: `sub_${cus}`,
      cancelAtPeriodEnd: false,
      currentPeriodEnd: null,
    };
    await applySubscriptionUpdate(db, { ...base, status: "active" });
    const result = await applySubscriptionUpdate(db, { ...base, status: "canceled" });
    expect(result).toEqual({ previousPlan: "growth", plan: "starter", changed: true });
    expect(await getOrgPlan(db, orgId)).toBe("starter");

    const ledger = createPostgresLedgerBackend(db, { orgId, actor: "test" });
    const { auditLog } = await ledger.getSnapshot();
    const downgrade = auditLog.at(-1)!;
    expect(downgrade.actor).toBe("Stripe");
    expect(downgrade.description).toContain("Starter");
    expect(downgrade.description).toContain("canceled");
  });

  it("past_due keeps Growth — Stripe is still collecting", async () => {
    const owner = person("owner");
    const orgId = await createOrganization(db, { name: "Dunning Co", owner });
    const cus = customerId();
    const base = {
      orgId,
      stripeCustomerId: cus,
      stripeSubscriptionId: `sub_${cus}`,
      cancelAtPeriodEnd: false,
      currentPeriodEnd: null,
    };
    await applySubscriptionUpdate(db, { ...base, status: "active" });
    const result = await applySubscriptionUpdate(db, { ...base, status: "past_due" });
    expect(result.changed).toBe(false);
    expect(await getOrgPlan(db, orgId)).toBe("growth");
  });

  it("scale is sticky: subscription churn updates Stripe columns, never the plan", async () => {
    const owner = person("owner");
    const orgId = await createOrganization(db, { name: "Enterprise Co", owner });
    const cus = customerId();
    await ensureBillingCustomer(db, orgId, cus);
    // Sales-assisted assignment, done by an operator.
    const { organizationBilling } = await import("@/lib/db/schema");
    const { eq } = await import("drizzle-orm");
    await db
      .update(organizationBilling)
      .set({ plan: "scale" })
      .where(eq(organizationBilling.orgId, orgId));

    const result = await applySubscriptionUpdate(db, {
      orgId,
      stripeCustomerId: cus,
      stripeSubscriptionId: `sub_${cus}`,
      status: "canceled",
      currentPeriodEnd: null,
      cancelAtPeriodEnd: false,
    });
    expect(result).toEqual({ previousPlan: "scale", plan: "scale", changed: false });
    expect((await getOrgBilling(db, orgId))?.subscriptionStatus).toBe("canceled");
  });

  it("applying to an unknown organization throws (the webhook logs and acks)", async () => {
    await expect(
      applySubscriptionUpdate(db, {
        orgId: "00000000-0000-0000-0000-000000000000",
        stripeCustomerId: customerId(),
        stripeSubscriptionId: "sub_nowhere",
        status: "active",
        currentPeriodEnd: null,
        cancelAtPeriodEnd: false,
      }),
    ).rejects.toThrow(/Unknown organization/);
  });
});
