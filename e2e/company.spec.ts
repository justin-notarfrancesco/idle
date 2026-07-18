import { expect, test } from "@playwright/test";

/**
 * The investor-facing surface: /about (thesis + team) and /docs (the public
 * "how it's built" reference that replaced the GitHub README when the repo
 * went private). Both are public routes; both must keep the honest split
 * between live and roadmap in view.
 */

test("/about tells the thesis and names the team", async ({ page }) => {
  await page.goto("/about");

  await expect(
    page.getByRole("heading", { name: "Idle cash is a silent expense" }),
  ).toBeVisible();
  // The thesis, verbatim in structure: quantify now, automate later.
  await expect(page.getByText("Idle quantifies it — and will automate it.")).toBeVisible();
  // The honest split is one click away, and the team is real.
  await expect(page.getByRole("heading", { name: "Team" })).toBeVisible();
  await expect(page.getByText("Justin Notarfrancesco")).toBeVisible();
  await expect(
    page
      .locator("main")
      .getByRole("link", { name: "product status & disclosures" }),
  ).toHaveAttribute("href", "/disclosures");
});

test("/docs covers status, the demo split, and source access", async ({ page }) => {
  await page.goto("/docs");

  await expect(page.getByRole("heading", { name: "Documentation" })).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Product status" }),
  ).toBeVisible();
  // The real-vs-simulated table survived the move from the README.
  await expect(
    page.getByRole("heading", { name: "The demo: real vs. simulated" }),
  ).toBeVisible();
  await expect(page.getByText("Meridian Robotics, the sample company")).toBeVisible();
  // The repo is private; the docs say so instead of linking a dead README.
  await expect(page.getByText("The Idle codebase is private.")).toBeVisible();
});

test("the footer routes to about and docs from any public page", async ({ page }) => {
  await page.goto("/");
  const footer = page.getByTestId("site-footer");
  await expect(footer.getByRole("link", { name: "About" })).toHaveAttribute(
    "href",
    "/about",
  );
  await expect(footer.getByRole("link", { name: "Docs" })).toHaveAttribute(
    "href",
    "/docs",
  );
});
