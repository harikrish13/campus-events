import type { Metadata } from "next";
import Link from "next/link";
import { getCurrentProfile } from "@/features/auth/queries";
import { FeedList } from "@/features/events/components/feed-list";
import { listFeed } from "@/features/events/queries";
import { getMyRoles } from "@/features/hosts/queries";
import { NoAccess } from "./no-access";

export const metadata: Metadata = { title: "Home · CampusPulse" };

const primaryAction =
  "inline-flex min-h-11 items-center rounded-lg bg-primary px-4 text-base font-medium text-primary-foreground hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50";

// Home feed (FR-14, US-02, ui-design §4.2): upcoming + ongoing events the user may see,
// ordered by start time then id, 20 per page with "Load more". Visibility is decided by
// RLS inside list_events (D-060); cancelled, hidden and ended events never appear.
export default async function HomePage() {
  const profile = await getCurrentProfile();
  if (!profile) return <NoAccess />;
  const [{ items, nextCursor, error }, roles] = await Promise.all([listFeed({}, null), getMyRoles()]);

  return (
    <section className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Upcoming events</h1>
          <p className="text-sm text-muted-foreground">
            {profile.university} · and events open to all universities
          </p>
        </div>
        {roles.host && (
          <Link href="/events/new" className={primaryAction}>
            ＋ Create event
          </Link>
        )}
      </div>

      {error ? (
        <div role="alert" className="flex flex-col items-start gap-2 rounded-xl border p-4">
          <p>Couldn&apos;t load events.</p>
          <Link href="/" className="inline-flex min-h-11 items-center rounded-lg border px-4 font-medium hover:bg-muted">
            Try again
          </Link>
        </div>
      ) : items.length === 0 ? (
        <div className="flex flex-col items-start gap-3 rounded-xl border p-4">
          <p>No upcoming events yet.</p>
          {roles.host && (
            <Link href="/events/new" className={primaryAction}>
              Create event
            </Link>
          )}
        </div>
      ) : (
        <FeedList initialItems={items} initialCursor={nextCursor} filters={{ q: null, categoryId: null, from: null, to: null }} />
      )}
    </section>
  );
}
