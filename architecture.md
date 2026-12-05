# Architecture — Campus Events App (CampusPulse)

**Version 1.1** (30 Nov 2026) · Implements `docs/requirements.md` v1.2 · Security details in `security.md`
**Status:** design approved by Hari (P011) after independent review P008. **Nothing here is implemented or verified yet.**

---

## 1. Overview

A **modular monolith**: one Next.js application on Vercel, backed by one Supabase project (Postgres + Auth + Storage). There is no separate backend service.

The key design principle: **the database is the security boundary.** Every authorization rule lives in Postgres: Row Level Security (RLS) for *which rows*, column privileges for *which columns*, constraints and triggers for invariants, and a few privileged functions for moderation. If someone skips the UI and calls Supabase directly with their own session, they hit exactly the same rules.

```
 Browser (React, Tailwind, shadcn/ui, Leaflet)
    │  HTTPS — session cookie (Supabase Auth, via @supabase/ssr)
    ▼
 Next.js on Vercel (App Router, TypeScript)
    ├─ Server Components  → reads with the USER's session (RLS applies)
    ├─ Server Actions     → Zod-validate → writes with the USER's session (RLS + grants apply)
    ├─ Route Handler /api/flyer/extract → quota RPC → vision LLM → Zod → JSON to form
    │
    ▼                                   ▼
 Supabase                           AI provider (vision model)
    ├─ Auth (email + password, email confirmation)   ← image only, no account data
    ├─ Postgres: tables + RLS + column grants + triggers + private.* helpers
    └─ Storage: private bucket "flyers" (RLS on storage.objects)

 Email: Mailpit (local) / custom SMTP (deployed)
 Map tiles: OpenStreetMap-compatible provider (attribution shown)
```

**Trust boundaries** (detail in `security.md` §2): browser → Next.js (Zod) · any client → Supabase (RLS, grants, constraints) · Next.js → AI provider (output is untrusted data) · callers → privileged RPCs (each checks role, university and suspension itself).

**The Supabase secret key (successor to the legacy service-role key) is never used by the running app** — only by local seed/reset scripts. The app uses the URL + publishable key (successor to the anon key) with the user's session.

## 2. Technology stack

| Layer | Choice | Why |
|---|---|---|
| Framework | Next.js (App Router) + TypeScript strict | Server Components + Server Actions; one deployable |
| UI | Tailwind CSS + shadcn/ui | Accessible primitives (Radix), fast to build |
| Auth | Supabase Auth (email/password, confirm email ON) | Built-in verification and rate limits; cookie sessions via `@supabase/ssr` |
| Database | Supabase Postgres | RLS + column grants + triggers |
| Storage | Supabase Storage, private bucket | Storage policies reuse the visibility helper |
| Validation | Zod (shared schemas in `src/schemas`) | Friendly errors; the DB repeats every security-relevant rule (§4.9) |
| Maps | Leaflet + OSM-compatible tiles | Free; `maxBounds`/`minZoom` for campus locking |
| Directions | Google/Apple Maps URLs | Building-level navigation without building our own |
| AI | Vision-capable LLM with structured (JSON-schema) output, server-side | Flyer extraction (ADR-005) |
| Tests | SQL tests on local Supabase, Vitest, Playwright | See `docs/traceability-matrix.md` |
| CI | GitHub Actions: lint, typecheck, unit tests | Safety net on every push |
| Hosting | Vercel (Hobby) + Supabase (Free) | Zero-cost |
| Local dev | Supabase CLI (Docker) + Mailpit | Real Postgres/RLS locally; no email limits |

## 3. Data model

All app tables live in `public` with RLS **enabled**. Helper functions live in a `private` schema, which is **not** exposed through the Supabase Data API.

```
universities 1─* university_domains
universities 1─* profiles ─1 auth.users
profiles 1─1 account_status            (suspension; private)
profiles 1─* user_roles                (role, university_id)
profiles 1─* host_applications
profiles(host) 1─* events *─1 categories
events 1─* comments (1 level: question → host reply via parent_comment_id)
events / comments 1─* reports (event_id XOR comment_id)
events 1─* event_likes, event_saves ; profiles 1─* host_follows
audit_log (append-only, university-scoped), quota_limits, quota_usage, burst_usage, blocked_terms
```

| Table | Key columns | Notes |
|---|---|---|
| `universities` | id, name, slug, timezone, event_area (min/max lat/lng), campus_bounds (min/max lat/lng), map_center | Event area = campus + ~5 km (FR-10); campus bounds for Happening Now |
| `university_domains` | domain **unique**, university_id | Exact-match allow-list |
| `profiles` | id = auth.users.id, university_id, display_name (1–50 chars, D-032), created_at; unique (id, university_id) | **Public fields only.** Email stays in `auth.users`; suspension in `account_status` (SEC-01). The (id, university_id) key is the target of composite FKs from `events` and `user_roles`, so an event's or role's university always equals the user's (D-032) |
| `account_status` | user_id PK, suspended_at, reason, suspended_by | Readable by the user and their university's moderators/admins; written only by `suspend_user` / `unsuspend_user` |
| `user_roles` | PK (user_id, role), role (`host`/`moderator`/`admin`), university_id, granted_by | No direct writes. `admin` rows only from seed/SQL (D-026) |
| `host_applications` | id, user_id, org_name, org_role, description, proof_url, status, decided_by, decision_reason | Partial unique index: one `pending` per user. Users may INSERT only; no UPDATE |
| `categories` | id, name | Seeded: Academic, Career, Tech, Arts, Sports, Social, Workshop, Other |
| `events` | id, host_id, university_id, title, description, category_id, starts_at, ends_at, event_type, lat, lng, room_note, meeting_url, visibility, status (`published`/`cancelled`), moderation (`visible`/`hidden`/`removed`), flyer_path, dedupe_key, created_at | Host may update only editable columns (§4.3). Unique index on `dedupe_key` where `status = 'published'`. **`like_count` (built P025, migration 7):** maintained by a trigger on `event_likes`, no INSERT/UPDATE grant, readable wherever the event is (counts inherit `can_view_event`; T-SOC-04) |
| `comments` | id, event_id, author_id, **parent_comment_id** (nullable), body, is_host_reply, moderation, created_at | Questions have no parent; replies point to a top-level question on the same event and may be written only by that event's host (D-023) |
| `event_likes` / `event_saves` | PK (user_id, event_id) | PK prevents duplicates |
| `host_follows` | PK (follower_id, host_id) | **Planned (P1, FR-21, D-034):** `host_id` must hold the `host` role — enforced in the follows migration (a role check readable by the policy, e.g. a `private` helper), with SQL tests. Migration 1 accepts any profile |
| `reports` | id, reporter_id, **event_id** (nullable FK), **comment_id** (nullable FK), reason, status (`pending`/`dismissed`/`actioned`), created_at | CHECK exactly one target; unique (reporter_id, event_id) and (reporter_id, comment_id) (ARCH-06) |
| `audit_log` | id, actor_id, **university_id**, action, target_table, target_id, reason, created_at | Inserted only inside privileged functions; no UPDATE/DELETE for anyone (SEC-04) |
| `quota_limits` | action PK (`event`, `comment`, `extract`), per_user_daily, global_daily, burst_seconds | Trusted config; only migrations change it (SEC-07) |
| `quota_usage` | PK (scope, action, day), count | scope = user id or `'global'`; day in university time zone |
| `burst_usage` | PK (user_id, action), last_at | Independent of the day, so the burst limit doesn't reset at midnight (ARCH-05) |
| `blocked_terms` | term | Read only by the filter function |

Times are `timestamptz` (UTC); the UI formats them in `universities.timezone`.

## 4. Key mechanisms

### 4.1 Signup and university assignment (FR-01–03)
- `BEFORE INSERT OR UPDATE OF email ON auth.users` trigger: lowercase the domain and look it up in `university_domains` (exact match).
  - Insert with no match → `RAISE EXCEPTION` → signup fails, even via direct Auth API.
  - Email update to a domain of a different (or no) university → exception → change blocked.
- `AFTER INSERT` trigger creates `profiles` (with matched `university_id`) and an empty `account_status` row. Display name comes from signup metadata (trimmed of all leading/trailing whitespace, ≤ 50 chars); if it is missing or whitespace-only the trigger uses a neutral alias `Member-` + the first 6 hex chars of the user id — **never** the email local part (M1-09, D-037). The signup form requires a display name (ui-design §4.1).
- Confirm email is ON (no session until verified); helpers also check `email_confirmed_at`.
- **Auth UI (P019):** the signup form calls `public.is_allowed_domain(domain)` (anon-callable, SECURITY DEFINER, boolean only, sends only the domain) for a friendly hint while typing, and the signup Server Action calls it again before `signUp`. Supabase Auth hides the trigger's message from supabase-js (it returns "Database error saving new user"), so this pre-check is how the friendly message is produced. **The trigger stays the real check.** Email links (custom templates in `supabase/templates/`) go to the app's `/auth/confirm?token_hash=…&type=…`, which calls `verifyOtp` server-side (works on any device). `?next=` return URLs accept only same-origin relative paths.
- No email-change UI. Auth abuse controls (rate limits, redirect allow-list, non-enumerating messages) are Supabase Auth settings — see `security.md` §6.

### 4.2 Authorization helpers (`private` schema)
All are `SECURITY DEFINER`, `STABLE`, `SET search_path = ''`, with fully qualified names.

| Function | Definition |
|---|---|
| `private.is_active_member()` | caller has a profile **and** a confirmed email **and** that email's domain still maps to the profile's university (re-validation, FR-03, D-032) |
| `private.is_suspended()` | **fails closed** (M1-06): TRUE unless the caller has an `account_status` row with `suspended_at IS NULL` — a missing row counts as suspended |
| `private.can_write()` | `is_active_member() AND NOT is_suspended()` |
| `private.has_role(r, uni)` | caller holds role `r` for university `uni`, or holds `admin`. Role-**or**-admin, caller only (documented by `COMMENT ON FUNCTION`); exact-role / target-user checks get their own helpers with the privileged RPCs (D-040) |
| `private.can_view_event(e)` | see below |

```sql
-- ARCH-01: every branch requires a verified member (suspended users can still read)
private.is_active_member()
AND (
      ( e.status IN ('published','cancelled')
        AND e.moderation = 'visible'
        AND ( e.visibility = 'open' OR e.university_id = private.current_university() ) )
   OR e.host_id = auth.uid()
   OR private.has_role('moderator', e.university_id)      -- has_role includes admin
)
```
Every child table (`comments`, likes, saves, reports, storage objects) uses `can_view_event(parent)`. Each branch has its own SQL test.

**Grants for helpers (SEC-07):** `authenticated` gets `USAGE` on schema `private` and `EXECUTE` only on these policy helpers, because RLS evaluates them as the caller. They can't be called through the API because `private` isn't an exposed schema. Trigger functions have `EXECUTE` revoked from `public`.

### 4.3 Column privileges and protected fields (ARCH-02, SEC-01, SEC-03)
Supabase grants broad table privileges to `anon` and `authenticated` by default. The first migration **revokes** them on every app table, then grants back only what each role needs:

| Table | `authenticated` may INSERT columns | may UPDATE columns | DELETE |
|---|---|---|---|
| events | all user-supplied fields (host_id/university_id forced by trigger; moderation/status defaulted) | title, description, category_id, starts_at, ends_at, event_type, lat, lng, room_note, meeting_url, visibility, flyer_path, status (only → `cancelled`, enforced by CHECK in trigger) | none |
| comments | event_id, body, `parent_comment_id` (**granted in migration 8 together with the reply trigger**, M1-01/M1-04) | **body only**, own **visible** comments (D-067, approved) | own **and visible** (RLS; hidden/removed comments stay, D-042); a comment with any report can't be deleted (`reports.comment_id ON DELETE RESTRICT`, D-035) |
| profiles | — | display_name | none |
| host_applications | org_name, org_role, description, proof_url | none | none |
| reports | **none until the reports feature** (deferred, D-041); then event_id, comment_id, reason | none | none |
| event_likes / event_saves | key columns | none | own (RLS) |
| host_follows | **none until the follows feature** (deferred, D-041; resolves M1-02 for now); then host_id + host-role check (D-034) | none | own (RLS) |
| everything else | none | none | none |

`anon` gets nothing on any app table. Ownership, university, moderation, `is_host_reply`, timestamps and statuses can change **only** inside privileged functions (which run as the table owner). No session/transaction settings are used for authorization.

**Owner and university columns (D-032):** instead of a forcing trigger, `host_id` / `author_id` / `reporter_id` / `user_id` / `follower_id` default to `auth.uid()` and `events.university_id` defaults to `private.current_university()`; `authenticated` has **no INSERT privilege** on those columns, so a client cannot supply them. The RLS `WITH CHECK` still repeats `owner = auth.uid()` (defence in depth). Migration 1 also revokes Supabase's default privileges for future tables, sequences and functions in `public`, so anything added later starts closed. Migration 2 additionally revokes PostgreSQL's built-in **EXECUTE-to-PUBLIC** default for functions created by `postgres` in any schema (M1-05); every privileged function still revokes/grants explicitly. T-SEC-13 checks the **effective** privileges (incl. PUBLIC) against this table.

### 4.4 Writes and invariants
- **Write gate:** every INSERT/UPDATE/DELETE RLS policy includes `private.can_write()` — deletes too (D-024: suspended = strictly read-only).
- **Word filter:** `BEFORE INSERT OR UPDATE` triggers on comments and events → `private.contains_blocked_term(text)` (lowercase, leetspeak map, collapse repeats, strip punctuation).
- **Daily quotas:** trigger calls `private.consume_quota(action)`. The function reads the limits from `quota_limits` (the caller can't pass a limit) and atomically upserts both the user row and the `global` row in `quota_usage`:
  `INSERT … ON CONFLICT DO UPDATE SET count = count + 1 WHERE count < limit RETURNING count` — no row → limit reached. Day = today in the university time zone.
- **Burst limit (ARCH-05):** same function does `INSERT … ON CONFLICT (user_id, action) DO UPDATE SET last_at = now() WHERE burst_usage.last_at < now() - burst_seconds RETURNING …` — atomic and independent of the date.
- **Duplicates:** `dedupe_key` (normalized title + host + start minute + rounded location/meeting URL) with a unique index; concurrent duplicates fail at commit.
- **Comments / replies (D-023):** trigger sets `is_host_reply = (author_id = event.host_id)`; if `parent_comment_id` is set it must reference a **top-level** comment on the **same event**, and the author must be the event's host — otherwise rejected. A question can't be deleted while any reply under it is `hidden` or `removed` (D-045), so a moderated host reply isn't erased by deleting its question. **Built in P026 (migration 8):** one P0002 for every invalid parent (raised before the FK check, M1-04); no new comments on cancelled events (D-064); word filter + 30/day + 10 s burst; replies under a hidden/removed question unreadable (D-065, `private.comment_parent_visible`). Cancelled-event checks stay silent when the caller can't see the event, so RLS answers 42501 (no existence oracle).
- **Reports (ARCH-03):** `AFTER INSERT` trigger first locks the target row (`SELECT … FROM events|comments WHERE id = … FOR UPDATE`), then counts distinct pending reports. Under READ COMMITTED each statement gets a fresh snapshot after the lock, so the second concurrent report sees the first. At ≥ 5 it runs `UPDATE … SET moderation = 'hidden' WHERE moderation = 'visible'` — so `removed` content is never downgraded. `restore_content()` takes the same lock, sets `visible`, and marks pending reports `dismissed`.
- **Flyer attachment (ARCH-07):** trigger on events INSERT/UPDATE of `flyer_path` requires `flyer_path` to start with `host_id || '/'` and the object to exist in `storage.objects` (bucket `flyers`). A storage DELETE policy blocks deleting any object referenced by an event.
- **Built in P024 (migration 6):** word filter on events (`private.normalize_text` / `contains_blocked_term`: whole-word match, each letter may repeat, so terms are never collapsed), `private.consume_quota` (events via an AFTER INSERT trigger; comment burst/cap and the global extraction cap ready, tested at function level), event-area and flyer triggers, a cancelled event can't be edited (D-057). Errors use fixed codes CP001–CP006 that the app maps to friendly text. **Quota scope (D-059, approved):** only database-level inserts with no signed-in user bypass the event quota — the `postgres` role (seed, migrations, SQL editor) and local scripts using the secret key. **Every insert through the app or the Data API is counted**, because it always carries a user session — including users holding the app's `admin` role. `consume_quota()` itself refuses to run without a user.

### 4.5 Privileged functions (RPC, exposed in `public`)
`approve_host_application(id)`, `reject_host_application(id, reason)`, `moderate_content(target, id, action, reason)`, `restore_content(target, id)`, `set_moderator(user, grant bool)`, `suspend_user(user, reason)`, `unsuspend_user(user)`, `consume_extract_quota()`.

**Built in P020 (migration 4):** `approve_host_application`, `reject_host_application` (reason required), `moderate_content`. Each locks the row it changes (`FOR UPDATE`; T-CON-04), checks `can_write()` + moderator of the target's university (admin: any) and returns one `P0002 "… not available"` for not-found / not-allowed / own application; then `55000` (already decided / state not allowed), `22023` (reason, unknown action/target). Moderators can't moderate their own or an admin's content (`42501`, D-048); removed is final in the app (D-047). **Migration 5 (P022, review P021, D-051):** the role/university/not-self conditions are part of the `FOR UPDATE` query, so a caller who may not act never takes or waits for the lock (M4-01); `can_write()` is re-checked after the lock (M4-03); NULL target/action → `22023` (M4-02). Races: T-CON-04/05/06/07.

**This release (D-041, D-044):** `moderate_content` handles `hide`, `remove` **and** `restore` (restore = back to `visible` + audit row, no report logic). `restore_content` (with report dismissal), `set_moderator`, `suspend_user` and `unsuspend_user` are deferred with FR-27 / FR-30.

Every one: `SECURITY DEFINER`, `SET search_path = ''`, starts with `can_write()` + role + university checks, blocks acting on yourself where relevant, writes its changes **and** the audit row in one transaction, `REVOKE EXECUTE FROM public, anon`, `GRANT EXECUTE TO authenticated`.

**Role matrix (SEC-04):**

| Action | Moderator | Admin |
|---|---|---|
| Approve/reject hosts | own university | any |
| Hide/restore/remove content | own university | any |
| Suspend students/hosts | own university | any |
| Suspend moderators | — | any |
| Suspend admins | — | — (SQL only) |
| Grant/revoke moderator | — | yes |
| Grant/revoke admin | — | — (seed/SQL only, D-026) |

Because no app path can remove an admin, the last-admin case can't occur through the app.

### 4.6 Flyer storage (FR-13, SEC-05, SEC-06)
- Private bucket `flyers`; bucket limits: 4 MB (migration 10, D-074 — was 5 MB; Vercel Hobby caps request bodies at 4.5 MB), `image/jpeg|png|webp` (no SVG).
- Path `{host_user_id}/{uuid}.{ext}`. INSERT policy: folder = `auth.uid()`, caller is a host, `can_write()`.
- The Server Action checks magic bytes before uploading. **Accepted limitation (D-025):** a host calling the Storage API directly bypasses that check; bucket MIME/size limits still apply, and files are only ever shown via `<img>` (never linked for download or opened), so a disguised file isn't executed.
- SELECT policy: owner, or an event with this `flyer_path` passes `can_view_event`. DELETE policy: owner, `can_write()`, and not referenced by an event.
- Signed URLs are created server-side per render with a **5-minute** lifetime.
- **Built in P024:** bucket + policies in migration 6. Object names must match `{uid}/{uuid}.{jpg|png|webp}`; no UPDATE policy (no overwrite/move). Policy helpers `private.flyer_visible(name)` / `private.flyer_attached(name)` (D-055). Flyers render through `next/image` with `unoptimized`, so the optimizer never caches a signed URL.

### 4.7 AI flyer extraction (FR-32–35, FR-39)
```
Host uploads image → /api/flyer/extract (Route Handler, Node runtime)
 1. Session check (401 JSON when signed out; the proxy doesn't redirect /api/*)
 2. Validate size ≤ 4 MB (D-074) and magic bytes — BEFORE the quota, so a bad file costs nothing (D-069)
 3. RPC consume_extract_quota() (host role, can_write, per-host + global daily caps)
 4. Call vision model: fixed system prompt + image only + JSON schema; 15 s AbortController timeout
 5. Zod-parse (types, lengths, ISO date/time, category ∈ list); fail → error
 6. Return fields (null where absent) → client fills ONLY empty fields, marks them "AI-filled"
```
- **Built in P027 (migration 9):** `public.consume_extract_quota()` (SECURITY DEFINER, no arguments, 42501 / CP004) on top of migration 6's `private.consume_quota('extract')`. Provider: Google Gemini `gemini-3.6-flash`, thinking LOW (D-073; spike numbers in `ai-context/model-selection.md` §6), code in `src/lib/ai/`. Location text fills Room note (D-070); a date with no year stays empty (D-071). Errors are fixed codes (`src/features/flyer-ai/messages.ts`); timeouts, provider errors and invalid output all show "Couldn't read the flyer — please fill in manually." The UI counts AI-filled fields and keeps Publish disabled until the host ticks "I have reviewed the AI-filled details" (ui-design §10.1).
- **Testing without the real API (D-068):** no fake provider exists in `src/`. Vitest replaces the Gemini module with a fake from `tests/unit/helpers/` and calls the route handler directly; E2E mocks `/api/flyer/extract` in the browser for the host flow (so E2E doesn't cover the route's success path — accepted trade-off) and hits the real route only for refusals (student 403, signed-out 401). The real-model evaluation (`npm run eval:flyers`, T-AI-01) is local only; results in `docs/flyer-evaluation.md`.
- The model has no tools; its output only fills a form a human reviews.
- **The app** stores no flyer text or model output (logs only success/failure + latency). **The provider's** own data handling applies; the upload form says so (SEC-10).
- Provider spending cap set in the provider dashboard where supported (SEC-08).
- Provider choice is tested on **Dec 1** with 2 synthetic flyers (image input, structured output, free tier, latency) before building the feature (ARCH-09).

### 4.8 Rendering and caching
- Routes under `(app)/` set `dynamic = 'force-dynamic'`; no data caching around user-specific queries.
- Public routes: `/login`, `/signup`, `/verify`, `/reset` and the `/auth/confirm` email-link handler only. `src/proxy.ts` sends signed-out users to `/login?next=<path>` and unverified users to `/verify`; `(app)/layout.tsx` checks again.
- **Server Actions (P025, T-UI-03):** the proxy does not redirect Server Action POSTs (a redirect answer breaks the client); every write action starts with `requireUser()`, which redirects a signed-out user to `/login?next=<the page>` (same-origin referer only). RLS still refuses the write.
- **Feed and search (P025, D-060):** `public.list_events(...)` — SECURITY INVOKER with `search_path = ''`, so RLS decides the rows; it only narrows to published, visible, not-ended events, keyset-paged by (starts_at, id). Nav links use `prefetch={false}` (dynamic, per-user pages).

### 4.9 Where each rule is enforced (ARCH-08)
| Rule | Zod (UX) | Database enforcement |
|---|---|---|
| Text lengths (title 120, description 2000, comment 500, room note 200, org name/role 200, host-application description 2000, report reason 500, display name 50 — D-032, D-034) | ✓ | `CHECK (char_length(...) <= n)` |
| Required text not blank (title, comment, display name, org name/role, application description, report reason) | ✓ | `CHECK (col ~ '[^[:space:]]')` — rejects tab/newline-only text too (M1-12); some Unicode spaces not covered (requirements §4) |
| `https://` links (meeting URL, proof URL) | ✓ | `CHECK (col ~ '^https://')` |
| Enum values (event_type, visibility, status, moderation, report status) | ✓ | Postgres enum types |
| End after start; finite times | ✓ | `CHECK (ends_at > starts_at)` + `CHECK (isfinite(starts_at) AND isfinite(ends_at))` (M1-10) |
| Type-specific fields (pin for in-person/hybrid, URL for online/hybrid) | ✓ | `CHECK` on event_type |
| Pin inside event area | ✓ | trigger compares to `universities.event_area` |
| Category, parent comment, report targets exist | ✓ | foreign keys |
| Ownership, university, moderation fields | — | column grants (§4.3) + triggers |
| Reply rules | — | trigger (§4.4) |
| Flyer ownership | — | trigger + storage policy (§4.4, §4.6) |
| Limits, duplicates, blocked words | — | triggers + unique index |

### 4.10 Indexes (ARCH-10)
`events (university_id, moderation, status, starts_at, id)` · `events (host_id, starts_at)` · `comments (event_id, created_at)` · `reports (event_id) WHERE status = 'pending'` and `(comment_id) WHERE status = 'pending'` · `host_applications (user_id) WHERE status = 'pending'` · `user_roles (user_id, role, university_id)` · `event_saves (user_id, event_id)` (PK) · `host_follows (follower_id, host_id)` (PK) + `(host_id)`.

### 4.11 Maps
Pin picker limited to the university `event_area` (DB repeats the check). "Get directions": `https://www.google.com/maps/dir/?api=1&destination=lat,lng` and `https://maps.apple.com/?daddr=lat,lng`. Happening Now (P2) uses `campus_bounds` with `maxBounds` + `minZoom`.

## 5. Application structure

```
src/
  app/
    (auth)/login, signup, verify, reset
    (app)/                      # authenticated, force-dynamic
      page.tsx                  # Home feed
      explore/ following/ saved/ map/
      events/[id]/ events/new/ events/[id]/edit/
      host/apply/ host/events/
      moderation/ admin/ profile/
    api/flyer/extract/route.ts
  features/<feature>/{components, actions.ts, queries.ts}
    auth/ events/ comments/ social/ hosts/ moderation/ flyer-ai/ maps/
  lib/supabase/                 # server.ts, client.ts, middleware.ts
  lib/ai/                       # provider client, prompt, timeout wrapper
  schemas/                      # Zod schemas
  types/database.ts             # generated
supabase/
  migrations/  tests/  seed.sql
scripts/reset-demo.ts           # local only; secret key (formerly service-role)
tests/unit/ tests/e2e/
```

## 6. Environments

| | Local | Deployed (= demo, NFR-14) |
|---|---|---|
| Supabase | CLI in Docker | Supabase Free project |
| Email | Mailpit | Custom SMTP (NFR-15 gate) |
| Data | `seed.sql` | Same synthetic seed + pre-verified demo accounts on `charlotte-demo.example` / `riverside-state.example` — reserved domains mapped in `seed.sql` only, so no mailbox can recover them; passwords only via `scripts/reset-demo.ts` (D-030, D-036) |
| Secrets | `.env.local` (git-ignored) | Vercel env vars |

Remote migrations (`supabase db push`) and deploys run only with Hari's approval.

## 7. Architecture Decision Records (summary)

| ADR | Decision | Main alternative rejected | Why |
|---|---|---|---|
| 001 | Modular monolith: Next.js + Supabase | React + FastAPI; microservices | Fewer moving parts for 3 build days |
| 002 | Authorization in Postgres (RLS + grants + triggers) | Checks in Next.js only | Direct API calls can't bypass the database |
| 003 | Domain check as `auth.users` trigger (insert **and** email update) | "Before User Created" hook | Hook covers creation only; trigger covers both and is SQL-testable locally |
| 004 | No secret (service-role) key at runtime | Secret key for convenience | Limits blast radius; keeps RLS meaningful |
| 005 | Server-side vision LLM, JSON-schema output; provider confirmed Dec 1 | Client-side calls; OCR + regex | Key stays secret; structured output |
| 006 | Private flyer bucket, 5-min signed URLs | Public bucket; 1-h URLs | Campus-only flyers stay private; short leak window |
| 007 | Leaflet + OSM; external directions | Google Maps JS; in-app navigation | Free, no key |
| 008 | Atomic quota/burst upserts; unique index for duplicates; row lock for reports | Count-then-insert | Correct under concurrency |
| 009 | Column privileges for protected fields | Trigger + transaction-local setting | Settings aren't an authorization boundary (P008 ARCH-02) |
| 010 | Admin role only via seed/SQL | Admin-management UI | No app path to escalate to or remove admin |
| 011 | Upload check in Server Action + bucket limits + `<img>`-only display | Trusted upload pipeline | A trusted pipeline needs the secret (service-role) key at runtime (conflicts with ADR-004) |

## 8. Known trade-offs
- Much of the logic lives in SQL, which is harder to unit-test than TypeScript; mitigated by SQL tests on local Supabase.
- `can_view_event` runs per row; fine at demo scale.
- `is_active_member()` (called by almost every policy, including inside `can_view_event`) joins `auth.users` → `profiles` → `university_domains` to re-check the email domain on **every evaluated row** (D-032). Cost: a few indexed PK lookups per row; acceptable at ≤ 200 events. If the feed gets slow (NFR-05), wrap calls as `(select private.is_active_member())` so Postgres evaluates them once per statement.
- Direct storage uploads skip the magic-byte check (ADR-011).
- Signed URLs remain valid up to 5 minutes after a visibility change; already-downloaded images can't be recalled.
