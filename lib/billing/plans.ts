/**
 * The plan catalog — pure and client-safe. Every tier Idle sells, its price,
 * and its entitlements live here, in one module: the pricing page renders
 * from it and every server-side gate reads from it, so marketing copy and
 * enforcement cannot drift apart.
 *
 * The public demo (Meridian Robotics) is deliberately NOT a plan. It needs no
 * account and no card, and nothing in the product may gate it — it's the top
 * of the funnel. It appears on the pricing page as {@link DEMO_TIER} only so
 * the page can tell its story.
 *
 * Prices are integer cents as `bigint` (ARCHITECTURE.md §1) and are display
 * amounts; the amounts Stripe actually charges live on Stripe Price objects
 * whose ids arrive via env (`STRIPE_PRICE_GROWTH_MONTHLY`). Keep the two in
 * sync when repricing.
 */

export type PlanId = "starter" | "growth" | "scale";

export const PLAN_IDS: readonly PlanId[] = ["starter", "growth", "scale"];

export function isPlanId(value: string): value is PlanId {
  return (PLAN_IDS as readonly string[]).includes(value);
}

/**
 * What a plan is allowed to do. `null` means unlimited. Only capabilities
 * that ship today appear here — "coming soon" promises live in the pricing
 * copy ({@link TierFeature.status}), never in an entitlement.
 */
export interface PlanEntitlements {
  /** Members + open invitations per organization. */
  readonly maxSeats: number | null;
  /** Organizations one user may own while every org they own is free. */
  readonly maxOwnedOrgs: number | null;
  /** How far back the audit log is visible, in days. */
  readonly auditRetentionDays: number | null;
  /** CSV download + the audit export endpoint. */
  readonly auditExport: boolean;
  /** The T-bill ladder planner running on connected-bank balances. */
  readonly realBalanceLadder: boolean;
}

export interface PlanDefinition {
  readonly id: PlanId;
  readonly name: string;
  /** Monthly display price in cents; `null` means sales-assisted pricing. */
  readonly priceMonthlyCents: bigint | null;
  readonly entitlements: PlanEntitlements;
}

export const PLANS: Record<PlanId, PlanDefinition> = {
  starter: {
    id: "starter",
    name: "Starter",
    priceMonthlyCents: 0n,
    entitlements: {
      maxSeats: 2,
      maxOwnedOrgs: 1,
      auditRetentionDays: 90,
      auditExport: false,
      realBalanceLadder: false,
    },
  },
  growth: {
    id: "growth",
    name: "Growth",
    priceMonthlyCents: 4_900n,
    entitlements: {
      maxSeats: null,
      maxOwnedOrgs: null,
      auditRetentionDays: null,
      auditExport: true,
      realBalanceLadder: true,
    },
  },
  scale: {
    id: "scale",
    name: "Scale",
    priceMonthlyCents: null,
    entitlements: {
      maxSeats: null,
      maxOwnedOrgs: null,
      auditRetentionDays: null,
      auditExport: true,
      realBalanceLadder: true,
    },
  },
};

export function entitlementsFor(plan: PlanId): PlanEntitlements {
  return PLANS[plan].entitlements;
}

/** "$49/mo" from cents; whole-dollar prices drop the cents. */
export function formatMonthlyPrice(cents: bigint): string {
  const dollars = (cents / 100n).toLocaleString("en-US");
  const fraction = cents % 100n;
  return fraction === 0n
    ? `$${dollars}/mo`
    : `$${dollars}.${fraction.toString().padStart(2, "0")}/mo`;
}

// ---------------------------------------------------------------------------
// Pricing-page copy. Lives beside the entitlements it describes so a feature
// can't be sold as live in one file and unenforced in another.

/**
 * `live` means shipped and working today; `coming_soon` means on the roadmap
 * and not yet available. Never mark a feature `live` in the same breath as
 * building it — the flag flips in the PR that ships the real thing
 * (AGENTS.md's honesty rule, applied to pricing).
 */
export type FeatureStatus = "live" | "coming_soon";

export interface TierFeature {
  readonly label: string;
  readonly status: FeatureStatus;
}

export interface PricingTier {
  /** `demo` is not a plan — it's the free, account-less sandbox. */
  readonly id: "demo" | PlanId;
  readonly name: string;
  readonly priceLabel: string;
  readonly blurb: string;
  readonly features: readonly TierFeature[];
  readonly cta: { readonly label: string; readonly href: string };
  readonly highlight?: boolean;
}

export const SALES_EMAIL = "justin@notar.nyc";

export const PRICING_TIERS: readonly PricingTier[] = [
  {
    id: "demo",
    name: "Demo",
    priceLabel: "Free",
    blurb:
      "The Meridian Robotics sandbox — the whole product on a sample company. No account, no card.",
    features: [
      { label: "Full interactive product demo", status: "live" },
      { label: "Live FRED and U.S. Treasury rates", status: "live" },
      { label: "T-bill ladders and transfer controls on sample data", status: "live" },
      { label: "Yield-lost math on any balance you type", status: "live" },
    ],
    cta: { label: "Open the demo", href: "/dashboard" },
  },
  {
    id: "starter",
    name: PLANS.starter.name,
    priceLabel: "Free",
    blurb: "A real workspace for your company: one organization, two seats.",
    features: [
      { label: "1 organization, 2 seats", status: "live" },
      { label: "Roles and invitations (owner, admin, viewer)", status: "live" },
      { label: "Append-only audit log — 90 days of history", status: "live" },
      { label: "Read-only bank balances (via Plaid)", status: "live" },
      { label: "Yield-lost analytics on your real balances", status: "live" },
    ],
    cta: { label: "Join the waitlist", href: "/waitlist" },
  },
  {
    id: "growth",
    name: PLANS.growth.name,
    priceLabel: formatMonthlyPrice(PLANS.growth.priceMonthlyCents!),
    blurb: "For teams that run their treasury in Idle every week.",
    features: [
      { label: "Everything in Starter", status: "live" },
      { label: "Unlimited seats and organizations", status: "live" },
      { label: "Full audit history, CSV download + export endpoint", status: "live" },
      { label: "Ladder planning on your real balances", status: "live" },
      { label: "API keys for programmatic access", status: "coming_soon" },
    ],
    cta: { label: "Manage your plan in the app", href: "/app/organization" },
    highlight: true,
  },
  {
    id: "scale",
    name: PLANS.scale.name,
    priceLabel: "Talk to us",
    blurb: "For finance teams with security and policy requirements.",
    features: [
      { label: "Everything in Growth", status: "live" },
      { label: "A direct line to the founding team", status: "live" },
      { label: "SSO / SAML", status: "coming_soon" },
      { label: "Custom transfer and approval policies", status: "coming_soon" },
    ],
    cta: {
      label: "Talk to us",
      href: `mailto:${SALES_EMAIL}?subject=Idle%20Scale%20plan`,
    },
  },
];

/**
 * Whether a user may create one more organization, given the plans of the
 * organizations they already own. Owning any paid org lifts the cap — paid
 * customers spin up workspaces freely; free accounts get one.
 */
export function canCreateAnotherOrg(ownedPlans: readonly PlanId[]): boolean {
  if (ownedPlans.some((plan) => entitlementsFor(plan).maxOwnedOrgs === null)) {
    return true;
  }
  const cap = entitlementsFor("starter").maxOwnedOrgs;
  return cap === null || ownedPlans.length < cap;
}

/**
 * The instant before which a plan's audit history is out of window, or
 * `null` for unlimited retention. Events are never deleted — the log is
 * append-only by trigger — retention limits what the plan may *see*.
 */
export function retentionCutoff(
  retentionDays: number | null,
  now: Date = new Date(),
): Date | null {
  if (retentionDays === null) return null;
  return new Date(now.getTime() - retentionDays * 86_400_000);
}

/**
 * The plan a Stripe subscription status earns. Statuses where Stripe is still
 * collecting (or briefly retrying) keep the paid plan; terminal and never-
 * completed statuses fall back to the free one. Pure so the webhook's one
 * business rule is unit-testable without Stripe.
 */
export function planForSubscriptionStatus(status: string): "growth" | "starter" {
  switch (status) {
    case "active":
    case "trialing":
    case "past_due":
      return "growth";
    default:
      // canceled, unpaid, paused, incomplete, incomplete_expired, unknown.
      return "starter";
  }
}
