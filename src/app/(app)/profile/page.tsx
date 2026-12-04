import type { Metadata } from "next";
import { Button } from "@/components/ui/button";
import { signOut } from "@/features/auth/actions";
import { getCurrentProfile } from "@/features/auth/queries";
import { NoAccess } from "../no-access";

export const metadata: Metadata = { title: "Profile · CampusPulse" };

// Profile (FR-04: log out). Role shortcuts (ui-design §3) come with the host and
// moderation screens (Hari, P019).
export default async function ProfilePage() {
  const profile = await getCurrentProfile();
  if (!profile) return <NoAccess />;

  return (
    <section className="flex flex-col gap-6">
      <h1 className="text-2xl font-semibold tracking-tight">Profile</h1>
      <dl className="grid grid-cols-[max-content_1fr] gap-x-6 gap-y-2 text-sm">
        <dt className="text-muted-foreground">Name</dt>
        <dd>{profile.displayName}</dd>
        <dt className="text-muted-foreground">University</dt>
        <dd>{profile.university}</dd>
        <dt className="text-muted-foreground">Email</dt>
        <dd>{profile.email}</dd>
      </dl>
      <form action={signOut}>
        <Button type="submit" variant="outline" className="h-11 px-4 text-base">
          Log out
        </Button>
      </form>
    </section>
  );
}
