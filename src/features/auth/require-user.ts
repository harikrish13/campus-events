import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { getCurrentUser } from "./queries";
import { loginUrlForReturn } from "./redirect";

/**
 * For Server Actions (writes). Returns the signed-in user, or — when the session is gone
 * (expired, signed out in another tab) — redirects to /login?next=<the page the form was
 * on> (T-UI-03). The proxy deliberately lets Server Action POSTs through without a session
 * so this redirect can happen inside the action, which Next.js turns into a client-side
 * navigation (a proxy 307 on the POST showed "This page couldn't load"). This is a UX
 * helper: the database (RLS, grants) still refuses every write without a valid session.
 */
export async function requireUser() {
  const user = await getCurrentUser();
  if (!user) {
    const h = await headers();
    redirect(loginUrlForReturn(h.get("referer"), h.get("host")));
  }
  return user;
}
