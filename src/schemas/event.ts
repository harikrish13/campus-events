import { z } from "zod";
import { HTTPS_URL_PATTERN } from "./url";

// Event form (FR-09, FR-10, FR-40; ui-design §4.4). Friendly validation only — the
// database repeats every rule (CHECKs, event-area / flyer / word-filter triggers).

/** Meeting links follow the same rule as proof links (M1-11; DB CHECK in migration 6). */
export const MEETING_URL_PATTERN = HTTPS_URL_PATTERN;

export const EVENT_TYPES = ["in_person", "online", "hybrid"] as const;
export const VISIBILITIES = ["campus_only", "open"] as const;
export type EventType = (typeof EVENT_TYPES)[number];
export type Visibility = (typeof VISIBILITIES)[number];

export const EVENT_TYPE_LABELS: Record<EventType, string> = { in_person: "In person", online: "Online", hybrid: "Hybrid" };
export const VISIBILITY_LABELS: Record<Visibility, string> = { campus_only: "Campus only", open: "Open to all" };

export type EventArea = { minLat: number; maxLat: number; minLng: number; maxLng: number };

export const EVENT_FIELD_MESSAGES = {
  endAfterStart: "End time must be after the start time.",
  pinRequired: "Place a pin on the map.",
  pinOutside: "The pin must be inside the event area.",
  meetingUrl: "Add a full https:// meeting link.",
} as const;

const requiredText = (max: number, label: string) =>
  z.string().trim().min(1, `Enter ${label}.`).max(max, `Use at most ${max} characters.`);
const optionalText = (max: number) => z.string().trim().max(max, `Use at most ${max} characters.`);

const isRealDate = (s: string) => {
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
};
const coord = z
  .string()
  .trim()
  .transform((s) => (s === "" ? null : Number(s)));

/** Builds the schema for one university's event area (the pin rule needs it). */
export function eventFormSchema(area: EventArea) {
  return z
    .object({
      title: requiredText(120, "a title"),
      description: optionalText(2000),
      categoryId: z.string().regex(/^[1-9][0-9]*$/, "Choose a category.").transform(Number),
      date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Enter a date.").refine(isRealDate, "Enter a real date."),
      startTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Enter a start time."),
      endTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Enter an end time."),
      eventType: z.enum(EVENT_TYPES, { error: "Choose how people attend." }),
      lat: coord,
      lng: coord,
      roomNote: optionalText(200),
      meetingUrl: optionalText(500),
      visibility: z.enum(VISIBILITIES, { error: "Choose who can see the event." }),
    })
    .superRefine((v, ctx) => {
      // Single-day events in the form: "HH:MM" strings compare correctly.
      if (v.endTime <= v.startTime) {
        ctx.addIssue({ code: "custom", path: ["endTime"], message: EVENT_FIELD_MESSAGES.endAfterStart });
      }
      if (v.eventType !== "online") {
        const { lat, lng } = v;
        if (lat === null || lng === null || !Number.isFinite(lat) || !Number.isFinite(lng)) {
          ctx.addIssue({ code: "custom", path: ["location"], message: EVENT_FIELD_MESSAGES.pinRequired });
        } else if (lat < area.minLat || lat > area.maxLat || lng < area.minLng || lng > area.maxLng) {
          ctx.addIssue({ code: "custom", path: ["location"], message: EVENT_FIELD_MESSAGES.pinOutside });
        }
      }
      if (v.eventType !== "in_person" && !new RegExp(MEETING_URL_PATTERN).test(v.meetingUrl)) {
        ctx.addIssue({ code: "custom", path: ["meetingUrl"], message: EVENT_FIELD_MESSAGES.meetingUrl });
      }
    })
    .transform((v) => {
      const physical = v.eventType !== "online";
      return {
        title: v.title,
        description: v.description,
        categoryId: v.categoryId,
        date: v.date,
        startTime: v.startTime,
        endTime: v.endTime,
        eventType: v.eventType,
        visibility: v.visibility,
        lat: physical ? v.lat : null,
        lng: physical ? v.lng : null,
        roomNote: physical && v.roomNote !== "" ? v.roomNote : null,
        meetingUrl: v.eventType !== "in_person" ? v.meetingUrl : null,
      };
    });
}

export type EventFormValues = z.output<ReturnType<typeof eventFormSchema>>;
