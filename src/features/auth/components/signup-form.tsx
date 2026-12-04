"use client";

import Link from "next/link";
import { useActionState, useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { createClient } from "@/lib/supabase/client";
import { emailDomain } from "@/schemas/auth";
import { signUp, type AuthFormState } from "../actions";
import { AUTH_MESSAGES } from "../messages";
import { Field, FormAlert } from "./field";

const DEBOUNCE_MS = 400;

/**
 * Signup (ui-design §4.1). While the user types, only the DOMAIN is sent to
 * public.is_allowed_domain for a friendly hint; the database trigger is still
 * the real check on submit (FR-01).
 */
export function SignupForm() {
  const [state, formAction, pending] = useActionState<AuthFormState, FormData>(signUp, {});
  const [email, setEmail] = useState(state.values?.email ?? "");
  // The last domain the database said "no" to; the hint shows only while it is still the typed domain.
  const [rejectedDomain, setRejectedDomain] = useState<string | null>(null);
  const domain = emailDomain(email);
  const domainRejected = domain !== null && domain === rejectedDomain;

  useEffect(() => {
    if (!domain) return;
    let cancelled = false;
    const timer = setTimeout(async () => {
      const { data, error } = await createClient().rpc("is_allowed_domain", { p_domain: domain });
      // On any error, say nothing: the server decides on submit.
      if (!cancelled) setRejectedDomain(!error && data === false ? domain : null);
    }, DEBOUNCE_MS);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [domain]);

  return (
    <form action={formAction} className="flex flex-col gap-5" noValidate>
      <FormAlert>{state.error}</FormAlert>
      <Field
        id="displayName"
        name="displayName"
        label="Display name"
        autoComplete="nickname"
        required
        maxLength={50}
        defaultValue={state.values?.displayName}
        errors={state.fieldErrors?.displayName}
      />
      <div className="flex flex-col gap-2">
        <Field
          id="email"
          name="email"
          type="email"
          label="University email"
          autoComplete="email"
          inputMode="email"
          required
          placeholder="you@charlotte.edu"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          errors={state.fieldErrors?.email}
        />
        {/* Always rendered so assistive tech announces changes (aria-live). */}
        <p role="status" aria-live="polite" className="text-sm text-destructive">
          {domainRejected ? AUTH_MESSAGES.domainNotAllowed : ""}
        </p>
      </div>
      <Field
        id="password"
        name="password"
        type="password"
        label="Password"
        autoComplete="new-password"
        required
        minLength={8}
        hint="At least 8 characters."
        errors={state.fieldErrors?.password}
      />
      <Button type="submit" className="h-11 text-base" disabled={pending}>
        {pending ? "Creating account…" : "Create account"}
      </Button>
      <p className="text-sm text-muted-foreground">
        Already have an account?{" "}
        <Link href="/login" className="inline-flex min-h-11 items-center font-medium text-primary underline-offset-4 hover:underline">
          Log in
        </Link>
      </p>
    </form>
  );
}
