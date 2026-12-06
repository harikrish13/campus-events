"use client";

import { Bookmark, Compass, Home, User } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";

// P029 (D-082, decision 1A): presentational navigation with an active state. It only reads
// the current path to set aria-current="page" — no data, no auth: which role links appear
// is decided by the server layout (props), and the server/database enforce every rule.
// prefetch={false} as before (force-dynamic, per-user pages; P025).

const TABS = [
  { href: "/", label: "Home", icon: Home },
  { href: "/explore", label: "Explore", icon: Compass },
  { href: "/saved", label: "Saved", icon: Bookmark },
  { href: "/profile", label: "Profile", icon: User },
] as const;

function isActive(pathname: string, href: string) {
  return href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`);
}

const navLink =
  "inline-flex min-h-11 items-center rounded-full px-3.5 text-sm font-medium text-foreground/80 transition-colors hover:bg-foreground/5 hover:text-foreground focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50 aria-[current=page]:bg-primary aria-[current=page]:text-primary-foreground";

export function DesktopNav({ host, moderator }: { host: boolean; moderator: boolean }) {
  const pathname = usePathname();
  const links: { href: string; label: string }[] = [
    ...TABS,
    ...(host ? [{ href: "/events/new", label: "Create event" }, { href: "/host/events", label: "My events" }] : []),
    ...(moderator ? [{ href: "/moderation", label: "Moderation" }] : []),
  ];
  return (
    <div className="hidden flex-wrap gap-1 md:flex">
      {links.map((l) => (
        <Link key={l.href} href={l.href} prefetch={false} className={navLink}
          aria-current={isActive(pathname, l.href) ? "page" : undefined}>
          {l.label}
        </Link>
      ))}
    </div>
  );
}

const tabLink =
  "relative flex min-h-14 flex-1 flex-col items-center justify-center gap-0.5 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50 aria-[current=page]:text-primary";

export function MobileTabs() {
  const pathname = usePathname();
  return (
    <nav aria-label="Tabs"
      className="fixed inset-x-0 bottom-0 z-20 flex border-t bg-background/85 backdrop-blur-md md:hidden">
      {TABS.map((t) => {
        const active = isActive(pathname, t.href);
        return (
          <Link key={t.href} href={t.href} prefetch={false} className={tabLink} aria-current={active ? "page" : undefined}>
            {active && <span aria-hidden className="absolute top-0 h-0.5 w-8 rounded-full bg-primary" />}
            <t.icon className="size-5" aria-hidden />
            {t.label}
          </Link>
        );
      })}
    </nav>
  );
}
