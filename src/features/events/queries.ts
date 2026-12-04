import { getCurrentUser } from "@/features/auth/queries";
import { createClient } from "@/lib/supabase/server";
import type { EventArea, EventType, Visibility } from "@/schemas/event";
import type { Database } from "@/types/database";
import { encodeCursor, type FeedCursor } from "./cursor";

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

// ---------------------------------------------------------------------------
// Feed, search, detail, saved (P025). list_events is SECURITY INVOKER (D-060): RLS decides
// which events exist for this user; the function narrows to published, visible, not ended.
// ---------------------------------------------------------------------------

export const FEED_PAGE_SIZE = 20;

export type FeedFilters = { q?: string | null; categoryId?: number | null; from?: string | null; to?: string | null };

export type FeedItem = {
  id: string;
  title: string;
  startsAt: string;
  endsAt: string;
  timeZone: string;
  eventType: EventType;
  visibility: Visibility;
  status: EventStatus;
  categoryName: string;
  hostName: string;
  roomNote: string | null;
  flyerUrl: string | null;
  liked: boolean;
  saved: boolean;
};

type EventRow = Database["public"]["Tables"]["events"]["Row"];

/** Adds host names, categories, time zones, the viewer's likes/saves and signed flyer URLs. */
async function enrich(rows: EventRow[], userId: string): Promise<FeedItem[]> {
  if (rows.length === 0) return [];
  const supabase = await createClient();
  const ids = rows.map((r) => r.id);
  const [hosts, cats, unis, likes, saves, urls] = await Promise.all([
    supabase.from("profiles").select("id, display_name").in("id", [...new Set(rows.map((r) => r.host_id))]),
    supabase.from("categories").select("id, name"),
    supabase.from("universities").select("id, timezone").in("id", [...new Set(rows.map((r) => r.university_id))]),
    supabase.from("event_likes").select("event_id").eq("user_id", userId).in("event_id", ids),
    supabase.from("event_saves").select("event_id").eq("user_id", userId).in("event_id", ids),
    signFlyers(rows.flatMap((r) => (r.flyer_path ? [r.flyer_path] : []))),
  ]);
  const hostName = new Map((hosts.data ?? []).map((h) => [h.id, h.display_name]));
  const catName = new Map((cats.data ?? []).map((c) => [c.id, c.name]));
  const tz = new Map((unis.data ?? []).map((u) => [u.id, u.timezone]));
  const liked = new Set((likes.data ?? []).map((l) => l.event_id));
  const saved = new Set((saves.data ?? []).map((s) => s.event_id));
  return rows.map((r) => ({
    id: r.id,
    title: r.title,
    startsAt: r.starts_at,
    endsAt: r.ends_at,
    timeZone: tz.get(r.university_id) ?? "America/New_York",
    eventType: r.event_type,
    visibility: r.visibility,
    status: r.status,
    categoryName: catName.get(r.category_id) ?? "Other",
    hostName: hostName.get(r.host_id) ?? "Host",
    roomNote: r.room_note,
    flyerUrl: r.flyer_path ? (urls.get(r.flyer_path) ?? null) : null,
    liked: liked.has(r.id),
    saved: saved.has(r.id),
  }));
}

/** FR-14 / FR-15: one page of the feed or of search results, plus the cursor for "Load more". */
export async function listFeed(
  filters: FeedFilters,
  after: FeedCursor | null,
): Promise<{ items: FeedItem[]; nextCursor: string | null; error: boolean }> {
  const user = await getCurrentUser();
  if (!user) return { items: [], nextCursor: null, error: true };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("list_events", {
    p_q: filters.q ?? undefined,
    p_category: filters.categoryId ?? undefined,
    p_from: filters.from ?? undefined,
    p_to: filters.to ?? undefined,
    p_after_starts: after?.startsAt,
    p_after_id: after?.id,
    p_limit: FEED_PAGE_SIZE + 1, // one extra row tells us whether there is a next page
  });
  if (error) return { items: [], nextCursor: null, error: true };
  const rows = (data ?? []) as EventRow[];
  const page = rows.slice(0, FEED_PAGE_SIZE);
  const last = page[page.length - 1];
  const nextCursor = rows.length > FEED_PAGE_SIZE && last ? encodeCursor({ startsAt: last.starts_at, id: last.id }) : null;
  return { items: await enrich(page, user.id), nextCursor, error: false };
}

export type EventDetail = FeedItem & {
  description: string;
  lat: number | null;
  lng: number | null;
  meetingUrl: string | null;
  likeCount: number;
  moderation: ModerationState;
  canModerate: boolean;
  isHost: boolean;
};

/** Moderator of the event's university, or admin (UI only — moderate_content re-checks). */
async function canModerate(userId: string, universityId: string): Promise<boolean> {
  const supabase = await createClient();
  const { data } = await supabase.from("user_roles").select("role, university_id").eq("user_id", userId);
  return (data ?? []).some((r) => r.role === "admin" || (r.role === "moderator" && r.university_id === universityId));
}

/**
 * FR-12 / US-04: one event the user may see (RLS), or null — missing and not-visible
 * events are indistinguishable to the caller (I5).
 */
export async function getEventDetail(id: string): Promise<EventDetail | null> {
  const user = await getCurrentUser();
  if (!user) return null;
  const supabase = await createClient();
  const { data: row } = await supabase.from("events").select("*").eq("id", id).maybeSingle();
  if (!row) return null;
  const [[item], mod] = await Promise.all([enrich([row], user.id), canModerate(user.id, row.university_id)]);
  return {
    ...item,
    description: row.description,
    lat: row.lat,
    lng: row.lng,
    meetingUrl: row.meeting_url,
    likeCount: row.like_count,
    moderation: row.moderation,
    canModerate: mod,
    isHost: row.host_id === user.id,
  };
}

/** FR-17 / US-10 AC3: saved events the user may still see — upcoming first, then past. */
export async function getSavedEvents(): Promise<{ upcoming: FeedItem[]; past: FeedItem[]; error: boolean }> {
  const user = await getCurrentUser();
  if (!user) return { upcoming: [], past: [], error: true };
  const supabase = await createClient();
  const { data: saves, error } = await supabase.from("event_saves").select("event_id").eq("user_id", user.id);
  if (error) return { upcoming: [], past: [], error: true };
  const ids = (saves ?? []).map((s) => s.event_id);
  if (ids.length === 0) return { upcoming: [], past: [], error: false };
  const { data: rows, error: e2 } = await supabase.from("events").select("*").in("id", ids);
  if (e2) return { upcoming: [], past: [], error: true };
  const items = await enrich(rows ?? [], user.id);
  const now = Date.now();
  const upcoming = items.filter((i) => new Date(i.endsAt).getTime() > now).sort((a, b) => a.startsAt.localeCompare(b.startsAt));
  const past = items.filter((i) => new Date(i.endsAt).getTime() <= now).sort((a, b) => b.startsAt.localeCompare(a.startsAt));
  return { upcoming, past, error: false };
}

/** Categories for the explore filter. */
export async function getCategories(): Promise<{ id: number; name: string }[]> {
  const supabase = await createClient();
  const { data } = await supabase.from("categories").select("id, name").order("id");
  return data ?? [];
}
