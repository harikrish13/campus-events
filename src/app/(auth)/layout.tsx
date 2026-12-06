import { Activity } from "lucide-react";

// Public auth pages (architecture §4.8: /login, /signup, /verify, /reset).
// Dynamic: they read the session (proxy) and must never be cached across users.
export const dynamic = "force-dynamic";

// P029: form pages get the static gradient only (data-static-bg hides the drifting aurora).
export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <main data-static-bg className="flex flex-1 items-start justify-center px-4 py-10 sm:items-center">
      <div className="w-full max-w-sm">
        <p className="mb-6 flex items-center justify-center gap-2 text-xl font-bold tracking-tight">
          <span aria-hidden className="grid size-9 place-items-center rounded-xl bg-primary text-primary-foreground shadow-sm">
            <Activity className="size-5" strokeWidth={2.5} />
          </span>
          CampusPulse
        </p>
        <div className="rounded-2xl border border-border/80 bg-card p-6 shadow-card">{children}</div>
      </div>
    </main>
  );
}
