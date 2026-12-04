import type { Browser, Page } from "@playwright/test";
import { join } from "node:path";

/** Git-ignored (D-062): saved sessions hold real local session tokens. */
export const AUTH_DIR = join(process.cwd(), "tests", "e2e", ".auth");

export const SEED_SESSION_FILES = {
  moderator: join(AUTH_DIR, "moderator.json"),
  admin: join(AUTH_DIR, "admin.json"),
} as const;

/** A page signed in as a seed account, from the session saved by global-setup.ts. */
export async function seedPage(browser: Browser, who: keyof typeof SEED_SESSION_FILES): Promise<Page> {
  const context = await browser.newContext({ storageState: SEED_SESSION_FILES[who] });
  return context.newPage();
}
