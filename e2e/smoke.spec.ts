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
});
