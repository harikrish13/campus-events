import { expect, test, type Browser, type Page } from "@playwright/test";
import { signUpAndConfirm } from "./helpers/auth";
import { testEmail } from "./helpers/mailpit";
import { seedPage } from "./helpers/sessions";

// P020 — host application + moderator decision (FR-06/07/08, US-14, US-18; ui-design §3, §4.5, §4.6, §6).
// LOCAL stack only. The seed moderator signs in through the reset flow (Mailpit) with a
// random in-memory password — no secret key, nothing stored.

async function apply(
  page: Page,
  orgName: string,
  proofUrl = "https://clubs.charlotte.edu/org/e2e",
  { navigate = true }: { navigate?: boolean } = {},
) {
  if (navigate) await page.goto("/host/apply"); // not after "Apply again": a reload would discard that state
  await expect(page.getByRole("button", { name: "Submit application" })).toBeVisible();
  await page.getByLabel("Organization name").fill(orgName);
  await page.getByLabel("Your role").fill("President");
  await page.getByLabel("Description").fill("We run monthly talks for students.");
  await page.getByLabel("Proof link").fill(proofUrl);
  await page.getByRole("button", { name: "Submit application" }).click();
}

async function moderatorPage(browser: Browser): Promise<Page> {
  return seedPage(browser, "moderator"); // session saved once by global-setup.ts (D-062)
}

function applicationCard(page: Page, orgName: string) {
  return page.getByRole("article").filter({ has: page.getByRole("heading", { name: orgName }) });
}

test("US-14 + US-18: student applies → moderator approves → student becomes a host", async ({ page, browser }) => {
  const orgName = `E2E Approve Club ${Date.now()}`;
  await signUpAndConfirm(page, testEmail("applicant"), "Applicant One");

  await page.goto("/profile");
  await expect(page.getByRole("link", { name: "Become a host" })).toBeVisible();
  await expect(page.getByRole("main").getByRole("link", { name: "My events" })).toHaveCount(0);

  await apply(page, orgName);
  await expect(page.getByRole("main").getByRole("status")).toContainText("Pending");

  const mod = await moderatorPage(browser);
  await mod.goto("/moderation");
  const card = applicationCard(mod, orgName);
  await expect(card).toContainText("Applicant One");
  await expect(card.getByRole("link", { name: /clubs\.charlotte\.edu/ })).toHaveAttribute("rel", /noopener/);
  await card.getByRole("button", { name: "Approve" }).click();
  await expect(applicationCard(mod, orgName)).toHaveCount(0);

  await page.goto("/profile");
  await expect(page.getByRole("main").getByRole("link", { name: "My events" })).toBeVisible(); // Profile shortcut (the desktop nav has one too, P025)
  await expect(page.getByRole("link", { name: "Become a host" })).toHaveCount(0);
  await page.goto("/host/apply");
  await expect(page.getByRole("main").getByRole("status")).toContainText("Approved");
});

test("US-14 AC4 + US-18: reject needs a reason; the applicant sees it and can apply again", async ({ page, browser }) => {
  const orgName = `E2E Reject Club ${Date.now()}`;
  const reason = "The proof link does not mention your club.";
  await signUpAndConfirm(page, testEmail("rejected"), "Applicant Two");
  await apply(page, orgName);

  const mod = await moderatorPage(browser);
  await mod.goto("/moderation");
  await applicationCard(mod, orgName).getByRole("button", { name: "Reject…" }).click();
  const dialog = mod.getByRole("dialog", { name: "Reject application" });
  await dialog.getByRole("button", { name: "Reject application" }).click();
  await expect(dialog.getByText("Enter a reason.")).toBeVisible(); // required
  await dialog.getByLabel("Reason").fill(reason);
  await dialog.getByRole("button", { name: "Reject application" }).click();
  // The dialog closes only after a successful reject. Check that FIRST: while the modal is
  // open, Radix sets aria-hidden on the page, so a role-based "card is gone" check would
  // pass even if nothing happened (a false pass caught in P020).
  await expect(dialog).toBeHidden();
  await expect(applicationCard(mod, orgName)).toHaveCount(0);

  await page.goto("/host/apply");
  const status = page.getByRole("main").getByRole("status");
  await expect(status).toContainText("Rejected");
  await expect(status).toContainText(reason);
  await page.getByRole("button", { name: "Apply again" }).click();
  await apply(page, `${orgName} (second try)`, undefined, { navigate: false });
  await expect(page.getByRole("main").getByRole("status")).toContainText("Pending");
});

test("a student opening /moderation is redirected home", async ({ page }) => {
  await signUpAndConfirm(page, testEmail("nomod"));
  await page.goto("/moderation");
  await expect(page).toHaveURL("/");
});

test("FR-06 / M1-11: a proof link with userinfo is rejected with a friendly message", async ({ page }) => {
  await signUpAndConfirm(page, testEmail("badproof"));
  await apply(page, `E2E Bad Proof ${Date.now()}`, "https://clubs.charlotte.edu@evil.example/login");
  await expect(page.getByText("Use a full https:// link to a page about your organization.")).toBeVisible();
  await expect(page.getByRole("main").getByRole("status")).toHaveCount(0); // no "Pending" card
});

test("ui-design §6: footer disclaimer on public and signed-in pages", async ({ page }) => {
  const disclaimer = "CampusPulse is a student project and is not affiliated with or endorsed by UNC Charlotte.";
  await page.goto("/login");
  await expect(page.getByRole("contentinfo")).toHaveText(disclaimer);
  await signUpAndConfirm(page, testEmail("footer"));
  await expect(page.getByRole("contentinfo")).toHaveText(disclaimer);
});
