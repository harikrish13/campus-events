// Pure helpers for scripts/reset-demo.mjs (P028, NFR-14, D-075 – D-078). No I/O here, so
// tests/unit/reset-demo.test.ts can check them without touching any database.

/** The seeded demo accounts (supabase/seed.sql). Passwords come only from env vars. */
export const DEMO_ACCOUNTS = [
  { id: "00000000-0000-4000-a000-000000000001", env: "DEMO_PASSWORD_STUDENT", label: "UNCC student (Priya)" },
  { id: "00000000-0000-4000-a000-000000000002", env: "DEMO_PASSWORD_HOST", label: "UNCC host (Marcus)" },
  { id: "00000000-0000-4000-a000-000000000003", env: "DEMO_PASSWORD_MODERATOR", label: "UNCC moderator (Dr. Ruiz)" },
  { id: "00000000-0000-4000-a000-000000000004", env: "DEMO_PASSWORD_ADMIN", label: "admin (Sam)" },
  { id: "00000000-0000-4000-a000-000000000005", env: "DEMO_PASSWORD_VISITOR", label: "Riverside visitor (Jordan)" },
  { id: "00000000-0000-4000-a000-000000000006", env: "DEMO_PASSWORD_RIVERSIDE_HOST", label: "Riverside host" },
];

const H = 3600_000;
const D = 24 * H;
/**
 * The seeded demo events and their offsets from the reset hour, mirroring seed.sql
 * (a unit test parses seed.sql and fails if these drift). Re-timing keeps the demo feed
 * upcoming whenever the instructor opens it; event 6 stays in the past on purpose.
 */
export const DEMO_EVENTS = [
  { id: "00000000-0000-4000-b000-000000000001", startsInMs: 3 * D, durationMs: 8 * H },
  { id: "00000000-0000-4000-b000-000000000002", startsInMs: 5 * D, durationMs: 2 * H },
  { id: "00000000-0000-4000-b000-000000000003", startsInMs: 7 * D, durationMs: 1.5 * H },
  { id: "00000000-0000-4000-b000-000000000004", startsInMs: 2 * D, durationMs: 3 * H }, // cancelled in the seed
  { id: "00000000-0000-4000-b000-000000000005", startsInMs: 4 * D, durationMs: 1 * H },
  { id: "00000000-0000-4000-b000-000000000006", startsInMs: -1 * D, durationMs: 2 * H },
  { id: "00000000-0000-4000-b000-000000000007", startsInMs: 6 * D, durationMs: 3 * H },
  { id: "00000000-0000-4000-b000-000000000008", startsInMs: 2 * D, durationMs: 4 * H },
];

export const MIN_PASSWORD_LENGTH = 12;

/**
 * Decides the target from argv + env, or returns { error }. Rules:
 *  - never in CI;
 *  - hosted: URL must be https://<ref>.supabase.co and `--project-ref <ref>` must match it
 *    (so a key for one project can't silently reset another);
 *  - local: only with `--local`, and only for 127.0.0.1 / localhost;
 *  - the secret key and every demo password must be set; passwords ≥ 12 characters.
 * Values are never included in an error message.
 */
export function resolveTarget(argv, env) {
  if (env.CI) return { error: "Refusing to run in CI: this script uses a secret key." };
  const local = argv.includes("--local");
  const refIdx = argv.indexOf("--project-ref");
  const ref = refIdx >= 0 ? argv[refIdx + 1] : undefined;
  if (local === Boolean(ref)) return { error: "Pass exactly one of --project-ref <ref> or --local." };

  const url = env.DEMO_SUPABASE_URL;
  if (!url) return { error: "DEMO_SUPABASE_URL is not set." };
  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    return { error: "DEMO_SUPABASE_URL is not a valid URL." };
  }
  if (local) {
    if (!["127.0.0.1", "localhost"].includes(parsed.hostname)) {
      return { error: "--local only works with a 127.0.0.1 / localhost URL." };
    }
  } else {
    const m = /^([a-z0-9]{20})\.supabase\.co$/.exec(parsed.hostname);
    if (parsed.protocol !== "https:" || !m) return { error: "DEMO_SUPABASE_URL must be https://<project-ref>.supabase.co." };
    if (m[1] !== ref) return { error: "--project-ref does not match DEMO_SUPABASE_URL; refusing." };
  }

  if (!env.DEMO_SUPABASE_SECRET_KEY) return { error: "DEMO_SUPABASE_SECRET_KEY is not set." };
  const missing = DEMO_ACCOUNTS.filter((a) => !env[a.env]).map((a) => a.env);
  if (missing.length) return { error: `Missing demo passwords: ${missing.join(", ")}.` };
  const short = DEMO_ACCOUNTS.filter((a) => env[a.env].length < MIN_PASSWORD_LENGTH).map((a) => a.env);
  if (short.length) return { error: `Use at least ${MIN_PASSWORD_LENGTH} characters for: ${short.join(", ")}.` };

  return { url, local, ref: ref ?? "local" };
}

/** The reset hour (top of the current UTC hour), like seed.sql's date_trunc('hour', now()). */
export function resetHour(now = new Date()) {
  const d = new Date(now);
  d.setUTCMinutes(0, 0, 0);
  return d;
}
