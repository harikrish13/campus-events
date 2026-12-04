"use client";

import { Dialog } from "radix-ui";
import { useActionState, useState } from "react";
import { Button } from "@/components/ui/button";
import { FormAlert } from "@/features/auth/components/field";
import { approveApplication, rejectApplication, type HostFormState } from "../actions";
import { TextareaField } from "./textarea-field";

/** Approve / Reject… for one pending application (ui-design §4.6). The RPCs decide. */
export function DecisionControls({ id, orgName }: { id: string; orgName: string }) {
  const [approveState, approveAction, approving] = useActionState<HostFormState, FormData>(approveApplication, {});
  return (
    <div className="flex flex-col gap-2">
      <FormAlert>{approveState.error}</FormAlert>
      <div className="flex flex-wrap gap-2">
        <form action={approveAction}>
          <input type="hidden" name="id" value={id} />
          <Button type="submit" className="h-11 px-4 text-base" disabled={approving} aria-describedby={`app-${id}-title`}>
            {approving ? "Approving…" : "Approve"}
          </Button>
        </form>
        <RejectDialog id={id} orgName={orgName} />
      </div>
    </div>
  );
}

function RejectDialog({ id, orgName }: { id: string; orgName: string }) {
  const [open, setOpen] = useState(false);
  const [state, formAction, pending] = useActionState<HostFormState, FormData>(async (prev, formData) => {
    const result = await rejectApplication(prev, formData);
    if (result.done) setOpen(false); // close only after a successful decision; errors stay in the dialog
    return result;
  }, {});

  return (
    <Dialog.Root open={open} onOpenChange={setOpen}>
      <Dialog.Trigger asChild>
        <Button type="button" variant="outline" className="h-11 px-4 text-base" aria-describedby={`app-${id}-title`}>
          Reject…
        </Button>
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 bg-black/40" />
        <Dialog.Content className="fixed top-1/2 left-1/2 w-[min(92vw,28rem)] -translate-x-1/2 -translate-y-1/2 rounded-xl border bg-background p-6 shadow-lg">
          <Dialog.Title className="text-lg font-semibold">Reject application</Dialog.Title>
          <Dialog.Description className="mt-1 mb-4 text-sm text-muted-foreground">
            {orgName} — the applicant will see your reason.
          </Dialog.Description>
          <form action={formAction} className="flex flex-col gap-4" noValidate>
            <FormAlert>{state.error}</FormAlert>
            <input type="hidden" name="id" value={id} />
            <TextareaField id={`reason-${id}`} name="reason" label="Reason" required maxLength={500}
              defaultValue={state.values?.reason} errors={state.fieldErrors?.reason} />
            <div className="flex justify-end gap-2">
              <Dialog.Close asChild>
                <Button type="button" variant="outline" className="h-11 px-4 text-base">
                  Cancel
                </Button>
              </Dialog.Close>
              <Button type="submit" variant="destructive" className="h-11 px-4 text-base" disabled={pending}>
                {pending ? "Rejecting…" : "Reject application"}
              </Button>
            </div>
          </form>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
