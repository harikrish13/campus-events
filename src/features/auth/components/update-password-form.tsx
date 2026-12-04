"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { updatePassword, type AuthFormState } from "../actions";
import { Field, FormAlert } from "./field";

/** Set a new password after following the reset link (FR-04). */
export function UpdatePasswordForm() {
  const [state, formAction, pending] = useActionState<AuthFormState, FormData>(updatePassword, {});

  return (
    <form action={formAction} className="flex flex-col gap-5" noValidate>
      <FormAlert>{state.error}</FormAlert>
      <Field
        id="password"
        name="password"
        type="password"
        label="New password"
        autoComplete="new-password"
        required
        minLength={8}
        hint="At least 8 characters."
        errors={state.fieldErrors?.password}
      />
      <Field
        id="confirm"
        name="confirm"
        type="password"
        label="Confirm new password"
        autoComplete="new-password"
        required
        errors={state.fieldErrors?.confirm}
      />
      <Button type="submit" className="h-11 text-base" disabled={pending}>
        {pending ? "Saving…" : "Save new password"}
      </Button>
    </form>
  );
}
