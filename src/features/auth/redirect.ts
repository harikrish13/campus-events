/** Routes reachable without a session (proxy + layouts). */
export const PUBLIC_PATHS = ["/login", "/signup", "/verify", "/reset", "/auth/confirm"] as const;

export function isPublicPath(pathname: string): boolean {
  return (PUBLIC_PATHS as readonly string[]).includes(pathname);
}

const BASE = "http://campuspulse.invalid";

/**
 * Validates a return URL (`?next=`). Only same-origin relative paths survive;
 * absolute, protocol-relative (`//x`), backslash (`/\x`, `/%5Cx`) and
 * control-character tricks fall back — so login can't become an open redirect
 * (NFR-16). Auth pages are not valid targets (no loops).
 */
export function safeNextPath(next: unknown, fallback = "/"): string {
  if (typeof next !== "string" || next === "") return fallback;
  if (!next.startsWith("/") || next.startsWith("//")) return fallback;
  // Backslashes (raw or encoded) and control characters are never needed in our paths.
  if (/[\\\u0000-\u001f\u007f]|%5c/i.test(next)) return fallback;

  let url: URL;
  try {
    url = new URL(next, BASE);
  } catch {
    return fallback;
  }
  if (url.origin !== BASE) return fallback;
  if (isPublicPath(url.pathname)) return fallback;
  return url.pathname + url.search + url.hash;
}
