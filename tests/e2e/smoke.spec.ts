import { expect, test } from "@playwright/test";

// Smoke test: the app boots and the proxy runs. Since P019 the home page is
// protected (FR-02), so a signed-out visit lands on /login with the return URL.
// (Changed from "/ renders publicly" with Hari's approval, P019.)
test("signed-out visit to / redirects to the login page", async ({ page }) => {
  const response = await page.goto("/");
  expect(response?.status()).toBe(200);
  await expect(page).toHaveURL("/login?next=%2F");
  await expect(page.getByRole("heading", { level: 1, name: "Log in" })).toBeVisible();
});
