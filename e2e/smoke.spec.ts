import { expect, test } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

test("unauthenticated visitors land on the sign-in screen", async ({ page }) => {
  await page.goto("/");
  await page.waitForURL("**/login");

  await expect(page.getByRole("heading", { name: "Sign in to your desk" })).toBeVisible();
  await expect(page.getByLabel("Email")).toBeVisible();
  await expect(page.getByLabel("Password")).toBeVisible();
  await expect(page.getByRole("button", { name: "Sign in" })).toBeVisible();

  const results = await new AxeBuilder({ page }).analyze();
  expect(
    results.violations.filter((violation) =>
      ["serious", "critical"].includes(violation.impact ?? ""),
    ),
  ).toEqual([]);
});

test("the sign-in screen is usable at a narrow width", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/login");

  await expect(page.getByRole("heading", { name: "Sign in to your desk" })).toBeVisible();

  const bodyWidth = await page.evaluate(() => document.body.scrollWidth);
  expect(bodyWidth).toBeLessThanOrEqual(390);
});

test("an invalid invitation offers a way back to sign in", async ({ page }) => {
  await page.goto(`/accept-invite/${"x".repeat(43)}`);

  await expect(
    page.getByRole("heading", { name: "We could not open this invitation." }),
  ).toBeVisible();
  await expect(page.getByRole("link", { name: "Back to sign in" })).toBeVisible();
});
