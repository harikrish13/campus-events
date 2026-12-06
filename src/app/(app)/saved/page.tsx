import type { Metadata } from "next";
import Link from "next/link";
import { EventCard } from "@/features/events/components/event-card";
import { getSavedEvents } from "@/features/events/queries";

export const metadata: Metadata = { title: "Saved · CampusPulse" };

// FR-17 / US-10 AC3 (ui-design §5, §10.2): the user's saved events they may still see
// (RLS), upcoming first, then a separate "Past events" section; cancelled ones labelled.
export default async function SavedPage() {
  const { upcoming, past, error } = await getSavedEvents();

  return (
    <section className="flex flex-col gap-6">
      <h1 className="text-3xl font-extrabold tracking-tight">Saved</h1>
      {error ? (
        <div role="alert" className="flex flex-col items-start gap-2 rounded-xl border p-4">
          <p>Couldn&apos;t load your saved events.</p>
          <Link href="/saved" className="inline-flex min-h-11 items-center rounded-lg border px-4 font-medium hover:bg-muted">
            Try again
          </Link>
        </div>
      ) : upcoming.length === 0 && past.length === 0 ? (
        <p className="text-muted-foreground">Save events to find them here.</p>
      ) : (
        <>
          <section aria-labelledby="saved-upcoming" className="flex flex-col gap-3">
            <h2 id="saved-upcoming" className="text-lg font-semibold">Upcoming</h2>
            {upcoming.length === 0 ? (
              <p className="text-sm text-muted-foreground">No upcoming saved events.</p>
            ) : (
              <ul className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
                {upcoming.map((i) => <li key={i.id}><EventCard item={i} /></li>)}
              </ul>
            )}
          </section>
          {past.length > 0 && (
            <section aria-labelledby="saved-past" className="flex flex-col gap-3">
              <h2 id="saved-past" className="text-lg font-semibold">Past events</h2>
              <ul className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
                {past.map((i) => <li key={i.id}><EventCard item={i} /></li>)}
              </ul>
            </section>
          )}
        </>
      )}
    </section>
  );
}
