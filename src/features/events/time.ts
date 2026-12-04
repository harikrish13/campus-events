// NFR-09: times are stored as UTC instants and entered / shown in the university's time
// zone (America/New_York for UNC Charlotte). Built on Intl only — no date library.

function wallClockParts(instant: Date, timeZone: string) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(instant);
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value);
  return { y: get("year"), m: get("month"), d: get("day"), h: get("hour"), mi: get("minute"), s: get("second") };
}

/** Offset (ms) of `timeZone` from UTC at `instant`: wall clock − UTC. */
function offsetAt(instant: Date, timeZone: string): number {
  const p = wallClockParts(instant, timeZone);
  return Date.UTC(p.y, p.m - 1, p.d, p.h, p.mi, p.s) - instant.getTime();
}

/** "2026-12-04" + "14:00" in `timeZone` → the UTC instant. */
export function zonedTimeToUtc(date: string, time: string, timeZone: string): Date {
  const [y, m, d] = date.split("-").map(Number);
  const [h, mi] = time.split(":").map(Number);
  const asUtc = Date.UTC(y, m - 1, d, h, mi);
  // First guess with the offset at that moment, then correct once (DST transitions).
  let result = asUtc - offsetAt(new Date(asUtc), timeZone);
  result = asUtc - offsetAt(new Date(result), timeZone);
  return new Date(result);
}

const pad = (n: number) => String(n).padStart(2, "0");

/** A UTC instant → { date: "YYYY-MM-DD", time: "HH:MM" } in `timeZone` (edit form). */
export function utcToZonedParts(iso: string, timeZone: string): { date: string; time: string } {
  const p = wallClockParts(new Date(iso), timeZone);
  return { date: `${p.y}-${pad(p.m)}-${pad(p.d)}`, time: `${pad(p.h)}:${pad(p.mi)}` };
}

const DATE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * FR-15 date filter in local days: from 00:00 of `fromDate` to 00:00 after `toDate`
 * (exclusive), as UTC ISO strings. Empty input = open end; inverted or malformed → null.
 */
export function dateRangeToUtc(
  fromDate: string,
  toDate: string,
  timeZone: string,
): { from: string | null; to: string | null } | null {
  if ((fromDate && !DATE.test(fromDate)) || (toDate && !DATE.test(toDate))) return null;
  if (fromDate && toDate && toDate < fromDate) return null;
  const from = fromDate ? zonedTimeToUtc(fromDate, "00:00", timeZone).toISOString() : null;
  let to: string | null = null;
  if (toDate) {
    const [y, m, d] = toDate.split("-").map(Number);
    const next = new Date(Date.UTC(y, m - 1, d + 1)).toISOString().slice(0, 10);
    to = zonedTimeToUtc(next, "00:00", timeZone).toISOString();
  }
  return { from, to };
}

/** "Fri 4 Dec · 2:00 PM – 4:00 PM" (the end date is added when it differs). */
export function formatEventWhen(startIso: string, endIso: string, timeZone: string): string {
  const day = new Intl.DateTimeFormat("en-GB", { timeZone, weekday: "short", day: "numeric", month: "short" });
  const time = new Intl.DateTimeFormat("en-US", { timeZone, hour: "numeric", minute: "2-digit" });
  const start = new Date(startIso);
  const end = new Date(endIso);
  const sameDay = utcToZonedParts(startIso, timeZone).date === utcToZonedParts(endIso, timeZone).date;
  const endText = sameDay ? time.format(end) : `${day.format(end).replace(",", "")} ${time.format(end)}`;
  return `${day.format(start).replace(",", "")} · ${time.format(start)} – ${endText}`;
}
