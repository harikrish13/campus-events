import type { Metadata } from "next";
import { getCurrentProfile } from "@/features/auth/queries";
import { NoAccess } from "./no-access";

export const metadata: Metadata = { title: "Home · CampusPulse" };

// Signed-in home placeholder (P019) so the auth flow ends somewhere real.
// Replaced by the Home feed (FR-14) in the events task.
export default async function HomePage() {
  const profile = await getCurrentProfile();
  if (!profile) return <NoAccess />;

  return (
    <section className="flex flex-col gap-2">
      <h1 className="text-2xl font-semibold tracking-tight">Welcome, {profile.displayName}</h1>
      <p className="text-muted-foreground">{profile.university}</p>
      <p className="mt-4 text-sm text-muted-foreground">The events feed is coming next.</p>
    </section>
  );
}
