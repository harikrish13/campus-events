import { expect, test, type Page } from "@playwright/test";
import { signUpAndConfirm } from "./helpers/auth";
import { cancelEventViaUi, card, createEventViaUi, findInFeed, search } from "./helpers/events";
import { becomeHost } from "./helpers/host";
import { testEmail } from "./helpers/mailpit";
import { seedPage } from "./helpers/sessions";

// P025 — feed, explore, event detail, likes/saves, moderator hide (FR-11/12/14/15/17/20/36/37;
// US-02/03/04/09/10/24; ui-design §4.2, §4.3, §5). LOCAL stack only. A fresh host creates the
// events, so the test doesn't depend on seed events or on earlier runs.

test.describe.configure({ mode: "serial" });

const run = `${Date.now()}`;
const OPEN = `E2E Feed Open ${run}`;
const CAMPUS = `E2E Feed Campus ${run}`;
const CANCELLED = `E2E Feed Cancelled ${run}`;
const ids: Record<"open" | "campus" | "cancelled", string> = { open: "", campus: "", cancelled: "" };

test.beforeAll(async ({ browser }) => {
  test.setTimeout(120_000);
  const host = await (await browser.newContext()).newPage();
  await becomeHost(host, browser, "Feed Host");
  ids.open = await createEventViaUi(host, { title: OPEN, type: "In person", visibility: "Open to all" });
  ids.campus = await createEventViaUi(host, { title: CAMPUS, type: "Online", visibility: "Campus only" });
  ids.cancelled = await createEventViaUi(host, { title: CANCELLED, type: "Online", visibility: "Open to all" });
  await cancelEventViaUi(host, ids.cancelled);
  await host.context().close();
});

async function student(page: Page, domain: "charlotte.edu" | "riverside-state.example" = "charlotte.edu") {
  await signUpAndConfirm(page, testEmail("feed-student", domain), domain === "charlotte.edu" ? "UNCC Student" : "Riverside Student");
}

test("US-02 / US-24: a UNCC student's feed has the open and campus-only events, not the cancelled one", async ({ page }) => {
  test.setTimeout(90_000);
  await student(page);
  expect(await findInFeed(page, OPEN)).toBe(true);
  expect(await findInFeed(page, CAMPUS)).toBe(true);
  expect(await findInFeed(page, CANCELLED)).toBe(false);
  // ui-design §10: no like counts on cards
  await findInFeed(page, OPEN);
  await expect(card(page, OPEN)).not.toContainText(/\d+\s+likes?/);
});

test("US-24 / US-09: a Riverside student sees only the open event; the campus-only link says Event not available", async ({ page }) => {
  await student(page, "riverside-state.example");
  await search(page, OPEN);
  await expect(card(page, OPEN)).toBeVisible();
  await search(page, CAMPUS);
  await expect(page.getByText("No events match.")).toBeVisible();
  await expect(page.getByRole("link", { name: "Clear filters" })).toBeVisible();

  for (const path of [`/events/${ids.campus}`, "/events/00000000-0000-4000-8000-0000000000ff", "/events/not-a-uuid"]) {
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Event not available");
  }
});

test("US-10 / US-04: like and save from a card; count only on the detail page; directions; Saved list; cancelled banner", async ({ page }) => {
  await student(page);
  await search(page, OPEN);
  const c = card(page, OPEN);
  await c.getByRole("button", { name: "Like" }).click();
  await expect(c.getByRole("button", { name: "Like" })).toHaveAttribute("aria-pressed", "true");
  await c.getByRole("button", { name: "Save" }).click();
  await expect(c.getByRole("button", { name: "Save" })).toHaveAttribute("aria-pressed", "true");

  await c.getByRole("link", { name: OPEN }).click();
  await expect(page).toHaveURL(`/events/${ids.open}`);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(OPEN);
  await expect(page.getByText("1 like", { exact: true })).toBeVisible();
  await expect(page.getByText("Verified host")).toBeVisible();
  await expect(page.getByText("Open to all")).toBeVisible();
  await expect(page.getByText("Student Union, Room 340")).toBeVisible();
  const google = page.getByRole("link", { name: "Google Maps" });
  await expect(google).toHaveAttribute("href", /^https:\/\/www\.google\.com\/maps\/dir\/\?api=1&destination=-?\d/);
  await expect(page.getByRole("link", { name: "Apple Maps" })).toHaveAttribute("href", /^https:\/\/maps\.apple\.com\/\?daddr=/);

  await page.goto("/saved");
  await expect(card(page, OPEN)).toBeVisible();

  await page.goto(`/events/${ids.cancelled}`);
  await expect(page.getByText("This event was cancelled.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Like" })).toBeDisabled();
});

test("FR-27 (kept part, D-041/D-044): a moderator hides an event — it leaves the feed and its link says Event not available", async ({ page, browser }) => {
  test.setTimeout(90_000);
  const mod = await seedPage(browser, "moderator");
  await mod.goto(`/events/${ids.campus}`);
  await mod.getByRole("button", { name: "Hide…" }).click();
  const dialog = mod.getByRole("dialog");
  await dialog.getByLabel("Reason").fill("E2E: hidden for review");
  await dialog.getByRole("button", { name: "Hide event" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(mod.getByText("Hidden by a moderator")).toBeVisible();
  await expect(mod.getByRole("button", { name: "Restore…" })).toBeVisible();
  await mod.context().close();

  await student(page);
  expect(await findInFeed(page, CAMPUS)).toBe(false);
  await page.goto(`/events/${ids.campus}`);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Event not available");
});

test("T-UI-01: at 360 px a signed-in student opens an event from the feed in one tap, with no sideways scrolling", async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 360, height: 740 } });
  const page = await context.newPage();
  await student(page);
  await page.goto("/");
  const firstTitle = page.getByRole("article").first().getByRole("heading").getByRole("link");
  const title = (await firstTitle.textContent())?.trim() ?? "";
  await firstTitle.click(); // tap 1
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(title);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
  await context.close();
});
