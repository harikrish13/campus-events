import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { CancelEventButton } from "@/features/events/components/cancel-event-button";
import { EventForm } from "@/features/events/components/event-form";
import { getEventForEdit, getEventFormContext } from "@/features/events/queries";
import { utcToZonedParts } from "@/features/events/time";
import { getMyRoles } from "@/features/hosts/queries";

export const metadata: Metadata = { title: "Edit event · CampusPulse" };

function NotAvailable({ message = "Event not available." }: { message?: string }) {
  return (
    <section role="alert" className="mx-auto flex w-full max-w-3xl flex-col gap-2">
      <h1 className="text-3xl font-extrabold tracking-tight">Event not available</h1>
      <p className="text-muted-foreground">{message}</p>
    </section>
  );
}

// FR-11 / US-07: edit or cancel one of your own events. Missing, someone else's and
// not-visible events all show the same "Event not available" (I5). D-057: a cancelled
// event can't be edited (the database refuses it too).
export default async function EditEventPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const roles = await getMyRoles();
  if (!roles.host) redirect("/host/apply");
  const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);
  const [event, context] = await Promise.all([isUuid ? getEventForEdit(id) : null, getEventFormContext()]);
  if (!event || !context) return <NotAvailable />;
  if (event.status === "cancelled") return <NotAvailable message="A cancelled event can't be edited." />;

  const start = utcToZonedParts(event.startsAt, context.timeZone);
  const end = utcToZonedParts(event.endsAt, context.timeZone);
  return (
    <section data-static-bg className="mx-auto flex w-full max-w-2xl flex-col gap-6 rounded-2xl border border-border/80 bg-card p-5 shadow-card sm:p-8">
      <h1 className="text-3xl font-extrabold tracking-tight">Edit event</h1>
      {start.date !== end.date && (
        <p role="note" className="rounded-lg border px-3 py-2 text-sm">
          This event ends on a later day ({end.date}). The form edits single-day events; saving will set the end on the start date.
        </p>
      )}
      <EventForm
        mode="edit"
        context={context}
        eventId={event.id}
        currentFlyerUrl={event.flyerUrl}
        initial={{
          title: event.title,
          description: event.description,
          categoryId: String(event.categoryId),
          date: start.date,
          startTime: start.time,
          endTime: end.time,
          eventType: event.eventType,
          lat: event.lat,
          lng: event.lng,
          roomNote: event.roomNote ?? "",
          meetingUrl: event.meetingUrl ?? "",
          visibility: event.visibility,
        }}
      />
      <CancelEventButton id={event.id} title={event.title} />
    </section>
  );
}
