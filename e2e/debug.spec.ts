import { expect, test } from "@playwright/test";

test("/debug seeds the ledger, shows derived balances, and resets", async ({
  page,
}) => {
  await page.goto("/debug");

  // The store seeds itself on first visit (client effect after hydration).
  await expect(page.getByTestId("ledger-balances")).toBeVisible();
  await expect(page.getByTestId("balance-operating")).toHaveText(/^\$[\d,]+\.\d{2}$/);

  // Seeded fixtures: three T-bill positions and four transfers.
  await expect(page.getByTestId("tbill-positions").locator("li")).toHaveCount(3);
  await expect(page.getByTestId("transfers").locator("li")).toHaveCount(4);

  // The pending seeded sweep can be approved — the state machine runs in the
  // browser and the button set follows the new status.
  await page.getByTestId("tr:seed:4-approve").click();
  await expect(page.getByTestId("tr:seed:4-initiate")).toBeVisible();

  // Reset regenerates the same deterministic history.
  const operating = await page.getByTestId("balance-operating").textContent();
  await page.getByTestId("reset-demo").click();
  await expect(page.getByTestId("tr:seed:4-approve")).toBeVisible();
  await expect(page.getByTestId("balance-operating")).toHaveText(operating!);
});
