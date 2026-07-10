import { expect, test } from "@playwright/test";

test("landing page shows coming-soon copy and a live server time", async ({
  page,
}) => {
  await page.goto("/");

  await expect(
    page.getByRole("heading", { name: "Idle — coming soon" }),
  ).toBeVisible();

  await expect(page.getByTestId("server-time")).toHaveText(
    /^Server time: \d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/,
  );

  // The rates pipeline end to end: a 13-week bill rate with its asOf date
  // renders even with no FRED_API_KEY (snapshot/mixed fallback).
  await expect(page.getByTestId("bill-13-week")).toHaveText(
    /^13-week T-bill: \d+(\.\d+)?% \(as of \d{4}-\d{2}-\d{2}\)$/,
  );
});
