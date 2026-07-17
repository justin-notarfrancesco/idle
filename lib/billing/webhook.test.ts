import type Stripe from "stripe";
import { describe, expect, it } from "vitest";
import { subscriptionOrgId, subscriptionUpdateFor } from "./webhook";

/** The slice of a Stripe subscription the translation reads. */
function subscription(overrides: {
  metadata?: Record<string, string>;
  customer?: string | { id: string };
  periodEnds?: readonly number[];
  status?: string;
  cancelAtPeriodEnd?: boolean;
}): Stripe.Subscription {
  return {
    id: "sub_123",
    customer: overrides.customer ?? "cus_123",
    metadata: overrides.metadata ?? {},
    status: overrides.status ?? "active",
    cancel_at_period_end: overrides.cancelAtPeriodEnd ?? false,
    items: {
      data: (overrides.periodEnds ?? [1_767_225_600]).map((end) => ({
        current_period_end: end,
      })),
    },
  } as unknown as Stripe.Subscription;
}

describe("subscriptionOrgId", () => {
  it("reads the org id Checkout stamped into metadata", () => {
    expect(subscriptionOrgId(subscription({ metadata: { orgId: "org-1" } }))).toBe(
      "org-1",
    );
  });

  it("treats missing or empty metadata as not ours", () => {
    expect(subscriptionOrgId(subscription({}))).toBeNull();
    expect(subscriptionOrgId(subscription({ metadata: { orgId: "" } }))).toBeNull();
  });
});

describe("subscriptionUpdateFor", () => {
  it("flattens the subscription into the service's input", () => {
    const update = subscriptionUpdateFor(
      "org-1",
      subscription({
        metadata: { orgId: "org-1", initiatedBy: "owner@example.com" },
        status: "active",
        periodEnds: [1_767_225_600],
      }),
    );
    expect(update).toEqual({
      orgId: "org-1",
      stripeCustomerId: "cus_123",
      stripeSubscriptionId: "sub_123",
      status: "active",
      currentPeriodEnd: new Date(1_767_225_600 * 1000),
      cancelAtPeriodEnd: false,
      actorLabel: "owner@example.com",
    });
  });

  it("unwraps an expanded customer object", () => {
    const update = subscriptionUpdateFor(
      "org-1",
      subscription({ customer: { id: "cus_expanded" } }),
    );
    expect(update.stripeCustomerId).toBe("cus_expanded");
  });

  it("reports the latest period end across items, or null without items", () => {
    expect(
      subscriptionUpdateFor("org-1", subscription({ periodEnds: [100, 300, 200] }))
        .currentPeriodEnd,
    ).toEqual(new Date(300 * 1000));
    expect(
      subscriptionUpdateFor("org-1", subscription({ periodEnds: [] }))
        .currentPeriodEnd,
    ).toBeNull();
  });

  it("omits the actor when Checkout didn't record an initiator", () => {
    const update = subscriptionUpdateFor("org-1", subscription({}));
    expect("actorLabel" in update).toBe(false);
    const empty = subscriptionUpdateFor(
      "org-1",
      subscription({ metadata: { initiatedBy: "" } }),
    );
    expect("actorLabel" in empty).toBe(false);
  });

  it("passes cancel-at-period-end through", () => {
    expect(
      subscriptionUpdateFor("org-1", subscription({ cancelAtPeriodEnd: true }))
        .cancelAtPeriodEnd,
    ).toBe(true);
  });
});
