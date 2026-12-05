import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { isPublicPath } from "@/features/auth/redirect";
import type { Database } from "@/types/database";
import { getSupabasePublishableKey, getSupabaseUrl } from "./env";

/**
 * Runs before every matched route (src/proxy.ts; Next.js 16 renamed
 * middleware.ts → proxy.ts):
 *  1. refreshes the Supabase session and writes the auth cookies (plus the
 *     library's no-cache headers) onto the response;
 *  2. route protection (FR-02, P019): signed-out → /login?next=<path>;
 *     signed-in but unverified → /verify; a verified user opening /login or
 *     /signup → /.
 * Pages check again server-side ((app)/layout.tsx); this is not the only layer,
 * and the database (RLS) is the real boundary.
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

  // Validates the session with the Auth server (and refreshes it if needed).
  // Keep this directly after creating the client so refreshed cookies land on
  // `response`. getUser() (not getClaims) because we need email_confirmed_at.
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const { pathname, search } = request.nextUrl;

  // Server Action POSTs are not redirected here: a redirect answer to the action request
  // breaks the client ("This page couldn't load"). The action itself sends a signed-out
  // user to /login?next=… (requireUser, T-UI-03), and the database refuses the write.
  const isServerAction = request.method === "POST" && request.headers.has("next-action");

  if (isServerAction) {
    return response;
  }
  // API route handlers answer for themselves with JSON (e.g. 401 from /api/flyer/extract,
  // P027); a login redirect would hand an HTML page to a fetch() call.
  if (pathname.startsWith("/api/")) {
    return response;
  }
  if (!isPublicPath(pathname)) {
    if (!user) {
      const url = new URL("/login", request.url);
      url.searchParams.set("next", pathname + search);
      return redirectWithCookies(url, response);
    }
    if (!user.email_confirmed_at) {
      return redirectWithCookies(new URL("/verify", request.url), response);
    }
  } else if (user?.email_confirmed_at && (pathname === "/login" || pathname === "/signup")) {
    return redirectWithCookies(new URL("/", request.url), response);
  }

  return response;
}

/** A redirect that keeps any refreshed auth cookies and no-cache headers. */
function redirectWithCookies(url: URL, from: NextResponse): NextResponse {
  const redirect = NextResponse.redirect(url);
  for (const cookie of from.cookies.getAll()) {
    redirect.cookies.set(cookie);
  }
  for (const key of ["cache-control", "expires", "pragma"]) {
    const value = from.headers.get(key);
    if (value) redirect.headers.set(key, value);
  }
  return redirect;
}
