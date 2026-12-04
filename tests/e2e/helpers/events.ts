import { expect, type Page } from "@playwright/test";

/** Tomorrow's date (YYYY-MM-DD) in the university's time zone — always upcoming. */
export function tomorrowEastern(): string {
  const d = new Date(Date.now() + 24 * 3600 * 1000);
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York" }).format(d);
}

export type NewEvent = {
  title: string;
  type: "In person" | "Online";
  visibility: "Campus only" | "Open to all";
};

/** Creates an event through the form as the signed-in host and returns its id (from My events). */
export async function createEventViaUi(page: Page, e: NewEvent): Promise<string> {
  await page.goto("/events/new");
  await page.getByLabel("Title").fill(e.title);
  await page.getByLabel("Category").selectOption({ label: "Tech" });
  await page.getByLabel("Date").fill(tomorrowEastern());
  await page.getByLabel("Start time").fill("10:00");
  await page.getByLabel("End time").fill("11:00");
  await page.getByLabel("Description").fill("Created by an E2E test.");
  await page.getByRole("radio", { name: e.type }).check();
  if (e.type === "In person") {
    await page.getByRole("button", { name: "Place pin at map centre" }).click();
    await page.getByLabel("Room note").fill("Student Union, Room 340");
  } else {
    await page.getByLabel("Meeting link").fill("https://meet.example/e2e");
  }
  await page.getByRole("radio", { name: e.visibility }).check();
  await page.getByRole("button", { name: "Publish" }).click();
  await expect(page).toHaveURL("/host/events");
  const card = page.getByRole("article").filter({ has: page.getByRole("heading", { name: e.title }) });
  const href = await card.getByRole("link", { name: "Edit" }).getAttribute("href");
  const id = href?.match(/^\/events\/([0-9a-f-]{36})\/edit$/)?.[1];
  expect(id, `event id for ${e.title}`).toBeTruthy();
  return id!;
}

/** Cancels one of the signed-in host's events through the edit page. */
export async function cancelEventViaUi(page: Page, id: string): Promise<void> {
  await page.goto(`/events/${id}/edit`);
  await page.getByRole("button", { name: "Cancel event" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Yes, cancel event" }).click();
  await expect(page).toHaveURL("/host/events");
}

/** A feed/search card by its event title. */
export function card(page: Page, title: string) {
  return page.getByRole("article").filter({ has: page.getByRole("heading", { name: title }) });
}

/**
 * Looks for an event card on the Home feed, clicking "Load more" until it appears or the
 * feed ends (exercises keyset paging, FR-14).
 */
export async function findInFeed(page: Page, title: string): Promise<boolean> {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  for (let i = 0; i < 30; i++) {
    if ((await card(page, title).count()) > 0) return true;
    const more = page.getByRole("button", { name: "Load more" });
    if ((await more.count()) === 0) return false;
    const before = await page.getByRole("article").count();
    await more.click();
    await expect.poll(() => page.getByRole("article").count()).toBeGreaterThan(before);
  }
  return false;
}

/** Searches /explore by keyword. */
export async function search(page: Page, q: string): Promise<void> {
  await page.goto(`/explore?q=${encodeURIComponent(q)}`);
  await expect(page.getByRole("heading", { level: 1, name: "Explore" })).toBeVisible();
}
