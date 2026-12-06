import type { Metadata } from "next";
import { ApplySection } from "@/features/hosts/components/apply-section";
import { getMyLatestApplication, getMyRoles } from "@/features/hosts/queries";

export const metadata: Metadata = { title: "Become a host · CampusPulse" };

// FR-06 / US-14 (ui-design §4.5): apply, then see Pending / Approved / Rejected.
export default async function HostApplyPage() {
  const [latest, roles] = await Promise.all([getMyLatestApplication(), getMyRoles()]);
  return (
    <section className="mx-auto flex w-full max-w-xl flex-col gap-6">
      <div>
        <h1 className="text-3xl font-extrabold tracking-tight">Become a host</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Hosts can post events. A moderator from your university reviews each application.
        </p>
      </div>
      <ApplySection latest={latest} isHost={roles.host} />
    </section>
  );
}
