/**
 * The Upstash-backed limiter factory — the only file here that talks to a
 * real Redis, split out (like `lib/bank/plaid.ts`) so the decision logic in
 * `rate-limit.ts` stays environment-free and fully unit-covered.
 *
 * Credentials come from either naming scheme: `UPSTASH_REDIS_REST_URL` +
 * `UPSTASH_REDIS_REST_TOKEN` (Upstash's own) or `KV_REST_API_URL` +
 * `KV_REST_API_TOKEN` (what the Vercel Marketplace integration provisions).
 * Absent both, the factory yields no limiter and every check passes — local
 * dev and CI need no Redis.
 */

import { Ratelimit } from "@upstash/ratelimit";
import { Redis } from "@upstash/redis";
import { logEvent } from "./logger";
import {
  RATE_LIMIT_RULES,
  type Limiter,
  type RateLimitRule,
} from "./rate-limit";

function envValue(...names: string[]): string | null {
  for (const name of names) {
    const value = process.env[name];
    if (value !== undefined && value !== "") return value;
  }
  return null;
}

function redisCredentials(): { url: string; token: string } | null {
  const url = envValue("UPSTASH_REDIS_REST_URL", "KV_REST_API_URL");
  const token = envValue("UPSTASH_REDIS_REST_TOKEN", "KV_REST_API_TOKEN");
  if (url === null || token === null) return null;
  return { url, token };
}

export function isRateLimitConfigured(): boolean {
  return redisCredentials() !== null;
}

const limiters = new Map<RateLimitRule, Limiter>();
let warnedUnconfigured = false;

/** One sliding-window limiter per rule, lazily built, or null when unconfigured. */
export function upstashLimiter(rule: RateLimitRule): Limiter | null {
  const credentials = redisCredentials();
  if (credentials === null) {
    if (!warnedUnconfigured) {
      warnedUnconfigured = true;
      logEvent("info", "rate_limit_disabled", {
        reason: "no Upstash/KV credentials in the environment",
      });
    }
    return null;
  }
  let limiter = limiters.get(rule);
  if (limiter === undefined) {
    const { tokens, window } = RATE_LIMIT_RULES[rule];
    limiter = new Ratelimit({
      redis: new Redis(credentials),
      limiter: Ratelimit.slidingWindow(tokens, window),
      prefix: `idle:rl:${rule}`,
    });
    limiters.set(rule, limiter);
  }
  return limiter;
}
