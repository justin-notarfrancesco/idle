/**
 * Client-safe entry point for billing: the plan catalog and its pure
 * helpers. The pricing page, upgrade hints, and every server gate read the
 * same catalog, so copy and enforcement stay one thing.
 *
 * Server code (plan resolution, the Stripe client, Checkout/portal actions,
 * webhook translation) lives in `./server`, `./service`, `./stripe`, and
 * `./actions` — none of it can be re-exported here without dragging secrets
 * into client bundles.
 */

export {
  PLANS,
  PLAN_IDS,
  PRICING_TIERS,
  CONTACT_EMAIL,
  canCreateAnotherOrg,
  entitlementsFor,
  formatMonthlyPrice,
  isPlanId,
  planForSubscriptionStatus,
  retentionCutoff,
  type FeatureStatus,
  type PlanDefinition,
  type PlanEntitlements,
  type PlanId,
  type PricingTier,
  type TierFeature,
} from "./plans";
