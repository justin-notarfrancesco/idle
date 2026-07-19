/**
 * Rate limiting for every mutating entry point — server actions, webhooks,
 * and the audit export. Backed by Upstash Redis (Vercel Marketplace) with a
 * sliding window per (rule, subject); the subject is the authenticated user
 * id where one exists, the client IP where one doesn't (webhooks).
 *
 * The posture is **fail-open** (ADR-14): if Redis isn't provisioned or a
 * check errors, the request proceeds and a structured log line says so.
 * These limits are an abuse brake on top of authentication and signature
 * verification — availability of the product must not depend on the
 * availability of the brake. What must never fail open is authorization,
 * which every action enforces independently of this module.
 */

import { logEvent } from "./logger";
import { upstashLimiter } from "./redis";

/**
 * One rule per abuse surface. Windows are deliberately generous — these trip
 * on scripts and floods, never on a human clicking fast. Plaid-backed
 * actions get the tightest budgets because each call spends against Plaid's
 * own quotas; webhooks get the loosest because Stripe and Plaid retry with
 * backoff and a dropped delivery costs a reconciliation.
 */
export const RATE_LIMIT_RULES = {
  /** Link-token creation — opens a Plaid Link session. */
  bank_link: { tokens: 10, window: "1 m" },
  /** Token exchange, repair, disconnect — connection lifecycle writes. */
  bank_mutate: { tokens: 15, window: "1 m" },
  /** Full-org resync against Plaid. */
  bank_refresh: { tokens: 6, window: "1 m" },
  /** Stripe Checkout / customer-portal session creation. */
  billing_session: { tokens: 10, window: "1 m" },
  /** Org create/switch, membership and invitation writes. */
  org_write: { tokens: 30, window: "1 m" },
  /** Invitations specifically — each one can send an email. */
  org_invite: { tokens: 20, window: "1 h" },
  /** Audit CSV export — read-only but unbounded-cost. */
  audit_export: { tokens: 12, window: "1 m" },
  /** Signature-verified webhook endpoints, keyed by source IP. */
  webhook: { tokens: 240, window: "1 m" },
} as const satisfies Record<
  string,
  { tokens: number; window: `${number} ${"m" | "h"}` }
>;

export type RateLimitRule = keyof typeof RATE_LIMIT_RULES;

export type RateLimitVerdict =
  | { readonly ok: true }
  | { readonly ok: false; readonly retryAfterSeconds: number };

/** The slice of `Ratelimit` this module consumes — injectable in tests. */
export interface Limiter {
  limit(key: string): Promise<{ success: boolean; reset: number }>;
}

/**
 * Check one request against a rule. `subject` is who is spending the budget
 * — a user id or an IP; never anything finer-grained than needed, and the
 * key lives only in Redis with the window's TTL.
 */
export async function checkRateLimit(
  rule: RateLimitRule,
  subject: string,
  limiterFor: (rule: RateLimitRule) => Limiter | null = upstashLimiter,
  now: () => number = Date.now,
): Promise<RateLimitVerdict> {
  const limiter = limiterFor(rule);
  if (limiter === null) return { ok: true };
  try {
    const result = await limiter.limit(subject);
    if (result.success) return { ok: true };
    const retryAfterSeconds = Math.max(
      1,
      Math.ceil((result.reset - now()) / 1000),
    );
    logEvent("warn", "rate_limited", { rule, retryAfterSeconds });
    return { ok: false, retryAfterSeconds };
  } catch (error) {
    // Redis being down must not take writes down with it — fail open, loudly.
    logEvent("error", "rate_limit_check_failed", { rule, error });
    return { ok: true };
  }
}

/** The sentence actions return when a limit trips. */
export function rateLimitMessage(retryAfterSeconds: number): string {
  const wait =
    retryAfterSeconds >= 120
      ? `${Math.ceil(retryAfterSeconds / 60)} minutes`
      : `${retryAfterSeconds} seconds`;
  return `Too many requests — try again in ${wait}.`;
}
