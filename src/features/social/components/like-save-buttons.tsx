"use client";

import { Bookmark, Heart } from "lucide-react";
import { useActionState } from "react";
import { toggleLike, toggleSave, type ToggleState } from "../actions";

// Like / Save toggles (FR-20, ui-design §4.2). aria-pressed carries the state; the label
// stays "Like" / "Save" so it reads the same to screen readers. No counts here (§10).

// P029: pill shape + CSS micro-bounce on press (.press-bounce, motion-safe only).
const btn =
  "press-bounce inline-flex min-h-11 items-center gap-2 rounded-full border bg-card px-4 text-sm font-medium transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50 disabled:pointer-events-none disabled:opacity-50 aria-pressed:border-primary/40 aria-pressed:bg-brand-soft aria-pressed:text-brand-soft-foreground";

function Toggle({
  eventId,
  initial,
  action,
  label,
  icon: Icon,
  disabled,
}: {
  eventId: string;
  initial: boolean;
  action: (prev: ToggleState, fd: FormData) => Promise<ToggleState>;
  label: string;
  icon: typeof Heart;
  disabled?: boolean;
}) {
  const [state, formAction, pending] = useActionState<ToggleState, FormData>(action, { on: initial });
  return (
    <form action={formAction} className="flex flex-col gap-1">
      <input type="hidden" name="eventId" value={eventId} />
      <input type="hidden" name="on" value={state.on ? "false" : "true"} />
      <button type="submit" className={btn} aria-pressed={state.on} disabled={disabled || pending}>
        <Icon className={`size-4 ${state.on ? "fill-current text-primary" : ""}`} aria-hidden />
        {label}
      </button>
      {state.error && (
        <p role="alert" className="text-xs text-destructive">
          {state.error}
        </p>
      )}
    </form>
  );
}

export function LikeSaveButtons({
  eventId,
  liked,
  saved,
  disabled,
}: {
  eventId: string;
  liked: boolean;
  saved: boolean;
  disabled?: boolean;
}) {
  return (
    <div className="flex flex-wrap items-start gap-2">
      <Toggle eventId={eventId} initial={liked} action={toggleLike} label="Like" icon={Heart} disabled={disabled} />
      <Toggle eventId={eventId} initial={saved} action={toggleSave} label="Save" icon={Bookmark} disabled={disabled} />
    </div>
  );
}
