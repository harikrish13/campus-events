"use client";

import { Dialog } from "radix-ui";
import { useActionState, useState } from "react";
import { Button } from "@/components/ui/button";
import { FormAlert } from "@/features/auth/components/field";
import { TextareaField } from "@/features/hosts/components/textarea-field";
import { moderateEvent, type ModerationState } from "../actions";

// Hide / Remove / Restore on the event page (D-041, D-044). Shown only to moderators of
// the event's university and admins; moderate_content re-checks and audits every action.
// Removed is final in the app (D-047): no buttons then.

type Action = "hide" | "remove" | "restore";
const LABELS: Record<Action, { button: string; title: string; confirm: string; note: string }> = {
  hide: { button: "Hide…", title: "Hide this event", confirm: "Hide event", note: "It disappears for everyone except its host and moderators. You can restore it." },
  remove: { button: "Remove…", title: "Remove this event", confirm: "Remove event", note: "Removal is final in the app (an admin can only fix it in the database)." },
  restore: { button: "Restore…", title: "Restore this event", confirm: "Restore event", note: "It becomes visible again to everyone allowed to see it." },
};

function ActionDialog({ id, action }: { id: string; action: Action }) {
  const [open, setOpen] = useState(false);
  const l = LABELS[action];
  const [state, formAction, pending] = useActionState<ModerationState, FormData>(async (prev, fd) => {
    const result = await moderateEvent(prev, fd);
    if (result.done) setOpen(false);
    return result;
  }, {});
  return (
    <Dialog.Root open={open} onOpenChange={setOpen}>
      <Dialog.Trigger asChild>
        <Button type="button" variant={action === "restore" ? "outline" : "destructive"} className="h-11 px-4 text-base">
          {l.button}
        </Button>
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 bg-black/40" />
        <Dialog.Content className="fixed top-1/2 left-1/2 w-[min(92vw,28rem)] -translate-x-1/2 -translate-y-1/2 rounded-xl border bg-background p-6 shadow-lg">
          <Dialog.Title className="text-lg font-semibold">{l.title}</Dialog.Title>
          <Dialog.Description className="mt-1 mb-4 text-sm text-muted-foreground">{l.note} The reason is recorded in the audit log.</Dialog.Description>
          <form action={formAction} className="flex flex-col gap-4" noValidate>
            <FormAlert>{state.error}</FormAlert>
            <input type="hidden" name="id" value={id} />
            <input type="hidden" name="action" value={action} />
            <TextareaField id={`reason-${action}`} name="reason" label="Reason" required maxLength={500} errors={state.fieldErrors?.reason} />
            <div className="flex justify-end gap-2">
              <Dialog.Close asChild>
                <Button type="button" variant="outline" className="h-11 px-4 text-base">Cancel</Button>
              </Dialog.Close>
              <Button type="submit" variant={action === "restore" ? "default" : "destructive"} className="h-11 px-4 text-base" disabled={pending}>
                {pending ? "Saving…" : l.confirm}
              </Button>
            </div>
          </form>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

export function ModerationControls({ id, moderation }: { id: string; moderation: "visible" | "hidden" | "removed" }) {
  if (moderation === "removed") return null;
  return (
    <section aria-label="Moderation" className="flex flex-wrap items-center gap-2 rounded-xl border border-dashed p-3">
      <span className="text-sm font-medium">Moderation:</span>
      {moderation === "visible" && <ActionDialog id={id} action="hide" />}
      {moderation === "hidden" && <ActionDialog id={id} action="restore" />}
      <ActionDialog id={id} action="remove" />
    </section>
  );
}
