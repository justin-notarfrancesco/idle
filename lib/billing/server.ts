/**
 * Server-only plan resolution. One question, asked everywhere a gate lives:
 * what plan is this organization on, and what does that entitle it to?
 *
 * Wrapped in React `cache` so a layout, its page, and any gate they render
 * share a single lookup per request.
 */

import "server-only";

import { cache } from "react";
import { getDb } from "@/lib/db";
import { entitlementsFor, type PlanEntitlements, type PlanId } from "./plans";
import { getOrgBilling, getOrgPlan, type OrgBilling } from "./service";

export const getPlanForOrg = cache(
  async (orgId: string): Promise<PlanId> => getOrgPlan(getDb(), orgId),
);

export async function getEntitlementsForOrg(
  orgId: string,
): Promise<PlanEntitlements> {
  return entitlementsFor(await getPlanForOrg(orgId));
}

/** The full billing row for the billing card; null means Starter, no Stripe. */
export const getBillingForOrg = cache(
  async (orgId: string): Promise<OrgBilling | null> =>
    getOrgBilling(getDb(), orgId),
);
