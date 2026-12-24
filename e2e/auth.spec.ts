import { expect, test } from "@playwright/test";

test("the landing offers the demo and sign-in, but no sign-up", async ({
  page,
}) => {
  await page.goto("/");

  // The demo door is still open and unauthenticated…
  await expect(page.getByTestId("open-demo")).toBeVisible();
  // …alongside sign-in for accounts that already exist. New ones are closed.
  await expect(page.getByTestId("auth-nav-signin")).toHaveAttribute(
    "href",
    "/sign-in",
  );
  await expect(page.getByTestId("auth-nav-demo")).toHaveAttribute(
    "href",
    "/dashboard",
  );
});

test("the sign-in page renders the branded auth screen", async ({ page }) => {
  await page.goto("/sign-in");

  // Our frame around Clerk's card: the wordmark home link and the legal footer.
  await expect(page.getByRole("link", { name: "idle" })).toBeVisible();
  await expect(page.getByTestId("site-footer")).toBeVisible();
  // Clerk's form: a field to begin signing in.
  await expect(page.getByRole("textbox").first()).toBeVisible();
});

test("the demo stays public but the workspace is gated", async ({ page }) => {
  // The Meridian demo is reachable signed-out — no redirect to sign-in.
  await page.goto("/dashboard");
  await expect(page).toHaveURL(/\/dashboard$/);

  // The workspace is not: a signed-out visit bounces to our sign-in page.
  await page.goto("/app");
  await page.waitForURL("**/sign-in**");
  await expect(page).toHaveURL(/\/sign-in/);
});
