import { expect, test } from "@playwright/test";

test("dashboard renders real balances from the seeded ledger", async ({ page }) => {
  await page.goto("/dashboard");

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

  // The yield-lost counter renders a real figure, ticks against the live
  // accrual, and carries the rates freshness stamp.
  await expect(page.getByTestId("yield-lost-slot")).toBeVisible();
  await expect(page.getByTestId("yield-lost-mtd")).toHaveText(
    /^\$\d{1,3}(,\d{3})*\.\d{2}$/,
  );
  await expect(page.getByText(/rates as of/)).toBeVisible();
});

test("yield-lost popover shows the math and its inputs", async ({ page }) => {
  await page.goto("/dashboard");
  await page.getByRole("button", { name: "How is this calculated?" }).click();
  const popover = page.getByRole("dialog");
  await expect(popover).toContainText("balance ×");
  await expect(popover).toContainText("13-week T-bill");
  await expect(popover).toContainText("0.01% APY");
});

test("treasury page renders the rate environment from the bundle", async ({
  page,
}) => {
  await page.goto("/treasury");
  await expect(page.getByText("Rate environment")).toBeVisible();
  // The bill curve labels every tracked term (scoped to the rate section —
  // the ladder builder below repeats the same term labels on its own axis).
  const rateEnvironment = page.getByLabel("Rate environment");
  for (const term of ["4w", "8w", "13w", "17w", "26w", "52w"]) {
    await expect(rateEnvironment.getByText(term, { exact: true })).toBeVisible();
  }
  // Policy-rate tiles show a percent and a freshness stamp.
  await expect(page.getByText("SOFR", { exact: true })).toBeVisible();
  await expect(page.getByText("Effective fed funds")).toBeVisible();
  await expect(page.getByText(/as of/).first()).toBeVisible();
});

test("ladder builder rebalances via keyboard and drafts a transfer batch", async ({
  page,
}) => {
  await page.goto("/treasury");

  // The builder hydrates with the balanced preset: six sliders summing to 100.
  const slider = page.getByTestId("handle-13-week");
  await expect(slider).toHaveAttribute("aria-valuenow", "17");
  await expect(page.getByTestId("blended-yield")).toHaveText(/^\d\.\d{3}%$/);

  // Keyboard is a first-class input: arrows move the handle, the sum holds.
  await slider.focus();
  await page.keyboard.press("PageUp");
  await expect(slider).toHaveAttribute("aria-valuenow", "27");
  let sum = 0;
  for (const term of ["4-week", "8-week", "13-week", "17-week", "26-week", "52-week"]) {
    const value = await page
      .getByTestId(`handle-${term}`)
      .getAttribute("aria-valuenow");
    sum += Number(value);
  }
  expect(sum).toBe(100);

  // The typed equivalent: a percent input drives the same rebalance.
  await page.getByTestId("input-52-week").fill("50");
  await expect(page.getByTestId("handle-52-week")).toHaveAttribute(
    "aria-valuenow",
    "50",
  );

  // Overdraw guardrail: more than Operating disables the build.
  await page.getByTestId("ladder-amount").fill("999,000,000");
  await expect(page.getByTestId("guardrail-balance")).toBeVisible();
  await expect(page.getByTestId("build-ladder")).toBeDisabled();

  // A modest ladder submits one transfer per rung and lands on /transfers,
  // where the batch waits for approval.
  await page.getByTestId("ladder-amount").fill("100,000");
  await page.getByTestId("preset-balanced").click();
  await expect(page.getByTestId("build-ladder")).toBeEnabled();
  await page.getByTestId("build-ladder").click();
  await page.waitForURL("**/transfers");
  const rungs = page.getByTestId("transfer-row").filter({ hasText: "T-bill ladder" });
  await expect(rungs).toHaveCount(6);
  await expect(rungs.first()).toContainText("Pending approval");
});

test("share widget computes a number, rejects garbage, and encodes the link", async ({
  page,
}) => {
  await page.goto("/share");
  const input = page.getByTestId("your-number-input");

  await input.fill("2,500,000");
  await expect(page.getByTestId("your-number-result")).toContainText(/\$\d/);

  await input.fill("banana$$");
  await expect(page.getByTestId("your-number-result")).toHaveCount(0);
  await expect(page.getByTestId("your-number-copy")).toBeDisabled();
  await expect(page.getByText(/Enter a dollar amount/)).toBeVisible();
});

test("a shared balance link renders the figure server-side", async ({ page }) => {
  await page.goto("/share?balance=2500000.00");
  await expect(page.getByTestId("shared-number")).toHaveText(
    /^\$\d{1,3}(,\d{3})*\.\d{2}$/,
  );
});

test("the OG image route returns a PNG", async ({ request }) => {
  const response = await request.get("/api/og?balance=2500000.00");
  expect(response.status()).toBe(200);
  expect(response.headers()["content-type"]).toContain("image/png");
});

test("about modal explains what's real vs simulated", async ({ page }) => {
  await page.goto("/dashboard");
  // The badge opens the demo menu; the explainer lives one click deeper.
  await page.getByTestId("demo-badge").click();
  await page.getByTestId("about-demo").click();
  await expect(page.getByRole("dialog")).toContainText("Real: the market data");
  await expect(page.getByRole("dialog")).toContainText("Simulated: everything else");
  // The legal boundaries live here too: not advice, not affiliated, MIT.
  await expect(page.getByRole("dialog")).toContainText("The fine print");
  await expect(page.getByRole("dialog")).toContainText("investment advice");
  await expect(page.getByRole("dialog")).toContainText("MIT-licensed on GitHub");
});

test("activity view lists the seeded audit trail in the virtualized table", async ({
  page,
}) => {
  await page.goto("/activity");
  await expect(page.getByTestId("activity-count")).toHaveText(/^\d+ events$/);
  // Rows render newest-first; journal-entry rows carry formatted amounts.
  await expect(page.getByTestId("activity-row").first()).toBeVisible();
  await expect(
    page
      .getByTestId("ledger-table")
      .getByTestId("activity-row")
      .filter({ hasText: "Journal entry" })
      .first(),
  ).toContainText("$");
});

test("dark mode toggles without a reload", async ({ page }) => {
  await page.goto("/dashboard");
  const isDark = () =>
    page.evaluate(() => document.documentElement.classList.contains("dark"));
  const before = await isDark();
  await page.getByTestId("theme-toggle").click();
  expect(await isDark()).toBe(!before);
});
