import { describe, expect, it } from "vitest";
import { decodeCursor, encodeCursor } from "@/features/events/cursor";
import { dateRangeToUtc } from "@/features/events/time";

// FR-14 "Load more" (keyset on (starts_at, id)) and FR-15 date range in Eastern days.

describe("feed cursor", () => {
  const c = { startsAt: "2026-12-05T19:00:00.000Z", id: "b7000000-0000-4000-8000-000000000001" };

  it("round-trips", () => {
    expect(decodeCursor(encodeCursor(c))).toEqual(c);
  });

  it("rejects garbage and tampered cursors instead of passing them to the database", () => {
    expect(decodeCursor("")).toBeNull();
    expect(decodeCursor("not-a-cursor")).toBeNull();
    expect(decodeCursor(encodeCursor({ ...c, id: "x'); drop table events;--" }))).toBeNull();
    expect(decodeCursor(encodeCursor({ ...c, startsAt: "yesterday" }))).toBeNull();
    expect(decodeCursor(null)).toBeNull();
  });
});

describe("dateRangeToUtc (Eastern days)", () => {
  const NY = "America/New_York";

  it("covers whole local days: from 00:00 of the first day to 00:00 after the last", () => {
    expect(dateRangeToUtc("2026-12-07", "2026-12-13", NY)).toEqual({
      from: "2026-12-07T05:00:00.000Z",
      to: "2026-12-14T05:00:00.000Z",
    });
  });

  it("accepts open-ended ranges and ignores empty input", () => {
    expect(dateRangeToUtc("2026-12-07", "", NY)).toEqual({ from: "2026-12-07T05:00:00.000Z", to: null });
    expect(dateRangeToUtc("", "", NY)).toEqual({ from: null, to: null });
  });

  it("rejects an inverted range and malformed dates", () => {
    expect(dateRangeToUtc("2026-12-13", "2026-12-07", NY)).toBeNull();
    expect(dateRangeToUtc("13/12/2026", "", NY)).toBeNull();
  });
});
