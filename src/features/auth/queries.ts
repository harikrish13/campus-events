import { cache } from "react";
import { createClient } from "@/lib/supabase/server";

// Auth reads (P019). Run with the user's session, so RLS decides what comes back.

/** The verified Supabase user for this request (validated with the Auth server), or null. */
export const getCurrentUser = cache(async () => {
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  return data.user;
});

export type CurrentProfile = { displayName: string; university: string; email: string | null };

/**
 * The signed-in user's public profile + university name, or null when RLS
 * returns nothing (e.g. the email domain no longer maps to the university —
 * FR-03 re-validation — so the user is not an active member).
 */
export const getCurrentProfile = cache(async (): Promise<CurrentProfile | null> => {
  const user = await getCurrentUser();
  if (!user) return null;

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("profiles")
    .select("display_name, universities ( name )")
    .eq("id", user.id)
    .maybeSingle();
  if (error || !data || !data.universities) return null;

  return { displayName: data.display_name, university: data.universities.name, email: user.email ?? null };
});
