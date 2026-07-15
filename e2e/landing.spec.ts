import { expect, test } from "@playwright/test";

test("landing page tells the whole story on one screen", async ({ page }) => {
  await page.goto("/");

  // The pitch, the demo notice, and both doors: try it or join the waitlist.
  await expect(
    page.getByRole("heading", {
      name: "Your startup's idle cash, at live market rates",
    }),
  ).toBeVisible();
  await expect(page.getByText("Demo — simulated ledger, live market rates")).toBeVisible();
  await expect(page.getByTestId("open-demo")).toBeVisible();
  await expect(page.getByTestId("join-waitlist")).toHaveAttribute("href", "/waitlist");
  await expect(page.getByRole("link", { name: /Read how it's built/ })).toHaveAttribute(
    "href",
    /github\.com/,
  );

  // The yield-lost widget runs the live math right on the landing page.
  await page.getByTestId("your-number-input").fill("2,500,000");
  await expect(page.getByTestId("your-number-result")).toContainText(/\$\d/);

  // The legal line is always in view of a stranger.
  await expect(page.getByTestId("site-footer")).toContainText(
    "nothing here is investment advice",
  );
});

test("Try the live demo lands on the dashboard with the 3-step tour", async ({ page }) => {
  await page.goto("/");
  await page.getByTestId("open-demo").click();
  await page.waitForURL("**/dashboard");

  // The tour lists its three stops.
  const tour = page.getByTestId("demo-tour");
  await expect(tour).toBeVisible();
  await expect(tour).toContainText("See live rates");
  await expect(tour).toContainText("Build a T-bill ladder");
  await expect(tour).toContainText("Approve and settle");

  // Visiting a stop checks it off (the link's strikethrough marks it done).
  await tour.getByTestId("tour-step-rates").click();
  await page.waitForURL("**/treasury");
  await expect(page.getByTestId("tour-step-rates")).toHaveClass(/line-through/);

  // Dismissal is permanent: gone now, still gone after a reload.
  await page.getByTestId("tour-dismiss").click();
  await expect(page.getByTestId("demo-tour")).toHaveCount(0);
  await page.reload();
  await expect(page.getByText("Rate environment")).toBeVisible();
  await expect(page.getByTestId("demo-tour")).toHaveCount(0);
});
