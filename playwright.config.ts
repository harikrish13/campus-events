import { defineConfig, devices } from "@playwright/test";

// Port 3000 on purpose: the local Supabase Site URL / redirect allow-list (and therefore
// the links in confirmation and reset emails) point at http://localhost:3000.
const baseURL = "http://localhost:3000";

export default defineConfig({
  testDir: "tests/e2e",
  // D-062: signs in the seed moderator + admin once; sessions saved under git-ignored tests/e2e/.auth/.
  globalSetup: "./tests/e2e/global-setup.ts",
  forbidOnly: !!process.env.CI,
  retries: 0, // no retries: a flaky test is a finding, not something to hide (P020)
  // P024 (D-058, approved by Hari): 2 workers, not the default 4 (half the cores).
  // With 4, the heavier event flows starved the machine (Next + Docker + Auth + Chromium):
  // T-AUTH-04 took 35 s and hit the 30 s timeout; with 2 it takes 8 s and the whole run is
  // faster (1.6 min vs 2.2 min). Same root-cause approach as D-050: fix the load, not the waits.
  workers: 2,
  reporter: "list",
  use: {
    baseURL,
    trace: "retain-on-failure",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: {
    // E2E runs against a PRODUCTION build (P020, Hari): no on-demand route compilation
    // competing with the browsers and Docker for CPU, and timings match production.
    // Root cause found in P020: under `next dev`, first-hit compilation starved the
    // machine — submits stayed pending > 5 s and one Auth /signup hit its 12 s deadline
    // (504); Auth logs showed no rate limiting (0 × 429).
    command: "npm run build && npm run start",
    url: baseURL,
    // Never reuse whatever is on :3000 (it may be `next dev`): always test the build.
    reuseExistingServer: false,
    timeout: 300_000,
  },
});
