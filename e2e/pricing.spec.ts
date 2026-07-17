import { expect, test } from "@playwright/test";

test("pricing page separates live features from coming soon, truthfully", async ({
  page,
}) => {
  await page.goto("/pricing");

  // All four tiers, rendered from the one plan catalog.
  for (const tier of ["demo", "starter", "growth", "scale"]) {
    await expect(page.getByTestId(`pricing-tier-${tier}`)).toBeVisible();
  }

  // The demo is the top of the funnel: free, card-less, never gated.
  await expect(page.getByTestId("pricing-cta-demo")).toHaveAttribute(
    "href",
    "/dashboard",
  );
  // Sign-ups are waitlist-gated today, and the page says so.
  await expect(page.getByTestId("pricing-cta-starter")).toHaveAttribute(
    "href",
    "/waitlist",
  );
  await expect(page.getByTestId("pricing-cta-scale")).toHaveAttribute(
    "href",
    /^mailto:/,
  );

  // Honesty markers: unshipped features are labeled (API keys on Growth,
  // SSO on Scale are still roadmap), real-money work is explicitly not
  // claimed, and the demo column has no "coming soon" at all.
  await expect(
    page.getByTestId("pricing-tier-growth").getByText("Coming soon").first(),
  ).toBeVisible();
  await expect(
    page.getByTestId("pricing-tier-scale").getByText("Coming soon").first(),
  ).toBeVisible();
  await expect(
    page.getByTestId("pricing-tier-demo").getByText("Coming soon"),
  ).toHaveCount(0);
  await expect(
    page.getByText("Idle does not move real money today"),
  ).toBeVisible();

  // The legal line follows the pricing page like every other surface.
  await expect(page.getByTestId("site-footer")).toContainText(
    "nothing here is investment advice",
  );
});

test("the demo remains reachable from pricing without any account", async ({
  page,
}) => {
  await page.goto("/pricing");
  await page.getByTestId("pricing-cta-demo").click();
  await page.waitForURL("**/dashboard");
  await expect(page.getByTestId("demo-tour")).toBeVisible();
});
