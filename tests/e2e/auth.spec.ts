import { expect, test, type Page } from "@playwright/test";
import { confirmLinkFor, messagesFor, testEmail } from "./helpers/mailpit";

// P019 — Auth UI (FR-01–FR-04, NFR-16, US-01). Runs against the LOCAL stack only:
// `npx supabase start` + Mailpit; accounts are throwaway and cleared by `db reset`.
// Test IDs: T-AUTH-04 (signup → email → verify → home), T-AUTH-07 (logout, reset),
// T-AUTH-08 (message part: identical messages for known/unknown accounts).

const PASSWORD = "correct-horse-battery-1";

// Messages are looked up inside <main>: Next.js adds its own role="alert" route announcer
// (and a dev-only role="status" indicator) outside the page content.

// Exact user-facing texts (src/features/auth/messages.ts). Asserting the exact text
// is what proves "same message whether or not the account exists".
const DOMAIN_MSG = "Use your university email (for UNC Charlotte: @charlotte.edu or @uncc.edu).";
const BAD_LOGIN_MSG = "Email or password is incorrect.";
const EMAIL_SENT_MSG = "If an account exists for that email, we've sent you a link.";
const UNCONFIRMED_MSG = "Please verify your email first. We can send you a new link.";

async function signUp(page: Page, email: string, name = "E2E Tester") {
  await page.goto("/signup");
  await page.getByLabel("Display name").fill(name);
  await page.getByLabel("University email").fill(email);
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: "Create account" }).click();
}

async function signUpAndConfirm(page: Page, email: string, name = "E2E Tester") {
  await signUp(page, email, name);
  await expect(page).toHaveURL(/\/verify$/);
  await page.goto(await confirmLinkFor(email, /confirm/i));
}

async function logIn(page: Page, email: string, password = PASSWORD) {
  await page.getByLabel("University email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Log in" }).click();
}

test("T-AUTH-04: signup → confirmation email → verify → signed-in home", async ({ page }) => {
  const email = testEmail("signup");
  await signUp(page, email, "Priya E2E");

  await expect(page).toHaveURL(/\/verify$/);
  await expect(page.getByRole("heading", { name: "Check your email" })).toBeVisible();
  expect(page.url()).not.toContain(encodeURIComponent(email)); // the address is never put in the URL

  await page.goto(await confirmLinkFor(email, /confirm/i));
  await expect(page).toHaveURL("/");
  // P025: the home placeholder ("Welcome, <name>") became the feed. Same strength: signed in
  // on the feed, and the session belongs to this new user at UNC Charlotte.
  await expect(page.getByRole("heading", { level: 1, name: "Upcoming events" })).toBeVisible();
  await expect(page.getByRole("main").getByText("UNC Charlotte")).toBeVisible(); // footer also names UNCC (P020)
  await page.goto("/profile");
  await expect(page.getByRole("main").getByText("Priya E2E")).toBeVisible();
  await expect(page.getByRole("main").getByText(email)).toBeVisible();
});

test("T-AUTH-01 (UI): gmail.com gets the friendly message while typing and on submit; no email sent", async ({ page }) => {
  const email = `e2e-gmail-${Date.now()}@gmail.com`;
  await page.goto("/signup");
  await page.getByLabel("Display name").fill("Not A Student");
  await page.getByLabel("University email").fill(email);
  await expect(page.getByText(DOMAIN_MSG)).toBeVisible(); // live hint from is_allowed_domain

  // Submit anyway: the database trigger rejects it and the same friendly text is shown.
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page).toHaveURL(/\/signup$/);
  await expect(page.getByRole("main").getByRole("alert")).toHaveText(DOMAIN_MSG);
  // Never a raw error. (On submit the friendly text comes from the server-side
  // is_allowed_domain pre-check; the trigger itself is proven by SQL test T-AUTH-01.)
  await expect(page.getByText(/23514|approved university domain|AuthRetryable|Database error/)).toHaveCount(0);
  expect(await messagesFor(email)).toHaveLength(0);
});

test("T-AUTH-01 (UI): an approved domain shows no domain warning while typing", async ({ page }) => {
  await page.goto("/signup");
  await page.getByLabel("University email").fill("someone@uncc.edu");
  await page.waitForTimeout(800); // longer than the debounce
  await expect(page.getByText(DOMAIN_MSG)).toHaveCount(0);
});

test("T-AUTH-08: wrong password and unknown account show the identical message", async ({ page }) => {
  const email = testEmail("badlogin");
  await signUpAndConfirm(page, email);
  await page.context().clearCookies();

  await page.goto("/login");
  await logIn(page, email, "wrong-password-123");
  await expect(page.getByRole("main").getByRole("alert")).toHaveText(BAD_LOGIN_MSG);

  await page.goto("/login");
  await logIn(page, testEmail("nobody"), "wrong-password-123");
  await expect(page.getByRole("main").getByRole("alert")).toHaveText(BAD_LOGIN_MSG);
});

test("unconfirmed account: wrong password → generic message; correct password → verify prompt", async ({ page }) => {
  // Proves Supabase checks the password BEFORE reporting "email not confirmed",
  // so the verify prompt reveals nothing to someone without the password (Hari's condition).
  const email = testEmail("unconfirmed");
  await signUp(page, email);
  await expect(page).toHaveURL(/\/verify$/);

  await page.goto("/login");
  await logIn(page, email, "wrong-password-123");
  await expect(page.getByRole("main").getByRole("alert")).toHaveText(BAD_LOGIN_MSG);

  await page.goto("/login");
  await logIn(page, email);
  await expect(page.getByRole("main").getByRole("alert")).toHaveText(UNCONFIRMED_MSG);
});

test("FR-02: signed-out visit to a protected page → /login with return URL → back after login", async ({ page }) => {
  const email = testEmail("returnurl");
  await signUpAndConfirm(page, email);
  await page.context().clearCookies();

  await page.goto("/profile");
  await expect(page).toHaveURL("/login?next=%2Fprofile");
  await logIn(page, email);
  await expect(page).toHaveURL("/profile");
  await expect(page.getByRole("heading", { name: "Profile" })).toBeVisible();
});

test("FR-02: a hostile return URL is ignored after login", async ({ page }) => {
  const email = testEmail("openredirect");
  await signUpAndConfirm(page, email);
  await page.context().clearCookies();

  await page.goto("/login?next=" + encodeURIComponent("//evil.example/phish"));
  await logIn(page, email);
  await expect(page).toHaveURL("/");
});

test("T-AUTH-07: logout from /profile ends the session", async ({ page }) => {
  const email = testEmail("logout");
  await signUpAndConfirm(page, email);

  await page.goto("/profile");
  await page.getByRole("button", { name: "Log out" }).click();
  await expect(page).toHaveURL("/login");
  await page.goto("/");
  await expect(page).toHaveURL("/login?next=%2F");
});

test("T-AUTH-07 / T-AUTH-08: password reset — same message for unknown email; real reset works", async ({ page }) => {
  const email = testEmail("reset");
  await signUpAndConfirm(page, email);
  await page.context().clearCookies();

  await page.goto("/reset");
  await page.getByLabel("University email").fill(testEmail("nobody"));
  await page.getByRole("button", { name: "Send reset link" }).click();
  await expect(page.getByRole("main").getByRole("status")).toHaveText(EMAIL_SENT_MSG);

  await page.goto("/reset");
  await page.getByLabel("University email").fill(email);
  await page.getByRole("button", { name: "Send reset link" }).click();
  await expect(page.getByRole("main").getByRole("status")).toHaveText(EMAIL_SENT_MSG);

  await page.goto(await confirmLinkFor(email, /reset/i));
  await expect(page).toHaveURL("/reset/update");
  await page.getByLabel("New password", { exact: true }).fill("brand-new-pass-42");
  await page.getByLabel("Confirm new password").fill("brand-new-pass-42");
  await page.getByRole("button", { name: "Save new password" }).click();
  await expect(page).toHaveURL("/");

  await page.context().clearCookies();
  await page.goto("/login");
  await logIn(page, email, "brand-new-pass-42");
  await expect(page).toHaveURL("/");
});

test("NFR-07: auth form inputs are labelled and touch targets are at least 44 px", async ({ page }) => {
  await page.goto("/signup");
  for (const label of ["Display name", "University email", "Password"]) {
    const box = await page.getByLabel(label).boundingBox();
    expect(box?.height, label).toBeGreaterThanOrEqual(44);
  }
  const button = await page.getByRole("button", { name: "Create account" }).boundingBox();
  expect(button?.height).toBeGreaterThanOrEqual(44);
});
