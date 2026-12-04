import { expect, test } from "@playwright/test";
import { logIn, signUpAndConfirm } from "./helpers/auth";
import { testEmail } from "./helpers/mailpit";

// T-UI-03 (D-063): a form submitted after the session is gone sends the user to
// /login?next=<that page> (not Next.js's "This page couldn't load"), and after logging in
// they are back on the form. Found in P024 (iteration log).

test("T-UI-03: submitting a form after the session expired redirects to login and back", async ({ page, context }) => {
  const email = testEmail("expired");
  await signUpAndConfirm(page, email, "Expired Session");
  await page.goto("/host/apply");
  await page.getByLabel("Organization name").fill("Expired Club");
  await page.getByLabel("Your role").fill("Lead");
  await page.getByLabel("Description").fill("Session expires before submit.");
  await page.getByLabel("Proof link").fill("https://clubs.charlotte.edu/org/expired");

  await context.clearCookies(); // the session is gone while the form is open
  await page.getByRole("button", { name: "Submit application" }).click();

  await expect(page).toHaveURL("/login?next=%2Fhost%2Fapply");
  await expect(page.getByRole("heading", { name: "This page couldn’t load" })).toHaveCount(0);
  await logIn(page, email);
  await expect(page).toHaveURL("/host/apply");
});
