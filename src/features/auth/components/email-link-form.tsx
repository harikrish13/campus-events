"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import type { AuthFormState } from "../actions";
import { Field, FormAlert, FormStatus } from "./field";

/**
 * One-field "email me a link" form, used for the password-reset request and
 * for resending the verification email. The server always answers with the
 * same neutral message (NFR-16).
 */
export function EmailLinkForm({
  action,
  submitLabel,
}: {
  action: (prev: AuthFormState, formData: FormData) => Promise<AuthFormState>;
  submitLabel: string;
}) {
  const [state, formAction, pending] = useActionState<AuthFormState, FormData>(action, {});

  return (
    <form action={formAction} className="flex flex-col gap-5" noValidate>
      <FormAlert>{state.error}</FormAlert>
      <FormStatus>{state.message}</FormStatus>
      <Field
        id="email"
        name="email"
        type="email"
        label="University email"
        autoComplete="email"
        inputMode="email"
        required
        defaultValue={state.values?.email}
        errors={state.fieldErrors?.email}
      />
      <Button type="submit" className="h-11 text-base" disabled={pending}>
        {pending ? "Sending…" : submitLabel}
      </Button>
    </form>
  );
}
