import { afterEach, describe, expect, it, vi } from "vitest";
import { checkRateLimit, rateLimitMessage, type Limiter } from "./rate-limit";
import { isRateLimitConfigured } from "./redis";

afterEach(() => {
  vi.unstubAllEnvs();
});

function limiter(result: { success: boolean; reset: number }): Limiter {
  return { limit: async () => result };
}

describe("checkRateLimit", () => {
  it("passes when no limiter is configured (fail-open)", async () => {
    expect(await checkRateLimit("org_write", "user_1", () => null)).toEqual({
      ok: true,
    });
  });

  it("passes when the limiter allows the request", async () => {
    const verdict = await checkRateLimit(
      "org_write",
      "user_1",
      () => limiter({ success: true, reset: 0 }),
    );
    expect(verdict.ok).toBe(true);
  });

  it("blocks with retry-after seconds derived from the window reset", async () => {
    const verdict = await checkRateLimit(
      "bank_refresh",
      "user_1",
      () => limiter({ success: false, reset: 45_000 }),
      () => 20_000,
    );
    expect(verdict).toEqual({ ok: false, retryAfterSeconds: 25 });
  });

  it("never reports less than one second to wait", async () => {
    const verdict = await checkRateLimit(
      "bank_refresh",
      "user_1",
      () => limiter({ success: false, reset: 10 }),
      () => 20_000,
    );
    expect(verdict).toEqual({ ok: false, retryAfterSeconds: 1 });
  });

  it("fails open when the limiter itself throws", async () => {
    const verdict = await checkRateLimit("webhook", "203.0.113.9", () => ({
      limit: async () => {
        throw new Error("redis unreachable");
      },
    }));
    expect(verdict).toEqual({ ok: true });
  });
});

describe("isRateLimitConfigured", () => {
  it("is false with no credentials in the environment", () => {
    vi.stubEnv("UPSTASH_REDIS_REST_URL", "");
    vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", "");
    vi.stubEnv("KV_REST_API_URL", "");
    vi.stubEnv("KV_REST_API_TOKEN", "");
    expect(isRateLimitConfigured()).toBe(false);
  });

  it("accepts Upstash's own variable names", () => {
    vi.stubEnv("UPSTASH_REDIS_REST_URL", "https://x.upstash.io");
    vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", "t");
    expect(isRateLimitConfigured()).toBe(true);
  });

  it("accepts the Vercel Marketplace KV variable names", () => {
    vi.stubEnv("UPSTASH_REDIS_REST_URL", "");
    vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", "");
    vi.stubEnv("KV_REST_API_URL", "https://x.upstash.io");
    vi.stubEnv("KV_REST_API_TOKEN", "t");
    expect(isRateLimitConfigured()).toBe(true);
  });
});

describe("rateLimitMessage", () => {
  it("speaks seconds for short waits and minutes for long ones", () => {
    expect(rateLimitMessage(30)).toBe("Too many requests — try again in 30 seconds.");
    expect(rateLimitMessage(600)).toBe("Too many requests — try again in 10 minutes.");
  });
});
