import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import type { Database } from "@/types/database";
import { getSupabasePublishableKey, getSupabaseUrl } from "./env";

/**
 * Refreshes the Supabase session on every request and writes the updated auth
 * cookies (plus the library's no-cache headers) onto the response.
 * Called from src/proxy.ts (Next.js 16 renamed middleware.ts → proxy.ts).
 *
 * P012 scope: session refresh only. Redirecting signed-out / unverified users
 * to /login and /verify is added with the auth pages (FR-02).
 */
export async function updateSession(request: NextRequest) {
  let response = NextResponse.next({ request });

  const supabase = createServerClient<Database>(getSupabaseUrl(), getSupabasePublishableKey(), {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet, headers) {
        for (const { name, value } of cookiesToSet) {
          request.cookies.set(name, value);
        }
        response = NextResponse.next({ request });
        for (const { name, value, options } of cookiesToSet) {
          response.cookies.set(name, value, options);
        }
        // Responses that set auth cookies must never be cached and served to
        // another user (FR-36, I4).
        for (const [key, value] of Object.entries(headers)) {
          response.headers.set(key, value);
        }
      },
    },
  });

  // Validates the JWT and triggers a refresh if needed. Keep this call directly
  // after creating the client so the refreshed cookies land on `response`.
  await supabase.auth.getClaims();

  return response;
}
