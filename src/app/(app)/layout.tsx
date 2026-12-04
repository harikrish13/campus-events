import { Bookmark, Compass, Home, User } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/features/auth/queries";
import { getMyRoles } from "@/features/hosts/queries";

// Signed-in area. Authenticated routes are dynamic: no caching of user-specific
// data (CLAUDE.md rule 10, architecture §4.8). The proxy already redirects, and
// this layout checks again server-side (never rely on one layer).
export const dynamic = "force-dynamic";

const navLink =
  "inline-flex min-h-11 items-center rounded-lg px-3 text-sm font-medium hover:bg-muted focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50";
const tabLink =
  "flex min-h-14 flex-1 flex-col items-center justify-center gap-0.5 text-xs font-medium hover:bg-muted focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50";

const TABS = [
  { href: "/", label: "Home", icon: Home },
  { href: "/explore", label: "Explore", icon: Compass },
  { href: "/saved", label: "Saved", icon: Bookmark },
  { href: "/profile", label: "Profile", icon: User },
] as const;

// ui-design §3: mobile (< 768 px) = bottom bar with Home · Explore · Saved · Profile (role
// shortcuts live on Profile); desktop = the same items in the top bar plus Create event /
// My events (hosts) and Moderation (moderators, admins). Items a user can't use are not
// shown — the server and database still enforce every rule.
// prefetch={false}: these are force-dynamic, user-specific pages; prefetching them on every
// page view cost several server renders + DB queries per navigation (P025: under E2E load a
// publish POST then waited > 5 s behind them). Clicks navigate normally.
export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (!user.email_confirmed_at) redirect("/verify");
  const roles = await getMyRoles();

  return (
    <div className="flex flex-1 flex-col">
      <header className="border-b">
        <nav aria-label="Main" className="mx-auto flex max-w-3xl items-center justify-between gap-2 px-4">
          <Link href="/" className="inline-flex min-h-11 items-center text-lg font-semibold tracking-tight">
            CampusPulse
          </Link>
          <div className="hidden flex-wrap gap-1 md:flex">
            {TABS.map((t) => (
              <Link key={t.href} href={t.href} prefetch={false} className={navLink}>
                {t.label}
              </Link>
            ))}
            {roles.host && (
              <>
                <Link href="/events/new" prefetch={false} className={navLink}>Create event</Link>
                <Link href="/host/events" prefetch={false} className={navLink}>My events</Link>
              </>
            )}
            {(roles.moderator || roles.admin) && (
              <Link href="/moderation" prefetch={false} className={navLink}>Moderation</Link>
            )}
          </div>
        </nav>
      </header>
      <main className="mx-auto w-full max-w-3xl flex-1 px-4 py-8 pb-24 md:pb-8">{children}</main>
      <nav aria-label="Tabs" className="fixed inset-x-0 bottom-0 z-10 flex border-t bg-background md:hidden">
        {TABS.map((t) => (
          <Link key={t.href} href={t.href} prefetch={false} className={tabLink}>
            <t.icon className="size-5" aria-hidden />
            {t.label}
          </Link>
        ))}
      </nav>
    </div>
  );
}
