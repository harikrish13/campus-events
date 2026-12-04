"use server";

import { z } from "zod";
import { decodeCursor } from "./cursor";
import { listFeed, type FeedItem } from "./queries";

// "Load more" for the Home feed and /explore (FR-14). A READ-ONLY Server Action: it only
// calls queries.ts (the user's session, list_events, RLS) — writes stay in actions.ts.
// Everything coming from the client is validated before it reaches the database.

const filtersSchema = z.object({
  q: z.string().max(100).nullable(),
  categoryId: z.number().int().positive().nullable(),
  from: z.iso.datetime().nullable(),
  to: z.iso.datetime().nullable(),
});

export type LoadMoreFilters = z.infer<typeof filtersSchema>;

export async function loadMoreEvents(
  filters: LoadMoreFilters,
  cursor: string,
): Promise<{ items: FeedItem[]; nextCursor: string | null; error: boolean }> {
  const f = filtersSchema.safeParse(filters);
  const after = decodeCursor(cursor);
  if (!f.success || !after) return { items: [], nextCursor: null, error: true };
  return listFeed(f.data, after);
}
