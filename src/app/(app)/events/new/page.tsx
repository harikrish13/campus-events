import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { EventForm } from "@/features/events/components/event-form";
import { getEventFormContext } from "@/features/events/queries";
import { getMyRoles } from "@/features/hosts/queries";
import { NoAccess } from "../../no-access";

export const metadata: Metadata = { title: "Create event · CampusPulse" };

// FR-09 / US-06 (ui-design §4.4). Hosts only — students go to "Become a host". The
// database enforces the host role on insert anyway (T-RBAC-05).
export default async function NewEventPage() {
  const roles = await getMyRoles();
  if (!roles.host) redirect("/host/apply");
  const context = await getEventFormContext();
  if (!context) return <NoAccess />;
  return (
    <section className="flex max-w-2xl flex-col gap-6">
      <h1 className="text-2xl font-semibold tracking-tight">Create event</h1>
      {/* AI flyer autofill (FR-32–34, ui-design §4.4) plugs in via EventForm's autofillSlot — not built yet. */}
      <EventForm mode="create" context={context} />
    </section>
  );
}
