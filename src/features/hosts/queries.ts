import { cache } from "react";
import { getCurrentUser } from "@/features/auth/queries";
import { createClient } from "@/lib/supabase/server";
import type { Database } from "@/types/database";

// Host onboarding reads (P020). All run with the user's session: RLS decides the rows
// (own roles/applications; moderators see their university's applications, admins all).

type AppRole = Database["public"]["Enums"]["app_role"];
type ApplicationStatus = Database["public"]["Enums"]["application_status"];

export type MyRoles = { host: boolean; moderator: boolean; admin: boolean };

/** The caller's own roles (UI only — every privileged action is re-checked in the database). */
export const getMyRoles = cache(async (): Promise<MyRoles> => {
  const user = await getCurrentUser();
  const none = { host: false, moderator: false, admin: false };
  if (!user) return none;
  const supabase = await createClient();
  const { data } = await supabase.from("user_roles").select("role").eq("user_id", user.id);
  const roles = new Set<AppRole>((data ?? []).map((r) => r.role));
  return { host: roles.has("host"), moderator: roles.has("moderator"), admin: roles.has("admin") };
});

export type MyApplication = { status: ApplicationStatus; reason: string | null; orgName: string };

/** The caller's most recent host application, or null. */
export async function getMyLatestApplication(): Promise<MyApplication | null> {
  const user = await getCurrentUser();
  if (!user) return null;
  const supabase = await createClient();
  const { data } = await supabase
    .from("host_applications")
    .select("status, decision_reason, org_name")
    .eq("user_id", user.id)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  return data ? { status: data.status, reason: data.decision_reason, orgName: data.org_name } : null;
}

export type PendingApplication = {
  id: string;
  applicantName: string;
  orgName: string;
  orgRole: string;
  description: string;
  proofUrl: string;
  createdAt: string;
};

/** Pending applications visible to this moderator (RLS: own university; admins: all). */
export async function getPendingApplications(): Promise<{ data: PendingApplication[]; error: boolean }> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("host_applications")
    .select("id, org_name, org_role, description, proof_url, created_at, applicant:profiles!host_applications_user_id_fkey ( display_name )")
    .eq("status", "pending")
    .order("created_at", { ascending: true });
  if (error) return { data: [], error: true };
  return {
    error: false,
    data: (data ?? []).map((a) => ({
      id: a.id,
      applicantName: a.applicant?.display_name ?? "Unknown member",
      orgName: a.org_name,
      orgRole: a.org_role,
      description: a.description,
      proofUrl: a.proof_url,
      createdAt: a.created_at,
    })),
  };
}
