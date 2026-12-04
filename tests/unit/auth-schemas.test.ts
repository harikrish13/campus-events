import { describe, expect, it } from "vitest";
import {
  emailDomain,
  emailOnlySchema,
  signInSchema,
  signUpSchema,
  updatePasswordSchema,
} from "@/schemas/auth";

// P019: shared Zod schemas for the auth forms and Server Actions (NFR-03).
// They give friendly UX errors; the database and Supabase Auth repeat every rule.
describe("signUpSchema", () => {
  const valid = { displayName: "Priya S", email: "priya@charlotte.edu", password: "correct-horse-1" };

  it("accepts a valid signup and normalizes email and name", () => {
    const r = signUpSchema.parse({ ...valid, email: "  Priya@Charlotte.EDU ", displayName: "  Priya S  " });
    expect(r.email).toBe("priya@charlotte.edu");
    expect(r.displayName).toBe("Priya S");
  });

  it("requires a display name (M1-09: never derived from the email)", () => {
    expect(signUpSchema.safeParse({ ...valid, displayName: "" }).success).toBe(false);
    expect(signUpSchema.safeParse({ ...valid, displayName: " \t\n " }).success).toBe(false);
  });

  it("caps the display name at 50 characters (DB limit)", () => {
    expect(signUpSchema.safeParse({ ...valid, displayName: "x".repeat(50) }).success).toBe(true);
    expect(signUpSchema.safeParse({ ...valid, displayName: "x".repeat(51) }).success).toBe(false);
  });

  it("requires a password of at least 8 characters", () => {
    expect(signUpSchema.safeParse({ ...valid, password: "1234567" }).success).toBe(false);
    expect(signUpSchema.safeParse({ ...valid, password: "12345678" }).success).toBe(true);
  });

  it("rejects passwords over 72 characters (Supabase Auth limit)", () => {
    expect(signUpSchema.safeParse({ ...valid, password: "p".repeat(73) }).success).toBe(false);
  });

  it("rejects malformed email addresses", () => {
    for (const email of ["", "priya", "priya@", "@charlotte.edu", "priya@@charlotte.edu"]) {
      expect(signUpSchema.safeParse({ ...valid, email }).success, email).toBe(false);
    }
  });
});

describe("other auth schemas", () => {
  it("signInSchema needs an email and a non-empty password (no length hint on login)", () => {
    expect(signInSchema.safeParse({ email: "a@charlotte.edu", password: "x" }).success).toBe(true);
    expect(signInSchema.safeParse({ email: "a@charlotte.edu", password: "" }).success).toBe(false);
  });

  it("emailOnlySchema validates the reset / resend email", () => {
    expect(emailOnlySchema.safeParse({ email: "a@charlotte.edu" }).success).toBe(true);
    expect(emailOnlySchema.safeParse({ email: "nope" }).success).toBe(false);
  });

  it("updatePasswordSchema requires 8+ characters and a matching confirmation", () => {
    expect(updatePasswordSchema.safeParse({ password: "new-pass-123", confirm: "new-pass-123" }).success).toBe(true);
    expect(updatePasswordSchema.safeParse({ password: "new-pass-123", confirm: "new-pass-124" }).success).toBe(false);
    expect(updatePasswordSchema.safeParse({ password: "short", confirm: "short" }).success).toBe(false);
  });
});

describe("emailDomain (what the live check sends — never the full address)", () => {
  it("returns the lower-cased domain after the last @", () => {
    expect(emailDomain("Priya@Charlotte.EDU")).toBe("charlotte.edu");
    expect(emailDomain("  x@uncc.edu ")).toBe("uncc.edu");
  });

  it("returns null until a plausible domain has been typed", () => {
    for (const v of ["", "priya", "priya@", "priya@charlotte", "priya@.edu"]) {
      expect(emailDomain(v), v).toBeNull();
    }
  });
});
