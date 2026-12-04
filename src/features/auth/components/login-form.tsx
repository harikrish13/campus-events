"use client";

import Link from "next/link";
import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { signIn, type AuthFormState } from "../actions";
import { Field, FormAlert } from "./field";

const linkClass = "inline-flex min-h-11 items-center font-medium text-primary underline-offset-4 hover:underline";

/** Login. Errors are generic (NFR-16); `next` is re-validated on the server. */
export function LoginForm({ next }: { next: string }) {
  const [state, formAction, pending] = useActionState<AuthFormState, FormData>(signIn, {});

  return (
    <form action={formAction} className="flex flex-col gap-5" noValidate>
      <FormAlert>{state.error}</FormAlert>
      {state.unconfirmed && (
        <Link href="/verify" className={linkClass}>
          Send a new verification link
        </Link>
      )}
      <input type="hidden" name="next" value={next} />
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
      <Field
        id="password"
        name="password"
        type="password"
        label="Password"
        autoComplete="current-password"
        required
        errors={state.fieldErrors?.password}
      />
      <Button type="submit" className="h-11 text-base" disabled={pending}>
        {pending ? "Logging in…" : "Log in"}
      </Button>
      <div className="flex flex-col text-sm text-muted-foreground">
        <Link href="/reset" className={linkClass}>
          Forgot your password?
        </Link>
        <span>
          New here?{" "}
          <Link href="/signup" className={linkClass}>
            Create an account
          </Link>
        </span>
      </div>
    </form>
  );
}
