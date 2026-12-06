import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { FlyerImage } from "@/features/events/components/flyer-image";
import { getEventFormContext, getMyEvents, type MyEvent } from "@/features/events/queries";
import { formatEventWhen } from "@/features/events/time";
import { getMyRoles } from "@/features/hosts/queries";
import { EVENT_TYPE_LABELS, VISIBILITY_LABELS } from "@/schemas/event";

export const metadata: Metadata = { title: "My events · CampusPulse" };

const action =
  "inline-flex min-h-11 items-center rounded-lg border px-4 text-base font-medium hover:bg-muted focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50";
const primaryAction =
  "inline-flex min-h-11 items-center rounded-lg bg-primary px-4 text-base font-medium text-primary-foreground hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50";
const badge = "inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-medium";

function StatusBadges({ e }: { e: MyEvent }) {
  return (
    <>
      {e.status === "cancelled" && <span className={`${badge} border-destructive text-destructive`}>Cancelled</span>}
      {e.moderation === "hidden" && <span className={`${badge} border-amber-700 text-amber-800`}>Hidden by a moderator</span>}
      {e.moderation === "removed" && <span className={`${badge} border-destructive text-destructive`}>Removed by a moderator</span>}
    </>
  );
}

// FR-37 / US-07 AC3: the host's own events, including hidden and cancelled ones, labelled.
export default async function MyEventsPage() {
  const roles = await getMyRoles();
  if (!roles.host) redirect("/host/apply");
  const [{ data, error }, context] = await Promise.all([getMyEvents(), getEventFormContext()]);
  const timeZone = context?.timeZone ?? "America/New_York";

  return (
    <section className="mx-auto flex w-full max-w-3xl flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-3xl font-extrabold tracking-tight">My events</h1>
        <Link href="/events/new" className={primaryAction}>
          Create event
        </Link>
      </div>

      {error ? (
        <div role="alert" className="flex flex-col items-start gap-2 rounded-xl border p-4">
          <p>Couldn&apos;t load your events.</p>
          <Link href="/host/events" className={action}>
            Try again
          </Link>
        </div>
      ) : data.length === 0 ? (
        <p className="text-muted-foreground">You haven&apos;t created any events yet.</p>
      ) : (
        <ul className="flex flex-col gap-4">
          {data.map((e) => (
            <li key={e.id}>
              <article aria-labelledby={`ev-${e.id}`} className="flex flex-col gap-3 rounded-xl border p-4 sm:flex-row">
                {e.flyerUrl && <FlyerImage src={e.flyerUrl} alt={`${e.title} flyer`} className="sm:max-w-40" />}
                <div className="flex flex-1 flex-col gap-1">
                  <h2 id={`ev-${e.id}`} className="text-lg font-semibold">{e.title}</h2>
                  <p className="text-sm">{formatEventWhen(e.startsAt, e.endsAt, timeZone)}</p>
                  {e.roomNote && <p className="text-sm text-muted-foreground">{e.roomNote}</p>}
                  <div className="flex flex-wrap gap-2 pt-1">
                    <span className={badge}>{EVENT_TYPE_LABELS[e.eventType]}</span>
                    <span className={badge}>{VISIBILITY_LABELS[e.visibility]}</span>
                    <span className={badge}>{e.categoryName}</span>
                    <StatusBadges e={e} />
                  </div>
                  {e.status !== "cancelled" && (
                    <div className="pt-2">
                      <Link href={`/events/${e.id}/edit`} className={action} aria-describedby={`ev-${e.id}`}>
                        Edit
                      </Link>
                    </div>
                  )}
                </div>
              </article>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
