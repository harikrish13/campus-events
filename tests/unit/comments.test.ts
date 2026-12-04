import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { COMMENT_ERROR_CODES, COMMENT_MESSAGES, commentErrorMessage } from "@/features/comments/errors";
import { commentBodySchema } from "@/schemas/comment";

// FR-19 / FR-24 / FR-25 (P026). Zod is UX only; the database repeats every rule.

describe("commentBodySchema", () => {
  it("accepts 1–500 characters, trimmed", () => {
    expect(commentBodySchema.parse("  Is it beginner-friendly?  ")).toBe("Is it beginner-friendly?");
    expect(commentBodySchema.safeParse("x".repeat(500)).success).toBe(true);
  });

  it("rejects empty, whitespace-only and over-long text (US-05)", () => {
    expect(commentBodySchema.safeParse("").success).toBe(false);
    expect(commentBodySchema.safeParse(" \t\n ").success).toBe(false);
    expect(commentBodySchema.safeParse("x".repeat(501)).success).toBe(false);
  });
});

describe("commentErrorMessage", () => {
  it("uses the ui-design wording", () => {
    expect(commentErrorMessage({ code: "CP001" })).toBe("Please rephrase — that comment contains words we don't allow.");
    expect(commentErrorMessage({ code: "CP005" })).toBe("You're posting fast — try again in a moment.");
    expect(commentErrorMessage({ code: "CP004" })).toMatch(/30 comments/);
  });

  it("gives the neutral delete message for every blocked delete (D-042) and never raw text", () => {
    expect(commentErrorMessage({ code: "CP008" })).toBe("This comment can't be deleted right now");
    expect(commentErrorMessage({ code: "23503", message: 'violates foreign key constraint "reports_comment_id_fkey"' }))
      .toBe("This comment can't be deleted right now");
    expect(commentErrorMessage({ code: "XX000", message: "secret detail" })).toBe(COMMENT_MESSAGES.generic);
  });

  it("maps invalid replies and invisible events to 'not available'", () => {
    expect(commentErrorMessage({ code: "P0002" })).toBe(COMMENT_MESSAGES.questionNotAvailable);
    expect(commentErrorMessage({ code: "42501" })).toBe(COMMENT_MESSAGES.notAvailable);
    expect(commentErrorMessage({ code: "CP007" })).toBe(COMMENT_MESSAGES.cancelled);
  });

  it("every database code the app maps is raised by a migration", () => {
    const dir = join(process.cwd(), "supabase", "migrations");
    const sql = readdirSync(dir).map((f) => readFileSync(join(dir, f), "utf8")).join("\n");
    for (const code of COMMENT_ERROR_CODES) expect(sql, code).toContain(`errcode = '${code}'`);
  });
});
