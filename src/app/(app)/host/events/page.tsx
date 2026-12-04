import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getMyRoles } from "@/features/hosts/queries";

export const metadata: Metadata = { title: "My events · CampusPulse" };

// Placeholder for the "My events" shortcut (P020); the list arrives with the events task.
export default async function MyEventsPage() {
  const roles = await getMyRoles();
  if (!roles.host) redirect("/host/apply");
  return (
    <section className="flex flex-col gap-2">
      <h1 className="text-2xl font-semibold tracking-tight">My events</h1>
      <p className="text-muted-foreground">You don&apos;t have any events yet. Creating events is coming next.</p>
    </section>
  );
}
