# Deployment runbook (P028)

Single deployed app = the demo (D-015): Vercel (Hobby) + one Supabase project (Free). Every command against the hosted project needs Hari's explicit OK at that moment (CLAUDE.md rule 13). **Never paste a key, password or token into a chat, a file in Git, or a screenshot.**

Legend: 🧑 Hari (dashboard / own terminal) · 🤖 Claude Code · 🔒 remote command (OK required each time).

## Phase 0 — local gate (done in P028 before any remote step)
- Pre-deploy gate (D-031/D-033): word filter T-MOD-01/02 · quotas T-MOD-03/04, T-CON-02, T-AI-04/05 · flyer ownership T-SEC-03, T-STOR-02 · event area T-EVT-08 — full suite green at the deploy commit.
- Flyer limit 4 MB (D-074) because Vercel Hobby caps request bodies at 4.5 MB.
- Secret scan of the git history; T-ISO-06 (all routes dynamic); `scripts/reset-demo.mjs` tested locally.

## Phase 1 — Supabase project
1. 🧑 Create the project (Free, Postgres 17). Keep the DB password private.
2. 🧑🔒 In your own terminal (prompts for login / DB password):
   ```powershell
   npx supabase login
   npx supabase link --project-ref <ref>
   ```
3. 🤖🔒 `npx supabase db push --remote --dry-run` — should list the 10 migrations, change nothing.
4. 🧑/🤖🔒 `npx supabase db push --remote --include-seed` — **once**, on the fresh project (D-076). Stop on any error (each migration is its own transaction).

## Phase 2 — Auth settings (🧑 dashboard)
- Authentication → Sign in / Providers: **Confirm email ON**; email provider on; phone and anonymous sign-ins off; minimum password length **8**.
- URL configuration: **Site URL** = `https://<app>.vercel.app`; **Redirect URLs** = that origin only (no wildcards, no localhost).
- Email templates: *Confirm signup* ← `supabase/templates/confirmation.html` (subject "Confirm your CampusPulse account"); *Reset password* ← `supabase/templates/recovery.html` (subject "Reset your CampusPulse password").
- SMTP: custom SMTP with Brevo (host, port, login and SMTP key from Brevo's SMTP page; sender address verified in Brevo). **This deployment sends from a Gmail address through Brevo (no own domain)**, so emails may land in **spam/quarantine** — testers should check there; the fallback is the pre-verified demo accounts.
- After setting the Redirect URLs, **check the list for entries you didn't add** — this project had 4 extra wildcard URLs, which were removed (only `https://campus-events-eosin.vercel.app` remains).
- Rate limits: leave on; note the email-per-hour value.

## Phase 3 — Vercel (🧑 dashboard)
- Import the GitHub repo (Next.js). Environment variables, **Production only**, set before the first build:
  `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `GEMINI_API_KEY`.
  **Never** `SUPABASE_SECRET_KEY` / `DEMO_SUPABASE_SECRET_KEY` (ADR-004).
- `GEMINI_API_KEY`: a key created in a **separate Google project** (D-079 — Gemini limits are per project).
- Deploy; put the final URL into Phase 2's Site URL / Redirect URLs if it changed.
- **Deployment Protection:** set it to **Standard Protection** (previews protected, production public) and open the production URL in a private window to confirm. This project's production URL was first behind Vercel's login wall (a phone saw a Vercel sign-in page); changed to Standard Protection on 5 Dec.

## Phase 4 — demo accounts
1. 🧑 Create `.env.deploy.local` (git-ignored) with the names listed in `.env.example` under "Demo reset": hosted URL, hosted **secret** key, six passwords (≥ 12 characters).
2. 🤖🔒 `node scripts/reset-demo.mjs --project-ref <ref>` → prints counts only. Re-run later to re-time the demo events before grading.
3. 🧑 Share the demo credentials with the instructor privately (never in the repo, README or screenshots).

## Phase 5 — hosted DB checks (🤖🔒, read-only / rolled back)
- security.md §10 queries via `npx supabase db query --remote "<sql>"`: no public table without RLS; no `anon` privileges on app tables; `flyers` bucket private with its policies; demo/moderator/admin accounts only on `.example` addresses.
- `npx supabase test db --remote` (D-077): every file is one transaction that rolls back. The concurrency scripts are local-only and refuse anything else.

## Phase 6 — NFR-15 gate (🧑)
- Sign up on the live URL with your own university address → confirmation email arrives (check spam/quarantine) → link lands on the feed.
- "Forgot password" → reset email arrives → new password works.
- `https://<app>/login?next=https://evil.example` → after login you stay on the app (T-AUTH-08 redirect part).

## Phase 7 — smoke test on the live URL
Unverified login refused · student: feed → event → save · host: create event with a small flyer, autofill · moderator: application queue · Riverside visitor: no campus-only events · signed-in pages answer `Cache-Control: no-store`.

## Fallback if SMTP fails
The seeded demo accounts are pre-verified and get passwords from `scripts/reset-demo.mjs`, so the demo still works. NFR-15 is then recorded as **not met** (with evidence), not glossed over.
