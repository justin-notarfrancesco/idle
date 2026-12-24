import { expect, test } from "@playwright/test";
import snapshot from "../lib/rates/snapshot.json" with { type: "json" };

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

const TERMS = ["4-week", "8-week", "13-week", "17-week", "26-week", "52-week"];
const ALL_KEYS = [
  "sofr",
  "effectiveFedFunds",
  "threeMonth",
  "sixMonth",
  "mortgage30Year",
  "yieldCurve",
  ...TERMS,
];

/** A full /api/rates payload, with every date moved to `asOf` when given. */
function ratesPayload(overrides: object, asOf?: string) {
  const body = {
    ...snapshot,
    source: "live",
    fallbacks: [],
    stale: [],
    fetchedAt: new Date().toISOString(),
    assembledAt: new Date().toISOString(),
    ...overrides,
  };
  return JSON.stringify(body, (key, value) =>
    key === "asOf" && asOf !== undefined ? asOf : value,
  );
}

test("snapshot mode raises the degraded-data banner", async ({ page }) => {
  // The page revalidates against /api/rates client-side. Intercept that
  // fetch to simulate a full outage.
  await page.route("**/api/rates", (route) =>
    route.fulfill({
      contentType: "application/json",
      body: ratesPayload({ fallbacks: ALL_KEYS, fetchedAt: "2026-07-01T12:00:00.000Z" }),
    }),
  );
  await page.goto("/dashboard");
  const banner = page.getByTestId("snapshot-banner");
  await expect(banner).toBeVisible();
  await expect(banner).toContainText("bundled");
  await expect(banner).toContainText("Jul 1, 2026");
});

test("old data is never called live, even when the server says so", async ({ page }) => {
  // A payload that claims "live" but whose every observation is from July.
  await page.route("**/api/rates", (route) =>
    route.fulfill({ contentType: "application/json", body: ratesPayload({}) }),
  );
  await page.goto("/");
  await expect(page.getByTestId("rates-source")).toHaveText("Out-of-date feed");
  await expect(page.getByText(/Estimated at an out-of-date/)).toContainText("Jul 6 auction");

  await page.goto("/treasury");
  await expect(page.getByTestId("stale-auctions")).toContainText("13-week (Jul 6 auction)");
  await expect(page.getByTestId("snapshot-banner")).toContainText("out of date");
});

test("a refresh swaps the numbers together with their dates", async ({ page }) => {
  const today = new Date().toISOString().slice(0, 10);
  const auctions = snapshot.auctions.map((a) =>
    a.term === "13-week" ? { ...a, highRate: "9", investmentRate: "9.375" } : a,
  );
  await page.route("**/api/rates", (route) =>
    route.fulfill({ contentType: "application/json", body: ratesPayload({ auctions }, today) }),
  );
  await page.goto("/");
  await expect(page.getByTestId("rates-source")).toHaveText("Live feed");
  await expect(page.getByText(/and counting, at 9\.\d+%/)).toBeVisible();
  await page.goto("/treasury");
  await expect(page.getByLabel("Rate environment").getByText("9.375%").first()).toBeVisible();
});

test("/api/rates is rendered per request and never prerendered", async ({ request }) => {
  const response = await request.get("/api/rates");
  expect(response.headers()["cache-control"]).toBe("public, max-age=0, s-maxage=900");
  const bundle = await response.json();
  expect(Date.now() - Date.parse(bundle.assembledAt)).toBeLessThan(86_400_000);
});

test("live or mixed rates show no banner", async ({ page }) => {
  await page.goto("/dashboard");
  await expect(page.getByTestId("total-cash")).toContainText("$");
  await expect(page.getByTestId("snapshot-banner")).toHaveCount(0);
});
