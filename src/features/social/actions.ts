"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireUser } from "@/features/auth/require-user";
import { createClient } from "@/lib/supabase/server";

// Likes and saves (FR-20, FR-17). The database decides: PK = one per user per event,
// RLS = only events the user may see + can_write() (suspended users can't toggle, D-024),
// trigger = no new like/save on a cancelled event (D-061), like_count by trigger (T-SOC-04).

export type ToggleState = { on: boolean; error?: string };

const SOCIAL_MESSAGES = {
  cancelled: "This event was cancelled.",
  notAvailable: "Event not available.",
  generic: "Something went wrong. Please try again.",
} as const;

const input = z.object({ eventId: z.uuid(), on: z.enum(["true", "false"]).transform((v) => v === "true") });

async function toggle(table: "event_likes" | "event_saves", prev: ToggleState, formData: FormData): Promise<ToggleState> {
  const user = await requireUser();
  const parsed = input.safeParse({ eventId: formData.get("eventId"), on: formData.get("on") });
  if (!parsed.success) return { ...prev, error: SOCIAL_MESSAGES.notAvailable };
  const { eventId, on } = parsed.data;
  const supabase = await createClient();

  if (on) {
    const { error } = await supabase.from(table).insert({ event_id: eventId });
    // 23505: already liked/saved (e.g. a second tab) — the end state is what was asked.
    if (error && error.code !== "23505") {
      if (error.code === "CP007") return { on: false, error: SOCIAL_MESSAGES.cancelled };
      if (error.code === "42501") return { on: false, error: SOCIAL_MESSAGES.notAvailable };
      return { ...prev, error: SOCIAL_MESSAGES.generic };
    }
  } else {
    const { error } = await supabase.from(table).delete().eq("user_id", user.id).eq("event_id", eventId);
    if (error) return { ...prev, error: SOCIAL_MESSAGES.generic };
  }
  revalidatePath(`/events/${eventId}`);
  revalidatePath("/saved");
  return { on };
}

export async function toggleLike(prev: ToggleState, formData: FormData): Promise<ToggleState> {
  return toggle("event_likes", prev, formData);
}

export async function toggleSave(prev: ToggleState, formData: FormData): Promise<ToggleState> {
  return toggle("event_saves", prev, formData);
}
