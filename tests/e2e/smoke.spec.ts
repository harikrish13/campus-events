import { expect, test } from "@playwright/test";

// P012 smoke test: the app boots, the proxy (Supabase session refresh) runs
// without crashing, and the placeholder page renders.
test("home page loads", async ({ page }) => {
  const response = await page.goto("/");
  expect(response?.status()).toBe(200);
  await expect(page.getByRole("heading", { level: 1, name: "CampusPulse" })).toBeVisible();
});
