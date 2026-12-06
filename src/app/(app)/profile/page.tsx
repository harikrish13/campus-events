import type { Metadata } from "next";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { signOut } from "@/features/auth/actions";
import { getCurrentProfile } from "@/features/auth/queries";
import { getMyRoles } from "@/features/hosts/queries";
import { NoAccess } from "../no-access";

export const metadata: Metadata = { title: "Profile · CampusPulse" };

const shortcut =
  "inline-flex min-h-11 items-center rounded-lg border px-4 text-base font-medium hover:bg-muted focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50";

// Profile (FR-04: log out) with role shortcuts (ui-design §3, change 2): students see
// "Become a host", hosts "My events", moderators/admins "Moderation". UI only — the
// database enforces every role.
export default async function ProfilePage() {
  const [profile, roles] = await Promise.all([getCurrentProfile(), getMyRoles()]);
  if (!profile) return <NoAccess />;

  return (
    <section className="mx-auto flex w-full max-w-3xl flex-col gap-6">
      <h1 className="text-3xl font-extrabold tracking-tight">Profile</h1>
      <dl className="grid grid-cols-[max-content_1fr] gap-x-6 gap-y-2 text-sm">
        <dt className="text-muted-foreground">Name</dt>
        <dd>{profile.displayName}</dd>
        <dt className="text-muted-foreground">University</dt>
        <dd>{profile.university}</dd>
        <dt className="text-muted-foreground">Email</dt>
        <dd>{profile.email}</dd>
      </dl>
      <nav aria-label="Shortcuts" className="flex flex-wrap gap-2">
        {roles.host ? (
          <Link href="/host/events" className={shortcut}>
            My events
          </Link>
        ) : (
          <Link href="/host/apply" className={shortcut}>
            Become a host
          </Link>
        )}
        {(roles.moderator || roles.admin) && (
          <Link href="/moderation" className={shortcut}>
            Moderation
          </Link>
        )}
      </nav>
      <form action={signOut}>
        <Button type="submit" variant="outline" className="h-11 px-4 text-base">
          Log out
        </Button>
      </form>
    </section>
  );
}
