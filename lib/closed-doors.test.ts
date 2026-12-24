/**
 * Idle is a fictional company, so nobody new may sign up or pay (ADR-15).
 * These are the only calls that could create an account, a waitlist entry, an
 * invitation or a subscription; this fails if one comes back anywhere in the
 * app. The matching redirects and pages are covered by `e2e/fiction.spec.ts`.
 */

import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = process.cwd();

const FORBIDDEN: ReadonlyArray<readonly [string, RegExp]> = [
  ["Clerk sign-up UI", /<Sign(Up|UpButton)\b/],
  ["Clerk waitlist UI", /<Waitlist\b/],
  ["Clerk hooks that create accounts", /\buse(SignUp|Waitlist)\b/],
  ["Clerk invitation", /\.createInvitation(Bulk)?\b/],
  ["Clerk user creation", /\.createUser\b/],
  ["Stripe Checkout", /checkout\.sessions/],
  ["Stripe payment link", /\.paymentLinks\b/],
  ["Stripe subscription creation", /\.subscriptions\.create\b/],
  ["Stripe customer creation", /\.customers\.create\b/],
];

function sources(dir: string): string[] {
  return readdirSync(join(ROOT, dir), { recursive: true, encoding: "utf8" })
    .filter((file) => /\.tsx?$/.test(file) && !/\.test\.tsx?$/.test(file))
    .map((file) => join(dir, file));
}

describe("closed doors", () => {
  const files = [...["app", "components", "lib"].flatMap(sources), "proxy.ts"];

  it("scans the app's source", () => {
    expect(files.length).toBeGreaterThan(100);
  });

  it.each(FORBIDDEN)("has no %s", (_name, pattern) => {
    // Comments may name these; only code counts.
    const offenders = files.filter((file) =>
      pattern.test(
        readFileSync(join(ROOT, file), "utf8").replace(/\/\*[\s\S]*?\*\//g, ""),
      ),
    );
    expect(offenders).toEqual([]);
  });
});
