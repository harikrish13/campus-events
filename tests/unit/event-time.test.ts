import { describe, expect, it } from "vitest";
import { formatEventWhen, utcToZonedParts, zonedTimeToUtc } from "@/features/events/time";

// NFR-09: times are stored in UTC and entered/shown in the university's time zone.
const NY = "America/New_York";

describe("event time zone conversion (NFR-09)", () => {
  it("converts Eastern wall-clock time to UTC in winter (EST, UTC-5) and summer (EDT, UTC-4)", () => {
    expect(zonedTimeToUtc("2026-12-04", "14:00", NY).toISOString()).toBe("2026-12-04T19:00:00.000Z");
    expect(zonedTimeToUtc("2026-07-04", "14:00", NY).toISOString()).toBe("2026-07-04T18:00:00.000Z");
  });

  it("handles the DST change days", () => {
    // 8 Mar 2026: 02:00 EST → 03:00 EDT. 01:30 is EST, 03:30 is EDT.
    expect(zonedTimeToUtc("2026-03-08", "01:30", NY).toISOString()).toBe("2026-03-08T06:30:00.000Z");
    expect(zonedTimeToUtc("2026-03-08", "03:30", NY).toISOString()).toBe("2026-03-08T07:30:00.000Z");
    // 1 Nov 2026: 02:00 EDT → 01:00 EST. 23:00 is EST.
    expect(zonedTimeToUtc("2026-11-01", "23:00", NY).toISOString()).toBe("2026-11-02T04:00:00.000Z");
  });

  it("round-trips UTC back to Eastern date and time for the edit form", () => {
    expect(utcToZonedParts("2026-12-04T19:00:00.000Z", NY)).toEqual({ date: "2026-12-04", time: "14:00" });
    expect(utcToZonedParts("2026-12-05T03:30:00.000Z", NY)).toEqual({ date: "2026-12-04", time: "22:30" });
  });

  it("formats a range in the university's time zone", () => {
    expect(formatEventWhen("2026-12-04T19:00:00Z", "2026-12-04T21:00:00Z", NY)).toBe("Fri 4 Dec · 2:00 PM – 4:00 PM");
  });
});
