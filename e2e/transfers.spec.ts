import { expect, test } from "@playwright/test";

/**
 * The money-movement story, end to end: build a ladder as the Controller,
 * hit the dual-approval wall, switch personas, approve, advance the demo
 * clock, and watch settlement post for real. Every assertion reads state the
 * ledger machine produced — the UI has nowhere to lie from.
 */
test("ladder → dual approval → time advance → settled", async ({ page }) => {
  test.slow();
  await page.goto("/treasury");

  // Build a ladder big enough that every rung crosses the $100k threshold.
  await page.getByTestId("ladder-amount").fill("1,200,000");
  await page.getByTestId("preset-balanced").click();
  await expect(page.getByTestId("build-ladder")).toBeEnabled();
  await page.getByTestId("build-ladder").click();
  await page.waitForURL("**/transfers");

  // The batch sits in Needs approval, submitted by the default persona (Maya).
  const needsApproval = page.getByTestId("group-needs_approval");
  const rungs = needsApproval
    .getByTestId("transfer-row")
    .filter({ hasText: "T-bill ladder" });
  await expect(rungs).toHaveCount(6);

  // Self-approval is disabled with an explanation — not hidden.
  const firstRung = rungs.first();
  await expect(firstRung.getByTestId("approve-transfer")).toBeDisabled();
  await expect(firstRung.getByTestId("self-approval-explanation")).toContainText(
    "second approver",
  );

  // Switch personas: Priya (CFO) can approve what Maya submitted.
  await page.getByTestId("persona-switcher").click();
  await page.getByTestId("persona-cfo").click();
  await expect(firstRung.getByTestId("approve-transfer")).toBeEnabled();

  // Approve every rung; each moves to Processing with a settlement date.
  for (let i = 0; i < 6; i++) {
    await needsApproval
      .getByTestId("transfer-row")
      .filter({ hasText: "T-bill ladder" })
      .first()
      .getByTestId("approve-transfer")
      .click();
    // Wait for the simulated network round-trip to commit.
    await expect(
      page
        .getByTestId("group-processing")
        .getByTestId("transfer-row")
        .filter({ hasText: "T-bill ladder" }),
    ).toHaveCount(i + 1, { timeout: 5_000 });
  }

  const processing = page
    .getByTestId("group-processing")
    .getByTestId("transfer-row")
    .filter({ hasText: "T-bill ladder" });
  await expect(processing.first()).toContainText(/settles/);

  // The detail timeline: completed steps timestamped, future steps pending.
  await processing.first().getByTestId("transfer-open-detail").click();
  const detail = page.getByTestId("transfer-detail");
  await expect(detail.getByTestId("step-initiated")).toContainText("ET");
  await expect(detail.getByTestId("step-approved")).toContainText("Priya");
  await expect(detail.getByTestId("step-settled")).toContainText("pending");
  await page.keyboard.press("Escape");

  // Advance the demo clock to the settlement date: transfers settle, journal
  // entries post, T-bill positions open.
  await page.getByTestId("demo-badge").click();
  await page.getByTestId("time-advance-next").click();
  await expect(page.getByTestId("time-report")).toContainText(/[Ss]ettled 6 transfers/);
  await page.keyboard.press("Escape");

  const settled = page
    .getByTestId("group-settled")
    .getByTestId("transfer-row")
    .filter({ hasText: "T-bill ladder" });
  await expect(settled).toHaveCount(6);

  // The settled detail shows the opened position on its timeline.
  await settled.first().getByTestId("transfer-open-detail").click();
  await expect(page.getByTestId("transfer-detail")).toContainText("Opened");
  await expect(
    page.getByTestId("transfer-detail").getByTestId("step-settled"),
  ).not.toContainText("pending");

  // Follow the cross-link into the audit trail: the transfer's whole
  // lifecycle is there, ending in the settlement's journal entry.
  await page.getByTestId("view-audit-trail").click();
  await page.waitForURL("**/activity?ref=*");
  await expect(page.getByTestId("activity-count")).toHaveText(/^[1-9]\d* of \d+ events$/);
  const trail = page.getByTestId("activity-row");
  await expect(trail.filter({ hasText: "submitted for approval" })).toHaveCount(1);
  await expect(trail.filter({ hasText: /approved by/ })).toHaveCount(1);
  await expect(trail.filter({ hasText: /Transfer settled/ })).toHaveCount(1);

  // The settlement entry expands to balanced journal lines: Treasury
  // debited, Operating credited, same amount.
  const entryRow = trail.filter({ hasText: "Transfer settled" }).first();
  await entryRow.click();
  const entryDetail = page.getByTestId("activity-detail");
  await expect(entryDetail).toContainText(/je:tr:\d+:settle/);
  await expect(entryDetail).toContainText("Treasury (T-bills)");
  await expect(entryDetail).toContainText("Operating Checking");

  // The settled money is real on the dashboard: open T-bill positions grew.
  await page.goto("/dashboard");
  await expect(page.getByTestId("card-treasury")).toHaveText(
    /^\$[1-9]\d{0,2}(,\d{3})*\.\d{2}$/,
  );
  await expect(page.getByText(/\d+ open ·/)).toBeVisible();
});

test("the transfer sheet shows cutoff awareness and a live settlement date", async ({
  page,
}) => {
  await page.goto("/transfers");
  await page.getByTestId("new-transfer").click();

  // Whichever side of 2:00 PM ET the test runs on, the sheet must say which
  // and show the settlement date the machine would stamp.
  const banner = page.getByTestId("cutoff-banner");
  await expect(banner).toContainText(/2:00 PM ET/);
  await expect(page.getByTestId("expected-settlement")).toContainText(/\w{3}, \w{3} \d/);

  // Above $100k the sheet warns about dual approval before submitting.
  await page.getByTestId("sheet-amount").fill("250,000");
  await page.getByTestId("sheet-memo").fill("Quarterly sweep to money market");
  await expect(page.getByTestId("sheet-dual-approval-note")).toBeVisible();

  await page.getByTestId("sheet-submit").click();
  const row = page
    .getByTestId("group-needs_approval")
    .getByTestId("transfer-row")
    .filter({ hasText: "Quarterly sweep" });
  await expect(row).toHaveCount(1, { timeout: 5_000 });
  await expect(row).toContainText("Pending approval");
  // Submitted by the active persona, who therefore can't approve it.
  await expect(row.getByTestId("approve-transfer")).toBeDisabled();
});

test("rejection records a reason and lands in the terminal group", async ({ page }) => {
  await page.goto("/transfers");
  // The seeded history leaves one sweep pending approval.
  const pending = page
    .getByTestId("group-needs_approval")
    .getByTestId("transfer-row")
    .first();
  await pending.getByTestId("reject-transfer").click();
  await pending.getByTestId("reject-reason").fill("Not this quarter");
  await pending.getByTestId("reject-confirm").click();

  const closed = page.getByTestId("group-closed").getByTestId("transfer-row");
  await expect(closed.filter({ hasText: "Rejected" }).first()).toBeVisible({
    timeout: 5_000,
  });
});
