import { chromium, type FullConfig } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { SEED_ADMIN, SEED_MODERATOR, signInSeedAccountViaReset } from "./helpers/auth";
import { AUTH_DIR, SEED_SESSION_FILES } from "./helpers/sessions";

/**
 * D-062: sign in the seed moderator and admin ONCE per run (password reset via local
 * Mailpit, random in-memory password) and save their sessions, so parallel workers never
 * reset the same seed account at the same time (the P024 root cause).
 *
 * The files hold real (local) session tokens: they go to tests/e2e/.auth/, which is
 * git-ignored, and tests/unit/repo-hygiene.test.ts fails if any .auth file is tracked.
 */
export default async function globalSetup(config: FullConfig) {
  const baseURL = config.projects[0]?.use.baseURL ?? "http://localhost:3000";
  mkdirSync(AUTH_DIR, { recursive: true });
  const browser = await chromium.launch();
  try {
    for (const [email, file] of [
      [SEED_MODERATOR, SEED_SESSION_FILES.moderator],
      [SEED_ADMIN, SEED_SESSION_FILES.admin],
    ] as const) {
      const context = await browser.newContext({ baseURL });
      const page = await context.newPage();
      await signInSeedAccountViaReset(page, email);
      await context.storageState({ path: file });
      await context.close();
    }
  } finally {
    await browser.close();
  }
}
