import type * as React from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

type FieldProps = React.ComponentProps<"input"> & {
  id: string;
  label: string;
  hint?: string;
  errors?: string[];
  /** Optional marker rendered inside the label (e.g. "✨ AI", P027). */
  badge?: React.ReactNode;
};

/**
 * Labelled input with its hint and errors linked via aria-describedby and
 * aria-invalid set when invalid (ui-design §7, NFR-07).
 */
export function Field({ id, label, hint, errors, badge, ...inputProps }: FieldProps) {
  const hintId = hint ? `${id}-hint` : undefined;
  const errorId = errors?.length ? `${id}-error` : undefined;
  const describedBy = [hintId, errorId].filter(Boolean).join(" ") || undefined;

  return (
    <div className="flex flex-col gap-2">
      <Label htmlFor={id}>
        {label}
        {badge}
      </Label>
      <Input id={id} aria-describedby={describedBy} aria-invalid={errorId ? true : undefined} {...inputProps} />
      {hint && (
        <p id={hintId} className="text-sm text-muted-foreground">
          {hint}
        </p>
      )}
      {errorId && (
        <p id={errorId} className="text-sm text-destructive">
          {errors!.join(" ")}
        </p>
      )}
    </div>
  );
}

/** Form-level error (server answer). role="alert" so screen readers announce it on submit. */
export function FormAlert({ children }: { children?: React.ReactNode }) {
  if (!children) return null;
  return (
    <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">
      {children}
    </p>
  );
}

/** Neutral confirmation (e.g. "If an account exists…"). Polite live region. */
export function FormStatus({ children }: { children?: React.ReactNode }) {
  if (!children) return null;
  return (
    <p role="status" className="rounded-lg border border-border bg-muted px-3 py-2 text-sm">
      {children}
    </p>
  );
}
