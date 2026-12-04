import { getCurrentUser } from "@/features/auth/queries";
import { createClient } from "@/lib/supabase/server";
import type { EventArea, EventType, Visibility } from "@/schemas/event";
import type { Database } from "@/types/database";

// Event reads (P024). All run with the user's session: RLS (can_view_event, host branch)
// decides the rows, and the storage SELECT policy decides who gets a flyer URL.

/** FR-13 / ADR-006: signed flyer URLs live 5 minutes and are created per render. */
export const FLYER_URL_SECONDS = 300;

type EventStatus = Database["public"]["Enums"]["event_status"];
type ModerationState = Database["public"]["Enums"]["moderation_state"];

export type EventFormContext = {
  categories: { id: number; name: string }[];
  area: EventArea;
  center: { lat: number; lng: number };
  timeZone: string;
  universityName: string;
};

/** Categories + the caller's university event area, centre and time zone (form setup). */
export async function getEventFormContext(): Promise<EventFormContext | null> {
  const user = await getCurrentUser();
  if (!user) return null;
  const supabase = await createClient();
  const [{ data: profile }, { data: categories }] = await Promise.all([
    supabase
      .from("profiles")
      .select(
        "universities ( name, timezone, event_min_lat, event_max_lat, event_min_lng, event_max_lng, center_lat, center_lng )",
      )
      .eq("id", user.id)
      .maybeSingle(),
    supabase.from("categories").select("id, name").order("id"),
  ]);
  const u = profile?.universities;
  if (!u || !categories) return null;
  return {
    categories,
    area: { minLat: u.event_min_lat, maxLat: u.event_max_lat, minLng: u.event_min_lng, maxLng: u.event_max_lng },
    center: { lat: u.center_lat, lng: u.center_lng },
    timeZone: u.timezone,
    universityName: u.name,
  };
}

/** Signed URLs for flyer paths the caller may read; unreadable paths map to null. */
async function signFlyers(paths: string[]): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  if (paths.length === 0) return out;
  const supabase = await createClient();
  const { data } = await supabase.storage.from("flyers").createSignedUrls(paths, FLYER_URL_SECONDS);
  for (const row of data ?? []) if (row.path && row.signedUrl && !row.error) out.set(row.path, row.signedUrl);
  return out;
}

export type MyEvent = {
  id: string;
  title: string;
  startsAt: string;
  endsAt: string;
  eventType: EventType;
  visibility: Visibility;
  status: EventStatus;
  moderation: ModerationState;
  categoryName: string;
  roomNote: string | null;
  flyerUrl: string | null;
};

/** FR-37 / US-07 AC3: the host's own events, including hidden and cancelled ones. */
export async function getMyEvents(): Promise<{ data: MyEvent[]; error: boolean }> {
  const user = await getCurrentUser();
  if (!user) return { data: [], error: true };
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("events")
    .select("id, title, starts_at, ends_at, event_type, visibility, status, moderation, room_note, flyer_path, categories ( name )")
    .eq("host_id", user.id)
    .order("starts_at", { ascending: false })
    .order("id");
  if (error) return { data: [], error: true };
  const urls = await signFlyers((data ?? []).flatMap((e) => (e.flyer_path ? [e.flyer_path] : [])));
  return {
    error: false,
    data: (data ?? []).map((e) => ({
      id: e.id,
      title: e.title,
      startsAt: e.starts_at,
      endsAt: e.ends_at,
      eventType: e.event_type,
      visibility: e.visibility,
      status: e.status,
      moderation: e.moderation,
      categoryName: e.categories?.name ?? "Other",
      roomNote: e.room_note,
      flyerUrl: e.flyer_path ? (urls.get(e.flyer_path) ?? null) : null,
    })),
  };
}

export type EditableEvent = {
  id: string;
  title: string;
  description: string;
  categoryId: number;
  startsAt: string;
  endsAt: string;
  eventType: EventType;
  visibility: Visibility;
  status: EventStatus;
  lat: number | null;
  lng: number | null;
  roomNote: string | null;
  meetingUrl: string | null;
  flyerUrl: string | null;
};

/** One of the caller's OWN events for the edit form, or null ("Event not available"). */
export async function getEventForEdit(id: string): Promise<EditableEvent | null> {
  const user = await getCurrentUser();
  if (!user) return null;
  const supabase = await createClient();
  const { data: e } = await supabase
    .from("events")
    .select("id, title, description, category_id, starts_at, ends_at, event_type, visibility, status, lat, lng, room_note, meeting_url, flyer_path")
    .eq("id", id)
    .eq("host_id", user.id)
    .maybeSingle();
  if (!e) return null;
  const urls = await signFlyers(e.flyer_path ? [e.flyer_path] : []);
  return {
    id: e.id,
    title: e.title,
    description: e.description,
    categoryId: e.category_id,
    startsAt: e.starts_at,
    endsAt: e.ends_at,
    eventType: e.event_type,
    visibility: e.visibility,
    status: e.status,
    lat: e.lat,
    lng: e.lng,
    roomNote: e.room_note,
    meetingUrl: e.meeting_url,
    flyerUrl: e.flyer_path ? (urls.get(e.flyer_path) ?? null) : null,
  };
}

/** The current flyer path of one of the caller's events (used when replacing it). */
export async function getOwnFlyerPath(id: string): Promise<string | null> {
  const user = await getCurrentUser();
  if (!user) return null;
  const supabase = await createClient();
  const { data } = await supabase.from("events").select("flyer_path").eq("id", id).eq("host_id", user.id).maybeSingle();
  return data?.flyer_path ?? null;
}
