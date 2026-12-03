// Public Supabase settings shared by the browser, server and proxy clients.
// Only the URL and the *publishable* key belong here: both are public by design
// and safe because RLS + column grants decide access (security.md §6).
// The secret key must never be read anywhere under src/ (CLAUDE.md rule 5).
//
// NEXT_PUBLIC_* variables are referenced literally so Next.js can inline them
// into the browser bundle.

function required(name: string, value: string | undefined): string {
  if (!value) {
    throw new Error(
      `Missing environment variable ${name}. Copy .env.example to .env.local and fill it in from \`npx supabase status\`.`,
    );
  }
  return value;
}

export function getSupabaseUrl(): string {
  return required("NEXT_PUBLIC_SUPABASE_URL", process.env.NEXT_PUBLIC_SUPABASE_URL);
}

export function getSupabasePublishableKey(): string {
  return required(
    "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY",
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
  );
}
