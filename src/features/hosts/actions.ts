"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireUser } from "@/features/auth/require-user";
import { createClient } from "@/lib/supabase/server";
import { hostApplicationSchema, rejectReasonSchema } from "@/schemas/host-application";
import { hostDecisionErrorMessage, HOST_MESSAGES } from "./errors";

// Host onboarding writes (P020). Validation here is for friendly messages; the database
// decides: column grants + RLS for the application insert, and the SECURITY DEFINER
// RPCs (role, university, self, row lock, audit) for decisions.

export type HostFormState = {
  error?: string;
  fieldErrors?: Partial<Record<string, string[]>>;
  values?: Record<string, string>;
  done?: boolean;
};

const text = (fd: FormData, k: string) => {
  const v = fd.get(k);
  return typeof v === "string" ? v : "";
};

/** FR-06: submit a host application (status is forced to pending by the database). */
export async function submitApplication(_prev: HostFormState, formData: FormData): Promise<HostFormState> {
  await requireUser();
  const values = {
    orgName: text(formData, "orgName"),
    orgRole: text(formData, "orgRole"),
    description: text(formData, "description"),
    proofUrl: text(formData, "proofUrl"),
  };
  const parsed = hostApplicationSchema.safeParse(values);
  if (!parsed.success) return { fieldErrors: z.flattenError(parsed.error).fieldErrors, values };

  const supabase = await createClient();
  const { error } = await supabase.from("host_applications").insert({
    org_name: parsed.data.orgName,
    org_role: parsed.data.orgRole,
    description: parsed.data.description,
    proof_url: parsed.data.proofUrl,
  });
  if (error) {
    if (error.code === "23505") return { error: "You already have a pending application.", values };
    if (error.code === "23514") return { error: "Please check the fields and try again.", values };
    return { error: HOST_MESSAGES.generic, values }; // incl. 42501 (e.g. suspended) — never raw
  }
  redirect("/host/apply");
}

/** FR-07/08: approve. The RPC re-checks everything; the UI only hides the button. */
export async function approveApplication(_prev: HostFormState, formData: FormData): Promise<HostFormState> {
  await requireUser();
  const id = z.uuid().safeParse(text(formData, "id"));
  if (!id.success) return { error: HOST_MESSAGES.notAvailable };
  const supabase = await createClient();
  const { error } = await supabase.rpc("approve_host_application", { p_application_id: id.data });
  if (error) return { error: hostDecisionErrorMessage(error) };
  revalidatePath("/moderation");
  return { done: true };
}

/** FR-07: reject with a required reason (shown to the applicant). */
export async function rejectApplication(_prev: HostFormState, formData: FormData): Promise<HostFormState> {
  await requireUser();
  const id = z.uuid().safeParse(text(formData, "id"));
  if (!id.success) return { error: HOST_MESSAGES.notAvailable };
  const reason = rejectReasonSchema.safeParse(text(formData, "reason"));
  if (!reason.success) {
    return { fieldErrors: { reason: z.flattenError(reason.error).formErrors }, values: { reason: text(formData, "reason") } };
  }
  const supabase = await createClient();
  const { error } = await supabase.rpc("reject_host_application", { p_application_id: id.data, p_reason: reason.data });
  if (error) return { error: hostDecisionErrorMessage(error) };
  revalidatePath("/moderation");
  return { done: true };
}
