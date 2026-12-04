import { AUTH_MESSAGES } from "./messages";

/**
 * Text raised by the auth.users domain trigger (migration 1,
 * private.enforce_university_email). Supabase Auth passes it through ONLY to
 * clients that don't send an API-version header; supabase-js does send one and
 * gets "Database error saving new user" instead (HTTP 500, no code — probed
 * 4 Dec). So the signup action pre-checks is_allowed_domain for the friendly
 * message, and this branch is a fallback. A unit test checks the text against
 * the migration.
 */
export const DOMAIN_TRIGGER_MESSAGE = "Email domain is not an approved university domain";

/** The fields we read from a Supabase AuthError (or anything shaped like one). */
export type AuthErrorLike = { status?: number; code?: string; message?: string; name?: string };

function isRateLimited(err: AuthErrorLike): boolean {
  return err.status === 429 || (err.code?.startsWith("over_") ?? false);
}

/**
 * Friendly message for a failed signUp, or `null` = "treat exactly like success"
 * (go to "check your email"). Raw errors are never returned.
 *
 * Rate limits return null on purpose: Supabase answers a repeat signup for an
 * EXISTING unconfirmed address with 429 (email frequency limit) but a new address
 * with 200, so a distinct message would reveal that the account exists (NFR-16).
 */
export function signUpErrorMessage(err: AuthErrorLike): string | null {
  if (err.message?.includes(DOMAIN_TRIGGER_MESSAGE)) return AUTH_MESSAGES.domainNotAllowed;
  if (err.code === "weak_password") return AUTH_MESSAGES.weakPassword;
  if (isRateLimited(err)) return null;
  return AUTH_MESSAGES.generic;
}

/**
 * Friendly message for a failed password sign-in. Wrong password and unknown
 * account both arrive as `invalid_credentials` and get the same text (NFR-16).
 * `email_not_confirmed` is returned by Supabase only AFTER a correct password
 * (probed 4 Dec; locked in by the E2E test), so the verify prompt reveals
 * nothing to someone who doesn't know the password.
 */
export function signInErrorMessage(err: AuthErrorLike): { message: string; unconfirmed: boolean } {
  if (err.code === "email_not_confirmed") return { message: AUTH_MESSAGES.emailNotConfirmed, unconfirmed: true };
  if (err.code === "invalid_credentials") return { message: AUTH_MESSAGES.invalidCredentials, unconfirmed: false };
  if (isRateLimited(err)) return { message: AUTH_MESSAGES.rateLimited, unconfirmed: false };
  return { message: AUTH_MESSAGES.generic, unconfirmed: false };
}
