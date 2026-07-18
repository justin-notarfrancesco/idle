"use server";

/**
 * Billing server actions: send an owner to Stripe Checkout, or into the
 * Stripe customer portal. Like every server action they are untrusted entry
 * points — each re-authenticates, re-reads membership, and checks
 * `can(role, "manage_billing")` before touching Stripe.
 *
 * Neither action ever changes a plan. Entitlements move only when Stripe's
 * signature-verified webhook lands the subscription state.
 */

import { eq } from "drizzle-orm";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { getDb, schema } from "@/lib/db";
import {
  checkRateLimit,
  logEvent,
  rateLimitMessage,
} from "@/lib/observability";
import { can } from "@/lib/orgs/roles";
import { requireIdentity } from "@/lib/orgs/server";
import { getMembership } from "@/lib/orgs/service";
import { getOrgBilling, ensureBillingCustomer } from "./service";
import { getStripe, growthPriceId, isBillingConfigured } from "./stripe";

export type BillingFormState =
  | { readonly status: "idle" }
  | { readonly status: "error"; readonly message: string };

function err(message: string): BillingFormState {
  return { status: "error", message };
}

async function requestOrigin(): Promise<string> {
  const headerStore = await headers();
  const host = headerStore.get("x-forwarded-host") ?? headerStore.get("host");
  if (host === null) return "http://localhost:3000";
  const proto = headerStore.get("x-forwarded-proto") ?? "https";
  return `${proto}://${host}`;
}

/**
 * Resolve the caller iff they may manage this org's billing and haven't
 * exhausted the session budget — both actions mint Stripe sessions, so a
 * runaway client would otherwise be minting them by the thousand.
 */
async function requireBillingManager(
  orgId: string,
): Promise<
  | { ok: true; user: NonNullable<Awaited<ReturnType<typeof requireIdentity>>> }
  | { ok: false; state: BillingFormState }
> {
  const user = await requireIdentity();
  if (user === null) return { ok: false, state: err("Sign in first.") };
  const membership = await getMembership(getDb(), orgId, user.userId);
  if (membership === null || !can(membership.role, "manage_billing")) {
    return { ok: false, state: err("Only owners can manage billing.") };
  }
  const limit = await checkRateLimit("billing_session", user.userId);
  if (!limit.ok) {
    return { ok: false, state: err(rateLimitMessage(limit.retryAfterSeconds)) };
  }
  return { ok: true, user };
}

/**
 * Start a Stripe Checkout session that upgrades the organization to Growth.
 * On success this redirects the browser to Stripe; the upgrade itself lands
 * later, via the webhook.
 */
export async function startGrowthCheckoutAction(
  _prev: BillingFormState,
  formData: FormData,
): Promise<BillingFormState> {
  const orgId = String(formData.get("orgId") ?? "");
  const caller = await requireBillingManager(orgId);
  if (!caller.ok) return caller.state;
  if (!isBillingConfigured()) {
    return err(
      "Billing isn't configured in this environment yet — no card was requested.",
    );
  }

  const db = getDb();
  const existing = await getOrgBilling(db, orgId);
  if (existing !== null && existing.plan !== "starter") {
    return err(
      "This organization is already on a paid plan. Use “Manage billing” instead.",
    );
  }

  const origin = await requestOrigin();
  let checkoutUrl: string;
  try {
    const stripe = getStripe();
    let customerId = existing?.stripeCustomerId;
    if (customerId === undefined) {
      const [org] = await db
        .select({ name: schema.organizations.name })
        .from(schema.organizations)
        .where(eq(schema.organizations.id, orgId));
      if (org === undefined) return err("That organization no longer exists.");
      const customer = await stripe.customers.create({
        name: org.name,
        email: caller.user.email ?? undefined,
        metadata: { orgId },
      });
      customerId = (await ensureBillingCustomer(db, orgId, customer.id))
        .stripeCustomerId;
    }
    const session = await stripe.checkout.sessions.create({
      mode: "subscription",
      customer: customerId,
      line_items: [{ price: growthPriceId(), quantity: 1 }],
      client_reference_id: orgId,
      subscription_data: {
        metadata: {
          orgId,
          initiatedBy: caller.user.email ?? caller.user.userId,
        },
      },
      success_url: `${origin}/app/organization?billing=success`,
      cancel_url: `${origin}/app/organization?billing=canceled`,
      allow_promotion_codes: true,
    });
    if (session.url === null) {
      return err("Stripe didn't return a checkout link. Try again.");
    }
    checkoutUrl = session.url;
  } catch (error) {
    logEvent("error", "stripe_checkout_session_failed", { error });
    return err("Couldn't reach Stripe. Nothing was charged — try again.");
  }
  redirect(checkoutUrl);
}

/**
 * Open the Stripe customer portal, where the owner updates cards, downloads
 * invoices, and cancels — Stripe owns that whole surface.
 */
export async function openBillingPortalAction(
  _prev: BillingFormState,
  formData: FormData,
): Promise<BillingFormState> {
  const orgId = String(formData.get("orgId") ?? "");
  const caller = await requireBillingManager(orgId);
  if (!caller.ok) return caller.state;
  if (!isBillingConfigured()) {
    return err("Billing isn't configured in this environment yet.");
  }

  const billing = await getOrgBilling(getDb(), orgId);
  if (billing === null) {
    return err("This organization has no billing history yet.");
  }

  const origin = await requestOrigin();
  let portalUrl: string;
  try {
    const session = await getStripe().billingPortal.sessions.create({
      customer: billing.stripeCustomerId,
      return_url: `${origin}/app/organization`,
    });
    portalUrl = session.url;
  } catch (error) {
    logEvent("error", "stripe_portal_session_failed", { error });
    return err("Couldn't reach Stripe — try again.");
  }
  redirect(portalUrl);
}
