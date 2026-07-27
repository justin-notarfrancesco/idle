/**
 * The Stripe client and its configuration — server-only, and lazy so the app
 * builds and runs without Stripe keys (billing surfaces then say so instead
 * of crashing; the demo and the free plan never need Stripe at all).
 *
 * `STRIPE_SECRET_KEY` and `STRIPE_WEBHOOK_SECRET` are secrets and must never
 * reach a client bundle — same rule as `DATABASE_URL`.
 */

import "server-only";

import Stripe from "stripe";

/**
 * True when billing can work end to end. All three secrets are required
 * together on purpose: a secret key without a webhook secret takes a card
 * and then never lands the plan, and one without a Price id can't open
 * Checkout at all. Half-configured billing is worse than none, so the
 * surfaces say "not configured" instead — the same all-or-nothing rule as
 * `isBankDataConfigured`.
 */
export function isBillingConfigured(): boolean {
  return (
    (process.env.STRIPE_SECRET_KEY ?? "") !== "" &&
    (process.env.STRIPE_WEBHOOK_SECRET ?? "") !== "" &&
    (process.env.STRIPE_PRICE_GROWTH_MONTHLY ?? "") !== ""
  );
}

const globalForStripe = globalThis as unknown as { __idleStripe?: Stripe };

/** The shared Stripe client. Throws when billing isn't configured. */
export function getStripe(): Stripe {
  if (globalForStripe.__idleStripe === undefined) {
    const key = process.env.STRIPE_SECRET_KEY;
    if (key === undefined || key === "") {
      throw new Error(
        "STRIPE_SECRET_KEY is not set — billing needs Stripe keys (see .env.example)",
      );
    }
    globalForStripe.__idleStripe = new Stripe(key);
  }
  return globalForStripe.__idleStripe;
}

/** The Stripe Price id Checkout charges for Growth (monthly). */
export function growthPriceId(): string {
  const id = process.env.STRIPE_PRICE_GROWTH_MONTHLY;
  if (id === undefined || id === "") {
    throw new Error(
      "STRIPE_PRICE_GROWTH_MONTHLY is not set — create a recurring Price for the Growth plan and set its id (see .env.example)",
    );
  }
  return id;
}

/** The signing secret the webhook route verifies every event against. */
export function webhookSecret(): string {
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  if (secret === undefined || secret === "") {
    throw new Error(
      "STRIPE_WEBHOOK_SECRET is not set — copy it from the Stripe webhook endpoint (see .env.example)",
    );
  }
  return secret;
}
