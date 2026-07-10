import { expect, test } from "@playwright/test";

test("dashboard renders real balances from the seeded ledger", async ({ page }) => {
  await page.goto("/");

  // Shell chrome: company switcher and the persistent demo badge.
  await expect(page.getByTestId("company-switcher")).toContainText(
    "Meridian Robotics",
  );
  await expect(page.getByTestId("demo-badge")).toBeVisible();

  // The hero renders a real formatted balance once the ledger seeds.
  await expect(page.getByTestId("total-cash")).toHaveText(
    /^\$\d{1,3}(,\d{3})*\.\d{2}$/,
  );

  // All four per-account cards render formatted money. Operating, treasury,
  // and money market always hold real dollars in the seeded history; payroll
  // is legitimately $0.00 except on funding days, so it only needs a value.
  for (const id of ["operating", "treasury", "mmf"]) {
    await expect(page.getByTestId(`card-${id}`)).toHaveText(
      /^\$[1-9]\d{0,2}(,\d{3})*\.\d{2}$/,
    );
  }
  await expect(page.getByTestId("card-payroll")).toHaveText(
    /^\$\d{1,3}(,\d{3})*\.\d{2}$/,
  );

  // The cash-over-time chart drew from ledger history.
  await expect(page.getByTestId("cash-chart").locator("path").first()).toBeVisible();

  // The yield-lost slot is reserved and the rates freshness stamp renders.
  await expect(page.getByTestId("yield-lost-slot")).toBeVisible();
  await expect(page.getByText(/rates as of/)).toBeVisible();
});

test("about modal explains what's real vs simulated", async ({ page }) => {
  await page.goto("/");
  await page.getByTestId("demo-badge").click();
  await expect(page.getByRole("dialog")).toContainText("Real: the market data");
  await expect(page.getByRole("dialog")).toContainText("Simulated: everything else");
});

test("activity view lists the seeded journal in the virtualized table", async ({
  page,
}) => {
  await page.goto("/activity");
  await expect(page.getByTestId("activity-count")).toHaveText(/^\d+ entries$/);
  // Newest-first rows render with formatted amounts.
  await expect(
    page.getByTestId("ledger-table").getByRole("row").nth(1),
  ).toContainText("$");
});

test("dark mode toggles without a reload", async ({ page }) => {
  await page.goto("/");
  const isDark = () =>
    page.evaluate(() => document.documentElement.classList.contains("dark"));
  const before = await isDark();
  await page.getByTestId("theme-toggle").click();
  expect(await isDark()).toBe(!before);
});
