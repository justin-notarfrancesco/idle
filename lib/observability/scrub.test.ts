import { describe, expect, it } from "vitest";
import { scrubString, scrubValue } from "./scrub";

describe("scrubString", () => {
  it("redacts email addresses", () => {
    expect(scrubString("invite sent to maya@meridian.example today")).toBe(
      "invite sent to [redacted] today",
    );
  });

  it("redacts JWTs", () => {
    const jwt = "eyJhbGciOiJSUzI1NiJ9.eyJzdWIiOiJ1c2VyXzEifQ.c2lnbmF0dXJl";
    expect(scrubString(`verification failed for ${jwt}`)).toBe(
      "verification failed for [redacted]",
    );
  });

  it("redacts Stripe keys and webhook secrets", () => {
    expect(scrubString("sk_test_abc123 pk_live_def whsec_9x9x9x")).toBe(
      "[redacted] [redacted] [redacted]",
    );
  });

  it("redacts Plaid tokens of every flavor", () => {
    expect(
      scrubString(
        "access-sandbox-11aa22bb-cc public-production-33dd link-development-44ee",
      ),
    ).toBe("[redacted] [redacted] [redacted]");
  });

  it("redacts bearer headers", () => {
    expect(scrubString("Authorization: Bearer abc.def-ghi")).toBe(
      "Authorization: [redacted]",
    );
  });

  it("redacts connection strings with credentials", () => {
    expect(
      scrubString("db is postgres://idle:hunter2@ep-x.neon.tech/idle?ssl=true"),
    ).toBe("db is [redacted]");
  });

  it("redacts long digit runs but leaves short numbers alone", () => {
    expect(scrubString("account 123456789012 over $402 in 30 days")).toBe(
      "account [redacted] over $402 in 30 days",
    );
    expect(scrubString("card 4242 4242 4242 4242")).toBe("card [redacted]");
  });

  it("leaves ordinary prose, UUIDs, and ISO timestamps intact", () => {
    const line =
      "org 4f1c9a2e-9b1c-4c2e-8a3d-2f4e5a6b7c8d synced at 2026-07-18T12:00:00Z";
    expect(scrubString(line)).toBe(line);
  });
});

describe("scrubValue", () => {
  it("redacts sensitive keys wholesale, whatever the value", () => {
    expect(
      scrubValue({
        accessTokenCiphertext: "v1:abc",
        email: "x",
        apiKey: 42,
        stripe_secret: { nested: true },
        plan: "growth",
      }),
    ).toEqual({
      accessTokenCiphertext: "[redacted]",
      email: "[redacted]",
      apiKey: "[redacted]",
      stripe_secret: "[redacted]",
      plan: "growth",
    });
  });

  it("scrubs strings nested in arrays and objects", () => {
    expect(scrubValue({ list: ["ok", "user@host.example"] })).toEqual({
      list: ["ok", "[redacted]"],
    });
  });

  it("reduces Errors to name, message, and scrubbed stack", () => {
    const error = new Error("token access-sandbox-abc rejected");
    const out = scrubValue(error) as { name: string; message: string; stack?: string };
    expect(out.name).toBe("Error");
    expect(out.message).toBe("token [redacted] rejected");
    expect(out.stack).not.toContain("access-sandbox");
  });

  it("tolerates an Error without a stack", () => {
    const error = new Error("plain");
    error.stack = undefined;
    expect(scrubValue(error)).toEqual({
      name: "Error",
      message: "plain",
      stack: undefined,
    });
  });

  it("passes primitives through and stringifies bigints", () => {
    expect(scrubValue(7)).toBe(7);
    expect(scrubValue(true)).toBe(true);
    expect(scrubValue(null)).toBeNull();
    expect(scrubValue(undefined)).toBeUndefined();
    expect(scrubValue(123n)).toBe("123");
  });

  it("caps depth instead of recursing forever", () => {
    type Deep = { d?: Deep };
    const deep: Deep = {};
    let cursor = deep;
    for (let i = 0; i < 10; i += 1) {
      cursor.d = {};
      cursor = cursor.d;
    }
    expect(JSON.stringify(scrubValue(deep))).toContain("[truncated]");
  });

  it("stringifies unloggable values instead of throwing", () => {
    expect(scrubValue(Symbol("x"))).toBe("Symbol(x)");
  });
});
