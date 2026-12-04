"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireUser } from "@/features/auth/require-user";
import { createClient } from "@/lib/supabase/server";
import { commentBodySchema } from "@/schemas/comment";
import { COMMENT_MESSAGES, commentErrorMessage } from "./errors";

// Q&A writes (P026). Zod gives friendly messages; the database decides everything else:
// RLS (event visible, own rows, can_write), column grants (event_id, parent_comment_id, body;
// body-only updates), and triggers — reply rules + is_host_reply (D-023, M1-04), word filter
// (FR-24), 30/day + 10 s burst (FR-25), no new comments on cancelled events (D-064), no
// deleting a question while a reply under it is hidden/removed (D-045).

export type CommentFormState = { error?: string; fieldErrors?: { body?: string[] }; done?: boolean; values?: { body: string } };

const ids = z.object({ eventId: z.uuid(), parentId: z.uuid().nullable() });
const text = (fd: FormData, k: string) => (typeof fd.get(k) === "string" ? (fd.get(k) as string) : "");

/** Ask a question, or (host only — the database checks) reply to one. */
export async function postComment(_prev: CommentFormState, formData: FormData): Promise<CommentFormState> {
  await requireUser();
  const raw = text(formData, "body");
  const parsedIds = ids.safeParse({ eventId: formData.get("eventId"), parentId: formData.get("parentId") || null });
  if (!parsedIds.success) return { error: COMMENT_MESSAGES.notAvailable, values: { body: raw } };
  const body = commentBodySchema.safeParse(raw);
  if (!body.success) return { fieldErrors: { body: z.flattenError(body.error).formErrors }, values: { body: raw } };

  const supabase = await createClient();
  const { eventId, parentId } = parsedIds.data;
  const { error } = await supabase
    .from("comments")
    .insert({ event_id: eventId, body: body.data, ...(parentId ? { parent_comment_id: parentId } : {}) });
  if (error) return { error: commentErrorMessage(error), values: { body: raw } };
  revalidatePath(`/events/${eventId}`);
  return { done: true };
}

/** Edit the text of your own visible comment (body-only grant; RLS: own + visible, D-067). */
export async function editComment(_prev: CommentFormState, formData: FormData): Promise<CommentFormState> {
  const user = await requireUser();
  const raw = text(formData, "body");
  const parsed = z.object({ id: z.uuid(), eventId: z.uuid() }).safeParse({ id: formData.get("id"), eventId: formData.get("eventId") });
  if (!parsed.success) return { error: COMMENT_MESSAGES.notAvailable, values: { body: raw } };
  const body = commentBodySchema.safeParse(raw);
  if (!body.success) return { fieldErrors: { body: z.flattenError(body.error).formErrors }, values: { body: raw } };

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("comments")
    .update({ body: body.data })
    .eq("id", parsed.data.id)
    .eq("author_id", user.id)
    .select("id");
  if (error) return { error: commentErrorMessage(error), values: { body: raw } };
  if (!data?.length) return { error: COMMENT_MESSAGES.questionNotAvailable, values: { body: raw } };
  revalidatePath(`/events/${parsed.data.eventId}`);
  return { done: true };
}

/** Delete your own visible comment. Blocked deletes show the neutral message (D-042, D-045). */
export async function deleteComment(_prev: CommentFormState, formData: FormData): Promise<CommentFormState> {
  const user = await requireUser();
  const parsed = z.object({ id: z.uuid(), eventId: z.uuid() }).safeParse({ id: formData.get("id"), eventId: formData.get("eventId") });
  if (!parsed.success) return { error: COMMENT_MESSAGES.cantDelete };
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("comments")
    .delete()
    .eq("id", parsed.data.id)
    .eq("author_id", user.id)
    .select("id");
  if (error) return { error: commentErrorMessage(error) };
  if (!data?.length) return { error: COMMENT_MESSAGES.cantDelete }; // e.g. hidden by a moderator meanwhile
  revalidatePath(`/events/${parsed.data.eventId}`);
  return { done: true };
}
