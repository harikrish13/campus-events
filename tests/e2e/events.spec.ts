import { expect, test, type Page } from "@playwright/test";
import { signUpAndConfirm } from "./helpers/auth";
import { becomeHost, TINY_PNG } from "./helpers/host";
import { testEmail } from "./helpers/mailpit";

// P024 — events (FR-09/10/11/13, US-06, US-07, ui-design §3, §4.4). LOCAL stack only.

function inTenDays(): string {
  const d = new Date(Date.now() + 10 * 24 * 3600 * 1000);
  return d.toISOString().slice(0, 10);
}

async function fillBasics(page: Page, title: string) {
  await page.getByLabel("Title").fill(title);
  await page.getByLabel("Category").selectOption({ label: "Tech" });
  await page.getByLabel("Date").fill(inTenDays());
  await page.getByLabel("Start time").fill("14:00");
  await page.getByLabel("End time").fill("16:00");
  await page.getByLabel("Description").fill("Talks and demos for E2E.");
}

function myEvent(page: Page, title: string) {
  return page.getByRole("article").filter({ has: page.getByRole("heading", { name: title }) });
}

test("US-06: a host creates an in-person event with a flyer and an online event; both appear in My events", async ({ page, browser }) => {
  test.setTimeout(90_000);
  await becomeHost(page, browser);

  // In person, campus only, with a pin placed by keyboard-accessible button and a flyer
  const inPerson = `E2E In-person ${Date.now()}`;
  await page.goto("/events/new");
  await fillBasics(page, inPerson);
  await page.getByRole("radio", { name: "In person" }).check();
  await page.getByRole("button", { name: "Place pin at map centre" }).click();
  await expect(page.getByRole("main").getByText(/Pin placed/)).toBeVisible();
  await page.getByLabel("Room note").fill("Student Union, Room 340");
  await page.getByRole("radio", { name: "Campus only" }).check();
  await page.getByLabel("Flyer image").setInputFiles({ name: "flyer.png", mimeType: "image/png", buffer: TINY_PNG });
  await page.getByRole("button", { name: "Publish" }).click();

  await expect(page).toHaveURL("/host/events");
  const card = myEvent(page, inPerson);
  await expect(card).toContainText("In person");
  await expect(card).toContainText("Campus only");
  // The flyer is served through a short-lived signed URL and actually renders.
  const img = card.getByRole("img", { name: `${inPerson} flyer` });
  await expect(img).toHaveAttribute("src", /token=/);
  await expect.poll(() => img.evaluate((el: HTMLImageElement) => el.complete && el.naturalWidth)).toBeGreaterThan(0);

  // Online, open to all
  const online = `E2E Online ${Date.now()}`;
  await page.goto("/events/new");
  await fillBasics(page, online);
  await page.getByRole("radio", { name: "Online" }).check();
  await expect(page.getByRole("button", { name: "Place pin at map centre" })).toHaveCount(0);
  await page.getByLabel("Meeting link").fill("https://meet.example/e2e-online");
  await page.getByRole("radio", { name: "Open to all" }).check();
  await page.getByRole("button", { name: "Publish" }).click();

  await expect(page).toHaveURL("/host/events");
  await expect(myEvent(page, online)).toContainText("Online");
  await expect(myEvent(page, online)).toContainText("Open to all");
});

test("US-06 AC2 / AC3: the form explains invalid input and keeps what was typed", async ({ page, browser }) => {
  test.setTimeout(90_000);
  await becomeHost(page, browser);
  await page.goto("/events/new");
  await fillBasics(page, "E2E Invalid");
  await page.getByLabel("End time").fill("13:00");
  await page.getByRole("radio", { name: "Online" }).check();
  await page.getByLabel("Meeting link").fill("http://meet.example/x");
  await page.getByRole("button", { name: "Publish" }).click();
  await expect(page.getByText("End time must be after the start time.")).toBeVisible();
  await expect(page.getByText(/https:\/\/ meeting link/)).toBeVisible();
  await expect(page.getByLabel("Title")).toHaveValue("E2E Invalid");
  await expect(page).toHaveURL("/events/new");
});

test("US-07: a host cancels an event; it is labelled Cancelled in My events and can no longer be edited", async ({ page, browser }) => {
  test.setTimeout(90_000);
  await becomeHost(page, browser);
  const title = `E2E Cancel ${Date.now()}`;
  await page.goto("/events/new");
  await fillBasics(page, title);
  await page.getByRole("radio", { name: "Online" }).check();
  await page.getByLabel("Meeting link").fill("https://meet.example/e2e-cancel");
  await page.getByRole("button", { name: "Publish" }).click();
  await expect(page).toHaveURL("/host/events");

  await myEvent(page, title).getByRole("link", { name: "Edit" }).click();
  await expect(page.getByLabel("Title")).toHaveValue(title);
  await page.getByRole("button", { name: "Cancel event" }).click();
  const dialog = page.getByRole("alertdialog");
  await expect(dialog).toBeVisible();
  await dialog.getByRole("button", { name: "Yes, cancel event" }).click();
  await expect(dialog).toHaveCount(0);

  await expect(page).toHaveURL("/host/events");
  const card = myEvent(page, title);
  await expect(card).toContainText("Cancelled");
  await expect(card.getByRole("link", { name: "Edit" })).toHaveCount(0);
});

test("US-06: a student cannot reach /events/new (no host role)", async ({ page }) => {
  await signUpAndConfirm(page, testEmail("student-events"), "Student NoHost");
  await page.goto("/events/new");
  await expect(page).toHaveURL("/host/apply");
  await expect(page.getByRole("button", { name: "Publish" })).toHaveCount(0);
});
