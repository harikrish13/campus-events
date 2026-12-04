import { expect, type Browser, type Page } from "@playwright/test";
import { signUpAndConfirm } from "./auth";
import { testEmail } from "./mailpit";
import { seedPage } from "./sessions";

/**
 * A fresh host for this test: sign up → apply → the seed admin approves (all through the
 * UI, LOCAL stack + Mailpit only). A new account per run keeps the 5-events-per-day quota
 * (FR-25) from carrying over between runs. The admin's session comes from global-setup.ts
 * (D-062), so parallel workers never reset a seed account's password.
 */
export async function becomeHost(page: Page, browser: Browser, name = "E2E Host"): Promise<void> {
  await signUpAndConfirm(page, testEmail("host"), name);
  const orgName = `E2E Host Club ${Date.now()}`;
  await page.goto("/host/apply");
  await page.getByLabel("Organization name").fill(orgName);
  await page.getByLabel("Your role").fill("President");
  await page.getByLabel("Description").fill("We host events for E2E tests.");
  await page.getByLabel("Proof link").fill("https://clubs.charlotte.edu/org/e2e-host");
  await page.getByRole("button", { name: "Submit application" }).click();
  await expect(page.getByRole("main").getByRole("status")).toContainText("Pending");

  const mod = await seedPage(browser, "admin");
  await mod.goto("/moderation");
  const card = mod.getByRole("article").filter({ has: mod.getByRole("heading", { name: orgName }) });
  await card.getByRole("button", { name: "Approve" }).click();
  await expect(card).toHaveCount(0);
  await mod.context().close();
}

/** A valid 1×1 PNG (real image bytes, so the signed URL renders). */
export const TINY_PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
  "base64",
);
