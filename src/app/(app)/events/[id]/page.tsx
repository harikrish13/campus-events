import { BadgeCheck, CalendarDays, MapPin, Video } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { CategoryPlaceholder } from "@/features/events/components/category-placeholder";
import { VisibilityBadge } from "@/features/events/components/event-card";
import { FlyerImage } from "@/features/events/components/flyer-image";
import { getEventDetail } from "@/features/events/queries";
import { formatEventWhen } from "@/features/events/time";
import { directionsLinks } from "@/features/maps/directions";
import { QuestionsSection } from "@/features/comments/components/questions-section";
import { ModerationControls } from "@/features/moderation/components/moderation-controls";
import { LikeSaveButtons } from "@/features/social/components/like-save-buttons";

export const metadata: Metadata = { title: "Event · CampusPulse" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const extLink =
  "inline-flex min-h-11 items-center rounded-lg border px-4 font-medium hover:bg-muted focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50";

// US-04 AC3 / I5: a missing id, a malformed id and an event the user may not see all get
// exactly this page, so nobody can tell whether a hidden event exists.
function NotAvailable() {
  return (
    <section role="alert" className="mx-auto flex w-full max-w-3xl flex-col gap-2">
      <h1 className="text-3xl font-extrabold tracking-tight">Event not available</h1>
      <p className="text-muted-foreground">It may have been removed, or it isn&apos;t shared with your university.</p>
      <Link href="/" className="inline-flex min-h-11 items-center font-medium text-primary underline-offset-4 hover:underline">
        Back to the feed
      </Link>
    </section>
  );
}

// Event detail (FR-12, US-04, ui-design §4.3). Visibility comes from RLS (can_view_event).
export default async function EventPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const e = UUID.test(id) ? await getEventDetail(id) : null;
  if (!e) return <NotAvailable />;

  const cancelled = e.status === "cancelled";
  const directions = e.eventType !== "online" ? directionsLinks(e.lat, e.lng) : null;

  return (
    <article aria-labelledby="event-title" className="mx-auto flex w-full max-w-3xl flex-col gap-5 rounded-2xl border border-border/80 bg-card p-5 shadow-card sm:p-8">
      {cancelled && (
        <p role="note" className="rounded-lg border border-destructive bg-destructive/10 px-4 py-3 font-medium text-destructive">
          Cancelled — This event was cancelled.
        </p>
      )}
      {e.moderation !== "visible" && (
        <p role="note" className="rounded-lg border border-amber-700 bg-amber-50 px-4 py-3 font-medium text-amber-900">
          {e.moderation === "hidden" ? "Hidden by a moderator" : "Removed by a moderator"} — only the host and moderators can see it.
        </p>
      )}

      {e.flyerUrl ? (
        <FlyerImage src={e.flyerUrl} alt={`${e.title} flyer`} className="max-h-96 w-full" />
      ) : (
        <CategoryPlaceholder category={e.categoryName} className="h-32 w-full" />
      )}

      <div className="flex flex-col gap-2">
        <h1 id="event-title" className="text-3xl font-extrabold tracking-tight">{e.title}</h1>
        <p className="inline-flex items-center gap-1">
          <BadgeCheck className="size-4 text-primary" aria-hidden />
          {e.hostName} <span className="text-sm text-muted-foreground">· Verified host</span>
        </p>
        <div className="flex flex-wrap gap-2">
          <VisibilityBadge visibility={e.visibility} />
          <span className="inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-medium">{e.categoryName}</span>
        </div>
      </div>

      <dl className="flex flex-col gap-3">
        <div className="flex items-start gap-2">
          <dt><CalendarDays className="mt-0.5 size-5" aria-hidden /><span className="sr-only">When</span></dt>
          <dd>{formatEventWhen(e.startsAt, e.endsAt, e.timeZone)} <span className="text-sm text-muted-foreground">(Eastern time)</span></dd>
        </div>
        {e.eventType !== "online" && (
          <div className="flex items-start gap-2">
            <dt><MapPin className="mt-0.5 size-5" aria-hidden /><span className="sr-only">Where</span></dt>
            <dd className="flex flex-col gap-2">
              <span>{e.roomNote ?? "On campus (see the map pin)"}</span>
              {directions && (
                <span className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-medium">Get directions:</span>
                  <a href={directions.google} target="_blank" rel="noopener noreferrer" className={extLink}>Google Maps</a>
                  <a href={directions.apple} target="_blank" rel="noopener noreferrer" className={extLink}>Apple Maps</a>
                </span>
              )}
            </dd>
          </div>
        )}
        {e.eventType !== "in_person" && e.meetingUrl && (
          <div className="flex items-start gap-2">
            <dt><Video className="mt-0.5 size-5" aria-hidden /><span className="sr-only">Online</span></dt>
            <dd>
              <a href={e.meetingUrl} target="_blank" rel="noopener noreferrer" className={extLink}>Join online</a>
            </dd>
          </div>
        )}
      </dl>

      {e.description && (
        <section aria-labelledby="about" className="flex flex-col gap-1">
          <h2 id="about" className="text-lg font-semibold">About</h2>
          <p className="whitespace-pre-wrap">{e.description}</p>
        </section>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <LikeSaveButtons eventId={e.id} liked={e.liked} saved={e.saved} disabled={cancelled} />
        <p className="text-sm text-muted-foreground" aria-live="polite">
          {e.likeCount === 1 ? "1 like" : `${e.likeCount} likes`}
        </p>
      </div>

      {e.isHost && !cancelled && (
        <Link href={`/events/${e.id}/edit`} className={`${extLink} self-start`}>Edit event</Link>
      )}
      {e.canModerate && <ModerationControls id={e.id} eventId={e.id} moderation={e.moderation} />}

      <QuestionsSection eventId={e.id} isHost={e.isHost} cancelled={cancelled} canModerate={e.canModerate} timeZone={e.timeZone} />
    </article>
  );
}
