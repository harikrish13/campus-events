import type { EmailOtpType } from "@supabase/supabase-js";
import { redirect } from "next/navigation";
import type { NextRequest } from "next/server";
import { safeNextPath } from "@/features/auth/redirect";
import { createClient } from "@/lib/supabase/server";

// Target of the confirmation and password-reset emails (supabase/templates/*.html).
// Verifies the one-time token hash server-side and sets the session cookie, so the
// link works on any device (no PKCE verifier needed). Only the two email types we
// send are accepted; `next` must be a same-origin path (NFR-16).
const ALLOWED_TYPES: readonly EmailOtpType[] = ["email", "recovery"];

export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const tokenHash = params.get("token_hash");
  const type = params.get("type") as EmailOtpType | null;

  if (tokenHash && type && ALLOWED_TYPES.includes(type)) {
    const supabase = await createClient();
    const { error } = await supabase.auth.verifyOtp({ type, token_hash: tokenHash });
    if (!error) {
      redirect(type === "recovery" ? "/reset/update" : safeNextPath(params.get("next")));
    }
  }
  // Invalid, expired or already-used link: friendly page with a resend form (US-01).
  redirect("/verify?error=link");
}
