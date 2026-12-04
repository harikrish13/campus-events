import { expect } from "@playwright/test";

// Local Mailpit (supabase start) — auth emails never leave the machine.
const MAILPIT = "http://127.0.0.1:54324/api/v1";

type MailpitSummary = { ID: string; Subject: string; Created: string; To: { Address: string }[] };

/**
 * Unique local-stack test address on an approved domain (cleared by `supabase db reset`).
 * `riverside-state.example` is the fictional second university mapped in seed.sql (D-029).
 */
export function testEmail(tag: string, domain: "charlotte.edu" | "riverside-state.example" = "charlotte.edu"): string {
  return `e2e-${tag}-${Date.now()}-${Math.floor(Math.random() * 1e6)}@${domain}`;
}

/** Messages Mailpit has received for an address (newest first). */
export async function messagesFor(address: string): Promise<MailpitSummary[]> {
  const res = await fetch(`${MAILPIT}/search?query=${encodeURIComponent(`to:"${address}"`)}`);
  expect(res.ok, "Mailpit API reachable").toBe(true);
  const body = (await res.json()) as { messages: MailpitSummary[] };
  return body.messages;
}

/**
 * Waits for an email to `address` whose subject matches (and, if `after` is given,
 * that arrived after that moment — reused addresses like seed accounts have older
 * mails), and returns the CampusPulse /auth/confirm link from it (entities decoded).
 */
export async function confirmLinkFor(address: string, subject: RegExp, after?: Date): Promise<string> {
  let id: string | undefined;
  await expect
    .poll(
      async () => {
        id = (await messagesFor(address)).find(
          (m) => subject.test(m.Subject) && (!after || new Date(m.Created) >= after),
        )?.ID;
        return id;
      },
      { message: `email "${subject}" to ${address}`, timeout: 15_000 },
    )
    .toBeTruthy();

  const res = await fetch(`${MAILPIT}/message/${id}`);
  const { HTML } = (await res.json()) as { HTML: string };
  const match = HTML.match(/href="([^"]*\/auth\/confirm\?[^"]*)"/);
  expect(match, "email contains an /auth/confirm link").not.toBeNull();
  return match![1].replaceAll("&amp;", "&");
}
