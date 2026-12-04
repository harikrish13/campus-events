"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { emailDomain, emailOnlySchema, signInSchema, signUpSchema, updatePasswordSchema } from "@/schemas/auth";
import { signInErrorMessage, signUpErrorMessage } from "./errors";
import { AUTH_MESSAGES } from "./messages";
import { safeNextPath } from "./redirect";

// Auth writes (P019). Every action re-validates with the shared Zod schemas
// (NFR-03), talks to Supabase Auth with the user's own cookies, and returns
// only messages from AUTH_MESSAGES — never a raw error.

export type FieldErrors = Partial<Record<string, string[]>>;
export type AuthFormState = {
  error?: string; // shown in role="alert"
  message?: string; // neutral confirmation, shown in role="status"
  fieldErrors?: FieldErrors;
  values?: Record<string, string>; // re-filled after an error (never passwords)
  unconfirmed?: boolean;
};

function text(formData: FormData, key: string): string {
  const v = formData.get(key);
  return typeof v === "string" ? v : "";
}

export async function signUp(_prev: AuthFormState, formData: FormData): Promise<AuthFormState> {
  const values = { displayName: text(formData, "displayName"), email: text(formData, "email") };
  const parsed = signUpSchema.safeParse({ ...values, password: text(formData, "password") });
  if (!parsed.success) return { fieldErrors: z.flattenError(parsed.error).fieldErrors, values };

  const supabase = await createClient();

  // Friendly message for a non-university domain. supabase-js can't tell us WHY
  // a signup failed: with its API-version header, Supabase Auth replaces the
  // trigger's error with "Database error saving new user" (HTTP 500, probed 4 Dec).
  // So the action asks the same allow-list first. The auth.users trigger is still
  // the real check: if this pre-check is skipped or races, the signup still fails.
  const domain = emailDomain(parsed.data.email);
  const { data: allowed, error: checkError } = await supabase.rpc("is_allowed_domain", { p_domain: domain ?? "" });
  if (!checkError && allowed === false) return { error: AUTH_MESSAGES.domainNotAllowed, values };

  const { error } = await supabase.auth.signUp({
    email: parsed.data.email,
    password: parsed.data.password,
    options: { data: { display_name: parsed.data.displayName } },
  });
  if (error) {
    const message = signUpErrorMessage(error);
    if (message) return { error: message, values };
    // null = rate limited: behave exactly like success (no account enumeration).
  }
  // An existing address also lands here (Supabase returns an obfuscated success).
  redirect("/verify");
}

export async function signIn(_prev: AuthFormState, formData: FormData): Promise<AuthFormState> {
  const values = { email: text(formData, "email") };
  const next = safeNextPath(text(formData, "next"));
  const parsed = signInSchema.safeParse({ ...values, password: text(formData, "password") });
  if (!parsed.success) return { fieldErrors: z.flattenError(parsed.error).fieldErrors, values };

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword(parsed.data);
  if (error) {
    const { message, unconfirmed } = signInErrorMessage(error);
    return { error: message, unconfirmed, values };
  }
  redirect(next);
}

/** Reset request: the same answer whether or not the account exists (NFR-16). */
export async function requestPasswordReset(_prev: AuthFormState, formData: FormData): Promise<AuthFormState> {
  const values = { email: text(formData, "email") };
  const parsed = emailOnlySchema.safeParse(values);
  if (!parsed.success) return { fieldErrors: z.flattenError(parsed.error).fieldErrors, values };

  const supabase = await createClient();
  // Errors (incl. per-address rate limits) are deliberately not shown: they could reveal the account.
  await supabase.auth.resetPasswordForEmail(parsed.data.email);
  return { message: AUTH_MESSAGES.emailSent };
}

/** Resend the signup confirmation: same answer whether or not the account exists. */
export async function resendConfirmation(_prev: AuthFormState, formData: FormData): Promise<AuthFormState> {
  const values = { email: text(formData, "email") };
  const parsed = emailOnlySchema.safeParse(values);
  if (!parsed.success) return { fieldErrors: z.flattenError(parsed.error).fieldErrors, values };

  const supabase = await createClient();
  await supabase.auth.resend({ type: "signup", email: parsed.data.email });
  return { message: AUTH_MESSAGES.emailSent };
}

/** Set a new password; needs the session created by the recovery link. */
export async function updatePassword(_prev: AuthFormState, formData: FormData): Promise<AuthFormState> {
  const parsed = updatePasswordSchema.safeParse({
    password: text(formData, "password"),
    confirm: text(formData, "confirm"),
  });
  if (!parsed.success) return { fieldErrors: z.flattenError(parsed.error).fieldErrors };

  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  if (!data.user) redirect("/login");

  const { error } = await supabase.auth.updateUser({ password: parsed.data.password });
  if (error) {
    if (error.code === "weak_password") return { error: AUTH_MESSAGES.weakPassword };
    if (error.code === "same_password") return { error: AUTH_MESSAGES.samePassword };
    return { error: AUTH_MESSAGES.generic };
  }
  redirect("/");
}

export async function signOut(): Promise<void> {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/login");
}
