import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { DOMAIN_TRIGGER_MESSAGE, signInErrorMessage, signUpErrorMessage } from "@/features/auth/errors";
import { AUTH_MESSAGES, UNIVERSITY_DOMAIN_HINT } from "@/features/auth/messages";

// P019: Supabase/database errors are mapped to a few friendly messages; raw
// errors are never shown. Probed 4 Dec: through supabase-js (which sends an
// API-version header) a domain rejection arrives as HTTP 500
// AuthRetryableFetchError "Database error saving new user" with no code; only
// header-less clients see the trigger's own text. The friendly signup message
// therefore comes from the is_allowed_domain pre-check in the action (E2E test).
describe("signUpErrorMessage", () => {
  it("what supabase-js actually returns for a trigger rejection is generic (indistinguishable)", () => {
    const err = { name: "AuthRetryableFetchError", status: 500, message: "Database error saving new user" };
    expect(signUpErrorMessage(err)).toBe(AUTH_MESSAGES.generic);
  });

  it("maps the trigger's own text (header-less clients) to the friendly university-email message", () => {
    const err = { name: "AuthRetryableFetchError", status: 500, message: DOMAIN_TRIGGER_MESSAGE };
    expect(signUpErrorMessage(err)).toBe(AUTH_MESSAGES.domainNotAllowed);
  });

  it("the friendly message contains the single UNC Charlotte hint (NFR-13)", () => {
    expect(AUTH_MESSAGES.domainNotAllowed).toContain(UNIVERSITY_DOMAIN_HINT);
    expect(UNIVERSITY_DOMAIN_HINT).toContain("@charlotte.edu");
    expect(UNIVERSITY_DOMAIN_HINT).toContain("@uncc.edu");
  });

  it("DOMAIN_TRIGGER_MESSAGE matches the text raised by the auth.users trigger (migration 1)", () => {
    const dir = join(process.cwd(), "supabase", "migrations");
    const sql = readdirSync(dir).map((f) => readFileSync(join(dir, f), "utf8")).join("\n");
    expect(sql).toContain(`raise exception '${DOMAIN_TRIGGER_MESSAGE}'`);
  });

  it("Hari's rule: domain message ONLY when the text contains DOMAIN_TRIGGER_MESSAGE; any other 500 stays generic", () => {
    // Case 1: our trigger's text (alone, or wrapped in a longer message) → domain message.
    for (const message of [DOMAIN_TRIGGER_MESSAGE, `ERROR: ${DOMAIN_TRIGGER_MESSAGE} (SQLSTATE 23514)`]) {
      expect(signUpErrorMessage({ status: 500, message }), message).toBe(AUTH_MESSAGES.domainNotAllowed);
    }
    // Case 2: every other 500 → generic, even if it mentions "domain" or carries code 23514.
    for (const err of [
      { status: 500, message: "Database error saving new user" },
      { status: 500, code: "unexpected_failure", message: "Database error saving new user" },
      { status: 500, code: "23514", message: "new row violates check constraint" },
      { status: 500, message: "Email domain is not allowed" },
      { status: 500, message: "" },
      { status: 500 },
    ]) {
      expect(signUpErrorMessage(err), JSON.stringify(err)).toBe(AUTH_MESSAGES.generic);
    }
  });

  it("maps weak passwords", () => {
    expect(signUpErrorMessage({ status: 422, code: "weak_password", message: "Password should be..." })).toBe(
      AUTH_MESSAGES.weakPassword,
    );
  });

  it("treats a rate limit like success (no enumeration: Supabase sends 429 only for an existing address)", () => {
    expect(signUpErrorMessage({ status: 429, code: "over_email_send_rate_limit", message: "..." })).toBeNull();
    expect(signUpErrorMessage({ status: 429, message: "For security purposes, you can only request this after 1 seconds." })).toBeNull();
  });

  it("never passes a raw message through", () => {
    const raw = "duplicate key value violates unique constraint \"users_pkey\"";
    expect(signUpErrorMessage({ status: 500, message: raw })).toBe(AUTH_MESSAGES.generic);
    expect(signUpErrorMessage({ status: 400, code: "something_new", message: raw })).toBe(AUTH_MESSAGES.generic);
  });
});

describe("signInErrorMessage (NFR-16: no account enumeration)", () => {
  it("wrong password and unknown account give the identical message", () => {
    // The Auth API returns invalid_credentials for both (probed 4 Dec).
    expect(signInErrorMessage({ status: 400, code: "invalid_credentials", message: "Invalid login credentials" })).toEqual({
      message: AUTH_MESSAGES.invalidCredentials,
      unconfirmed: false,
    });
  });

  it("unconfirmed email (returned only after a correct password) asks the user to verify", () => {
    expect(signInErrorMessage({ status: 400, code: "email_not_confirmed", message: "Email not confirmed" })).toEqual({
      message: AUTH_MESSAGES.emailNotConfirmed,
      unconfirmed: true,
    });
  });

  it("anything else is generic", () => {
    expect(signInErrorMessage({ status: 500, message: "boom" }).message).toBe(AUTH_MESSAGES.generic);
    expect(signInErrorMessage({ status: 429, code: "over_request_rate_limit", message: "x" }).message).toBe(
      AUTH_MESSAGES.rateLimited,
    );
  });
});
