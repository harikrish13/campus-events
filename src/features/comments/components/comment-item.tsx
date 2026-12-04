"use client";

import { AlertDialog } from "radix-ui";
import { useActionState, useState } from "react";
import { Button } from "@/components/ui/button";
import { FormAlert } from "@/features/auth/components/field";
import { TextareaField } from "@/features/hosts/components/textarea-field";
import { ModerationControls } from "@/features/moderation/components/moderation-controls";
import { deleteComment, editComment, type CommentFormState } from "../actions";
import type { CommentNode } from "../queries";
import { CommentForm } from "./comment-forms";

// One question or reply (ui-design §4.3): author, Host badge, plain-text body (FR-40), and
// the controls this viewer may use — the database re-checks every one of them.

const small = "h-11 px-3 text-sm";

function DeleteButton({ id, eventId }: { id: string; eventId: string }) {
  const [open, setOpen] = useState(false);
  // The dialog closes from the action's result: wrapping the submit button in
  // AlertDialog.Action unmounted the form before the browser submitted it (P026 E2E).
  const [state, formAction, pending] = useActionState<CommentFormState, FormData>(async (prev, fd) => {
    const result = await deleteComment(prev, fd);
    setOpen(false);
    return result;
  }, {});
  return (
    <>
      <AlertDialog.Root open={open} onOpenChange={setOpen}>
        <AlertDialog.Trigger asChild>
          <Button type="button" variant="outline" className={small}>Delete</Button>
        </AlertDialog.Trigger>
        <AlertDialog.Portal>
          <AlertDialog.Overlay className="fixed inset-0 bg-black/40" />
          <AlertDialog.Content className="fixed top-1/2 left-1/2 w-[min(92vw,26rem)] -translate-x-1/2 -translate-y-1/2 rounded-xl border bg-background p-6 shadow-lg">
            <AlertDialog.Title className="text-lg font-semibold">Delete this comment?</AlertDialog.Title>
            <AlertDialog.Description className="mt-1 mb-4 text-sm text-muted-foreground">
              Deleting a question also deletes the host&apos;s reply to it. This can&apos;t be undone.
            </AlertDialog.Description>
            <form action={formAction} className="flex justify-end gap-2">
              <input type="hidden" name="id" value={id} />
              <input type="hidden" name="eventId" value={eventId} />
              <AlertDialog.Cancel asChild>
                <Button type="button" variant="outline" className="h-11 px-4 text-base">Keep it</Button>
              </AlertDialog.Cancel>
              <Button type="submit" variant="destructive" className="h-11 px-4 text-base" disabled={pending}>
                {pending ? "Deleting…" : "Yes, delete"}
              </Button>
            </form>
          </AlertDialog.Content>
        </AlertDialog.Portal>
      </AlertDialog.Root>
      <FormAlert>{state.error}</FormAlert>
    </>
  );
}

function EditForm({ comment, eventId, onClose }: { comment: CommentNode; eventId: string; onClose: () => void }) {
  const [state, formAction, pending] = useActionState<CommentFormState, FormData>(async (prev, fd) => {
    const result = await editComment(prev, fd);
    if (result.done) onClose();
    return result;
  }, {});
  return (
    <form action={formAction} className="flex flex-col gap-2" noValidate>
      <FormAlert>{state.error}</FormAlert>
      <input type="hidden" name="id" value={comment.id} />
      <input type="hidden" name="eventId" value={eventId} />
      <TextareaField id={`edit-${comment.id}`} name="body" label="Edit your comment" required maxLength={500} rows={3}
        defaultValue={state.values?.body ?? comment.body} errors={state.fieldErrors?.body} />
      <div className="flex gap-2">
        <Button type="submit" className={small} disabled={pending}>{pending ? "Saving…" : "Save"}</Button>
        <Button type="button" variant="outline" className={small} onClick={onClose}>Cancel</Button>
      </div>
    </form>
  );
}

export function CommentItem({
  comment,
  eventId,
  canReply,
  canModerate,
  timeZone,
}: {
  comment: CommentNode;
  eventId: string;
  canReply: boolean;
  canModerate: boolean;
  timeZone: string;
}) {
  const [editing, setEditing] = useState(false);
  const [replying, setReplying] = useState(false);
  const when = new Intl.DateTimeFormat("en-US", { timeZone, month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })
    .format(new Date(comment.createdAt));
  const visible = comment.moderation === "visible";

  return (
    <div className="flex flex-col gap-2">
      <p className="flex flex-wrap items-center gap-2 text-sm">
        <span className="font-medium">{comment.authorName}</span>
        {comment.isHostReply && (
          <span className="rounded-md border border-primary px-1.5 py-0.5 text-xs font-semibold text-primary">Host</span>
        )}
        <span className="text-muted-foreground">{when}</span>
        {!visible && (
          <span className="rounded-md border border-amber-700 px-1.5 py-0.5 text-xs font-medium text-amber-800">
            {comment.moderation === "hidden" ? "Hidden by a moderator" : "Removed by a moderator"}
          </span>
        )}
      </p>
      {editing ? (
        <EditForm comment={comment} eventId={eventId} onClose={() => setEditing(false)} />
      ) : (
        <p className="whitespace-pre-wrap break-words">{comment.body}</p>
      )}
      <div className="flex flex-wrap items-start gap-2">
        {canReply && !replying && (
          <Button type="button" variant="outline" className={small} onClick={() => setReplying(true)}>Reply</Button>
        )}
        {comment.isMine && visible && !editing && (
          <>
            <Button type="button" variant="outline" className={small} onClick={() => setEditing(true)}>Edit</Button>
            <DeleteButton id={comment.id} eventId={eventId} />
          </>
        )}
        {canModerate && <ModerationControls target="comment" id={comment.id} eventId={eventId} moderation={comment.moderation} />}
      </div>
      {replying && (
        <div className="flex flex-col gap-2 border-l-2 pl-3">
          <CommentForm eventId={eventId} parentId={comment.id} label="Your reply" submitLabel="Post reply" onDone={() => setReplying(false)} />
          <Button type="button" variant="ghost" className={`${small} self-start`} onClick={() => setReplying(false)}>Cancel reply</Button>
        </div>
      )}
    </div>
  );
}
