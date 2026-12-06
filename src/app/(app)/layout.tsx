import { Activity } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { DesktopNav, MobileTabs } from "@/components/app-nav";
import { getCurrentUser } from "@/features/auth/queries";
import { getMyRoles } from "@/features/hosts/queries";

// Signed-in area. Authenticated routes are dynamic: no caching of user-specific
// data (CLAUDE.md rule 10, architecture §4.8). The proxy already redirects, and
// this layout checks again server-side (never rely on one layer).
export const dynamic = "force-dynamic";

// ui-design §3: mobile (< 768 px) = bottom bar with Home · Explore · Saved · Profile (role
// shortcuts live on Profile); desktop = the same items in the top bar plus Create event /
// My events (hosts) and Moderation (moderators, admins). Items a user can't use are not
// shown — the server and database still enforce every rule.
// P029: sticky glassy header with logo mark; active item marked with aria-current="page"
// (components/app-nav.tsx). Content is wider (max-w-6xl) so the feed can use 3 columns;
// detail and form pages keep their own narrower widths.
export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (!user.email_confirmed_at) redirect("/verify");
  const roles = await getMyRoles();

  return (
    <div className="flex flex-1 flex-col">
      <header className="sticky top-0 z-20 border-b border-border/70 bg-background/70 backdrop-blur-md">
        <nav aria-label="Main" className="mx-auto flex max-w-6xl items-center justify-between gap-2 px-4">
          <Link href="/"
            className="inline-flex min-h-14 items-center gap-2 text-lg font-bold tracking-tight focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
            <span aria-hidden className="grid size-8 place-items-center rounded-lg bg-primary text-primary-foreground shadow-sm">
              <Activity className="size-4.5" strokeWidth={2.5} />
            </span>
            CampusPulse
          </Link>
          <DesktopNav host={roles.host} moderator={roles.moderator || roles.admin} />
        </nav>
      </header>
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 pb-24 md:pb-10">{children}</main>
      <MobileTabs />
    </div>
  );
}
