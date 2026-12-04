// FR-14 keyset paging: the cursor is the last shown event's (starts_at, id). It travels
// through the client, so decoding validates both parts before they reach the database.

export type FeedCursor = { startsAt: string; id: string };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function encodeCursor(c: FeedCursor): string {
  return `${c.startsAt}_${c.id}`;
}

export function decodeCursor(raw: string | null | undefined): FeedCursor | null {
  if (!raw) return null;
  const i = raw.lastIndexOf("_");
  if (i <= 0) return null;
  const startsAt = raw.slice(0, i);
  const id = raw.slice(i + 1);
  if (!UUID.test(id)) return null;
  const t = new Date(startsAt);
  if (Number.isNaN(t.getTime()) || !/^\d{4}-\d{2}-\d{2}T/.test(startsAt)) return null;
  return { startsAt: t.toISOString(), id: id.toLowerCase() };
}
