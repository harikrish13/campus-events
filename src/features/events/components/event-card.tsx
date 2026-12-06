import { BadgeCheck, CalendarDays, MapPin } from "lucide-react";
import Link from "next/link";
import { LikeSaveButtons } from "@/features/social/components/like-save-buttons";
import { EVENT_TYPE_LABELS, VISIBILITY_LABELS } from "@/schemas/event";
import type { FeedItem } from "../queries";
import { formatEventWhen } from "../time";
import { CategoryPlaceholder } from "./category-placeholder";
import { FlyerImage } from "./flyer-image";

// Event card (ui-design §4.2): flyer or category placeholder, title, verified host, time in
// the university's zone, place, visibility + category, Like/Save — no like counts (§10).
// User text is rendered as plain text (React escapes it; FR-40).
// P029 (ui-design v1.2): solid white card, banner about half the old height, bolder title,
// prominent date line, colour-coded visibility tag distinct from the neutral category tag,
// hover lift + soft glow on hover-capable devices only (motion-safe).

const badge = "inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold";

/** Visibility tag: indigo "Campus only" vs coral "Open to all" (text colours meet AA on their tints). */
export function VisibilityBadge({ visibility }: { visibility: FeedItem["visibility"] }) {
  const style =
    visibility === "campus_only"
      ? "border-brand-soft-foreground/20 bg-brand-soft text-brand-soft-foreground"
      : "border-highlight-foreground/20 bg-highlight-soft text-highlight-foreground";
  return <span className={`${badge} ${style}`}>{VISIBILITY_LABELS[visibility]}</span>;
}

export function EventCard({ item }: { item: FeedItem }) {
  const place = item.eventType === "online" ? "Online" : (item.roomNote ?? EVENT_TYPE_LABELS[item.eventType]);
  return (
    <article aria-labelledby={`card-${item.id}`}
      className="flex h-full flex-col gap-3 rounded-2xl border border-border/80 bg-card p-4 shadow-card transition-[transform,box-shadow] duration-200 motion-safe:[@media(hover:hover)]:hover:-translate-y-0.5 [@media(hover:hover)]:hover:shadow-glow">
      {item.flyerUrl ? (
        <FlyerImage src={item.flyerUrl} alt={`${item.title} flyer`} className="max-h-28 w-full" />
      ) : (
        <CategoryPlaceholder category={item.categoryName} className="h-14 w-full" />
      )}
      <div className="flex flex-1 flex-col gap-1.5">
        <p className="inline-flex items-center gap-1.5 text-sm font-semibold text-primary">
          <CalendarDays className="size-4" aria-hidden />
          {formatEventWhen(item.startsAt, item.endsAt, item.timeZone)}
        </p>
        <h2 id={`card-${item.id}`} className="text-xl font-bold leading-snug tracking-tight">
          <Link href={`/events/${item.id}`} className="underline-offset-4 hover:underline focus-visible:underline">
            {item.title}
          </Link>
        </h2>
        <p className="inline-flex items-center gap-1 text-sm">
          <BadgeCheck className="size-4 text-primary" aria-hidden />
          <span className="sr-only">Verified host:</span> {item.hostName}
        </p>
        <p className="inline-flex items-center gap-1 text-sm text-muted-foreground">
          <MapPin className="size-4" aria-hidden />
          {place}
        </p>
        <div className="flex flex-wrap gap-2 pt-1">
          <VisibilityBadge visibility={item.visibility} />
          <span className={`${badge} border-border bg-muted text-foreground/80`}>{item.categoryName}</span>
          {item.status === "cancelled" && <span className={`${badge} border-destructive/30 bg-destructive/10 text-destructive`}>Cancelled</span>}
        </div>
      </div>
      <LikeSaveButtons eventId={item.id} liked={item.liked} saved={item.saved} disabled={item.status === "cancelled"} />
    </article>
  );
}
