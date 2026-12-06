# Iteration Log

## Visual refresh — 6 Dec 2026 (P029, Claude Code → Hari: 1A 2A 3A 4A, D-082; branch `ui-refresh`, not merged)

**Scope:** CSS/Tailwind/copy only (Hari's rules). Theme tokens (indigo + coral, warm neutral), glassy sticky header with logo mark and `aria-current` active state, 3-column feed, restyled cards, CSS-only aurora/grain/hover/slide-in/micro-bounce (all off with reduced motion; static gradient on form/auth pages), same tokens on every other page. Contrast: 18 pairs computed, all ≥ 5.45:1. Checks: lint, typecheck, Vitest 202/202, Playwright 34/34 (no E2E change needed — no tested copy changed).

**Iterations driven by measurement:**
- Fair before/after needed: the first "after" number (FCP 1 628 ms) was taken at a different time from the baseline (188 ms), with Docker just restarted. Claude Code committed the work, rebuilt `main` and the branch back to back with the same script: **main FCP 240 ms vs refresh 1 384 ms** — a real regression.
- Probe (one effect disabled at a time) was noisy, but the large `filter: blur(80px)` aurora blobs were the main cost without GPU rasterization → **redrawn as radial gradients** (same look, no filter): FCP 488 ms, LCP 768 ms. With every effect disabled FCP was still ~450 ms; the remaining ~200 ms was not explained (timebox).
- LCP lagged because cards faded in from transparent → Hari "A": slide-only animation, re-measured once: FCP 492, LCP 908, CLS 0.0164 — **no LCP improvement in that single run**; kept as requested, reported as measured, no further investigation (Hari).
- Timebox: the first 90-minute session overran before push/docs; Claude Code stopped and reported as instructed; the 20–30-minute follow-up finished them.

**Caught along the way:** Docker Desktop had stopped (local stack unreachable) → started it. A label/selector risk check: the only tested copy ("Upcoming events") was kept. A `prefetch={false}` Claude Code added to the logo link was reverted as a behaviour change outside a CSS-only task. Before/after screenshots used a freshly reset **local** DB with throwaway passwords (scratch file, local stack only, deleted at the end).

**Preview:** branch pushed; Vercel status "success"; branch alias answers with a 302 to Vercel sign-in (Standard Protection on previews, as intended). Hari runs Lighthouse (production vs preview). **Not verified:** reduced-motion in a real browser, Lighthouse, real-device GPU performance.

## Deploy — 5 Dec 2026 (P028, Claude Code → Hari: 1A 2A 3A 4A 5A; D-074 – D-081)

**P027 follow-up decisions (Hari):** keep prompt v2 and re-run the evaluation on Sunday after the free-tier limit resets, with 2–3 held-out flyers (if no time: report v1 + "v2 unmeasured"); the free-tier request limit is a known limitation, no billing.

**Plan findings that changed the deploy:**
- **Vercel Hobby caps request bodies at 4.5 MB**, but FR-13 allowed 5 MB flyers → a 4.5–5 MB upload would get a raw platform 413. Hari approved a **requirement change to 4 MB** (D-074): tests changed first and failed (4 unit, 1 SQL), then the constant, messages, hints, `bodySizeLimit` and **migration 10** (bucket 4 MiB) → green. FR-13, US-06 AC4, ui-design §4.4, architecture §4.6/§4.7, security §7 updated with the reason.
- **`scripts/reset-demo` didn't exist** although NFR-14 and the seed header referred to it → built (D-075, D-078): sets demo passwords from `process.env` and re-times the seed events (they start 1–7 days after seeding, so the feed would empty before grading). Refuses CI, a URL/project-ref mismatch, `--local` with a non-local URL, missing or short passwords; prints counts only. Unit-tested (15) incl. a drift check against seed.sql; run against the local stack: 6/6 passwords, 7 events re-timed, demo logins work, wrong password refused.
- **Gemini quotas are per Google project, not per key.** The planning chat's wording ("a separate prod key") would have put the production key in the project whose quota the P027 evaluation had exhausted → **planning-chat mistake, caught from Google's rate-limit docs**; Hari: production key in a separate Google project (D-079).
- `supabase link` / `db push` prompt for the DB password; Claude Code's shell can't answer prompts → Hari runs those in his own terminal, so the password never enters the conversation.

**Near-miss #3 (secret in a tracked file, Phase 1):** while linking the hosted project, a 16-character credential-like string was typed on its own line into `.env.example` (tracked by Git). Claude Code saw it in the editor change, checked that it was uncommitted and absent from all history (without printing it), refused to commit anything, and asked Hari to remove it and rotate it. Hari removed the line, **reset the DB password and re-linked** (the new password was never entered in any file or chat); Claude Code confirmed `.env.example` matched the commit again before the push. (Numbered #3 by Hari; the other secret near-miss in this log is the `.env.local` attachment in P027.)

**Phase 1:** dry run listed exactly the 10 migrations. The real push via Claude Code's shell was **refused by the Supabase CLI** ("Confirmation required … running in agent mode. Nothing was changed.") — the CLI wanted `--yes`, which Hari hadn't approved, so Claude Code didn't add it and asked; Hari ran `npx supabase db push --remote --include-seed --yes` in his own terminal (option B). His terminal output (screenshot): "Confirmed by --yes: Apply 10 migrations and seed 1 file … production", all 10 migrations applied, "Seeding data from supabase/seed.sql…", "Finished supabase db push." Independent verification follows in Phase 5.

**Phase 5 (hosted, read-only, Hari: "ok 1 and 2"):** (1) `migration list --remote`: all 10 versions identical local ↔ remote. (2) security.md §10 query — the CLI refused plain `db query` in agent mode ("Confirmation required … For a read-only statement, pass --read-only"); Claude Code checked `--help` (`--read-only` = read-only transaction) and ran the approved query with it — strictly less capability, still no `--yes`. Result identical to the local baseline: 0 of 18 public tables without RLS, 0 anon table/column grants, `flyers` bucket private, 4 MiB, policies `flyers_delete_own, flyers_insert_own, flyers_select`, 0 privileged accounts outside `.example`, 6 demo users, 8 demo events, 4 domains. Claude Code's first display cut off 3 fields (`Select-Object -Last 12`), so the same read-only query ran a second time to show them.

**Phase 5.2, SQL suite on the hosted DB (D-077) — attempt 1 failed in setup:** `test db --remote` first refused without `--yes`; Hari: "OK --yes for test db". Then all 12 files stopped at their first assertion: `function plan(integer) does not exist` → 0 assertions ran (nothing passed or failed), nothing persisted (each file rolls back; a read-only check afterwards showed pgTAP not installed). Diagnosis (read-only query, Hari "OK diagnostic"): pgTAP 1.3.3 available; the hosted session's `search_path` is `"$user", public` — no `extensions`, where the tests create pgTAP (locally `"$user", public, extensions`). Claude Code's output filter dropped two fields on the first diagnostic run (regex bug), so it ran a second time. Fix (Hari "ok fix"): one line after `begin;` in all 12 test files, `set local search_path = public, extensions;` — states the local search path explicitly; no assertion changed; installing pgTAP into `public` instead was rejected because T-SEC-13 audits executable functions in `public`. Local suite 541/541 after the change. **Attempt 2 (Hari "ok --yes for db") failed identically** (`plan(integer) does not exist`, now line 10; Tests=0) → the search-path hypothesis was wrong or incomplete: it rested on a diagnostic that ran as `supabase_read_only_user`, not as the role `test db` uses. Claude Code stopped (CLAUDE.md "stop after three tries") instead of guessing a third fix on production.

**Lesson (AI mistake):** the first diagnostic ran as the **wrong role** (`supabase_read_only_user`, used by `db query --read-only`) while the failing session belonged to the CLI's test role, so its `search_path` was not evidence about the failing session. Claude Code treated it as confirmation and spent a production run on the resulting fix.

**Hari: "A + revert" (D-080).** (1) Revert `f1a1a52`: the 12 test files are byte-identical to `92d95dc` again; local 541/541. (2) Hosted catalog checks: Q1 (T-SEC-13), Q2 (T-SEC-09, body hashes), Q3 (RLS, policies with expression hashes, triggers) — run locally first, then on the hosted DB after "OK remote" with `--read-only` from the same SQL files (`scripts/hosted-checks/`). **Q3 identical; Q1/Q2 identical for every app object.** One difference: `public.rls_auto_enable()` exists only on the hosted project (SECURITY DEFINER, executable by anon/authenticated by default, search_path `pg_catalog`). Per Hari's rule, no conclusion from the catalog line alone: Q4 (read-only, "ok Q4") showed its full definition — returns `event_trigger`, used only by the platform's `ensure_rls` event trigger, enables RLS on newly created `public` tables. Not callable via the API, only makes the DB stricter → **environment difference, not a finding; nothing changed on production.** ~25 of the 30-minute timebox.
- Also caught while documenting: Hari's outline said "local + CI 541/541", but `ci.yml` runs only lint, typecheck and Vitest — `docs/test-results.md` says so instead of claiming a CI SQL run.
- **Phase 2 (Hari):** Site URL + single Redirect URL = `https://campus-events-eosin.vercel.app`, templates, Brevo SMTP (Gmail sender, no own domain → spam risk, documented). Supabase had **4 extra wildcard Redirect URLs**, which Hari found and removed (not added by us; origin not established). Claude Code confirmed from the code that both email links use only `{{ .SiteURL }}` and the app passes no `redirectTo`, so no path entries are needed. NFR-15 signup half passed on the live site (Hari); reset half not yet reported — Hari's message still contained the template placeholders "[inbox/spam]" and "[result]", which Claude Code did not fill in.
- **Claude Code mistake:** commit `819990f` (docs) also contained `supabase/templates/recovery.html`, which Claude Code had not edited — a whitespace-only change in the working tree (7 lines indented by 5 spaces; link and text unchanged) was swept in by `git add -A` and pushed without checking the staged file list against the files actually changed. No functional or secret impact. Fix: stage named files only and read `git status` before every commit.
- **Phase 4 attempt 1:** `reset-demo.mjs --project-ref qsvgemrxehcmvbbtyhdi` (Hari "OK reset-demo") refused before any network call — all six passwords in `.env.deploy.local` shorter than 12 characters. Nothing changed on the hosted project.
- **NFR-15 met (Hari):** both emails arrived on the live site; the reset's new password worked. The inbox/spam folders stayed blank in three of Hari's messages; Claude Code did not guess them, and Hari then dropped the field as not needed (NFR-15 only requires arrival). **Vercel Deployment Protection** initially put production behind a Vercel login (seen on a phone); Hari switched to Standard Protection — production public, previews protected. Template: Hari keeps his whitespace version of `recovery.html` (no follow-up commit).
- **Phase 4 attempts 2–3:** refused again (passwords under 12 characters). Claude Code checked the file's modification time (metadata only): the last save was before the first attempt — the fix was still unsaved in the editor. Nothing was sent to the hosted project.
- **Phase 4 attempt 4 (after the save at 20:56:54):** passwords set **6/6**; re-timing the demo events failed — `42501` reading `public.events` with the secret key. Locally `service_role` has SELECT/UPDATE on `events`; on the hosted project it apparently has no privilege there (consistent with a project created with newer defaults, like the platform's `rls_auto_enable` from Q4 — not confirmed). No retry. **Hari: C (D-081)** — leave the demo event dates as seeded (upcoming ones run until about 12 Dec), skip the diagnostic; the 42501 is consistent with the explicit-grants design (our migrations never grant `service_role`); fallback if grading slips: a one-off SQL re-time as the database owner, with his OK.
- **Plan correction (Hari):** P029 is the **UI visual refresh**, not the smoke test (Claude Code had assumed "P029 = smoke test"). Hari runs the live smoke test himself after P029.
- Status at the end of P028: Phases 0–6 done (Phase 4 partial by decision); Phase 7 (smoke test) moves to Hari after P029.

**Phase 0 checks:** concurrency scripts confirmed local-only (D-077); git-history secret scan (24 commits, 7 patterns) clean — and Claude Code's own new test briefly contained a `sb_secret_…`-shaped literal that would have tripped future scans (renamed before commit); T-ISO-06: every route `ƒ` (dynamic) except `/_not-found`. Also caught: an unnecessary `@ts-expect-error` broke the build once (fixed); a shell heredoc mis-inserted the decision rows (redone with the editor, no content lost).

## AI flyer autofill — 5 Dec 2026 (P027, Claude Code → Hari: 1B 2A 3A 4A 5A, model A)

**Near-miss (secret handling):** Hari's kickoff message for P027 accidentally had `.env.local` attached. In this session Claude Code's context showed only that the file was open in the editor, not its contents; no value was read, copied into a file, log or message, or committed. Hari **rotated the Gemini key** anyway. Rule restated by Hari: secrets are read only through `process.env` at runtime (the spike loads `.env.local` with Node's `process.loadEnvFile` and checks that `GEMINI_API_KEY` is present without printing it). `.env.example` now names `GEMINI_API_KEY` (replacing the placeholder `AI_PROVIDER_API_KEY`), the single variable name Hari chose.

**Plan decisions:** 1B — the fake provider lives only in Vitest (`NODE_ENV=test`); E2E mocks `/api/flyer/extract` in the browser and a Vitest test calls the route handler directly. **Trade-off (Hari):** a stronger "never in a production build" guarantee instead of E2E coverage of the route. 2A file checks before the quota RPC; 3A AI location → Room note; 4A a date with no year stays empty; 5A T-SEC-13 allow-list gains `consume_extract_quota`.

**Spike (ARCH-09), `scripts/ai-spike/spike.mjs`, 2 synthetic flyers:**
- Hari asked for "a current Flash model". Claude Code picked `gemini-3.8-flash` because it was the newest Stable Flash in Google's docs, and its spike report then **mislabelled** it as "the model you asked for" (Hari corrected this). 3.8 **failed the 15 s budget**: all 4 calls aborted at 15 s. Diagnosis instead of guessing: `models.get` answered in 425 ms (key and network fine); a one-word text reply took 70 s; an image call returned **503 "This model is currently experiencing high demand"**. With a 60 s measuring budget: 15.3 s and 40.6 s at thinking LOW, both MEDIUM calls > 60 s.
- `gemini-3.6-flash` (Stable): 1.5–1.8 s at LOW, 3.0–4.1 s at MEDIUM; 24/24 scored fields correct across both flyers and both levels; nullable fields and the category enum were honoured (`responseJsonSchema` with `type: ["string","null"]`); missing date/end/location came back `null`.
- `AbortSignal` cancels a call (300 ms budget → AbortError at 310 ms). The SDK retries only when `retryOptions` is set; `automaticContinuation` defaults to true and is turned off so one request stays within the budget.
- Hari: **D-073 = A** (`gemini-3.6-flash`, thinking LOW, code constant; no 3.8 re-run; record the measured reason). Disclosure text approved.

**Build (tests first):**
- SQL `flyer_ai_test.sql` (29) + T-SEC-13 expectation → **red** (function missing) → migration 9 `consume_extract_quota()` → green; mutation-checked (no role check / no `can_write` → 4 fails each).
- Unit: route handler called directly with the test-only fake (`tests/unit/helpers/`), autofill and client tests → **red** (modules missing) → route, `planAutofill`, `requestAutofill` → green. Schema and Gemini request tests were written **after** their code (not red-first). Static guard: no fake/switch in `src/` (D-068).
- UI: autofill box with disclosure, ✨ AI markers inside labels (screen readers hear "filled by AI"), "N fields were filled by AI" + review checkbox gating Publish, polite live region. Proxy no longer redirects `/api/*` (signed-out → 401 JSON).
- E2E (browser-mocked endpoint for the host, real route for refusals): 3 new tests.

**Evaluation (T-AI-01):** 10 fictional flyers, ground truth written before the first run. Run 1: present fields 82.4 % strict / 98.9 % of answered calls; missing fields 83.3 % ("Location TBA" copied); 2 timeouts + 1 HTTP 429; injection flyer changed nothing. **Prompt v2** (placeholders → null) written after run 1 — tuned on the test set, flagged as such. Run 2 hit the **free tier's daily quota** (15 × 429) and is unusable; v2 is **not evaluated**. Finding: the provider's free-tier capacity is below the app's 200/day global budget.

**Caught during the task (AI mistakes / near-misses):**
- Claude Code's spike report called the model "the model you asked for" and numbered its decision D-068 (clashing with the plan decisions) → corrected (D-073).
- The autofill label "Upload a flyer image" would have matched the existing E2E `getByLabel("Flyer image")` (Playwright matches substrings) and broken US-06 → renamed "Choose a flyer to read" before the first run.
- Two E2E locators assumed one polite live region and an exact summary text (the summary starts with "✨ ") → fixed before running.
- First E2E run: events.spec US-06 failed once — Publish still "Saving…" when the 5 s URL wait ended (first run of a fresh production build, two workers busy). Same files re-run unchanged 7/7; full suite 34/34 twice. No timeout changed; recorded as an observed one-off, not explained further.
- `"Location TBA"`: the runtime model violated "never guess" on a placeholder → prompt v2 (unmeasured).

## Q&A comments and host replies — 4 Dec 2026 (P026, Claude Code → Hari: 1A 2A 3A)

**Trigger:** P026 plan approved: D-064 (no new comments on cancelled events), D-065 (replies under a hidden question unreadable at the database; helper SECURITY DEFINER with `search_path = ''`, plus an API-level test), D-066 (T-SOC-05). Hari confirmed "my P019 answer 2" = **D-045**. **Planning-chat label error:** that answer was given in the P017 follow-up (recorded in 142eea7 / D-045), not in P019 — the planning chat cited the wrong evidence ID.

### What was built
- **Migration 8** `20261204222212_comments_replies.sql`: BEFORE INSERT trigger (reply rules — visible, top-level parent on the same event, author = event host; one P0002 for every failure, raised before the parent FK so a missing parent looks the same; computes `is_host_reply`; D-064 CP007; silent when the caller can't see the event so RLS gives the uniform 42501); word filter on insert/edit (CP001); quota AFTER INSERT (30/day + 10 s burst; counted when `author_id = auth.uid()`, which every app/API insert satisfies); D-045 delete block (CP008); D-065 select policy + `private.comment_parent_visible`; **proposed D-067** (authors edit only visible comments); INSERT re-granted on `parent_comment_id`.
- **App:** Questions section on /events/[id] — "Questions (n)", oldest first, replies indented with a Host badge, Reply for the event's host only, inline Edit / Delete (confirmation), Hide / Remove / Restore per comment for moderators of that university and admins (`moderate_content` generalized to comments), labels for hidden/removed comments seen by their authors and moderators, empty / error states, `aria-live` announcements, character counter, typed text kept on errors. All writes start with `requireUser()`.

### Evidence
- **Red first:** SQL — the reply rules, D-064 and the like oracle failed, and the file stopped at the missing helper; Vitest — the "codes exist in a migration" test (CP008); E2E — the first Q&A test failed (no section), the rest skipped (serial).
- **Green:** SQL **512/512**; Vitest **113/113**; Playwright **31/31** twice; concurrency **7/7 + 19/19 + 8/8**; lint ✓; typecheck ✓.
- **Mutation checks:** reply trigger off → T-SOC-01/T-DATA-02/T-SEC-05/D-064 fail (+ knock-ons); old select policy → the D-065 API test fails; old update policy → the D-067 test fails; D-045 trigger off → 3 fails; quota trigger off → burst/T-CON-02/T-MOD-03 fail.

### AI mistakes caught (Claude Code)
1. **Existence oracle introduced in P025.** The D-061 trigger (no likes/saves on cancelled events) ran before RLS, so another university's user liking a campus-only *cancelled* event got CP007 instead of 42501 — revealing that the event exists and is cancelled. Found while designing the comments trigger; both triggers now stay silent when the caller can't see the event. Regression test added (red before the fix).
2. **Delete dialog never submitted.** The submit button was wrapped in Radix `AlertDialog.Action`, which closes and unmounts the dialog before the browser submits the form. Found by E2E (the trace showed no delete POST); the dialog now closes from the action's result.
3. **Lint-rule workaround avoided:** the first comment form reset state in an effect; rewritten to update state inside the action wrapper (the P020 lesson), no suppression.
4. **Ambiguous E2E locator:** "Save" also matched the event's Save toggle; scoped to the Questions list.

### Changes to existing tests (not loosened)
- **T-SEC-12:** "can't supply `parent_comment_id`" → "a non-host who supplies it is rejected" (P0002) — the column is insertable now, as architecture §4.3 planned.
- **security_test T-SEC-02:** the cancel / no-re-publish checks now cancel the event that test creates itself instead of e2…01, which later comment tests need published (D-064). Same assertions.
- **data_test:** fixture comments are inserted with no JWT claims (they were counted against the last impersonated student and hit the burst) — the new CLAUDE.md fixture convention.

### Known limitations / not tested
- Comments load up to 500 per event, oldest first, no paging.
- No "edited" marker (there is no `updated_at` on comments).
- A host who replied to a question that is later hidden still sees their reply (as its author), but the question above it isn't shown to them.
- Comments part of T-MOD-04 was written after migration 8 (not red-first); for one user's simultaneous comments the burst answers before the daily cap.

## Feed, explore, event detail, likes/saves, moderator actions — 4 Dec 2026 (P025, Claude Code → Hari: 1A–4A with conditions)

**Trigger:** P025 plan approved: D-060 (`list_events` SECURITY INVOKER, search_path pinned; T-ISO-03 must prove no campus-only rows for another university), D-061 (no new likes/saves on cancelled events; D-024 still holds), D-062 (saved E2E sessions under a git-ignored path + a check that fails if any is tracked), D-063 (T-SOC-04, T-UI-03). Same message: D-058/D-059 approved (quota scope documented in architecture §4.4); T-CON-04 lock-wait check now polls (shared helper, so T-CON-05/06/07 and T-MOD-04 too).

### What was built
- **Migration 7** `20261204192233_feed_likes_search.sql`: `events.like_count` + AFTER INSERT/DELETE trigger on `event_likes` (no new grants → not writable); BEFORE INSERT triggers refusing likes/saves on cancelled events (CP007); `public.list_events(...)` — SECURITY INVOKER, `search_path = ''`, published + visible + not ended, keyword (`\ % _` escaped, ≤ 100 chars) on title/description, category, date range, keyset after (starts_at, id), limit 1–50.
- **App:** Home feed (cards with flyer or category placeholder, verified host, Eastern time, visibility, Like/Save without counts, "Load more" via a read-only Server Action), /explore (GET filters, "No events match" + Clear filters), /events/[id] (banners for cancelled / hidden, directions links, Join online, like count, Edit for the host, Hide/Remove/Restore dialogs with a required reason for moderators of that university and admins), /saved (Upcoming, then Past events). Navigation per ui-design §3: bottom tab bar on mobile, top bar with role links on desktop.
- **Expired-session fix (T-UI-03):** the proxy no longer redirects Server Action POSTs; every write action starts with `requireUser()`, which redirects to `/login?next=<the page>` (same-origin referer only, via `safeNextPath`).
- **E2E infrastructure (D-062):** `tests/e2e/global-setup.ts` signs in the seed moderator and admin once; sessions in git-ignored `tests/e2e/.auth/`; `tests/unit/repo-hygiene.test.ts` (runs in CI) fails if `.gitignore` lacks the path or any `.auth/` file is tracked.

### Evidence
- **Red first:** SQL — feed suite stopped (`list_events` missing) and security_test stopped at the new T-SEC-09 check; Vitest — 3 suites failed (modules missing); E2E — feed test failed (no feed), T-UI-03 failed (stayed on /host/apply), the rest of the serial feed spec skipped. *Not red-first:* the hygiene test (the `.gitignore` line was added first) — mutation-checked instead: removing the line fails 2 tests, force-adding a session file fails the third; both undone, nothing staged.
- **Green:** `db reset` → SQL **464/464**; Vitest **106/106**; Playwright **26/26** twice; concurrency **7/7 + 19/19 + 4/4**; lint ✓; typecheck ✓.
- **Mutation checks** (local DB, `db reset` after each): `list_events` as SECURITY DEFINER → the D-060 check **and the behavioural T-ISO-03 checks** fail (another university's user gets campus-only rows); like-count trigger disabled → 4 T-SOC-04 fails; cancelled-event triggers disabled → both D-061 tests fail.

### Changes to existing tests (not loosened)
- **T-AUTH-04:** the "Welcome, <name>" home placeholder became the feed. Now asserts the feed heading **and** that /profile shows the new user's name and email (the matrix row always said "home placeholder until the feed exists").
- **host-moderation "My events":** scoped to `main` (the Profile shortcut), because the desktop nav now has a "My events" link too.

### Investigated
- One full E2E run had 2 failures: the scoped-locator issue above, and a publish POST in the events spec that was still pending after 5 s. The trace showed each page load prefetching 5 dynamic, per-user pages through the new nav links (two rounds, ~0.6–1 s each server-side) right before the POST. The events spec alone passed (publish test 12 s). **Fix:** `prefetch={false}` on the nav links (clicks navigate normally; no speculative renders of user-specific pages). Afterwards 26/26 twice. The hypothesis is supported by those two runs, **not proven**.

### Known limitations / not tested
- Keyword search is a substring match (no ranking, no stemming).
- Saved shows events the user may still see; a saved event that became invisible simply disappears (FR-36), with no "no longer available" note.
- The like count updates after the page re-renders (no optimistic counter).
- Explore date filters use whole days in America/New_York (UNC Charlotte); a second university with another time zone would need the user's zone here.
- Moderator controls exist only on the event page (no queue, D-041); comment moderation comes with comments.
- Saved E2E sessions are reused for the whole run; a run longer than the access-token lifetime (1 h locally) would need a refresh.

## Events: create / edit / cancel, flyers, word filter, quotas — 4 Dec 2026 (P024, Claude Code → Hari: plan OK, 3A–7A)

**Trigger:** P024 plan approved with D-053 (`@types/leaflet`), D-054 (no event burst), D-055 (2 storage-policy helpers), D-056 (T-MOD-02 in SQL), D-057 (cancelled events can't be edited). Leaflet + react-leaflet pre-approved.

### What was built
- **Migration 6** `20261204180522_events_flyers_filter_quotas.sql`: meeting-URL CHECK = proof-URL rule (M1-11); `quota_limits` rows (5 events/day; 30 comments/day + 10 s burst; 20 extractions/day + 200 global); starter `blocked_terms` + letters-only constraint; `private.normalize_text`, `private.contains_blocked_term` (whole word, letters may repeat), `private.consume_quota` (atomic upserts, university-local day, UTC for global, burst independent of the date); event triggers (no edits after cancel, word filter, event area, flyer ownership, quota); private `flyers` bucket (5 MB, jpeg/png/webp) with insert/select/delete policies and 2 helpers; error codes CP001–CP006.
- **App:** `/events/new`, `/events/[id]/edit` (+ cancel with confirmation), `/host/events` (My events incl. hidden/cancelled, labels, flyer via 5-minute signed URL); Leaflet pin picker bounded to the event area with a keyboard-accessible "Place pin at map centre"; Server Action magic-byte check + upload to `{uid}/{uuid}.{ext}`, best-effort cleanup of unattached uploads; Eastern-time entry converted to UTC with `Intl` (no date library); `autofillSlot` left on the form for FR-32. Shared `HTTPS_URL_PATTERN` (proof + meeting links).
- **Tests:** `events_test.sql` (65), `storage_test.sql` (26), T-SEC-09/13 updates (security 65); 4 unit files (23); `quota-race.mjs` (T-MOD-04); `events.spec.ts` (4).

### Evidence
- **Red first:** SQL — events/storage suites stopped (functions, bucket, quota rows missing), security_test stopped at the new T-SEC-09 check; Vitest — 4 new suites failed (modules missing); quota race failed on its fixtures. *E2E was not run red-first* (routes didn't exist).
- **Green:** `db reset` → SQL **416/416**; Vitest **91/91**; concurrency **7/7 + 19/19 + 4/4**; Playwright **20/20** twice (2 workers, production build); lint ✓; typecheck ✓; `db:types` no diff.
- **Mutation checks** (local DB, restored by `db reset`): disabling each of the area, flyer, word-filter, quota and cancelled-edit triggers fails exactly its tests (plus knock-on counters); removing the "not attached" condition from the delete policy fails T-STOR-02; letting any active member read any flyer fails T-ISO-05/T-ISO-04. *(The select-policy run still had the delete mutation in place, so its T-STOR-02 failures carried over.)*

### AI mistakes caught (Claude Code)
1. **Recurring (3rd time — P016, P017, P024): a test inserted a column `authenticated` isn't granted.** Two `events_test.sql` inserts acting as a host supplied `id`; the database answered 42501 and 14 tests failed for the wrong reason. Fixed by inserting without `id` and re-keying the rows as postgres. Hari added a CLAUDE.md convention: *"SQL tests acting as `authenticated` must only write columns granted in architecture §4.3; use postgres for fixtures that need fixed ids."*
2. **Shared seed account across parallel E2E workers.** The new `becomeHost` helper signed in the seed moderator via a password reset — the host-moderation spec does the same in another worker. Two concurrent resets of one account: the trace showed the other worker's `POST /reset/update` → 307 to `/login` (session gone). Fixed: the events spec approves via the seed **admin**; one seed account per spec file.
3. Wrong expected value in a normalization test (`'s p a m'`; dots are removed, hyphens become spaces → `'sp a m'`) and an untyped NULL in a pgTAP `is()` — caught before the first run.

### Investigated, not papered over
- **E2E timeouts with 4 workers** (T-AUTH-04 35 s, US-14 34 s; pages did finish): machine load. With 2 workers 8 s / 11 s and the whole run faster → `workers: 2` (proposed D-058). No timeouts or retries changed.
- **T-CON-04 "waiting sessions: 0"** once (6/7; B still waited ≥ 1.5 s, outcome correct), in a run straight after Vitest; not reproduced in 3 reruns + 1 full run. Hypothesis: the single `pg_stat_activity` sample at 700 ms came before B reached the lock under load. **Unverified**; assertion unchanged pending Hari.

### Known limitations / not tested
- The form creates single-day events (end time on the start date); the database allows multi-day events, and the edit page warns when one is loaded.
- Flyer upload: after a validation error the file input is empty again (browsers don't keep files); the host re-selects it.
- Replaced or abandoned flyers are deleted best-effort; failures leave orphans (requirements §4).
- Storage **API** delete path (replacing a flyer) not covered by E2E; the policy is tested in SQL.
- T-STOR-01 negative via the app (another university requesting a signed URL) waits for the event detail page.
- Event quota doesn't apply to inserts without a signed-in user (seed/maintenance SQL) — proposed D-059.
- Pre-existing UX gap found: if the session disappears while a form is open, submitting shows Next's "This page couldn't load" (the proxy answers the Server Action POST with a redirect) instead of the login page.
- OpenStreetMap tiles load from `tile.openstreetmap.org` (attribution shown); heavy use would need another tile provider.
- UNC Charlotte coordinates still awaiting Hari's check.

## Migration-4 review fixes — 4 Dec 2026 (P021 ChatGPT review → P022 Claude Code disposition → Hari: 1A 2A)

**Trigger:** ChatGPT's static review of migration 4 (P021, "approve with fixes"): M4-01 locks before authorization, M4-02 NULL target, M4-03 re-check `can_write()` after the lock, M4-04 race test; 7 missing tests.

### Reproduced before accepting (as in P016)
- **M4-02:** as an authorized moderator, `moderate_content(NULL, <comment>, 'hide', …)` **hid the comment** and wrote an audit row (NULL `NOT IN` → NULL → no error; the `else` branch is the comment branch). NULL action: no change, but the wrong error (55000, not 22023).
- **M4-01:** a student with no role calling `approve_host_application` on a row locked by another session **waited** (2.5 s, then a lock-timeout error) while a non-existent id failed at once (~0.5 s) — a timing/existence side channel. Real, but Low: needs the exact id plus a concurrent lock, and reveals only existence.

### Disposition (D-051) — where Claude Code disagreed with Hari's preliminary view
- Severity of M4-01 lowered to Low (fixed anyway, cheap).
- The "forced audit failure rolls back" test was built instead of deferred: a temporary `CHECK (false) NOT VALID` on `audit_log` inside the rolled-back pgTAP transaction. Hari: "your approach is better than my deferral, log that".
- Added a regression test for M4-03, which otherwise would have shipped untested.

### Built
- **Migration 5** `20261204173224_m4_review_fixes.sql`: authorization predicates inside the `FOR UPDATE` query (so unauthorized callers never lock or wait), explicit NULL checks, `can_write()` re-checked after the lock; post-lock role checks kept.
- **SQL** (+15, host_moderation 69): reject by self/student/suspended/unverified; comment moderation across universities, own comment, admin's comment; unverified moderator; NULL target/action; forced audit failure.
- **Concurrency:** `moderation-races.mjs` (T-CON-05/06/07, D-052); D-049 guards moved to the shared `local-db.mjs`; `approve-race.mjs` refactored onto it (still 7/7).

### Evidence
- **Red:** SQL `Tests=324, FAIL` — 5 fails, all from M4-02 (#48–50 NULL cases; #65 and #69 because the NULL-target call really hid comment C4 and wrote a 7th audit row). Concurrency 14/19: T-CON-07a (lock timeout after ~1.9 s) and T-CON-07b (the moderator suspended while waiting **approved**: `approved|1|1`). T-CON-05/06 passed before the fix — the locking was already correct, as the reviewer said.
- *Not red-first:* 10 of the 15 SQL additions describe behaviour that was already correct (regression coverage). The audit-rollback test was **mutation-checked** instead: an approve function that swallows audit errors (local DB only) fails exactly #21–22; restored by `db reset`.
- **Green:** `db reset` → SQL **324/324**; concurrency **7/7 + 19/19**; Vitest **68/68** (T-DEP-03 checks one more migration file); Playwright **16/16** (production build); lint ✓; typecheck ✓; `db:types` no diff.

### AI mistakes caught (Claude Code)
1. The first T-CON-06 lock-wait query used a search string with quotes (`'restore'`) → SQL syntax error in the test harness, not in the product. Changed to match the reason text; no assertion changed.

## Docs fact check — 4 Dec 2026 (P023, planning chat drafts → Claude Code)

The planning chat (Claude, claude.ai) drafted `README.md`, `docs/test-plan.md` and `ai-context/model-selection.md`. Claude Code checked them against the repo and **corrected 5 planning-chat claims**: (1) README said every deferred feature has locked-down tables — only follows and reports exist; (2) README said quotas were proven by T-CON-04 — quotas aren't built, T-CON-04 is approvals; (3) README linked a non-existent `screenshots/INDEX.md`; (4) the test plan listed "URL builders" unit tests that don't exist; (5) model-selection said D-015/D-025/D-040 have a recorded reason — the decision log says Hari gave none. Commit e7d921d.

## Host applications + moderation actions — 4 Dec 2026 (P020, Claude Code → Hari: plan OK)

**Trigger:** P020 plan approved: 1A removed is final (D-047), Proposal 2 no self/admin-content moderation (D-048), test IDs T-SEC-07 broadened / T-MOD-08 / T-CON-04 and a two-psql race script with safety conditions (D-049). Mid-task, Hari: don't paper over E2E failures with retries or timeouts; run E2E against a production build (D-050).

### What was built
- **Migration 4** `20261204063226_host_applications_and_moderation.sql`: `approve_host_application`, `reject_host_application`, `moderate_content` (SECURITY DEFINER, `search_path=''`, `can_write()` + role + university first, `FOR UPDATE`, change + audit row in one transaction, EXECUTE for authenticated only); `proof_url` CHECK tightened (M1-11: https + host + no userinfo; the same pattern as the Zod schema, unit-tested).
- **UI:** `/host/apply` (form + Pending / Approved / Rejected-with-reason status card + Apply again), `/moderation` (pending applications for my university, Approve, Reject dialog with required reason; non-moderators redirected), Profile role shortcuts (Become a host / My events / Moderation), `/host/events` placeholder, footer disclaimer (ui-design §6).
- **Tests:** `host_moderation_test.sql` (54), T-SEC-09 (+ public SECURITY DEFINER functions pin search_path) and T-SEC-13 allow-list (exactly 4 public functions for authenticated), unit tests (schema, pattern sync, error mapper), E2E `host-moderation.spec.ts` (5), `tests/concurrency/approve-race.mjs` (T-CON-04).

### Evidence
- **Red first:** SQL `Files=7, Tests=309, FAIL` — host_moderation 46/54 failing (the 8 passing are already-true facts: one pending, no state change, append-only audit), T-SEC-13 failing; concurrency script 0/7; the Vitest pattern-sync test failing. *Not red-first:* the Zod schema and RPC error mapper were written together with their unit tests (only the DB-sync test could be red).
- **Green:** local `db reset` → SQL **309/309**; Vitest **67/67**; T-CON-04 **7/7** (B observed waiting on a Lock, then "Application already decided"; 1 role, 1 audit row); Playwright **16/16** twice on the production build (~77 s each, default 5 s waits, retries 0); lint ✓; typecheck ✓.
- **Mutation check (T-CON-04):** `approve_host_application` without `FOR UPDATE`, installed in the local DB only → 4/7: B still waits (its UPDATE blocks on the row) but then **re-applies** — decided_by overwritten, **2 audit rows**. Restored by `db reset`; 7/7 again.

### E2E instability — root cause (also explains P019's "unexplained" failure)
- **Symptom:** under `next dev`, 3–5 of 16 E2E tests failed per run; signups stayed on `/signup` and logins on `/login`; one run took 4.7 min. **The single unreproduced P019 failure ("a valid signup stayed on /signup") was the same thing** — the first submit of a run, still pending when the 5 s wait expired.
- **Investigation:** snapshots showed buttons still "Creating account…" (pending, not failed). Auth logs for the runs: every request 200/400 except **one `/signup` 504 after 12.7 s ("context deadline exceeded")**, stalled after the user row was written; **zero 429s** — rate limits ruled out, so no Auth config was changed. Auth alone was fast: 6 sequential and 6 concurrent signups via the API, 0.1–0.4 s each.
- **Cause:** machine load from `next dev`'s on-demand compilation (routes + Server Actions on first hit), two Chromium workers and the Docker VM on one Windows machine — the app and Auth were starved, not wrong.
- **Fix (D-050, Hari):** E2E runs `npm run build && npm run start`. A temporary 15 s wait was tried first and **removed** — it hid the symptom (still 3 failures, 4.7 min) and Hari asked not to paper over it.

### AI mistakes caught (Claude Code)
1. **False-passing E2E check (Radix modal).** "Card is gone after Reject" used `getByRole('article')`; while the modal is open Radix sets `aria-hidden` on the page, so the check passed even if the reject hadn't happened — the test then read the student page too early. Now the test first asserts the dialog closed (only on success). Found because the next step failed, not by review.
2. **Test helper discarded UI state:** `apply()` always navigated to `/host/apply`, reloading the page and losing the "Apply again" click. Navigation is now optional.
3. **Suppressed a lint rule** (`eslint-disable` for set-state-in-effect) when closing the dialog — replaced by closing it inside the action wrapper; no suppression in the code.
4. **Wrong decision reference in the plan request:** hide/remove/restore were cited as D-042; they are **D-041 (keep hide/remove) and D-044 (restore)**. Flagged in the plan, corrected everywhere (Hari: "log it").
5. A mutation script first wrote the SQL file in the Windows code page (em dash → byte 0x97) — psql rejected it and nothing was installed; rewritten as UTF-8 before claiming any result.

### Known limitations / not tested
- One approve E2E failure (card still listed after Approve) appeared once in the first production-build run and did not reproduce in 4 serial repeats or 2 full runs; no snapshot survived (overwritten). **Unverified**; watch for it.
- `moderate_content` has no UI yet (comes with event detail / comments screens).
- Applicants can't withdraw an application; an approved host can still submit another application (UI hides the form; DB allows it — harmless, FR-06 limits only pending).
- Admins see every university's pending applications on `/moderation` (by design: admin = any university).

## Auth UI — 4 Dec 2026 (P019, Claude Code → Hari: plan OK with conditions)

**Trigger:** P019 plan approved. Conditions: T-SEC-09/13 allow-lists = exactly `is_allowed_domain`; smoke test expects `/` → `/login` when signed out; the unconfirmed-login prompt only if a test proves Supabase checks the password first; UNC Charlotte hint in one constant (NFR-13); profile role shortcuts deferred to the host/moderation screens; email template + redirect settings on the pre-deploy checklist. Mid-task (Hari): map to the domain message **only** when the error contains `DOMAIN_TRIGGER_MESSAGE`; any other 500 stays generic; unit-test both.

### What was built
- Migration 3 `20261204053207_is_allowed_domain.sql`: `public.is_allowed_domain(text)`, anon-callable, SECURITY DEFINER, `search_path = ''`, boolean only, NULL/oversized → false, explicit REVOKE/GRANT.
- Pages: `/signup` (display name required, live domain hint via the RPC, sending the domain only), `/login` (`?next=` validated), `/verify` (resend; the address never goes in the URL), `/reset` + `/reset/update`, `/auth/confirm` (token-hash `verifyOtp`), signed-in `(app)` layout (force-dynamic, re-checks the session) with a home placeholder, `/profile` (log out), and loading/error states. Messages live in `src/features/auth/messages.ts`; `UNIVERSITY_DOMAIN_HINT` is the only place app code names UNCC domains.
- `src/proxy.ts` (via `lib/supabase/middleware.ts`): signed-out → `/login?next=`, unverified → `/verify`, verified user on `/login` or `/signup` → `/`.
- Email templates `supabase/templates/{confirmation,recovery}.html` + `config.jsonc`; pre-deploy checklist lines for Site URL / Redirect URLs / templates (security.md §10).

### Evidence
- **Red first:** SQL `Files=6, Tests=237, FAIL` (domain_check stops at #2 because the function is missing; T-SEC-09 #20 and T-SEC-13 #57 fail); Vitest: 3 suites fail (modules missing); Playwright: 11/11 fail.
- **Green:** `supabase stop/start` (templates) + local `db reset` → SQL **254/254**; Vitest **44/44**; Playwright **11/11** in two consecutive full runs; lint ✓; typecheck ✓; `db:types` regenerated (adds the RPC).
- **Auth API probes (local, before writing the mapper):** wrong password on an unconfirmed account → `invalid_credentials` (same as an unknown email); `email_not_confirmed` only with the correct password → Hari's condition holds, and the E2E test locks it in. Reset for unknown vs known → both `200 {}`. A repeat signup for an existing unconfirmed address → **429** (email frequency limit) vs 200 for a new one.
- **Mutation check** (Hari's mapping rule): replaced the mapper with "any 500 → domain message" → 3 unit tests fail (incl. the new one); restored → 11/11.

### AI mistakes caught (Claude Code)
1. **Wrong assumption about how the trigger error reaches the app.** The plan (and Hari's instruction) said to map "HTTP 500, code 23514" to the friendly message, based on a curl probe. The E2E test showed the generic message instead. Cause, verified by probing with and without the header: supabase-js sends `X-Supabase-Api-Version: 2024-01-01`, and with it Supabase Auth replaces the trigger's error with `unexpected_failure` / "Database error saving new user"; supabase-js then drops the code (5xx → `AuthRetryableFetchError`). So the code and message are **not available** to the app. Fix: the signup action runs the same `is_allowed_domain` check server-side before `signUp`, and the trigger stays the real check. The mapper's `DOMAIN_TRIGGER_MESSAGE` branch is kept as a fallback, and Hari's rule (only that text → domain message) is unit-tested. Lesson: probe through the same client library the app uses, not just raw HTTP.
2. **User-controlled text in an auth email.** The first confirmation template greeted the user by `{{ .Data.display_name }}`. Anyone can sign up with an address they don't own, so that would let an attacker put chosen text into an email sent to a real university inbox (phishing). Removed before running; the template comment explains why.
3. **Account enumeration through rate limits.** The first mapper showed "Too many attempts" for a rate-limited signup. The probe showed Supabase returns 429 only for an **existing** address, so that message would reveal the account. Signup, resend and reset now treat a rate limit exactly like success (the unit test was updated before commit).
4. **Test locator bug.** Unscoped `getByRole('alert'/'status')` matched Next.js's own route announcer and dev indicator. Locators are now scoped to `<main>`; the assertions are unchanged.
5. **Evidence ID:** Claude had logged the P017 follow-up as "P018" (see below); Hari corrected it.

### Known limitations / not tested
- On the deployed project, Site URL / Redirect URLs / templates must be set in the dashboard (checklist). Not verifiable locally.
- One failure in the first green-attempt E2E run (a valid signup stayed on `/signup`) did **not** reproduce in two later full runs. Cause not identified (possibly the domain-mapping bug above, or an Auth rate limit from the probes); **unverified**. **→ Root cause found in P020:** dev-server first-hit compilation under load (submit still pending at the 5 s wait); not rate limits (0 × 429). Fixed by running E2E on a production build (D-050).
- The friendly message on submit comes from the pre-check, not the trigger. If the pre-check fails (RPC error) and the trigger rejects, the user sees the generic message (safe, less helpful).
- Profile role shortcuts (ui-design §3) and the footer disclaimer (§6) aren't built yet.

## Decisions on P017's open questions — 4 Dec 2026 (P017 follow-up, commit 142eea7; Hari)

- D-044 `moderate_content` = hide/remove/restore (restore = visible + audit, no report logic); D-045 question deletion blocked if a reply under it is hidden/removed (comments migration); D-046 deferred items marked "Deferred (D-041)" in requirements.md and listed in CLAUDE.md's Out-of-scope section. architecture §4.4/§4.5 notes added.
- `.gitattributes` with `* text=auto eol=lf` added (Hari) to stop the Windows "LF will be replaced by CRLF" warnings. `git add --renormalize .` was run to check for CRLF files already committed (result in the P017 follow-up prompt-log row).
- TA wording stays in Git history (Hari: no rewrite).
- **Evidence-ID mistake (Claude Code):** Claude logged this round as **P018** without being given that ID; Hari corrected it — P018 is reserved for the UI design work (planning-chat draft + Hari's design review, `docs/ui-design.md` v1.1), and this round is a **P017 follow-up**. Log files were fixed in P019; the pushed commit `142eea7` still says `[P018]` in its message and was **not** rewritten (Hari's instruction) — read it as a P017 follow-up. Same pattern as the P014/P015 slip: don't assign evidence IDs that Hari hasn't given.

## Corrective migration 2 + scope cut — 3/4 Dec 2026 (P017, Claude Code → Hari: plan OK with additions)

**Trigger:** P016 disposition approved (D-035 – D-040). P017 plan approved with additions: T-DATA-04 / T-DEP-03, RESTRICT side effects as known limitations with a neutral UI message, authors can't delete hidden/removed comments **now**, `[[:space:]]` gap documented (D-042); **scope cut** (D-041); `docs/ui-design.md` v1.1 is the UI spec (D-043).

### What changed
- `supabase/migrations/20261204044737_m1_review_fixes.sql`: global revoke of the EXECUTE-to-PUBLIC default for functions created by `postgres` (M1-05) · `is_suspended()` fails closed (M1-06) · `COMMENT ON FUNCTION has_role` (M1-07/D-040) · display-name alias `Member-XXXXXX`, full whitespace trim (M1-09) · finite event times (M1-10) · 7 blank-text CHECKs → `~ '[^[:space:]]'` (M1-12) · no INSERT on `comments.parent_comment_id` (M1-01/M1-04) · `reports.comment_id ON DELETE RESTRICT` (D-035) · authors delete only visible comments (D-042) · reporter sees own report only while the target is visible (M1-03) · no INSERT on `reports` / `host_follows` (D-041; resolves M1-02 for now).
- `seed.sql`: UNCC demo accounts moved to `cp-demo-*@charlotte-demo.example`; the alias is mapped to UNC Charlotte in the seed only (M1-08/D-036).
- Docs: decision log D-041 – D-043; project-plan §3 scope (v1.2); traceability (deferred rows, 7 new tests, statuses only for tests that ran); requirements §4 known limitations; architecture §4.1/4.2/4.3/4.9/§6 and security §4/§10 brought in line; CLAUDE.md read list + `docs/ui-design.md`; Hari's TA role removed from handoff.md at his request. The older wording still exists in Git history, which was not rewritten (rule 13).

### Evidence
- **Red first:** with the new tests and migration 1 + old seed: `Files=5, Tests=236, Result: FAIL`. 39 failing, each tied to a planned fix: auth 4 (alias/trim), data 19 (infinity 3, whitespace 9, delete-evidence 7), isolation 3 (report closed ×2, report receipt after visibility change), rbac 5 (missing `account_status`), security 8 (`parent_comment_id`, report/follow INSERT, column allow-list, 4 × new-function PUBLIC execute). Vitest T-DEP-03: 2 failing (seed).
- **Green:** `npx supabase db reset` (local) → `Files=5, Tests=236, Result: PASS`. Vitest 10/10, lint ✓, typecheck ✓; `db:types` regenerated with no diff.
- Rolled-back probe before planning: pgTAP is created by `supabase_admin`, so the PUBLIC revoke can't break the test harness; new functions in `public`/`private` then have no execute for anon/authenticated.

### AI mistakes caught (Claude Code)
1. **Repeated the P016 probe mistake in the new tests, caught before running.** Two fixtures inserted comments *as `authenticated`* with an explicit `id` (no INSERT privilege on `id`), so they would have failed with 42501 for the wrong reason, and in `rbac_test` the "active user can comment" control would have looked like a security failure. Caught on review of the test files; the rows are now inserted without `id` and found by body.
2. **T-DEP-03 false positive.** The first "no real UNCC mailbox in the seed" regex (`@(charlotte|uncc)\.edu`) also matched the new seed *comment* explaining the rule, so it failed on the fixed seed. Narrowed to SQL string literals (`'…@charlotte.edu'`), added a self-check that the pattern still detects a real literal, and re-ran it against the **old** seed (stashed) to confirm it is still red there. The check is narrower in what it reads, not weaker in what it rejects.

### Known limitations / not tested
- T-RBAC-01 / T-SEC-06: upload, flyer delete, AI extraction and RPC parts not runnable yet; follow/report creation is closed for everyone, so it proves nothing about suspension.
- T-ISO-04: flyer-URL part not run (storage not built).
- Deleting a visible question still cascades to its host reply even if a moderator hid that reply (unless the reply has a report). Raised with Hari as a possible follow-up for the comments migration.
- The `moderate_content` RPC (kept by D-041) is not built in P017; whether moderators also need *restore* is open.

## Migration 1 review disposition — 3 Dec 2026 (P015 ChatGPT review → P016 Claude Code disposition → APPROVED, D-035 – D-040)

- ChatGPT (P015): approve with fixes, 8.6/10, M1-01–M1-12. Claude Code reproduced every checkable claim against the local DB before dispositioning (details + table: `ai-context/reviews/P016_claude_disposition_migration1.md`).
- **ChatGPT caught real issues Claude missed (for the README):** a missing `account_status` row failed open (M1-06); new functions inherit PUBLIC execute despite the default-privilege revoke (M1-05); `btrim` doesn't strip tabs/newlines (M1-12); `infinity` timestamps pass `ends_at > starts_at` (M1-10); the email local part leaks into public display names (M1-09); `parent_comment_id` gives an FK existence oracle and cross-event cascades (M1-01/M1-04); demo accounts on a real domain are recoverable by the mailbox owner (M1-08).
- **Where Claude pushed back:** M1-01 severity (the cross-event part is closable by revoking one column grant; the rest is a product decision; soft delete disproportionate); M1-02 timing (no exposure → stays P1); M1-03 is not an ambiguity — FR-36 explicitly lists reports; M1-07 matches the role matrix (comment, not rename); SSRF N/A; anonymous behavioural tests redundant; "can't certify private isn't exposed" already covered by P014's local 404/406 checks.
- **Own mistake:** the first M1-01/M1-04 probe supplied `id` in the INSERT (no INSERT privilege on `id`), so it failed with 42501 for an unrelated reason. Caught from the error type and re-run.
- Status: approved by Hari in the P017 prompt. 1A **plus his own addition**: a reported comment can't be deleted (`reports.comment_id ON DELETE RESTRICT`). That goes further than either option Claude offered (D-035). 2A + test that the demo domain is absent from migrations (D-036), 3 (D-037), 4 (D-038), 5 (D-039).
- **Two dispositions changed the planning chat's earlier recommendation** (per Hari): M1-07 *rename the helper* → keep `has_role`, document it, add exact-role helpers with the RPCs (D-040); M1-08 *plus-addressing* → reserved `charlotte-demo.example` alias in the seed only (D-036). The reasons are recorded in both decision rows.

## Follow-ups to migration 1 — 3 Dec 2026 (P014 approval round, Claude Code → Hari's decisions)

- **Test precision:** T-ISO-02 control #9 now counts only the UNCC student's own comment. Re-ran the single-change mutation (visibility clause removed): failing = #2, #3, #4, #5, #7 only; 12/17 pass, #9 included. Normal suite still 75/75.
- **D-033:** pre-deploy gate extended — word filter, quotas/burst, **flyer ownership (T-SEC-03)** and **event-area check (new SQL test T-EVT-08)**. Added to project-plan §7 and the traceability matrix (planned, not run).
- **D-034:** caps accepted (host-application description 2000, report reason 500 → architecture §4.9); deleting a user who hosts events stays blocked → requirements §4 known limitations; follows restricted to host-role profiles per FR-21 → architecture §3 note, built with the P1 follows migration.
- Pending on Hari: verify UNC Charlotte map coordinates; ChatGPT review of migration 1.
- **Evidence-ID mistake (Claude Code):** Claude logged this approval round as "P015" without being given an ID. Hari corrected it: P015 is the ChatGPT migration-1 review (`ai-context/reviews/P015_chatgpt_migration1_review.md`), this round belongs to P014, and the disposition will be P016. All file references were fixed; the already-pushed commit `6f02fe1` still says `[P015]` in its message and was **not** rewritten (history rewrites need Hari's approval, rule 13) — read it as P014.
- `.claude/settings.local.json` added to `.gitignore` (it was only covered by Hari's global git ignore, which doesn't travel with the repo).

## Migration 1 build — 3 Dec 2026 (P014, Claude Code)

**Trigger:** P013 plan approved (1A–4A, D-029–D-032). Tests written first (0/75 ran before the migration: schema missing), then migration + seed; 75/75 pass after `db reset`.

### AI mistakes caught
1. **Mislabeled mutation test (Claude Code).** To check the SQL tests actually discriminate, Claude ran mutation checks and reported one as *"can_view_event ignores visibility"*.
   - **What was claimed:** only the visibility clause `(e.visibility = 'open' OR e.university_id = private.current_university())` was removed — a change that can only **widen** access.
   - **What was actually changed:** the mutated body was `select private.is_active_member() and exists (select 1 from public.events e where e.id = p_event_id and e.moderation = 'visible')` — it also dropped the status filter, the **host branch** and the **moderator branch**, so it narrowed access as well.
   - **How it was caught:** control assertions failed that a pure widening could never break — #13 (host still sees own hidden event) and #14 (moderator sees hidden event); #9 (UNCC student sees its comments) also failed. Hari asked why the controls failed and to see the exact body.
   - **Corrected result:** re-ran with only the visibility clause removed. Failing: #2, #3, #4, #5, #7 (all the cross-university negatives — correct detection) and #9; #13 and #14 now **pass**. #9 still fails as a cascade, not a real control failure: under the mutation, #7's comment insert by the other-university user succeeds, so the UNCC student's comment count becomes 2. Proposed: make #9 count only the student's own comment so a failed negative can't break a control — **applied in the P014 approval round** (Hari approved); the precise mutation now fails exactly #2, #3, #4, #5, #7 and #9 passes.
   - **Lesson:** a mutation must change exactly one thing, and its label must be checked against the code actually run; "unexpected" control failures are the signal.

### Evidence
- `npx supabase test db`: before the migration 0/75 ran (relations missing); after: **Files=3, Tests=75, PASS**.
- Mutation checks (each in a rolled-back transaction): extra `UPDATE(moderation)` grant → T-SEC-02 #3, #13 fail; `is_active_member` without confirmation/domain → T-AUTH-03 ×5 + T-AUTH-06 #29 fail; domain trigger dropped → T-AUTH-01 ×4 + T-AUTH-06 ×2 fail; visibility clause removed (corrected run above) → T-ISO-02 negatives fail.
- Local HTTP: Auth API signup with `gmail.com` / `charlotte.edu.evil.com` → HTTP 500 `{"code":"23514","message":"Email domain is not an approved university domain"}`, no rows left; `charlotte.edu` → 200, no session (confirm email ON), confirmation email in Mailpit. `POST /rest/v1/rpc/can_write` → 404 PGRST202; with `Content-Profile: private` → 406 PGRST106 ("Only … public, graphql_public"). anon `GET /rest/v1/events` → 401 / 42501.
- Riverside State sign-in (Hari's request): seeded `cp-demo-student@riverside-state.example` cannot sign in (400, no password — D-030) → password set via the Auth admin API from a local shell (secret key in memory only) → sign-in 200 with token → via the API Jordan sees UNCC **open** events and Riverside events (incl. Riverside campus-only), and **not** UNCC's campus-only, hidden or cancelled campus-only events. Reset path: `POST /auth/v1/recover` → "Reset your password" email in Mailpit.
- Encoding (Hari's check): all SQL files start with `2D 2D 20` — UTF-8 **without** BOM; VS Code's "UTF-8 with BOM" was most likely a stale tab from the CLI-created file before it was overwritten.

### Other findings
- `ALTER DEFAULT PRIVILEGES` covers only objects created by `postgres` (the migration role); `supabase_admin` keeps defaults that grant anon/authenticated. Noted in the migration header (Hari's request); T-SEC-11 catches misses.
- GoTrue passes the trigger's `23514` code and message through to the client → the signup form may be able to map it to "Use your university email" without an anon RPC (input for the auth-UI decision on `is_allowed_domain`).
- `supabase migration new` + `.gitkeep` in `migrations/` → CLI warning on every reset; `.gitkeep` removed.

### Assumptions where the spec is silent (for review)
- `host_applications.description` ≤ 2000 (read §4.9 "org fields 200" as org_name/org_role only); `reports.reason` ≤ 500; audit text fields capped.
- `host_follows` accepts any profile as `host_id` (no host-role check); harmless, Following feed only shows events.
- Deleting an auth user who hosts events is blocked by the composite FK (no cascade on events) — intentional for now.
- Until their feature migrations land, hosts can write any `flyer_path` and any in-person pin location (no event-area / flyer-ownership trigger yet). Neither is reachable from the UI yet.

## Migration 1 plan — 3 Dec 2026 (P013, Claude Code → Hari: 1A 2A 3A 4A)

**Trigger:** P013 plan for migration 1 surfaced two errors made by the planning chat (Claude in claude.ai) and several spec gaps. Hari decided D-029–D-032.

### Planning-chat errors caught (real examples for the README)
1. **Real domain used as "fictional" test data.** The planning chat chose `rsu.edu` for the fictional Riverside State without checking it. A DNS + homepage check in P013 showed `rsu.edu` is **Rogers State University** with live Microsoft 365 mail. Seeding it would have let real students sign up as "Riverside State" on the deployed demo and sent password-reset emails to a real school. Fixed: `riverside-state.example` (RFC 2606 reserved TLD) — D-029; personas.md and handoff.md updated.
2. **Contradictory instruction in the handoff.** The handoff asked for "one pre-verified account per role" in the seed, which — done the usual way (passwords in `seed.sql`) — breaks NFR-14 ("credentials are never in the repo") and CLAUDE.md rule 6. Fixed: seed accounts carry no password; local passwords via the reset flow / Auth admin API, deployed via `scripts/reset-demo.ts` — D-030.

### Spec changes
- **architecture.md:** §3 `profiles` (display_name 1–50, unique (id, university_id) for composite FKs), §3 `events` (planned P1 `like_count` trigger-maintained column — Hari's note on gap (d)), §4.2 `is_active_member()` re-checks the email domain, §4.3 owner/university columns via DEFAULT + no INSERT grant with RLS WITH CHECK kept, default privileges revoked for future objects, §8 per-row cost of the domain re-check — D-032.
- **D-031:** migration split; **pre-deploy gate:** word-filter and quota triggers must exist and pass tests.
- Open (not decided): signup-form domain pre-check needs an anon-callable `is_allowed_domain(text)`; Hari said he will *likely* approve it when the auth UI is built.

## Scaffolding — 3 Dec 2026 (P012, Claude Code)

**Trigger:** P012 scaffolding + local env, plan approved by Hari (1A 2A 3A plus two additions).

### Doc changes
- **Supabase key naming (Hari's addition 1).** `supabase status` (CLI 3.5.0) reports the new `PUBLISHABLE_KEY` / `SECRET_KEY` alongside the legacy `ANON_KEY` / `SERVICE_ROLE_KEY`. The app uses the new names: `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` and `SUPABASE_SECRET_KEY` (scripts only). Updated `security.md` §6 and `architecture.md` (§1, §5, ADR-004, ADR-011). Rules written for the "service-role key" (CLAUDE.md rule 5, NFR-02, security.md §1) are unchanged in wording and apply to the secret key.
- **CLAUDE.md Commands:** Supabase CLI is now a pinned devDependency → `npx supabase …`; added `npm run db:types`.

### Tool behaviour caught during scaffolding (AI/tool-generated defaults that conflicted with the spec)
- `create-next-app` 16.5 generated an `AGENTS.md`, and `next dev` re-writes it on every start; Next.js also injects "upgrade reminders" aimed at AI agents (`experimental.agentUpgrade`, default `'security'`). Not copied; both disabled in `next.config.ts` (`agentRules: false`, `experimental.agentUpgrade: false`). Verified: no `AGENTS.md` after `next dev` ran under Playwright.
- The template enabled `cacheComponents: true`. Next's own docs say to **remove** `dynamic = 'force-dynamic'` under Cache Components, which conflicts with architecture §4.8. Set `cacheComponents: false` so the spec stays valid — flagged to Hari as an open question.
- The generated `.gitignore` had `.env*`, which would also ignore `.env.example` → added `!.env.example`.
- Supabase's local default has email confirmation **off** and a 6-character minimum password; set to ON / 8 (FR-02, security §6). Verified via `/auth/v1/settings` (`mailer_autoconfirm: false`).
- Vitest 5 rejected the template's `@types/node@^20` (peer range). Fixed by aligning to `^22` (the installed Node major) instead of `--force`.
- shadcn's theme referenced `--font-sans`, but the layout defined `--font-geist-sans` (circular variable) → layout now provides `--font-sans`.
- Both the Supabase CLI and `next dev` printed messages addressed to "coding agents" (offer the experimental Supabase stack; follow upgrade reminders). Treated as untrusted tool output (CLAUDE.md rule 15) and surfaced to Hari instead of acting on them.

## Design v1.1 — 30 Nov 2026 (after review P008)

**Trigger:** ChatGPT architecture/security/agent review (P008) → Claude disposition (P010) → Hari approved 1A–4A (P011).

### Changelog
**architecture.md v1.1**
- `can_view_event` rewritten so every branch needs a verified member (ARCH-01)
- Protected fields now enforced by revoking default grants + column-level grants; transaction-setting trick removed (ARCH-02, ADR-009)
- Report trigger locks the target row before counting; never downgrades removed content (ARCH-03)
- `comments.parent_comment_id` with one-level, host-only replies (ARCH-04, D-023)
- Burst limit moved to its own date-independent table (ARCH-05); quota limits moved to a trusted config table (SEC-07); global AI budget (SEC-08)
- Reports use `event_id` / `comment_id` with exactly-one CHECK (ARCH-06)
- Flyer must be in the host's own folder and exist; attached flyers can't be deleted (ARCH-07)
- New §4.9 table: which database mechanism enforces each validation rule (ARCH-08)
- New §4.10 indexes (ARCH-10); AI provider spike moved to Dec 1 (ARCH-09)
- `profiles` public-only; suspension moved to `account_status` (SEC-01); role matrix + university-scoped audit (SEC-04); admin via seed only (ADR-010)
- Signed URLs 5 min (SEC-05); upload limitation accepted (ADR-011)

**security.md v1.1** — new threats S4, T5, I6, X2; matrix covers column grants and suspension on every write; function checklist split into RPCs / helpers / triggers; auth hardening settings (SEC-09); AI privacy wording separates app vs provider retention (SEC-10); scoped verification queries (SEC-11)

**CLAUDE.md** — rules 13–16 (remote/destructive commands need approval, dependency rules, untrusted content, grants not just RLS); targeted vs full test runs; stop after three failed attempts; prompt-log entry per task; Hari pushes

**requirements.md v1.2** — FR-05, FR-13, FR-19, FR-25, FR-26, FR-27, FR-29, FR-30, FR-39 updated; new NFR-16 (auth abuse), NFR-17 (column protection); roles table updated

**traceability-matrix.md** — 20 tests added (T-SEC-01–11, T-AUTH-08, T-CON-01–03, T-DATA-01–02, T-STOR-01–02, T-AI-05)

**New:** `ai-context/prompt-log.md` seeded with P001–P011

### Partially accepted / simplified from P008
- SEC-01: no public-profile view; private data simply kept out of `profiles`
- SEC-04: no last-admin logic; admin can't be granted or removed through the app at all
- SEC-06: no trusted upload pipeline (would need service role at runtime)
- SEC-09: provider settings only; no CAPTCHA

## Spec v1.1 — 30 Nov 2026 (after review P005)

**Trigger:** ChatGPT independent spec review (P005) → Claude disposition (P006) → Hari approved 1A–7A and the rest of the disposition (P007).

### Changelog
**project-plan.md**
- O1 reworded to "verified email on approved domains" (PP-05); O5 now measurable: 10 flyers, 6 fields, explicit targets (PP-04); minimum vs. target release defined
- Scope: P0 now includes basic host-approval screen, audit of privileged P0 actions, seeded admin/moderator, suspension enforcement, reset script; reports queue and admin UI stay P1
- Schedule replaced with the review's version (today = specs, DB, auth, RLS); freeze still Dec 3 (D-020). Fixed weekday error: Dec 6 is a Sunday
- Added contingencies (SMTP, AI quota, deploy failure, P1 slip) and risks R9b, R14–R16
- Model-assignment reasons filled in (PP-07)

**requirements.md** (IDs preserved; new FR-38–40, NFR-15)
- FR-01/02/03: auth-layer domain enforcement, no email change, re-validation
- FR-05: read-only suspension enforced from P0
- FR-08: atomic approval; no self-/cross-university approval
- FR-10: event area (campus + ~5 km) separate from campus map bounds (D-016)
- FR-11: cancelled-event behavior per view; FR-13: private storage, signed URLs, file-signature checks
- FR-25: atomic limits, midnight local reset, extraction quota; FR-27: report states
- FR-36: visibility extended to every related path and caching
- New FR-38 (protected fields), FR-39 (AI endpoint controls), FR-40 (input safety), NFR-15 (deployment gate); NFR-14 rewritten (private credentials)
- Limitations: signed-URL expiry window, no orphan cleanup, no word-filter override

**user-stories.md**
- P0 security stories rewritten as Given/When/Then scenarios; negative and adversarial ACs added to all stories (direct API, concurrency, cross-university, suspension, AI failures)

**personas.md**
- Building-level directions + room note; follower count removed (D-021); accessibility needs added to Dr. Ruiz; adding a university = DB operation

**decision-log.md**
- Restructured with proposer, alternatives, status, consequences; premature approvals corrected with history kept; D-008 split for correct attribution; D-011 superseded by D-015; D-015–D-022 added

**New:** `traceability-matrix.md` (47 planned tests, none run yet)

### Rejected or deferred from P005
- Separate hosted demo environment (single deployed app is the demo — D-015)
- Automatic cleanup of abandoned uploads (documented limitation)
- Full Given/When/Then for every story (P0 security stories only)
