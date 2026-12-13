import { expect, test } from "@playwright/test";

test("unauthenticated visitors land on the sign-in screen", async ({ page }) => {
  await page.goto("/");
  await page.waitForURL("**/login");

  await expect(page.getByRole("heading", { name: "Sign in to your desk" })).toBeVisible();
  await expect(page.getByLabel("Email")).toBeVisible();
  await expect(page.getByLabel("Password")).toBeVisible();
  await expect(page.getByRole("button", { name: "Sign in" })).toBeVisible();
});

test("the sign-in screen is usable at a narrow width", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/login");

  await expect(page.getByRole("heading", { name: "Sign in to your desk" })).toBeVisible();

  const bodyWidth = await page.evaluate(() => document.body.scrollWidth);
  expect(bodyWidth).toBeLessThanOrEqual(390);
});
