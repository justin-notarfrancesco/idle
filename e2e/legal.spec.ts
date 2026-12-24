import { expect, test } from "@playwright/test";

/**
 * The legal surface (Prompt 7): three public pages that must stay reachable
 * from the footer and must keep saying the things docs/compliance.md
 * requires — the fictional-company notice, the not-a-bank boundary, and the
 * FDIC disclosure. If a redesign drops one of these sentences, that is a
 * compliance regression, not a copy tweak.
 */

test("every legal page says Idle is fictional and unreviewed by a lawyer", async ({
  page,
}) => {
  for (const path of ["/legal/terms", "/legal/privacy", "/disclosures"]) {
    await page.goto(path);
    await expect(page.getByTestId("fiction-notice")).toContainText(
      "Idle is a made-up company.",
    );
    await expect(page.getByTestId("fiction-notice")).toContainText(
      "No lawyer has reviewed this page",
    );
    await expect(page.getByTestId("site-footer")).toBeVisible();
  }
});

test("the disclosures page states the regulatory boundaries", async ({
  page,
}) => {
  await page.goto("/disclosures");
  await expect(
    page.getByText("not a bank, not a broker-dealer", { exact: false }).first(),
  ).toBeVisible();
  await expect(
    page.getByText("Not FDIC insured", { exact: false }).first(),
  ).toBeVisible();
  await expect(
    page.getByText("does not pay, offer, or guarantee any return", {
      exact: false,
    }),
  ).toBeVisible();
});

test("the footer reaches the legal surface from the landing page", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByTestId("footer-disclosures").click();
  await page.waitForURL("**/disclosures");
  await expect(page.getByText("No lawyer has reviewed this page")).toBeVisible();
});
