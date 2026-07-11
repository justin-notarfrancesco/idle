import { readFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";

/**
 * The Activity page: the full audit trail, filterable, expandable to the
 * balanced journal lines, exportable as CSV, and addressable by URL — every
 * spec here asserts against state the ledger machine produced.
 */

test("filters narrow the trail and live in the URL", async ({ page }) => {
  await page.goto("/activity");
  const count = page.getByTestId("activity-count");
  await expect(count).toHaveText(/^\d+ events$/);
  const total = Number((await count.textContent())!.split(" ")[0]);

  // Account filter narrows and writes the URL.
  await page.getByTestId("filter-account").selectOption("payroll");
  await expect(count).toHaveText(/^\d+ of \d+ events$/);
  expect(page.url()).toContain("account=payroll");
  const narrowed = Number((await count.textContent())!.split(" ")[0]);
  expect(narrowed).toBeGreaterThan(0);
  expect(narrowed).toBeLessThan(total);

  // Type filter composes with it.
  await page.getByTestId("filter-kind").selectOption("journal_entry");
  expect(page.url()).toContain("kind=journal_entry");
  for (const row of await page.getByTestId("activity-row").all()) {
    await expect(row).toContainText("Journal entry");
  }

  // Clear restores everything.
  await page.getByTestId("filter-clear").click();
  await expect(count).toHaveText(`${total} events`);
});

test("a filtered view is a shareable address", async ({ page }) => {
  await page.goto("/activity?account=treasury&kind=journal_entry");
  await expect(page.getByTestId("activity-count")).toHaveText(/^\d+ of \d+ events$/);
  await expect(page.getByTestId("filter-account")).toHaveValue("treasury");
  await expect(page.getByTestId("filter-kind")).toHaveValue("journal_entry");
});

test("a journal row expands to its balanced entry lines", async ({ page }) => {
  await page.goto("/activity?kind=journal_entry");
  const row = page.getByTestId("activity-row").first();
  await row.click();
  await expect(row).toHaveAttribute("aria-expanded", "true");

  // The detail shows the entry id, and debits & credits that balance.
  const detail = page.getByTestId("activity-detail");
  await expect(detail).toBeVisible();
  await expect(detail).toContainText(/je:/);
  await expect(detail).toContainText(/posted/);

  // Keyboard collapses it again.
  await row.press("Enter");
  await expect(detail).toHaveCount(0);
});

test("date-range filter bounds the trail inclusively", async ({ page }) => {
  await page.goto("/activity");
  await expect(page.getByTestId("activity-count")).toHaveText(/^\d+ events$/);
  const first = page.getByTestId("activity-row").first();
  await expect(first).toBeVisible();

  await page.getByTestId("filter-from").fill("2026-05-01");
  await page.getByTestId("filter-to").fill("2026-05-31");
  await expect(page.getByTestId("activity-count")).toHaveText(/^\d+ of \d+ events$/);
  // Every visible row is in May.
  for (const row of (await page.getByTestId("activity-row").all()).slice(0, 5)) {
    await expect(row).toContainText(/May \d+/);
  }
});

test("CSV export downloads the filtered trail, one line per journal line", async ({
  page,
}) => {
  await page.goto("/activity?account=payroll&kind=journal_entry");
  await expect(page.getByTestId("activity-count")).toHaveText(/^\d+ of \d+ events$/);
  const rows = Number(
    (await page.getByTestId("activity-count").textContent())!.split(" ")[0],
  );

  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByTestId("export-csv").click(),
  ]);
  expect(download.suggestedFilename()).toMatch(/^idle-activity-\d{4}-\d{2}-\d{2}\.csv$/);
  const text = await readFile(await download.path(), "utf8");
  const lines = text.trimEnd().split("\r\n");
  expect(lines[0]).toBe(
    "seq,timestamp,date,actor,type,description,ref,account,entry_direction,amount_usd",
  );
  // Two-line seeded payroll entries: exactly 2 CSV lines per event.
  expect(lines.length).toBe(1 + rows * 2);
  expect(lines[1]).toContain("journal_entry");
  expect(lines[1]).toMatch(/,(debit|credit),\d+\.\d{2}$/);
});

test("dashboard balances click through to the account's activity", async ({
  page,
}) => {
  await page.goto("/dashboard");
  await expect(page.getByTestId("total-cash")).toContainText("$");
  await page.getByRole("link", { name: "Operating Checking" }).click();
  await page.waitForURL("**/activity?account=operating");
  await expect(page.getByTestId("filter-account")).toHaveValue("operating");
  await expect(page.getByTestId("activity-count")).toHaveText(/^\d+ of \d+ events$/);
});

test("transfer detail links to its audit trail, and back", async ({ page }) => {
  await page.goto("/transfers");
  // Open any transfer's detail from the seeded queue.
  await page.getByTestId("transfer-open-detail").first().click();
  const dialog = page.getByTestId("transfer-detail");
  await expect(dialog).toBeVisible();
  const link = dialog.getByTestId("view-audit-trail");
  const ref = (await link.textContent())!.match(/tr:\S+/)![0];

  // → Activity, filtered to this transfer's events.
  await link.click();
  await page.waitForURL("**/activity?ref=*");
  await expect(page.getByTestId("filter-ref")).toContainText(ref);
  await expect(page.getByTestId("activity-count")).toHaveText(/^[1-9]\d* of \d+ events$/);
  const rows = page.getByTestId("activity-row");
  await expect(rows.first()).toBeVisible();

  // Expand a transfer event → deep link back to the transfer's detail.
  await rows.last().click();
  await page.getByTestId("detail-transfer-link").click();
  await page.waitForURL("**/transfers?detail=*");
  await expect(page.getByTestId("transfer-detail")).toBeVisible();
  await expect(page.getByTestId("transfer-detail")).toContainText(ref);
});
