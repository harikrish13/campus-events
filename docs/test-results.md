# Test results

Results of tests that actually ran. Per-requirement status is in [`traceability-matrix.md`](traceability-matrix.md); the strategy is in [`test-plan.md`](test-plan.md).

## Latest local run (5 Dec 2026, P028 Phase 0, commit `92d95dc`)

| Suite | Result |
|---|---|
| SQL (pgTAP, `npx supabase test db`, local Docker) | **541/541** across 12 files |
| Unit (Vitest) | **202/202** across 22 files |
| E2E (Playwright, production build, 2 workers) | **34/34** |
| Concurrency (`npm run test:concurrency`, local DB only) | 7/7 + 19/19 + 8/8 |
| Lint / typecheck | clean |

**CI** (GitHub Actions, every push) runs lint, typecheck and Vitest only — **not** the SQL, E2E or concurrency suites. Recent runs on `main` are green (e.g. `92d95dc`, `fd8184b`).

## Hosted DB (Supabase project `campuspulse`, 5 Dec 2026, P028)

All hosted commands ran only after Hari's explicit OK at the time (CLAUDE.md rule 13). Nothing on production was changed by these checks.

**1. Same schema.** `npx supabase migration list --remote`: all **10 migrations** have identical versions locally and on the hosted project (pushed with the synthetic seed, D-076). The same 10 migrations pass the local SQL suite **541/541**.

**2. security.md §10 checks** (read-only query) — identical to local: 0 of 18 public tables without RLS · 0 `anon` table/column grants · `flyers` bucket private, 4 MiB, policies `flyers_delete_own, flyers_insert_own, flyers_select` · 0 demo/moderator/admin accounts outside `.example` · 6 demo users, 8 demo events · domains `charlotte-demo.example, charlotte.edu, riverside-state.example, uncc.edu`.

**3. Hosted pgTAP: not run.** `npx supabase test db --remote --yes` stopped in every file at the first statement after `create extension pgtap`: `ERROR: function plan(integer) does not exist` → 0 assertions ran (none passed, none failed); each file rolls back. Two attempts: as written, and with `set local search_path = public, extensions` added to the tests (the hypothesis came from a diagnostic that ran as `supabase_read_only_user` — not the role `test db` uses — and the fix did not work; reverted in `f1a1a52`). **Root cause unconfirmed** (most likely the hosted platform installs extensions so that the CLI's test role can't see pgTAP's functions). Replaced by read-only catalog checks (D-080).

**4. Hosted catalog checks (D-080)** — the SQL in [`scripts/hosted-checks/`](../scripts/hosted-checks/), run locally and on the hosted DB with `npx supabase db query --remote --read-only`; raw outputs in [`hosted-db-checks/`](hosted-db-checks/).

| Check | Mirrors | Local | Hosted | Result |
|---|---|---|---|---|
| Q1 effective privileges of `anon` / `authenticated` on tables, columns, functions | T-SEC-13 | 70 lines | 72 lines | **Same allow-list for every app object**; +2 lines: `rls_auto_enable()` executable by both roles (see below) |
| Q2 SECURITY DEFINER functions: search_path pinned, body hash; `anon` vs `private`; CREATE rights; ownership | T-SEC-09 | 35 lines | 36 lines | **All 30 app functions identical (body hashes match), all pinned to an empty search_path**; `anon` can't use `private`; no CREATE for API roles; all app objects owned by `postgres`. +1 function: `rls_auto_enable()` with `search_path = pg_catalog` |
| Q3 RLS per table, 31 policies (expression hash), triggers on `auth.users` and public tables | wiring | 64 lines | 64 lines | **Identical** |

**The one difference — `public.rls_auto_enable()`** (Q4, full definition in `hosted-db-checks/q4_rls_auto_enable.hosted.txt`): created by the platform, not by any migration (owner `postgres`; probably the project's automatic-RLS option — inferred, not confirmed). It returns `event_trigger` and is used only by the event trigger `ensure_rls` on `ddl_command_end`; Postgres refuses to call such a function directly, so the default PUBLIC execute grant can't be used through the API. It only runs `alter table … enable row level security` on newly created `public` tables — it makes the database stricter, never looser. Its search path is pinned to `pg_catalog` (Q2 flags it only because the app's rule is an *empty* search path). **Verdict: environment difference, not a security finding; no change made.** T-SEC-13/T-SEC-09 are exact allow-lists and would flag it if pgTAP ever runs on the hosted project.

## Deployed app — email gate NFR-15 (T-DEP-02), reported by Hari, 5 Dec 2026

Live URL: `https://campus-events-eosin.vercel.app`. Auth settings (Phase 2) done by Hari: Site URL and the single Redirect URL = that origin; custom confirmation and recovery templates; custom SMTP via Brevo. Supabase had **4 extra wildcard Redirect URLs**, which Hari removed (security.md §6: the app's origin only, no wildcards). The links in both emails are built from `{{ .SiteURL }}` and go straight to the app's `/auth/confirm` route; the app passes no `redirectTo`.

| Step | Result |
|---|---|
| Signup on the live site → confirmation email → link → signed in | **Passed** |
| "Forgot password" → reset email → new password works | **Passed** |

**NFR-15 gate: met** (both emails arrived in the deployed environment, Hari, 5 Dec).

**Vercel Deployment Protection:** production was initially behind Vercel's login wall (a phone got a Vercel sign-in page instead of the app). Hari changed it to **Standard Protection** (preview deployments protected, production public); the live URL now opens publicly in a private browser window.

**Deliverability caveat:** the sender is a Gmail address sent through Brevo (no own domain, so no domain authentication of our own). University and other mail filters may put these emails in **spam or quarantine** — check there before concluding an email didn't arrive. Fallback if email fails: the pre-verified demo accounts (passwords set by `scripts/reset-demo.mjs`).

## Demo reset on the hosted project (Phase 4, 5 Dec 2026)

`node scripts/reset-demo.mjs --project-ref qsvgemrxehcmvbbtyhdi` (Hari's OK): **passwords set 6/6**; **demo events re-timed 0** — reading `public.events` with the secret key failed with `42501` (permission denied).

**Why 42501 is expected here:** it is consistent with the explicit-grants design (architecture §4.3, rule 16). Our migrations grant table and column rights only to `authenticated`, never to `service_role`; any rights `service_role` has come from Supabase's default privileges, not from us. The local CLI stack still applies those defaults (locally `service_role` can read and update `events`), while this hosted project evidently does not — so on the hosted project the secret key has no implicit table rights. The diagnostic query that would confirm the exact privileges was skipped (Hari).

**Decision (Hari, D-081): leave the demo event dates as seeded.** The seed set them relative to the 5 Dec push (start +2 to +7 days; one demo event is deliberately already past), so the upcoming demo events run until about 12 Dec. **Fallback if grading slips past that:** re-time them with a one-off SQL UPDATE run as the database owner (`npx supabase db query --remote --yes --file …`, with Hari's explicit OK) — no privilege change.

**Still to run on the hosted deployment:** live smoke test — done by Hari on the live site after P029 (UI visual refresh).
