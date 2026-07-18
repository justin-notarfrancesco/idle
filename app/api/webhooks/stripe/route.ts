import type Stripe from "stripe";
import {
  applySubscriptionUpdate,
  findOrgIdByCustomer,
} from "@/lib/billing/service";
import {
  getStripe,
  isBillingConfigured,
  webhookSecret,
} from "@/lib/billing/stripe";
import { subscriptionOrgId, subscriptionUpdateFor } from "@/lib/billing/webhook";
import { getDb } from "@/lib/db";
import { checkRateLimit, logEvent } from "@/lib/observability";
import { clientIp } from "@/lib/orgs/source";

/**
 * Stripe webhook — the only writer of subscription state. Every request is
 * verified against the endpoint's signing secret before anything is read
 * from it; an unverifiable payload is a 400, full stop.
 *
 * Handled events converge on one path: resolve the subscription, resolve the
 * organization it belongs to (Checkout stamps `metadata.orgId` on every
 * subscription it creates), and land the state via
 * {@link applySubscriptionUpdate}, which is idempotent — Stripe retries and
 * out-of-order deliveries converge on the same row.
 */
export async function POST(request: Request): Promise<Response> {
  if (!isBillingConfigured()) {
    return new Response("billing is not configured", { status: 503 });
  }
  // Per-IP flood brake, checked before any signature work. Generous enough
  // that Stripe's retry-with-backoff never trips it (and a 429 asks Stripe
  // to retry anyway).
  const limit = await checkRateLimit(
    "webhook",
    clientIp(request.headers.get("x-forwarded-for")) ?? "unknown",
  );
  if (!limit.ok) {
    return new Response("rate limited", {
      status: 429,
      headers: { "retry-after": String(limit.retryAfterSeconds) },
    });
  }
  const signature = request.headers.get("stripe-signature");
  if (signature === null) {
    return new Response("missing stripe-signature header", { status: 400 });
  }
  const stripe = getStripe();
  let event: Stripe.Event;
  try {
    event = await stripe.webhooks.constructEventAsync(
      await request.text(),
      signature,
      webhookSecret(),
    );
  } catch {
    return new Response("signature verification failed", { status: 400 });
  }

  switch (event.type) {
    case "checkout.session.completed": {
      const session = event.data.object;
      if (session.mode !== "subscription" || session.subscription === null) {
        break;
      }
      // The session carries only a subscription id; fetch the full object so
      // the same translation handles checkout and lifecycle events alike.
      const subscription = await stripe.subscriptions.retrieve(
        typeof session.subscription === "string"
          ? session.subscription
          : session.subscription.id,
      );
      const orgId = subscriptionOrgId(subscription) ?? session.client_reference_id;
      await apply(orgId, subscription);
      break;
    }
    case "customer.subscription.created":
    case "customer.subscription.updated":
    case "customer.subscription.deleted": {
      const subscription = event.data.object;
      const orgId =
        subscriptionOrgId(subscription) ??
        (await findOrgIdByCustomer(
          getDb(),
          typeof subscription.customer === "string"
            ? subscription.customer
            : subscription.customer.id,
        ));
      await apply(orgId, subscription);
      break;
    }
    default:
      // Not ours to handle — acknowledge so Stripe stops retrying.
      break;
  }
  return Response.json({ received: true });
}

async function apply(
  orgId: string | null,
  subscription: Stripe.Subscription,
): Promise<void> {
  if (orgId === null) {
    logEvent("warn", "stripe_webhook_orphaned", {
      subscriptionId: subscription.id,
    });
    return;
  }
  try {
    await applySubscriptionUpdate(
      getDb(),
      subscriptionUpdateFor(orgId, subscription),
    );
  } catch (error) {
    // An org id we can't apply (deleted org, test-mode leftovers) is logged
    // and acknowledged — retrying won't make it applicable.
    logEvent("error", "stripe_webhook_apply_failed", {
      subscriptionId: subscription.id,
      orgId,
      error,
    });
  }
}
