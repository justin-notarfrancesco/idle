"use server";

/**
 * The billing server action: send an owner into the Stripe customer portal.
 * Like every server action it is an untrusted entry point — it
 * re-authenticates, re-reads membership, and checks
 * `can(role, "manage_billing")` before touching Stripe.
 *
 * There is no Checkout action. Idle is fictional and sells nothing (ADR-15),
 * so no code path starts a subscription; the portal stays so an existing
 * test subscription can still be canceled.
 *
 * The action never changes a plan. Entitlements move only when Stripe's
 * signature-verified webhook lands the subscription state.
 */

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { getDb } from "@/lib/db";
import {
  checkRateLimit,
  logEvent,
  rateLimitMessage,
} from "@/lib/observability";
import { can } from "@/lib/orgs/roles";
import { requireIdentity } from "@/lib/orgs/server";
import { getMembership } from "@/lib/orgs/service";
import { getOrgBilling } from "./service";
import { getStripe, isBillingConfigured } from "./stripe";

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
 * exhausted the session budget — the action mints Stripe sessions, so a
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
