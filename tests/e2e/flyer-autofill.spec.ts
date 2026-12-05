import { expect, test, type Page } from "@playwright/test";
import { signUpAndConfirm } from "./helpers/auth";
import { becomeHost, TINY_PNG } from "./helpers/host";
import { testEmail } from "./helpers/mailpit";

// P027 — AI flyer autofill UI (FR-32–34, FR-39, US-15, ui-design §4.4 + §10.1 changes 3–4).
// D-068 (Hari): no fake provider exists in production code, so the HOST flows mock
// /api/flyer/extract IN THE BROWSER (page.route) — they test the form, not the route. The
// route itself is covered by tests/unit/flyer-extract-route.test.ts. The student / signed-out
// checks below hit the REAL route, which refuses before any AI call. LOCAL stack only.

const EXTRACTED = {
  title: "Robot Build Night",
  date: "2027-01-21",
  startTime: "18:00",
  endTime: "20:30",
  location: "Innovation Hall, Room 214",
  category: "Tech",
  description: null, // missing on the flyer → stays empty
};

async function mockExtract(page: Page, status: number, body: unknown) {
  const calls: string[] = [];
  await page.route("**/api/flyer/extract", async (route) => {
    calls.push(route.request().method());
    await route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
  });
  return calls;
}

const chooseFlyer = (page: Page) =>
  page.getByLabel("Choose a flyer to read").setInputFiles({ name: "flyer.png", mimeType: "image/png", buffer: TINY_PNG });
const aiMarkers = (page: Page) => page.getByRole("main").getByText("(filled by AI)");

test("US-15: autofill fills only empty fields, marks them ✨ AI, counts them, and Publish waits for the review checkbox", async ({ page, browser }) => {
  test.setTimeout(90_000);
  await becomeHost(page, browser);
  const calls = await mockExtract(page, 200, { fields: EXTRACTED });

  await page.goto("/events/new");
  // SEC-10 disclosure is on the upload form.
  await expect(page.getByText(/sent to Google Gemini, an external AI service/)).toBeVisible();
  await expect(page.getByText(/Google may use uploaded images to improve its products/)).toBeVisible();

  // The host typed a title first: autofill must keep it (FR-39).
  const myTitle = `E2E Autofill ${Date.now()}`;
  await page.getByLabel("Title").fill(myTitle);
  await chooseFlyer(page);

  // Announced in the polite live region (§10.1 change 4).
  const live = page.locator('[aria-live="polite"]').filter({ hasText: "filled by AI" });
  await expect(live).toContainText("5 fields were filled by AI: Category, Date, Start time, End time, Room note");
  expect(calls).toEqual(["POST"]);

  await expect(page.getByLabel("Title")).toHaveValue(myTitle);
  await expect(page.getByLabel("Category")).toHaveValue(/^\d+$/);
  await expect(page.getByLabel("Category").locator("option:checked")).toHaveText("Tech");
  await expect(page.getByLabel("Date")).toHaveValue("2027-01-21");
  await expect(page.getByLabel("Start time")).toHaveValue("18:00");
  await expect(page.getByLabel("End time")).toHaveValue("20:30");
  await expect(page.getByLabel("Room note")).toHaveValue("Innovation Hall, Room 214");
  await expect(page.getByLabel("Description")).toHaveValue(""); // null → left empty
  await expect(aiMarkers(page)).toHaveCount(5);

  // Summary + required review checkbox; Publish disabled until ticked (§10.1 change 3).
  const summary = page.getByText(/^✨ 5 fields were filled by AI$/);
  await expect(summary).toBeVisible();
  const publish = page.getByRole("button", { name: "Publish" });
  const reviewed = page.getByLabel("I have reviewed the AI-filled details");
  await expect(publish).toBeDisabled();

  // Editing an AI field removes its marker; the count of AI-filled fields stays.
  await page.getByLabel("Room note").fill("Innovation Hall, Room 215");
  await expect(aiMarkers(page)).toHaveCount(4);
  await expect(summary).toBeVisible();

  // Nothing is published by autofill (US-15 AC3): still on the form.
  await expect(page).toHaveURL("/events/new");
  await reviewed.check();
  await expect(publish).toBeEnabled();
  await reviewed.uncheck();
  await expect(publish).toBeDisabled();
  await reviewed.check();

  // Publish goes through the normal path (pin still placed by the host).
  await page.getByRole("radio", { name: "In person" }).check();
  await page.getByRole("button", { name: "Place pin at map centre" }).click();
  await page.getByRole("radio", { name: "Campus only" }).check();
  await publish.click();
  await expect(page).toHaveURL("/host/events");
  await expect(page.getByRole("heading", { name: myTitle })).toBeVisible();
});

test("US-15 AC5: a failed read shows the manual-entry message, keeps typed values and adds no markers or checkbox", async ({ page, browser }) => {
  test.setTimeout(90_000);
  await becomeHost(page, browser);
  await mockExtract(page, 504, { error: "timeout" });

  await page.goto("/events/new");
  await page.getByLabel("Title").fill("Typed before the failure");
  await page.getByLabel("Start time").fill("09:30");
  await chooseFlyer(page);

  await expect(
    page.locator('[aria-live="polite"]').filter({ hasText: "Couldn't read the flyer — please fill in manually." }),
  ).toBeVisible();
  await expect(page.getByLabel("Title")).toHaveValue("Typed before the failure");
  await expect(page.getByLabel("Start time")).toHaveValue("09:30");
  await expect(aiMarkers(page)).toHaveCount(0);
  await expect(page.getByLabel("I have reviewed the AI-filled details")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Publish" })).toBeEnabled();
});

test("US-15 AC8: a student calling the real endpoint is refused (403); signed out gets 401 JSON, not a redirect", async ({ page, request }) => {
  await signUpAndConfirm(page, testEmail("ai-student"), "E2E AI Student");
  const res = await page.request.post("/api/flyer/extract", {
    multipart: { flyer: { name: "flyer.png", mimeType: "image/png", buffer: TINY_PNG } },
  });
  expect(res.status()).toBe(403);
  expect(await res.json()).toEqual({ error: "not_allowed" });
  expect(res.headers()["cache-control"]).toContain("no-store");

  // Students don't see the autofill box at all (/events/new sends them to Become a host).
  await page.goto("/events/new");
  await expect(page).toHaveURL("/host/apply");

  const anon = await request.post("/api/flyer/extract", {
    multipart: { flyer: { name: "flyer.png", mimeType: "image/png", buffer: TINY_PNG } },
    maxRedirects: 0,
  });
  expect(anon.status()).toBe(401);
  expect(await anon.json()).toEqual({ error: "signed_out" });
});
