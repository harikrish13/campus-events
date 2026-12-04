import { defineConfig, devices } from "@playwright/test";

// Port 3000 on purpose: the local Supabase Site URL / redirect allow-list (and therefore
// the links in confirmation and reset emails) point at http://localhost:3000.
const baseURL = "http://localhost:3000";

export default defineConfig({
  testDir: "tests/e2e",
  forbidOnly: !!process.env.CI,
  retries: 0, // no retries: a flaky test is a finding, not something to hide (P020)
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
