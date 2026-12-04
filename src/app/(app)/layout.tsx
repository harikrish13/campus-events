import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/features/auth/queries";

// Signed-in area. Authenticated routes are dynamic: no caching of user-specific
// data (CLAUDE.md rule 10, architecture §4.8). The proxy already redirects, and
// this layout checks again server-side (never rely on one layer).
export const dynamic = "force-dynamic";

const navLink =
  "inline-flex min-h-11 items-center rounded-lg px-3 text-sm font-medium hover:bg-muted focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (!user.email_confirmed_at) redirect("/verify");

  return (
    <div className="flex flex-1 flex-col">
      <header className="border-b">
        <nav aria-label="Main" className="mx-auto flex max-w-3xl items-center justify-between px-4">
          <Link href="/" className="inline-flex min-h-11 items-center text-lg font-semibold tracking-tight">
            CampusPulse
          </Link>
          <div className="flex gap-1">
            <Link href="/" className={navLink}>
              Home
            </Link>
            <Link href="/profile" className={navLink}>
              Profile
            </Link>
          </div>
        </nav>
      </header>
      <main className="mx-auto w-full max-w-3xl flex-1 px-4 py-8">{children}</main>
    </div>
  );
}
