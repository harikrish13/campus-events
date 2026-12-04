import { BadgeCheck } from "lucide-react";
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

const badge = "inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-medium";

export function VisibilityBadge({ visibility }: { visibility: FeedItem["visibility"] }) {
  const style = visibility === "campus_only" ? "border-primary text-primary" : "border-amber-700 text-amber-800";
  return <span className={`${badge} ${style}`}>{VISIBILITY_LABELS[visibility]}</span>;
}

export function EventCard({ item }: { item: FeedItem }) {
  const place = item.eventType === "online" ? "Online" : (item.roomNote ?? EVENT_TYPE_LABELS[item.eventType]);
  return (
    <article aria-labelledby={`card-${item.id}`} className="flex flex-col gap-3 rounded-xl border p-4">
      {item.flyerUrl ? (
        <FlyerImage src={item.flyerUrl} alt={`${item.title} flyer`} className="max-h-56 w-full" />
      ) : (
        <CategoryPlaceholder category={item.categoryName} className="h-28 w-full" />
      )}
      <div className="flex flex-col gap-1">
        <h2 id={`card-${item.id}`} className="text-lg font-semibold">
          <Link href={`/events/${item.id}`} className="underline-offset-4 hover:underline focus-visible:underline">
            {item.title}
          </Link>
        </h2>
        <p className="inline-flex items-center gap-1 text-sm">
          <BadgeCheck className="size-4 text-primary" aria-hidden />
          <span className="sr-only">Verified host:</span> {item.hostName}
        </p>
        <p className="text-sm">{formatEventWhen(item.startsAt, item.endsAt, item.timeZone)}</p>
        <p className="text-sm text-muted-foreground">{place}</p>
        <div className="flex flex-wrap gap-2 pt-1">
          <VisibilityBadge visibility={item.visibility} />
          <span className={badge}>{item.categoryName}</span>
          {item.status === "cancelled" && <span className={`${badge} border-destructive text-destructive`}>Cancelled</span>}
        </div>
      </div>
      <LikeSaveButtons eventId={item.id} liked={item.liked} saved={item.saved} disabled={item.status === "cancelled"} />
    </article>
  );
}
