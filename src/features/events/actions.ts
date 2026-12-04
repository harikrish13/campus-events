"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { getCurrentUser } from "@/features/auth/queries";
import { createClient } from "@/lib/supabase/server";
import { eventFormSchema, type EventFormValues } from "@/schemas/event";
import { EVENT_MESSAGES, eventErrorMessage } from "./errors";
import { checkFlyer } from "./flyer";
import { getEventFormContext, getOwnFlyerPath } from "./queries";
import { zonedTimeToUtc } from "./time";

// Event writes (P024). Zod gives friendly messages; the database decides: column grants
// + RLS (host role, own university, owner), CHECKs, and the migration-6 triggers (event
// area, flyer ownership, word filter, daily quota, no edits after cancel). All calls use
// the user's session — never a secret key (CLAUDE.md rule 5).

export type EventFormState = {
  error?: string;
  fieldErrors?: Partial<Record<string, string[]>>;
  values?: Record<string, string>;
};

const FIELDS = ["title", "description", "categoryId", "date", "startTime", "endTime", "eventType",
  "lat", "lng", "roomNote", "meetingUrl", "visibility"] as const;

const readValues = (fd: FormData) =>
  Object.fromEntries(FIELDS.map((k) => [k, typeof fd.get(k) === "string" ? (fd.get(k) as string) : ""]));

function toRow(v: EventFormValues, timeZone: string) {
  return {
    title: v.title,
    description: v.description,
    category_id: v.categoryId,
    starts_at: zonedTimeToUtc(v.date, v.startTime, timeZone).toISOString(),
    ends_at: zonedTimeToUtc(v.date, v.endTime, timeZone).toISOString(),
    event_type: v.eventType,
    lat: v.lat,
    lng: v.lng,
    room_note: v.roomNote,
    meeting_url: v.meetingUrl,
    visibility: v.visibility,
  };
}

/**
 * FR-13: check the file signature (not the name or browser type), then upload to the
 * host's own folder as {uid}/{uuid}.{ext}. The bucket repeats type/size limits and the
 * storage policy repeats host + folder + name rules.
 */
async function uploadFlyer(fd: FormData, userId: string): Promise<{ path?: string; error?: string }> {
  const file = fd.get("flyer");
  if (!(file instanceof File) || file.size === 0) return {};
  const bytes = new Uint8Array(await file.arrayBuffer());
  const checked = checkFlyer(file.size, bytes);
  if (!checked.ok) return { error: checked.error };
  const path = `${userId}/${randomUUID()}.${checked.type.ext}`;
  const supabase = await createClient();
  const { error } = await supabase.storage
    .from("flyers")
    .upload(path, bytes, { contentType: checked.type.contentType, upsert: false });
  if (error) return { error: EVENT_MESSAGES.flyer };
  return { path };
}

/** Best effort: the storage policy only allows deleting the owner's unattached files. */
async function removeFlyer(path: string) {
  const supabase = await createClient();
  await supabase.storage.from("flyers").remove([path]);
}

async function parse(fd: FormData) {
  const ctx = await getEventFormContext();
  if (!ctx) return { state: { error: EVENT_MESSAGES.generic } as EventFormState };
  const values = readValues(fd);
  const parsed = eventFormSchema(ctx.area).safeParse(values);
  if (!parsed.success) return { state: { fieldErrors: z.flattenError(parsed.error).fieldErrors, values } };
  return { data: parsed.data, timeZone: ctx.timeZone, values };
}

/** FR-09 / US-06: create an event (host role and university are enforced by the database). */
export async function createEvent(_prev: EventFormState, formData: FormData): Promise<EventFormState> {
  const user = await getCurrentUser();
  if (!user) return { error: EVENT_MESSAGES.generic };
  const p = await parse(formData);
  if (!p.data) return p.state;

  const flyer = await uploadFlyer(formData, user.id);
  if (flyer.error) return { fieldErrors: { flyer: [flyer.error] }, values: p.values };

  const supabase = await createClient();
  const { error } = await supabase.from("events").insert({ ...toRow(p.data, p.timeZone), flyer_path: flyer.path ?? null });
  if (error) {
    if (flyer.path) await removeFlyer(flyer.path); // not attached, so the owner may delete it
    return { error: eventErrorMessage(error), values: p.values };
  }
  revalidatePath("/host/events");
  redirect("/host/events");
}

/** FR-11 / US-07: edit one of the caller's own events (RLS: owner only; D-057: not cancelled). */
export async function updateEvent(_prev: EventFormState, formData: FormData): Promise<EventFormState> {
  const user = await getCurrentUser();
  const id = z.uuid().safeParse(formData.get("id"));
  if (!user || !id.success) return { error: EVENT_MESSAGES.notAvailable };
  const p = await parse(formData);
  if (!p.data) return p.state;

  const oldFlyer = await getOwnFlyerPath(id.data);
  const flyer = await uploadFlyer(formData, user.id);
  if (flyer.error) return { fieldErrors: { flyer: [flyer.error] }, values: p.values };

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("events")
    .update({ ...toRow(p.data, p.timeZone), ...(flyer.path ? { flyer_path: flyer.path } : {}) })
    .eq("id", id.data)
    .select("id");
  if (error || !data?.length) {
    if (flyer.path) await removeFlyer(flyer.path);
    return { error: error ? eventErrorMessage(error) : EVENT_MESSAGES.notAvailable, values: p.values };
  }
  if (flyer.path && oldFlyer) await removeFlyer(oldFlyer); // replaced, now unattached
  revalidatePath("/host/events");
  redirect("/host/events");
}

/** FR-11: cancel (status → cancelled; the database refuses re-publishing and later edits). */
export async function cancelEvent(_prev: EventFormState, formData: FormData): Promise<EventFormState> {
  const id = z.uuid().safeParse(formData.get("id"));
  if (!id.success) return { error: EVENT_MESSAGES.notAvailable };
  const supabase = await createClient();
  const { data, error } = await supabase.from("events").update({ status: "cancelled" }).eq("id", id.data).select("id");
  if (error) return { error: eventErrorMessage(error) };
  if (!data?.length) return { error: EVENT_MESSAGES.notAvailable };
  revalidatePath("/host/events");
  redirect("/host/events");
}
