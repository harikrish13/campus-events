"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireUser } from "@/features/auth/require-user";
import { createClient } from "@/lib/supabase/server";
import { MODERATION_MESSAGES, moderationErrorMessage } from "./errors";

// Moderator Hide / Remove / Restore on an event (D-041, D-044, D-047, D-048). The
// moderate_content RPC re-checks everything (role + university, own/admin content, state,
// reason) and writes the audit row; the UI only decides whether to show the buttons.

export type ModerationState = { error?: string; fieldErrors?: { reason?: string[] }; done?: boolean };

const input = z.object({
  id: z.uuid(),
  action: z.enum(["hide", "remove", "restore"]),
  reason: z.string().trim().min(1, MODERATION_MESSAGES.reasonRequired).max(500, "Use at most 500 characters."),
});

export async function moderateEvent(_prev: ModerationState, formData: FormData): Promise<ModerationState> {
  await requireUser();
  const parsed = input.safeParse({ id: formData.get("id"), action: formData.get("action"), reason: formData.get("reason") });
  if (!parsed.success) {
    const fe = z.flattenError(parsed.error).fieldErrors;
    return fe.reason ? { fieldErrors: { reason: fe.reason } } : { error: MODERATION_MESSAGES.notAvailable };
  }
  const supabase = await createClient();
  const { error } = await supabase.rpc("moderate_content", {
    p_target: "event",
    p_id: parsed.data.id,
    p_action: parsed.data.action,
    p_reason: parsed.data.reason,
  });
  if (error) return { error: moderationErrorMessage(error) };
  revalidatePath(`/events/${parsed.data.id}`);
  revalidatePath("/");
  return { done: true };
}
