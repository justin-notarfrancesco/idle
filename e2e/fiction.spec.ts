import { expect, test } from "@playwright/test";

/**
 * Idle is a fictional company (ADR-15). Every public page must say so, and
 * nothing may offer a stranger an account, a waitlist or a purchase.
 */

const NOTICE =
  "Idle is a made-up company. The rates are real; the money isn't.";

const NOTICE_PAGES = [
  "/",
  "/about",
  "/pricing",
  "/docs",
  "/disclosures",
  "/legal/terms",
  "/legal/privacy",
];

test("every public page says Idle is fictional", async ({ page }) => {
  for (const path of NOTICE_PAGES) {
    await page.goto(path);
    await expect(page.getByTestId("fiction-notice"), path).toContainText(NOTICE);
    await expect(page.getByTestId("site-footer"), path).toContainText(NOTICE);
  }
  for (const path of ["/share", "/dashboard", "/sign-in"]) {
    await page.goto(path);
    await expect(page.getByTestId("site-footer"), path).toContainText(NOTICE);
  }
});

test("no public page offers a sign-up, a waitlist or a purchase", async ({ page }) => {
  for (const path of [...NOTICE_PAGES, "/share", "/dashboard"]) {
    await page.goto(path);
    await expect(page.getByTestId("site-footer"), path).toBeVisible();
    await expect(
      page.locator('a[href*="waitlist"], a[href*="sign-up"], a[href*="stripe.com"]'),
      path,
    ).toHaveCount(0);
    await expect(
      page
        .getByRole("link")
        .or(page.getByRole("button"))
        .filter({ hasText: /waitlist|get started|sign up|early access|upgrade/i }),
      path,
    ).toHaveCount(0);
  }
});

test("the old waitlist and sign-up addresses lead to the demo", async ({ page }) => {
  for (const path of [
    "/waitlist",
    "/sign-up",
    "/sign-up/verify-email-address",
  ]) {
    await page.goto(path);
    await expect(page, path).toHaveURL(/\/dashboard$/);
  }
  await expect(page.getByTestId("demo-tour")).toBeVisible();
});

test("the sign-in page offers no way to create an account", async ({ page }) => {
  await page.goto("/sign-in");
  await expect(page.getByRole("textbox").first()).toBeVisible();
  // Clerk still renders its footer link, but hidden; only what shows counts.
  await expect(
    page.getByText(/sign up|join (the )?waitlist/i).filter({ visible: true }),
  ).toHaveCount(0);
});
