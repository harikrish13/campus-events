import { expect, test, type Browser, type Page } from "@playwright/test";
import { signUpAndConfirm } from "./helpers/auth";
import { createEventViaUi } from "./helpers/events";
import { becomeHost } from "./helpers/host";
import { testEmail } from "./helpers/mailpit";
import { seedPage } from "./helpers/sessions";

// P026 — Q&A comments + host replies (FR-19, FR-24, FR-25, US-05, US-08, ui-design §4.3).
// LOCAL stack only. A fresh host creates the event; fresh students ask (burst limits are per user).

test.describe.configure({ mode: "serial" });

const run = `${Date.now()}`;
const QUESTION = `Is it beginner friendly ${run}?`;
const ANSWER = `Yes, everyone is welcome ${run}`;
let eventId = "";
let host: Page;

test.beforeAll(async ({ browser }) => {
  test.setTimeout(120_000);
  host = await (await browser.newContext()).newPage();
  await becomeHost(host, browser, "Q&A Host");
  eventId = await createEventViaUi(host, { title: `E2E Q&A ${run}`, type: "Online", visibility: "Open to all" });
});

test.afterAll(async () => {
  await host?.context().close();
});

async function student(browser: Browser, tag: string): Promise<Page> {
  const page = await (await browser.newContext()).newPage();
  await signUpAndConfirm(page, testEmail(tag), `Student ${tag}`);
  await page.goto(`/events/${eventId}`);
  return page;
}

function questions(page: Page) {
  return page.getByRole("list", { name: "Questions" });
}
function questionItem(page: Page, text: string) {
  return questions(page).getByRole("listitem").filter({ hasText: text }).first();
}

async function ask(page: Page, text: string) {
  await page.getByLabel("Ask a question").fill(text);
  await page.getByRole("button", { name: "Post question" }).click();
}

test("US-05 / US-08: a student asks, the host replies with a Host badge, another student sees both", async ({ browser }) => {
  test.setTimeout(90_000);
  const a = await student(browser, "qa-asker");
  await expect(a.getByText("No questions yet")).toBeVisible();
  await ask(a, QUESTION);
  await expect(questionItem(a, QUESTION)).toBeVisible();
  await expect(a.getByRole("heading", { name: /Questions \(1\)/ })).toBeVisible();
  // Only the event's host gets a Reply button
  await expect(questionItem(a, QUESTION).getByRole("button", { name: "Reply" })).toHaveCount(0);

  await host.goto(`/events/${eventId}`);
  await questionItem(host, QUESTION).getByRole("button", { name: "Reply" }).click();
  await host.getByLabel("Your reply").fill(ANSWER);
  await host.getByRole("button", { name: "Post reply" }).click();
  const reply = host.getByRole("list", { name: "Replies" }).getByRole("listitem").filter({ hasText: ANSWER });
  await expect(reply).toBeVisible();
  await expect(reply.getByText("Host", { exact: true })).toBeVisible();

  const b = await student(browser, "qa-reader");
  await expect(questionItem(b, QUESTION)).toBeVisible();
  const replyForB = b.getByRole("list", { name: "Replies" }).getByRole("listitem").filter({ hasText: ANSWER });
  await expect(replyForB).toBeVisible();
  await expect(replyForB.getByText("Host", { exact: true })).toBeVisible();
  await a.context().close();
  await b.context().close();
});

test("FR-24: a comment with a blocked word is rejected with a friendly message and not posted", async ({ browser }) => {
  const s = await student(browser, "qa-blocked");
  const text = `This is bull$h1t ${run}`;
  await ask(s, text);
  await expect(s.getByRole("alert").filter({ hasText: "Please rephrase" })).toBeVisible();
  await expect(questions(s).getByText(text)).toHaveCount(0);
  await s.context().close();
});

test("FR-25: a second comment within 10 seconds is rejected (burst limit)", async ({ browser }) => {
  const s = await student(browser, "qa-burst");
  await ask(s, `First question ${run}`);
  await expect(questionItem(s, `First question ${run}`)).toBeVisible();
  await ask(s, `Second question ${run}`);
  await expect(s.getByRole("alert").filter({ hasText: "You're posting fast" })).toBeVisible();
  await expect(questions(s).getByText(`Second question ${run}`)).toHaveCount(0);
  await s.context().close();
});

test("US-07 / FR-19: a student edits and deletes their own question", async ({ browser }) => {
  const s = await student(browser, "qa-editor");
  await ask(s, `Edit me ${run}`);
  const item = questionItem(s, `Edit me ${run}`);
  await item.getByRole("button", { name: "Edit" }).click();
  await s.getByLabel("Edit your comment").fill(`Edited ${run}`);
  await questions(s).getByRole("button", { name: "Save", exact: true }).click(); // not the event's Save toggle
  await expect(questionItem(s, `Edited ${run}`)).toBeVisible();

  await questionItem(s, `Edited ${run}`).getByRole("button", { name: "Delete" }).click();
  await s.getByRole("alertdialog").getByRole("button", { name: "Yes, delete" }).click();
  await expect(questions(s).getByText(`Edited ${run}`)).toHaveCount(0);
  await s.context().close();
});

test("D-044 / D-065: a moderator hides a question — students no longer see it or the host's reply", async ({ browser }) => {
  test.setTimeout(90_000);
  const mod = await seedPage(browser, "moderator");
  await mod.goto(`/events/${eventId}`);
  await questionItem(mod, QUESTION).getByRole("button", { name: "Hide…" }).first().click();
  const dialog = mod.getByRole("dialog");
  await dialog.getByLabel("Reason").fill("E2E: hidden for review");
  await dialog.getByRole("button", { name: "Hide comment" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(questionItem(mod, QUESTION)).toContainText("Hidden by a moderator");
  await mod.context().close();

  const s = await student(browser, "qa-after-hide");
  await expect(questions(s).getByText(QUESTION)).toHaveCount(0);
  await expect(s.getByText(ANSWER)).toHaveCount(0);
  await s.context().close();
});
