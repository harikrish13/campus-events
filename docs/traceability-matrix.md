# Traceability Matrix

Links each requirement → story → test. **Test types:** SQL = database/RLS test against local Supabase · Unit = Vitest · E2E = Playwright · Manual = scripted manual check · Eval = flyer evaluation run.

Status and evidence columns are filled in only after a test has actually been run. **Deferred** = the requirement was cut from this release on 3 Dec (D-041); the test stays listed for a later release.

As of 4 Dec (P025): `supabase test db` **464/464** across 10 files (auth 34, data 27, domain_check 18, events 65, feed 47, host_moderation 69, isolation 60, rbac 52, security 66, storage 26) · Vitest **106/106** · Playwright **26/26** twice (production build, 2 workers, local stack + Mailpit) · `npm run test:concurrency` **7/7 + 19/19 + 4/4**. P025 added: T-EVT-03/05/06, T-EVT-02 (feed part), T-ISO-03, T-SOC-02 (like/save), T-SOC-04, T-UI-01, T-UI-03. Passed: T-AUTH-01/02/03/04/05/06/07, T-AUTH-08 (message part), T-RBAC-02/03/04/06, T-SEC-03/07 (broadened)/10, T-MOD-01/03/04 (event parts), T-MOD-02, T-MOD-08, T-EVT-01/04/08, T-EVT-02/07 (parts), T-ISO-05, T-STOR-01 (SQL part)/02, T-CON-02 (function level), T-CON-04/05/06/07, T-ISO-01/02/04/07/09, T-SEC-01/02/04/06/09/11/12/13/14, T-RBAC-01/05/07 (partial where noted), T-MOD-07, T-DATA-03/04, T-DEP-03. Everything else is not run or deferred.

| Req | Story / AC | Test ID | Type | What it proves | Status | Evidence / commit |
|---|---|---|---|---|---|---|
| FR-01 | US-01 | T-AUTH-01 | SQL | Signup with `gmail.com`, `alumni.charlotte.edu`, `charlotte.edu.evil.com` rejected **at auth layer** (direct API) | Passed (3 Dec) | P014 · `supabase test db` 75/75 · mutation-checked · bb5ea49 · Auth API HTTP 500 23514 for gmail/look-alike · re-run P017 236/236 |
| FR-01 | US-01 | T-AUTH-02 | SQL | Domain pre-check `public.is_allowed_domain(text)`: exact match, case-insensitive, trims whitespace; subdomain / look-alike / full email / empty / NULL / oversized → false; boolean only; anon can call it but still can't read `university_domains`; a newly added university domain works (NFR-13) | Passed (4 Dec) | P019 · `supabase/tests/domain_check_test.sql` 18/18 · red before migration 3 (function missing) |
| FR-02 | US-01 | T-AUTH-03 | SQL | Unverified user's queries return no rows | Passed (3 Dec) | P014 · `supabase test db` 75/75 · mutation-checked · bb5ea49 · re-run P017 |
| FR-02 | US-01 | T-AUTH-04 | E2E | Signup → Mailpit email → verify → feed (home placeholder until the feed exists) | Passed (4 Dec) | P019 · `tests/e2e/auth.spec.ts` · red before the auth UI · 11/11 twice · **P025: expectation updated** — lands on the feed ("Upcoming events") and /profile shows the new user's name and email (replaces the placeholder's "Welcome, <name>"; same strength) |
| FR-03, NFR-04 | US-01 | T-AUTH-05 | SQL | University set from domain; user can't update `university_id`; display-name fallback is a neutral `Member-XXXXXX` alias, never the email local part; whitespace-only name → alias; trimmed; capped at 50 (M1-09, D-037) | Passed (3 Dec) | P014 · bb5ea49 · **expectation changed in P017 (D-037)** — red before migration 2 (4 fails), green after · 236/236 |
| FR-03 | US-01 | T-AUTH-06 | SQL | Email changed to non-matching domain → data access **and writes** denied | Passed (3 Dec) | P014 · bb5ea49 · incl. domain re-check (D-032 i) · write check added P017 |
| FR-04 | US-01 | T-AUTH-07 | E2E | Logout and password reset work | Passed (4 Dec) — automated in Playwright (was planned as manual) | P019 · logout → session gone; reset email → new password → login |
| FR-05 | US-05, US-21 | T-RBAC-01 | SQL | Suspended user: each write (event create/edit/cancel, comment create/edit, like, save, application, profile edit) rejected; reads still work | Passed (3 Dec) — DB writes; **upload part passed 4 Dec (P024, storage_test)**; AI/RPC parts not run (features not built); follow/report creation closed for everyone (D-041) | P017 · `supabase test db` 236/236 · P024 |
| FR-06 | US-14 | T-RBAC-02 | SQL + E2E | Second pending application rejected; re-apply after rejection allowed; non-https, userinfo (`https://a@b`), host-less and `javascript:` proof links rejected (M1-11) | Passed (4 Dec) | P020 · `host_moderation_test.sql` · E2E apply/reject/apply-again + userinfo link · Zod pattern = DB pattern (unit) |
| FR-07/08 | US-18 | T-RBAC-03 | SQL + E2E | Approve: status + role + audit row created together; second approve refused with no second audit row; reject needs a real reason, stores it (applicant can read it), no role | Passed (4 Dec) | P020 · SQL + E2E (student → moderator approves → host shortcut) · P022: a forced audit-insert failure fails the approval and leaves no status change or role (mutation-checked: an error-swallowing mutant fails exactly these 2 tests) |
| FR-08 | US-18 | T-RBAC-04 | SQL | Cross-university approval, self-approval, and student calling approve all rejected; no state change (also suspended and unverified moderators; same error for a non-existent id); admin of another university allowed | Passed (4 Dec) | P020 · P022: reject by self, student, suspended and unverified moderator also refused |
| FR-09 | US-06 | T-RBAC-05 | SQL | Student inserting an event directly → rejected | Passed (3 Dec) | P017 · 236/236 |
| FR-09/10 | US-06 | T-EVT-01 | Unit | Zod: end ≤ start, missing pin (in-person), pin outside event area, non-https meeting URL, over-length fields rejected | Passed (4 Dec) | P024 · `tests/unit/event-schema.test.ts` (+ meeting-URL pattern = DB pattern) · red before the schema existed |
| FR-11 | US-02, US-07 | T-EVT-02 | SQL | Cancelled event excluded from feed query, visible via direct read and host list | Passed (4 Dec) — DB part (P024) + **feed part (P025)**: `list_events` excludes cancelled, hidden and ended events for student, host and moderator; E2E: not in the feed, red "Cancelled" banner + disabled Like on its page, "Cancelled" in My events | P024 · P025 `feed_test.sql`, `feed.spec.ts` |
| FR-12 | US-04 | T-EVT-03 | Unit | Directions URL builder for Google/Apple Maps | Passed (4 Dec) — + E2E: both links on an in-person event's page | P025 · `tests/unit/directions.test.ts` · red before the module existed |
| FR-13 | US-06 | T-EVT-04 | Unit | File signature check rejects renamed non-image; > 5 MB rejected | Passed (4 Dec) | P024 · `tests/unit/flyer.test.ts` · red before the module existed |
| FR-13/36 | US-09, US-24 | T-ISO-05 | SQL | Storage: other-university user can't read campus-only flyer object (see also T-STOR-01) | Passed (4 Dec) — incl. controls (open event, same university, owner) and unverified user; mutation-checked | P024 · `storage_test.sql` |
| FR-38 | US-07 | T-RBAC-06 | SQL | Host can't update another host's event, or own event's host/university/hidden fields | Passed (4 Dec) — + editing a hidden event doesn't unhide it (US-07 AC1) | P024 · `events_test.sql` |
| FR-14 | US-02 | T-EVT-05 | SQL | Feed ordering by (start_time, id); pages don't overlap | Passed (4 Dec) — 20/page; ties broken by id; 3 keyset pages = 20/20/15 covering 55 exactly once; size clamped 1–50; E2E "Load more" | P025 · `feed_test.sql` · red before migration 7 |
| FR-15 | US-03 | T-EVT-06 | SQL | Search + combined filters; never returns non-visible events | Passed (4 Dec) — title/description, case-insensitive, `%`/`_` literal, blank = none; keyword + category + date range combine | P025 · `feed_test.sql` |
| FR-19 | US-08 | T-SOC-01 | SQL | Non-host can't insert a host-marked reply | Not run | |
| FR-20/21 | US-10, US-11 | T-SOC-02 | SQL | Duplicate like/save/follow → one row; can't like/save non-visible event | Passed (4 Dec) — **like/save part** (+ D-061: no new like/save on a cancelled event, unlike still works); **follow part Deferred** (FR-21, D-041) | P025 · `feed_test.sql`, E2E like/save |
| FR-22 | US-12 | T-SOC-03 | E2E | Signed-out share link → login → back to event | **Deferred** (FR-22, D-041) | |
| FR-24 | US-05 | T-MOD-01 | SQL | Blocked word (case and `$` variants) rejected on direct insert | Passed (4 Dec) — **events part** (title/description/room note; case, `$`, `0`, dots, repeats; whole-word control); comments part Not run (comments not built); mutation-checked | P024 · `events_test.sql` |
| FR-24 | US-05 | T-MOD-02 | **SQL** (was Unit; D-056) | Normalization function cases | Passed (4 Dec) | P024 · `events_test.sql` (the normalizer exists only in the database) |
| FR-25 | US-05, US-17 | T-MOD-03 | SQL | 30/day comment limit, 5/day event limit, 10 s burst limit | Passed (4 Dec) — event limit through the real trigger (6th rejected; Eastern day; yesterday doesn't count; rejected inserts consume nothing); comment 30/day + 10 s burst at **function level** (`consume_quota('comment')`; comments trigger not built); mutation-checked | P024 · `events_test.sql` |
| FR-25 | US-05, US-17 | T-MOD-04 | SQL | Concurrent requests at the limit → exactly one succeeds | Passed (4 Dec) — **events part** (two sessions insert the 5th event; one saved, counter 5); comments part Not run | P024 · `tests/concurrency/quota-race.mjs` 4/4 · red before migration 6 |
| FR-26/27 | US-13, US-19 | T-MOD-05 | SQL | One report per user per item; 5 pending → hidden; restore dismisses; can't re-hide with same reports | **Deferred** (FR-26/27, D-041) | |
| FR-28 | US-16 | T-MOD-06 | SQL | Duplicate (case/whitespace variants, concurrent) rejected | **Deferred** (FR-28, D-041) | |
| FR-29 | US-20 | T-MOD-07 | SQL | Audit rows can't be inserted, updated or deleted by any user role (student, moderator, admin) | Passed (3 Dec) — direct writes; extended 4 Dec: rows written by the P020 RPCs can't be edited/deleted by their own actor | P017 · P020 |
| FR-30 | US-22 | T-RBAC-07 | SQL | Non-admin can't grant the moderator role; no role can be inserted directly into `user_roles` | Passed (3 Dec) — **direct part only** (student/moderator/admin can't insert/update/delete `user_roles`); `set_moderator` part **Deferred** (FR-30, D-041) | P017 · 236/236 |
| FR-32–35, 39 | US-15 | T-AI-01 | Eval | 10-flyer evaluation: field accuracy, missing-field handling, injection flyers | Not run | |
| FR-33 | US-15 | T-AI-02 | Unit | Schema rejects malformed / wrong-type / over-length model output | Not run | |
| FR-39 | US-15 | T-AI-03 | Unit | Timeout and provider error → fallback; form data preserved | Not run | |
| FR-39 | US-15 | T-AI-04 | SQL/Unit | Student and suspended host denied; 21st extraction rejected | Not run | |
| FR-36 | US-24 | T-ISO-01 | SQL | Riverside State user sees UNCC open event | Passed (3 Dec) | P014 · bb5ea49 · re-run P017 |
| FR-36 | US-24 | T-ISO-02 | SQL | Riverside State user can't read UNCC campus-only event, its comments, like count, meeting URL; **an invisible and a non-existent event give identical errors** for like/save/comment/report (M1-04) | Passed (3 Dec) — like **rows** only; like-count mechanism is P1 (planned trigger-maintained column) | P014 · bb5ea49 · uniform-error checks added P017 (report checks red before migration 2) |
| FR-36, FR-16/17 | US-24, US-10, US-11 | T-ISO-03 | SQL | Same for saves, Following feed and search | Passed (4 Dec) — **saves + feed/search via `list_events`** (D-060: another university's user gets no campus-only rows; mutation: making `list_events` SECURITY DEFINER fails these tests) + E2E Riverside student; **Following part Deferred** (FR-16, D-041) | P025 · `feed_test.sql`, `feed.spec.ts` |
| FR-36 | US-09 | T-ISO-04 | SQL | Open → campus-only change removes access everywhere | Passed (3 Dec) — DB rows: event, comments, likes, saves, **report receipts** (M1-03); **flyer part passed 4 Dec** (other university loses read access to the flyer object, so no new signed URL) | P017 · report check red before migration 2 · 236/236 · P024 `storage_test.sql` |
| FR-36 | — | T-ISO-06 | Manual | Authenticated routes are dynamically rendered (no shared cache) — check build output | Not run | |
| FR-37 | US-07 | T-ISO-07 | SQL | Host sees own hidden/cancelled events; moderator sees own university's hidden content only | Passed (3 Dec) | P017 · 236/236 |
| FR-40 | — | T-EVT-07 | Unit | User text rendered as plain text; `javascript:` and `http:` links rejected | Passed (4 Dec) — **links part**: meeting links (Zod unit + DB CHECK: http, javascript:, userinfo, no host). Plain-text rendering: no `dangerouslySetInnerHTML` in `src/` (React escapes) but no dedicated test yet | P024 · `event-schema.test.ts`, `events_test.sql` |
| NFR-06/08 | US-02 | T-UI-01 | E2E | Core flow at 360 px: login → feed → open event (≤ 3 taps) | Passed (4 Dec) — signed-in student opens an event from the feed in 1 tap at 360 × 740; no horizontal overflow | P025 · `feed.spec.ts` |
| NFR-07 | — | T-UI-02 | Manual | Keyboard-only walkthrough + 150% zoom (Dr. Ruiz persona) | Not run | |
| NFR-13 | US-23 | T-ISO-08 | SQL | Insert new university rows → signup works for its domain; duplicate domain rejected | Not run | |
| NFR-14 | — | T-DEP-01 | Manual | Repo contains no credentials (secret scan); reset script restores demo | Not run | |
| NFR-15 | — | T-DEP-02 | Manual | Deployed signup + password-reset emails arrive | Not run | |

### Added in v1.2 (from review P008, approved P011)

| Req | Story / AC | Test ID | Type | What it proves | Status | Evidence / commit |
|---|---|---|---|---|---|---|
| FR-02, FR-37 | US-01 | T-SEC-01 | SQL | Unverified host can't read even their own events (every `can_view_event` branch needs a verified member) | Passed (3 Dec) | P014 · bb5ea49 · re-run P017 |
| FR-38, NFR-17 | US-07 | T-SEC-02 | SQL | Host direct UPDATE of `moderation`, `host_id`, `university_id` → permission denied | Passed (3 Dec) | P014 · bb5ea49 · incl. exact UPDATE/INSERT column sets · re-run P017 |
| FR-13 | US-06 | T-SEC-03 | SQL | Host sets `flyer_path` to another host's file or a missing file → rejected | Passed (4 Dec) — + malformed path, insert with another host's flyer; control: own existing flyer; mutation-checked | P024 · `storage_test.sql` |
| FR-19, NFR-17 | US-05 | T-SEC-04 | SQL | Student UPDATE of comment `author_id`, `event_id`, `moderation`, `created_at`, `is_host_reply`, `parent_comment_id` → denied; body editable | Passed (3 Dec) | P017 · 236/236 |
| FR-19 | US-08 | T-SEC-05 | SQL | Client-supplied `is_host_reply` is ignored/recomputed | Not run | |
| FR-05 | US-21 | T-SEC-06 | SQL | Suspended user: unlike, unsave, unfollow, delete own comment, delete flyer → denied | Passed (3 Dec) — **flyer-delete part passed 4 Dec** | P017 · 236/236 · P024 `storage_test.sql` |
| FR-30, D-048 | US-22, US-19 | T-SEC-07 | SQL | **Broadened (P020, D-049):** a moderator can't moderate an admin's or their own content, nor another university's (also suspended moderator, student; same error for non-existent content); an admin can moderate another admin's content. *Original part — moderator suspends an admin/moderator — Deferred (FR-30, D-041)* | Passed (4 Dec) — broadened part | P020 · P022: also comments (other university, own, admin's) and an unverified moderator |
| FR-30 | US-22 | T-SEC-08 | SQL | No callable function can grant or revoke `admin` | **Deferred** (FR-30, D-041) — interim: T-SEC-13 shows authenticated can execute no function in `public` | |
| NFR-01 | — | T-SEC-09 | SQL/E2E | `private.*` helpers not callable via the API (RPC returns not found); trigger functions not executable by `authenticated`; anon can execute exactly one function in `public`: `is_allowed_domain(text)` (P019); every SECURITY DEFINER function in `public` pins `search_path` (P020); event trigger functions, the word filter and `consume_quota` not executable by API roles (P024); **no CREATE on `public`/`private` for API roles; all app objects owned by `postgres`** | Passed (3 Dec) — SQL part + local HTTP (rpc → 404 PGRST202; private schema → 406 PGRST106) | P014 · bb5ea49 · CREATE/owner checks added P017 |
| FR-25, FR-39 | US-15 | T-SEC-10 | SQL | Quota functions accept no limit argument; limits come only from `quota_limits` | Passed (4 Dec) — `consume_quota(p_action text)` only; limits table checked; not callable by API roles. `consume_extract_quota` RPC not built yet | P024 · `events_test.sql` |
| NFR-17 | — | T-SEC-11 | SQL | `account_status` of another user not readable by a student; `profiles` has no private columns | Passed (3 Dec) | P014 · bb5ea49 · re-run P017 |
| NFR-16 | US-01 | T-AUTH-08 | E2E/Manual | Login/reset messages identical for existing and unknown emails; redirect to a foreign origin refused | Passed (4 Dec) — **message part** (E2E: identical login and reset messages; wrong password on an unconfirmed account = generic) and the app's `?next=` (hostile return URL ignored; unit-tested). Supabase redirect-URL allow-list on the deployed project: Not run (pre-deploy checklist) | P019 |
| FR-27 | US-13 | T-CON-01 | SQL (2 sessions) | Reports #4 and #5 submitted concurrently → content hidden | **Deferred** (FR-27, D-041) | |
| FR-25 | US-05 | T-CON-02 | SQL | Comment at 23:59:58 then 00:00:01 → second rejected by burst limit | Passed (4 Dec) — **function level** (`consume_quota('comment')`, last use 3 s ago on the previous day → rejected; 11 s → accepted); comments trigger not built | P024 · `events_test.sql` |
| FR-27 | US-19 | T-CON-03 | SQL (2 sessions) | Report during restore → consistent final state; removed content never becomes hidden | **Deferred** (FR-27, D-041) | |
| FR-26 | US-13 | T-DATA-01 | SQL | Report with no target, both targets, or a nonexistent target → rejected | **Deferred** (FR-26, D-041) | |
| FR-19 | US-08 | T-DATA-02 | SQL | Reply pointing to another event's comment, or to a reply, or by a non-host → rejected | Not run (interim: `parent_comment_id` not insertable at all, T-SEC-12) | |
| FR-13 | US-24 | T-STOR-01 | SQL/E2E | Other-university user can't obtain a signed URL for a campus-only flyer | Passed (4 Dec) — **SQL part** (the storage SELECT policy that signed-URL creation needs denies them); positive path E2E (host's signed URL renders). E2E negative (other-university user via the app) Not run — no event detail page yet | P024 · `storage_test.sql`, `events.spec.ts` |
| FR-13 | US-07 | T-STOR-02 | SQL | Host deleting a flyer attached to an event → rejected | Passed (4 Dec) — + another host can't delete; control: owner deletes an unattached flyer; run with `storage.allow_delete_query` set as the Storage API does; mutation-checked | P024 · `storage_test.sql` |
| FR-39 | US-15 | T-AI-05 | SQL/Unit | Global daily extraction budget exhausted → 201st call rejected; manual entry still works | Not run | |

### Added in P014 approval round (D-033: pre-deploy gate)

| Req | Story / AC | Test ID | Type | What it proves | Status | Evidence / commit |
|---|---|---|---|---|---|---|
| FR-10 | US-06 AC3 | T-EVT-08 | SQL | In-person/hybrid event with a pin outside the university's event area → rejected **by the database** (direct insert and update) | Passed (4 Dec) — + pin inside another university's area rejected; mutation-checked | P024 · `events_test.sql` |

### Added in P017 (migration-1 review, D-038, D-042)

| Req | Story / AC | Test ID | Type | What it proves | Status | Evidence / commit |
|---|---|---|---|---|---|---|
| FR-38, NFR-17 | US-05, US-07, US-14 | T-SEC-12 | SQL | Protected columns can't be supplied on INSERT: application `status`/`user_id`/`decided_by`; comment `author_id`/`is_host_reply`/`moderation`/`parent_comment_id`; like/save `user_id`; `account_status` not insertable/updatable/deletable; deferred features closed (no report or follow INSERT, D-041) | Passed (3 Dec) | P017 · 3 checks red before migration 2 · 236/236 |
| NFR-01, NFR-17 | — | T-SEC-13 | SQL | **Effective** privileges (`has_table_privilege` / `has_column_privilege`, so PUBLIC inheritance counts) for `authenticated` equal the §4.3 allow-list exactly; `anon` has none; `authenticated` executes exactly the 6 `private` helpers + 2 flyer storage-policy helpers (P024, D-055) and, in `public`, exactly `is_allowed_domain`, `approve_host_application`, `reject_host_application`, `moderate_content`, `list_events` (P025, D-060) (P019/P020, approved allow-list changes); a newly created function in `public`/`private` gets no execute by default (M1-05) | Passed (3 Dec) | P017 · 5 checks red before migration 2 · 236/236 |
| FR-05 | US-21 | T-SEC-14 | SQL | A user whose `account_status` row is missing counts as suspended: event/comment/like writes denied, edits filtered, reads still work (M1-06) | Passed (3 Dec) | P017 · red before migration 2 (5 fails) · 236/236 |
| FR-36, FR-37, FR-02 | US-24, US-18 | T-ISO-09 | SQL | Other-university moderator can't read UNCC `account_status`, host applications, audit rows, reports, hidden comments/events (control: sees own university's hidden event); admin (another university) reads all of them; unverified moderator reads nothing | Passed (3 Dec) | P017 · 236/236 |
| FR-09, FR-40 | US-05, US-06 | T-DATA-03 | SQL | `infinity`/`-infinity` event times rejected (insert and update) (M1-10); empty, spaces, tab, newline and mixed-whitespace text rejected in title, comment, display name, org name/role, application description, report reason (M1-12) | Passed (3 Dec) | P017 · red before migration 2 (12 fails) · 236/236 |
| FR-19, FR-27 | US-05, US-19 | T-DATA-04 | SQL | A comment with any report (even dismissed) can't be deleted by its author, nor by cascade when its question is deleted; hidden/removed comments can't be deleted by their author; unreported visible comments can (D-035, D-042) | Passed (3 Dec) | P017 · red before migration 2 (7 fails) · 236/236 |
| NFR-14 | — | T-DEP-03 | Unit | Demo domain `charlotte-demo.example` appears in no migration; `seed.sql` maps it; no seeded account uses a real `@charlotte.edu` / `@uncc.edu` mailbox (M1-08, D-036) | Passed (3 Dec) | P017 · Vitest · red on the old seed, green on the new |

### Added in P020 (D-049)

| Req | Story / AC | Test ID | Type | What it proves | Status | Evidence / commit |
|---|---|---|---|---|---|---|
| FR-29, D-041, D-044, D-047 | US-19, US-20 | T-MOD-08 | SQL | `moderate_content`: hide visible→hidden, restore hidden→visible, remove visible/hidden→removed; removed is final (no restore, no downgrade); reason required; unknown action/target refused; one audit row per successful action, none for refused ones; NULL target / NULL action refused (M4-02) | Passed (4 Dec) | P020 · `host_moderation_test.sql` · P022: NULL cases red before migration 5 (5 fails: a NULL target really hid a comment), green after |
| FR-08 | US-18 | T-CON-04 | Concurrency script (2 psql sessions) | Two moderators approve the same application at once → B waits on A's row lock, then gets "Application already decided"; exactly 1 host role and 1 audit row | Passed (4 Dec) — 7/7; **mutation check:** without `FOR UPDATE` it fails (B re-applies: 2 audit rows, decided_by overwritten) | P020 · `npm run test:concurrency` |

### Added in P022 (ChatGPT review of migration 4, D-051, D-052)

| Req | Story / AC | Test ID | Type | What it proves | Status | Evidence / commit |
|---|---|---|---|---|---|---|
| FR-08 | US-18 | T-CON-05 | Concurrency script | Approve (A, holding the lock) vs reject (B) of the same application → B waits, then "Application already decided"; approved by A, no reject reason, 1 role, 1 audit row | Passed (4 Dec) — passed before the fix too (locking was already correct) | P022 · `moderation-races.mjs` |
| FR-29, D-047 | US-19 | T-CON-06 | Concurrency script | Remove (A) vs restore (B) of the same hidden event, and of a hidden comment → B waits, then is refused; final state removed; 1 audit row | Passed (4 Dec) — passed before the fix too | P022 |
| NFR-01, FR-05 | US-18, US-21 | T-CON-07 | Concurrency script | (a, M4-01) a student calling approve / moderate_content on a row another session has locked gets "not available" immediately, like a non-existent id (no lock wait); (b, M4-03) a moderator suspended while waiting for the lock is refused after it; application still pending, no role, no audit | Passed (4 Dec) | P022 · red before migration 5 (a: lock timeout after ~1.9 s; b: the suspended moderator approved) |

### Added in P025 (D-063)

| Req | Story / AC | Test ID | Type | What it proves | Status | Evidence / commit |
|---|---|---|---|---|---|---|
| FR-20, FR-36, NFR-17 | US-10, US-24 | T-SOC-04 | SQL | `events.like_count` is maintained by a trigger (like +1, unlike −1), can't be written or supplied by any API role (even the host), and isn't readable when the event isn't visible (hidden; another university's campus-only) | Passed (4 Dec) — mutation: trigger disabled → 4 fails | P025 · `feed_test.sql` · red before migration 7 |
| FR-02, NFR-06 | — | T-UI-03 | E2E | A form submitted after the session expired goes to `/login?next=<that page>` (not the error screen) and back to the page after login | Passed (4 Dec) | P025 · `session.spec.ts` · red before the fix (stayed on /host/apply) · `loginUrlForReturn` unit-tested |

*(ChatGPT's proposed "T-AI-01 global budget" was renumbered T-AI-05 to avoid clashing with the existing T-AI-01 flyer evaluation.)*

P2 requirements (FR-18, FR-23, FR-31) are deferred (D-041) and get tests only if they are built. The minimal moderator Hide/Remove action (`moderate_content`, D-041) gets its tests when it is planned.

**P0 security coverage check:** FR-01–03, FR-05, FR-08, FR-09, FR-13, FR-19, FR-24, FR-25, FR-36, FR-38, NFR-01, NFR-17 each have at least one automated (SQL/Unit) test. NFR-16 is checked manually (provider settings).
