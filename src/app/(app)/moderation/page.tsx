import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { DecisionControls } from "@/features/hosts/components/decision-controls";
import { getMyRoles, getPendingApplications } from "@/features/hosts/queries";

export const metadata: Metadata = { title: "Moderation · CampusPulse" };

// FR-07 / US-18 (ui-design §4.6). The guard is UX only: RLS returns nothing to
// non-moderators and the RPCs re-check role, university, self and suspension.
export default async function ModerationPage() {
  const roles = await getMyRoles();
  if (!roles.moderator && !roles.admin) redirect("/");

  const { data: apps, error } = await getPendingApplications();

  return (
    <section className="mx-auto flex w-full max-w-3xl flex-col gap-6">
      <h1 className="text-3xl font-extrabold tracking-tight">
        Host applications {error ? "" : `(${apps.length} pending)`}
      </h1>

      {error && (
        <p role="alert" className="text-destructive">
          Couldn&apos;t load applications. Please reload the page.
        </p>
      )}
      {!error && apps.length === 0 && <p className="text-muted-foreground">No pending applications.</p>}

      <ul className="flex flex-col gap-4">
        {apps.map((app) => (
          <li key={app.id}>
            <article aria-labelledby={`app-${app.id}-title`} className="flex flex-col gap-3 rounded-xl border p-4">
              <div>
                <h2 id={`app-${app.id}-title`} className="text-lg font-medium">
                  {app.orgName}
                </h2>
                <p className="text-sm text-muted-foreground">
                  {app.applicantName} ({app.orgRole})
                </p>
              </div>
              <p className="whitespace-pre-wrap">{app.description}</p>
              <p className="text-sm break-all">
                Proof:{" "}
                {/* User-supplied link: https-only by DB CHECK; opened without referrer or opener access. */}
                <a href={app.proofUrl} target="_blank" rel="noopener noreferrer nofollow"
                  className="font-medium text-primary underline-offset-4 hover:underline">
                  {app.proofUrl}
                </a>
              </p>
              <DecisionControls id={app.id} orgName={app.orgName} />
            </article>
          </li>
        ))}
      </ul>
    </section>
  );
}
