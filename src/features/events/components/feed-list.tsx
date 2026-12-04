"use client";

import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { loadMoreEvents, type LoadMoreFilters } from "../feed-actions";
import type { FeedItem } from "../queries";
import { EventCard } from "./event-card";

/**
 * Home feed / search results with "Load more" (FR-14): each page continues after the last
 * shown event (keyset on starts_at, id), so pages never repeat or skip an event. The
 * result of each load is announced to screen readers (ui-design §7).
 */
export function FeedList({
  initialItems,
  initialCursor,
  filters,
}: {
  initialItems: FeedItem[];
  initialCursor: string | null;
  filters: LoadMoreFilters;
}) {
  const [items, setItems] = useState(initialItems);
  const [cursor, setCursor] = useState(initialCursor);
  const [announce, setAnnounce] = useState("");
  const [error, setError] = useState(false);
  const [pending, startTransition] = useTransition();

  function loadMore() {
    if (!cursor) return;
    startTransition(async () => {
      const res = await loadMoreEvents(filters, cursor);
      if (res.error) {
        setError(true);
        return;
      }
      setError(false);
      setItems((prev) => [...prev, ...res.items.filter((n) => !prev.some((p) => p.id === n.id))]);
      setCursor(res.nextCursor);
      setAnnounce(`${res.items.length} more event${res.items.length === 1 ? "" : "s"} loaded.`);
    });
  }

  return (
    <div className="flex flex-col gap-4">
      <ul className="grid gap-4 sm:grid-cols-2">
        {items.map((item) => (
          <li key={item.id}>
            <EventCard item={item} />
          </li>
        ))}
      </ul>
      <p aria-live="polite" className="sr-only">
        {announce}
      </p>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          Couldn&apos;t load more events. Try again.
        </p>
      )}
      {cursor && (
        <Button type="button" variant="outline" className="h-11 self-center px-6 text-base" onClick={loadMore} disabled={pending}>
          {pending ? "Loading…" : "Load more"}
        </Button>
      )}
    </div>
  );
}
