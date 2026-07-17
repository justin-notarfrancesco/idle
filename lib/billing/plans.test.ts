import { describe, expect, it } from "vitest";
import {
  PLANS,
  PLAN_IDS,
  canCreateAnotherOrg,
  entitlementsFor,
  isPlanId,
  planForSubscriptionStatus,
  retentionCutoff,
} from "./plans";

describe("plan catalog", () => {
  it("recognizes exactly the catalog's plan ids", () => {
    for (const id of PLAN_IDS) expect(isPlanId(id)).toBe(true);
    expect(isPlanId("demo")).toBe(false);
    expect(isPlanId("enterprise")).toBe(false);
    expect(isPlanId("")).toBe(false);
  });

  it("keeps ids consistent between the record and its entries", () => {
    for (const id of PLAN_IDS) expect(PLANS[id].id).toBe(id);
  });

  it("prices Starter free, Growth as a real amount, Scale as sales-assisted", () => {
    expect(PLANS.starter.priceMonthlyCents).toBe(0n);
    expect(PLANS.growth.priceMonthlyCents).toBeGreaterThan(0n);
    expect(PLANS.scale.priceMonthlyCents).toBeNull();
  });

  it("caps Starter and uncaps paid plans", () => {
    expect(entitlementsFor("starter")).toEqual({
      maxSeats: 2,
      maxOwnedOrgs: 1,
      auditRetentionDays: 90,
      auditExport: false,
      realBalanceLadder: false,
    });
    for (const paid of ["growth", "scale"] as const) {
      const entitlements = entitlementsFor(paid);
      expect(entitlements.maxSeats).toBeNull();
      expect(entitlements.maxOwnedOrgs).toBeNull();
      expect(entitlements.auditRetentionDays).toBeNull();
      expect(entitlements.auditExport).toBe(true);
      expect(entitlements.realBalanceLadder).toBe(true);
    }
  });
});

describe("canCreateAnotherOrg", () => {
  it("always allows the first organization", () => {
    expect(canCreateAnotherOrg([])).toBe(true);
  });

  it("stops a free account at one owned organization", () => {
    expect(canCreateAnotherOrg(["starter"])).toBe(false);
    expect(canCreateAnotherOrg(["starter", "starter"])).toBe(false);
  });

  it("lifts the cap once any owned organization is paid", () => {
    expect(canCreateAnotherOrg(["growth"])).toBe(true);
    expect(canCreateAnotherOrg(["scale"])).toBe(true);
    expect(canCreateAnotherOrg(["starter", "growth"])).toBe(true);
  });
});

describe("retentionCutoff", () => {
  it("is null for unlimited retention", () => {
    expect(retentionCutoff(null)).toBeNull();
  });

  it("counts whole days back from now", () => {
    const now = new Date("2026-07-16T12:00:00Z");
    expect(retentionCutoff(90, now)).toEqual(new Date("2026-04-17T12:00:00Z"));
  });
});

describe("planForSubscriptionStatus", () => {
  it("keeps the paid plan while Stripe is collecting or retrying", () => {
    expect(planForSubscriptionStatus("active")).toBe("growth");
    expect(planForSubscriptionStatus("trialing")).toBe("growth");
    expect(planForSubscriptionStatus("past_due")).toBe("growth");
  });

  it("falls back to Starter on terminal or never-completed statuses", () => {
    for (const status of [
      "canceled",
      "unpaid",
      "paused",
      "incomplete",
      "incomplete_expired",
      "something_new",
    ]) {
      expect(planForSubscriptionStatus(status)).toBe("starter");
    }
  });
});
