import { expect, test } from "@playwright/test";

/**
 * The hardening headers (ADR-14) ride on every response via next.config.ts.
 * Asserted here on the two public doors; the rest of the suite passing with
 * CSP enforced is the real proof the policy doesn't break the product —
 * a directive typo would strip every page of its scripts.
 */

for (const path of ["/", "/dashboard"]) {
  test(`security headers are served on ${path}`, async ({ request }) => {
    const response = await request.get(path);
    expect(response.status()).toBe(200);
    const headers = response.headers();

    const csp = headers["content-security-policy"];
    expect(csp).toContain("default-src 'self'");
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).toContain("object-src 'none'");
    // Clerk and Plaid stay loadable — the two vendors the product needs.
    expect(csp).toContain("clerk.accounts.dev");
    expect(csp).toContain("https://cdn.plaid.com");

    expect(headers["x-content-type-options"]).toBe("nosniff");
    expect(headers["x-frame-options"]).toBe("DENY");
    expect(headers["referrer-policy"]).toBe("strict-origin-when-cross-origin");
    expect(headers["permissions-policy"]).toContain("camera=()");
    expect(headers["strict-transport-security"]).toContain("max-age=63072000");
    expect(headers["x-powered-by"]).toBeUndefined();
  });
}

test("the page runs clean under the enforced CSP", async ({ page }) => {
  const violations: string[] = [];
  page.on("console", (message) => {
    if (message.text().includes("Content Security Policy")) {
      violations.push(message.text());
    }
  });
  await page.goto("/dashboard");
  await expect(page.getByTestId("site-footer")).toBeVisible();
  expect(violations).toEqual([]);
});
