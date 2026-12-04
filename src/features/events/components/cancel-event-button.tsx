"use client";

import { AlertDialog } from "radix-ui";
import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { FormAlert } from "@/features/auth/components/field";
import { cancelEvent, type EventFormState } from "../actions";

/** FR-11 / US-07 AC2: cancel with a confirmation step. The database refuses re-publishing. */
export function CancelEventButton({ id, title }: { id: string; title: string }) {
  const [state, formAction, pending] = useActionState<EventFormState, FormData>(cancelEvent, {});
  return (
    <AlertDialog.Root>
      <AlertDialog.Trigger asChild>
        <Button type="button" variant="destructive" className="h-11 self-start px-4 text-base">
          Cancel event
        </Button>
      </AlertDialog.Trigger>
      <AlertDialog.Portal>
        <AlertDialog.Overlay className="fixed inset-0 bg-black/40" />
        <AlertDialog.Content className="fixed top-1/2 left-1/2 w-[min(92vw,28rem)] -translate-x-1/2 -translate-y-1/2 rounded-xl border bg-background p-6 shadow-lg">
          <AlertDialog.Title className="text-lg font-semibold">Cancel this event?</AlertDialog.Title>
          <AlertDialog.Description className="mt-1 mb-4 text-sm text-muted-foreground">
            “{title}” will be marked Cancelled and removed from feeds. This can&apos;t be undone, and the event can&apos;t be
            edited afterwards.
          </AlertDialog.Description>
          <form action={formAction} className="flex flex-col gap-4">
            <FormAlert>{state.error}</FormAlert>
            <input type="hidden" name="id" value={id} />
            <div className="flex justify-end gap-2">
              <AlertDialog.Cancel asChild>
                <Button type="button" variant="outline" className="h-11 px-4 text-base">
                  Keep event
                </Button>
              </AlertDialog.Cancel>
              <Button type="submit" variant="destructive" className="h-11 px-4 text-base" disabled={pending}>
                {pending ? "Cancelling…" : "Yes, cancel event"}
              </Button>
            </div>
          </form>
        </AlertDialog.Content>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  );
}
