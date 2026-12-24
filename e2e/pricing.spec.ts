import { expect, test } from "@playwright/test";

test("pricing page sells nothing and marks what isn't built", async ({
  page,
}) => {
  await page.goto("/pricing");

  // All four tiers, rendered from the one plan catalog.
  for (const tier of ["demo", "starter", "growth", "scale"]) {
    await expect(page.getByTestId(`pricing-tier-${tier}`)).toBeVisible();
  }

  // Nothing is for sale: every card leads to the demo.
  for (const tier of ["demo", "starter", "growth", "scale"]) {
    await expect(page.getByTestId(`pricing-cta-${tier}`)).toHaveAttribute(
      "href",
      "/dashboard",
    );
  }
  await expect(page.getByText("None of these plans can be bought.")).toBeVisible();

  // Honesty markers: features without code are labeled (API keys on
  // Growth, SSO on Scale), real-money work is explicitly not claimed, and
  // everything in the demo column is built.
  await expect(
    page.getByTestId("pricing-tier-growth").getByText("Not built").first(),
  ).toBeVisible();
  await expect(
    page.getByTestId("pricing-tier-scale").getByText("Not built").first(),
  ).toBeVisible();
  await expect(
    page.getByTestId("pricing-tier-demo").getByText("Not built"),
  ).toHaveCount(0);
  await expect(
    page.getByText("Idle does not move real money"),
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
