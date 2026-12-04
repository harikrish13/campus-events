"use client";

import { useActionState, useState } from "react";
import { Button } from "@/components/ui/button";
import { FormAlert } from "@/features/auth/components/field";
import { TextareaField } from "@/features/hosts/components/textarea-field";
import { postComment, type CommentFormState } from "../actions";

/**
 * Ask a question, or the host's reply to one (FR-19). Errors are announced (role="alert",
 * ui-design §7); what the user typed is kept when the database refuses it (React resets
 * the form after the action; defaultValue brings the text back on an error).
 */
export function CommentForm({
  eventId,
  parentId,
  label,
  submitLabel,
  onDone,
}: {
  eventId: string;
  parentId?: string;
  label: string;
  submitLabel: string;
  onDone?: () => void;
}) {
  const [length, setLength] = useState(0);
  const [announce, setAnnounce] = useState("");
  const [state, formAction, pending] = useActionState<CommentFormState, FormData>(async (prev, fd) => {
    const result = await postComment(prev, fd);
    if (result.done) {
      setLength(0);
      setAnnounce(parentId ? "Reply posted." : "Question posted.");
      onDone?.();
    } else {
      setAnnounce("");
    }
    return result;
  }, {});
  const fieldId = parentId ? `reply-${parentId}` : "ask";

  return (
    <form action={formAction} className="flex flex-col gap-2" noValidate>
      <FormAlert>{state.error}</FormAlert>
      <input type="hidden" name="eventId" value={eventId} />
      {parentId && <input type="hidden" name="parentId" value={parentId} />}
      <TextareaField id={fieldId} name="body" label={label} required maxLength={500} rows={3}
        defaultValue={state.done ? "" : state.values?.body} errors={state.fieldErrors?.body}
        hint={`${length}/500 characters`} onChange={(e) => setLength(e.target.value.length)} />
      <div className="flex gap-2">
        <Button type="submit" className="h-11 px-4 text-base" disabled={pending}>
          {pending ? "Posting…" : submitLabel}
        </Button>
      </div>
      <p aria-live="polite" className="sr-only">{announce}</p>
    </form>
  );
}
