import { expect, type Page } from "@playwright/test";
import { randomBytes } from "node:crypto";
import { confirmLinkFor } from "./mailpit";

export const PASSWORD = "correct-horse-battery-1";

/** UNCC moderator from supabase/seed.sql (reserved demo domain; mail only reaches local Mailpit). */
export const SEED_MODERATOR = "cp-demo-moderator@charlotte-demo.example";

/**
 * Seed admin (approves for any university). Used by the events spec so that no two spec
 * files — which Playwright runs in parallel workers — reset the same seed account's
 * password at the same time (P024: that invalidated the other worker's session).
 */
export const SEED_ADMIN = "cp-demo-admin@charlotte-demo.example";

export async function signUp(page: Page, email: string, name = "E2E Tester") {
  await page.goto("/signup");
  await page.getByLabel("Display name").fill(name);
  await page.getByLabel("University email").fill(email);
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: "Create account" }).click();
}

export async function signUpAndConfirm(page: Page, email: string, name = "E2E Tester") {
  await signUp(page, email, name);
  await expect(page).toHaveURL(/\/verify$/);
  await page.goto(await confirmLinkFor(email, /confirm/i));
}

export async function logIn(page: Page, email: string, password = PASSWORD) {
  await page.getByLabel("University email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Log in" }).click();
}

/**
 * Signs in a seed account that has no password (D-030) WITHOUT any secret key:
 * request a reset, open the link from local Mailpit, set a random password that
 * exists only in this test's memory. Ends signed in on "/".
 */
export async function signInSeedAccountViaReset(page: Page, email: string) {
  const requestedAt = new Date(Date.now() - 1000);
  await page.goto("/reset");
  await page.getByLabel("University email").fill(email);
  await page.getByRole("button", { name: "Send reset link" }).click();
  await expect(page.getByRole("main").getByRole("status")).toBeVisible();

  await page.goto(await confirmLinkFor(email, /reset/i, requestedAt));
  await expect(page).toHaveURL("/reset/update");
  const password = `e2e-${randomBytes(12).toString("hex")}`;
  await page.getByLabel("New password", { exact: true }).fill(password);
  await page.getByLabel("Confirm new password").fill(password);
  await page.getByRole("button", { name: "Save new password" }).click();
  await expect(page).toHaveURL("/");
}
