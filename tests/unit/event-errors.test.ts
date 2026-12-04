import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { EVENT_ERROR_CODES, EVENT_MESSAGES, eventErrorMessage } from "@/features/events/errors";

// Database errors become fixed friendly messages — never raw text (CLAUDE.md conventions).

describe("eventErrorMessage", () => {
  it("maps each database rule to its message", () => {
    expect(eventErrorMessage({ code: "CP001" })).toBe(EVENT_MESSAGES.blockedWords);
    expect(eventErrorMessage({ code: "CP002" })).toBe(EVENT_MESSAGES.outsideArea);
    expect(eventErrorMessage({ code: "CP003" })).toBe(EVENT_MESSAGES.flyer);
    expect(eventErrorMessage({ code: "CP004" })).toBe(EVENT_MESSAGES.dailyLimit);
    expect(eventErrorMessage({ code: "CP005" })).toBe(EVENT_MESSAGES.tooFast);
    expect(eventErrorMessage({ code: "CP006" })).toBe(EVENT_MESSAGES.cancelled);
    expect(eventErrorMessage({ code: "23514" })).toBe(EVENT_MESSAGES.checkFields);
  });

  it("uses the ui-design wording for blocked words and the rate limit", () => {
    expect(EVENT_MESSAGES.blockedWords).toMatch(/rephrase/i);
    expect(EVENT_MESSAGES.tooFast).toBe("You're posting fast — try again in a moment.");
    expect(EVENT_MESSAGES.dailyLimit).toMatch(/5 events/);
  });

  it("never echoes unknown database text", () => {
    const msg = eventErrorMessage({ code: "XX000", message: 'relation "secret_table" does not exist' });
    expect(msg).toBe(EVENT_MESSAGES.generic);
    expect(msg).not.toMatch(/secret_table/);
    expect(eventErrorMessage({ code: "42501", message: "new row violates row-level security policy" })).toBe(EVENT_MESSAGES.generic);
  });

  it("every code the app maps is raised by a migration", () => {
    const dir = join(process.cwd(), "supabase", "migrations");
    const sql = readdirSync(dir).map((f) => readFileSync(join(dir, f), "utf8")).join("\n");
    for (const code of EVENT_ERROR_CODES) expect(sql, code).toContain(`errcode = '${code}'`);
  });
});
