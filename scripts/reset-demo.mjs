// Demo reset (NFR-14, P028, D-075 – D-078). LOCAL SHELL ONLY — uses the Supabase SECRET key,
// which never goes into src/, Vercel or Git (CLAUDE.md rule 5, ADR-004).
//
//   node scripts/reset-demo.mjs --project-ref <ref>          # hosted demo project
//   node scripts/reset-demo.mjs --local --env-file <path>    # local stack (testing)
//
// Reads, via process.env only (default file: .env.deploy.local, git-ignored by `.env*`):
//   DEMO_SUPABASE_URL, DEMO_SUPABASE_SECRET_KEY,
//   DEMO_PASSWORD_STUDENT, _HOST, _MODERATOR, _ADMIN, _VISITOR, _RIVERSIDE_HOST
// Does two things:
//   1. sets each seeded demo account's password (Auth admin API);
//   2. re-times the seeded demo events so the feed is upcoming again (cancelled events are
//      left alone: the database refuses edits to them, D-057).
// Prints counts only — never a key, password or URL.
import { existsSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import { DEMO_ACCOUNTS, DEMO_EVENTS, resetHour, resolveTarget } from "./reset-demo/lib.mjs";

const argv = process.argv.slice(2);
const fileIdx = argv.indexOf("--env-file");
const envFile = fileIdx >= 0 ? argv[fileIdx + 1] : ".env.deploy.local";
if (envFile && existsSync(envFile)) process.loadEnvFile(envFile);

const target = resolveTarget(argv, process.env);
if (target.error) {
  console.error(`REFUSED: ${target.error}`);
  process.exit(1);
}

const db = createClient(target.url, process.env.DEMO_SUPABASE_SECRET_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
});
const why = (e) => [e?.status, e?.code].filter(Boolean).join(" ") || "error";
let failures = 0;

// 1. Passwords
let set = 0;
for (const a of DEMO_ACCOUNTS) {
  const { error } = await db.auth.admin.updateUserById(a.id, { password: process.env[a.env] });
  if (error) {
    failures++;
    console.error(`FAILED to set the password for ${a.label} (${why(error)}).`);
  } else set++;
}

// 2. Re-time demo events (skip cancelled ones)
const ids = DEMO_EVENTS.map((e) => e.id);
const { data: rows, error: readError } = await db.from("events").select("id, status").in("id", ids);
let retimed = 0;
let skipped = 0;
if (readError) {
  failures++;
  console.error(`FAILED to read the demo events (${why(readError)}).`);
} else {
  const base = resetHour().getTime();
  for (const e of DEMO_EVENTS) {
    const row = rows.find((r) => r.id === e.id);
    if (!row) {
      failures++;
      console.error(`Demo event ${e.id} is missing (was the seed applied?).`);
      continue;
    }
    if (row.status === "cancelled") {
      skipped++;
      continue;
    }
    const starts = new Date(base + e.startsInMs);
    const ends = new Date(base + e.startsInMs + e.durationMs);
    const { error } = await db
      .from("events")
      .update({ starts_at: starts.toISOString(), ends_at: ends.toISOString() })
      .eq("id", e.id);
    if (error) {
      failures++;
      console.error(`FAILED to re-time demo event ${e.id} (${why(error)}).`);
    } else retimed++;
  }
}

console.log(
  `Target: ${target.local ? "local stack" : `project ${target.ref}`}. ` +
    `Passwords set: ${set}/${DEMO_ACCOUNTS.length}. Demo events re-timed: ${retimed}` +
    (skipped ? ` (${skipped} cancelled left as is).` : "."),
);
process.exit(failures ? 1 : 0);
