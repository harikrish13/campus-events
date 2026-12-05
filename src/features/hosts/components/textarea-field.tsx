import type * as React from "react";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

type Props = React.ComponentProps<"textarea"> & {
  id: string;
  label: string;
  hint?: string;
  errors?: string[];
  /** Optional marker rendered inside the label (e.g. "✨ AI", P027). */
  badge?: React.ReactNode;
};

/** Labelled textarea with hint/errors linked by aria-describedby (ui-design §7). */
export function TextareaField({ id, label, hint, errors, badge, ...props }: Props) {
  const hintId = hint ? `${id}-hint` : undefined;
  const errorId = errors?.length ? `${id}-error` : undefined;
  return (
    <div className="flex flex-col gap-2">
      <Label htmlFor={id}>
        {label}
        {badge}
      </Label>
      <Textarea
        id={id}
        aria-describedby={[hintId, errorId].filter(Boolean).join(" ") || undefined}
        aria-invalid={errorId ? true : undefined}
        {...props}
      />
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
