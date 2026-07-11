import { expect, test } from "@playwright/test";

/**
 * Degraded-mode behavior: a corrupt persisted ledger and a full rates
 * outage each get an explicit, honest surface — never a blank page and
 * never silent data loss.
 */

test("a corrupt ledger blob offers recovery instead of silently reseeding", async ({
  page,
}) => {
  // Plant the broken blob before any app script runs.
  await page.addInitScript(() => {
    localStorage.setItem("idle-ledger", "{definitely not json");
  });
  await page.goto("/dashboard");

  const card = page.getByTestId("ledger-recovery");
  await expect(card).toBeVisible();
  await expect(card).toContainText("can't be read");
  // Nothing was discarded yet.
  const raw = await page.evaluate(() => localStorage.getItem("idle-ledger"));
  expect(raw).toBe("{definitely not json");

  // One deliberate click reseeds and the dashboard comes back.
  await page.getByTestId("ledger-recovery-reset").click();
  await expect(page.getByTestId("total-cash")).toHaveText(
    /^\$\d{1,3}(,\d{3})*\.\d{2}$/,
  );
  await expect(card).toHaveCount(0);
});

test("every ledger surface shows the recovery card on corruption", async ({
  page,
}) => {
  await page.addInitScript(() => {
    localStorage.setItem("idle-ledger", '{"state":"garbage","version":2}');
  });
  for (const path of ["/activity", "/transfers", "/treasury"]) {
    await page.goto(path);
    await expect(page.getByTestId("ledger-recovery")).toBeVisible();
  }
});

test("snapshot mode raises the degraded-data banner", async ({ page }) => {
  // The layout ships the server's freshness; the banner revalidates against
  // /api/rates client-side. Intercept that fetch to simulate a full outage.
  await page.route("**/api/rates", (route) =>
    route.fulfill({
      contentType: "application/json",
      body: JSON.stringify({
        source: "snapshot",
        fetchedAt: "2026-07-01T12:00:00.000Z",
      }),
    }),
  );
  await page.goto("/dashboard");
  const banner = page.getByTestId("snapshot-banner");
  await expect(banner).toBeVisible();
  await expect(banner).toContainText("bundled");
  await expect(banner).toContainText("Jul 1, 2026");
});

test("live or mixed rates show no banner", async ({ page }) => {
  await page.goto("/dashboard");
  await expect(page.getByTestId("total-cash")).toContainText("$");
  await expect(page.getByTestId("snapshot-banner")).toHaveCount(0);
});
