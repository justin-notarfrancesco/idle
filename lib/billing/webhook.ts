/**
 * Translation from Stripe webhook payloads to the billing service's input —
 * pure functions over Stripe's shapes (type-only import), kept out of the
 * route handler so the mapping is unit-testable without Stripe or a server.
 */

import type Stripe from "stripe";
import type { SubscriptionUpdateInput } from "./service";

/** Event types the webhook route acts on; everything else is acknowledged. */
export const HANDLED_STRIPE_EVENTS = [
  "checkout.session.completed",
  "customer.subscription.created",
  "customer.subscription.updated",
  "customer.subscription.deleted",
] as const;

/**
 * The organization a subscription belongs to. Checkout stamps
 * `metadata.orgId` on every subscription it creates; an empty or missing
 * value means the subscription isn't ours to apply.
 */
export function subscriptionOrgId(
  subscription: Stripe.Subscription,
): string | null {
  const orgId = subscription.metadata?.orgId;
  return orgId !== undefined && orgId !== "" ? orgId : null;
}

/**
 * Flatten a subscription into the service's update input. The current period
 * end lives on subscription *items* in current Stripe API versions; a
 * multi-item subscription reports the latest end.
 */
export function subscriptionUpdateFor(
  orgId: string,
  subscription: Stripe.Subscription,
): SubscriptionUpdateInput {
  const periodEnds = subscription.items.data
    .map((item) => item.current_period_end)
    .filter((end): end is number => typeof end === "number");
  const initiatedBy = subscription.metadata?.initiatedBy;
  return {
    orgId,
    stripeCustomerId:
      typeof subscription.customer === "string"
        ? subscription.customer
        : subscription.customer.id,
    stripeSubscriptionId: subscription.id,
    status: subscription.status,
    currentPeriodEnd:
      periodEnds.length > 0 ? new Date(Math.max(...periodEnds) * 1000) : null,
    cancelAtPeriodEnd: subscription.cancel_at_period_end,
    ...(initiatedBy !== undefined &&
      initiatedBy !== "" && { actorLabel: initiatedBy }),
  };
}
