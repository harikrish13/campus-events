import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { eventFormSchema, MEETING_URL_PATTERN } from "@/schemas/event";
import { PROOF_URL_PATTERN } from "@/schemas/host-application";

// T-EVT-01 (FR-09, FR-10, FR-40): friendly validation for the event form. The database
// repeats every rule (events_test.sql); this is the UX layer.

const area = { minLat: 35.262, maxLat: 35.352, minLng: -80.789, maxLng: -80.679 };
const schema = eventFormSchema(area);

const base = {
  title: "AI Innovation Summit",
  description: "Talks and demos.",
  categoryId: "3",
  date: "2026-12-10",
  startTime: "14:00",
  endTime: "16:00",
  eventType: "in_person",
  lat: "35.3071",
  lng: "-80.7337",
  roomNote: "Room 340",
  meetingUrl: "",
  visibility: "campus_only",
};

const errorsOf = (input: Record<string, string>) => {
  const r = schema.safeParse(input);
  return r.success ? {} : Object.fromEntries(r.error.issues.map((i) => [String(i.path[0]), i.message]));
};

describe("T-EVT-01: event form schema", () => {
  it("accepts a valid in-person event and drops the meeting link", () => {
    const r = schema.safeParse({ ...base, meetingUrl: "https://meet.example/x" });
    expect(r.success).toBe(true);
    if (r.success) {
      expect(r.data.lat).toBeCloseTo(35.3071);
      expect(r.data.meetingUrl).toBeNull();
      expect(r.data.categoryId).toBe(3);
    }
  });

  it("accepts an online event and drops pin + room note", () => {
    const r = schema.safeParse({ ...base, eventType: "online", meetingUrl: "https://meet.example/x" });
    expect(r.success).toBe(true);
    if (r.success) {
      expect(r.data.lat).toBeNull();
      expect(r.data.lng).toBeNull();
      expect(r.data.roomNote).toBeNull();
      expect(r.data.meetingUrl).toBe("https://meet.example/x");
    }
  });

  it("hybrid needs both a pin and a meeting link", () => {
    expect(errorsOf({ ...base, eventType: "hybrid" })).toHaveProperty("meetingUrl");
    expect(errorsOf({ ...base, eventType: "hybrid", lat: "", lng: "", meetingUrl: "https://m.example/1" })).toHaveProperty("location");
    expect(schema.safeParse({ ...base, eventType: "hybrid", meetingUrl: "https://m.example/1" }).success).toBe(true);
  });

  it("rejects end equal to or before start (US-06 AC2)", () => {
    expect(errorsOf({ ...base, endTime: "14:00" })).toHaveProperty("endTime");
    expect(errorsOf({ ...base, endTime: "13:59" })).toHaveProperty("endTime");
  });

  it("rejects an in-person event without a pin, or with a pin outside the event area (US-06 AC3)", () => {
    expect(errorsOf({ ...base, lat: "", lng: "" })).toHaveProperty("location");
    expect(errorsOf({ ...base, lat: "35.40" })).toHaveProperty("location");
    expect(errorsOf({ ...base, lng: "-80.60" })).toHaveProperty("location");
    expect(errorsOf({ ...base, lat: "not-a-number" })).toHaveProperty("location");
  });

  it("rejects non-https, userinfo and javascript: meeting links (US-06 AC3, FR-40)", () => {
    for (const url of ["http://meet.example/x", "javascript:alert(1)", "https://zoom.us@evil.example/j", "https:///x", "meet.example"]) {
      expect(errorsOf({ ...base, eventType: "online", meetingUrl: url }), url).toHaveProperty("meetingUrl");
    }
  });

  it("enforces lengths: title 120, description 2000, room note 200; title not blank", () => {
    expect(errorsOf({ ...base, title: "x".repeat(121) })).toHaveProperty("title");
    expect(errorsOf({ ...base, title: "  \t " })).toHaveProperty("title");
    expect(errorsOf({ ...base, description: "x".repeat(2001) })).toHaveProperty("description");
    expect(errorsOf({ ...base, roomNote: "x".repeat(201) })).toHaveProperty("roomNote");
    expect(schema.safeParse({ ...base, title: "x".repeat(120), description: "x".repeat(2000), roomNote: "x".repeat(200) }).success).toBe(true);
  });

  it("requires a category, a real date and HH:MM times, and known enum values", () => {
    expect(errorsOf({ ...base, categoryId: "" })).toHaveProperty("categoryId");
    expect(errorsOf({ ...base, date: "12/10/2026" })).toHaveProperty("date");
    expect(errorsOf({ ...base, date: "2026-02-30" })).toHaveProperty("date");
    expect(errorsOf({ ...base, startTime: "2pm" })).toHaveProperty("startTime");
    expect(errorsOf({ ...base, eventType: "party" })).toHaveProperty("eventType");
    expect(errorsOf({ ...base, visibility: "public" })).toHaveProperty("visibility");
  });

  it("meeting links use the same rule as proof links (M1-11)", () => {
    expect(MEETING_URL_PATTERN).toBe(PROOF_URL_PATTERN);
  });

  it("uses exactly the same pattern as the database CHECK on events.meeting_url (migration 6)", () => {
    const dir = join(process.cwd(), "supabase", "migrations");
    const sql = readdirSync(dir).map((f) => readFileSync(join(dir, f), "utf8")).join("\n");
    expect(sql).toContain(`meeting_url ~ '${MEETING_URL_PATTERN}'`);
  });
});
