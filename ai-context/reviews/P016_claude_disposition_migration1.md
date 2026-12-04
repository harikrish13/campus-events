# P016 — Disposition of the ChatGPT migration-1 review (P015)

**Author:** Claude Code (Opus 5.5) · **Date:** 3 Dec 2026 · **Status: APPROVED by Hari (3 Dec, in the P017 prompt) — decisions D-035 – D-040.** Built as P017 (corrective migration 2).

> **Hari's decisions:** 1A **plus** a comment with any report can't be deleted (`reports.comment_id ON DELETE RESTRICT`, tested) — D-035 · 2A, plus a test that `charlotte-demo.example` is absent from migrations — D-036 · 3 approved (`Member-` + 6 hex) — D-037 · 4 approved — D-038 · 5 approved: migration 2 = all "Now" rows — D-039; M1-07 recorded separately — D-040. The disposition text below is unchanged from the proposal.
**Review:** [`P015_chatgpt_migration1_review.md`](P015_chatgpt_migration1_review.md) — verdict *approve with fixes*, 0 critical / 2 high / 8 medium / 2 low, 8.6/10.

## How the findings were checked
Each technical claim was **reproduced against the local database** before being accepted or rejected (one transaction per probe, ending in `ROLLBACK`; seed accounts; state verified unchanged afterwards).

| Claim | Local reproduction |
|---|---|
| M1-01 cascade crosses events/authors | Riverside student attached a comment on the open hackathon to a UNCC campus-only question as "parent"; the question's author deleted her own question → the Riverside comment on the **other** event was deleted (1 → 0 rows) |
| M1-03 report receipt survives visibility change | Riverside student reported the open hackathon; event switched to campus-only, report set `actioned` → event rows visible: 0, **own report rows: 1, status seen: `actioned`** |
| M1-04 parent FK existence oracle | Existing-but-invisible parent → **ACCEPTED**; non-existent parent → `23503` FK violation. Outcomes differ |
| M1-05 PUBLIC execute on new functions | New `public` function created by postgres → `anon` = **true**, `authenticated` = **true**; new `private` function → `authenticated` = **true** |
| M1-06 missing `account_status` fails open | Row deleted → `can_write()` = **true**, like inserted |
| M1-09 email local part as display name | Signup without metadata → `display_name = 'jane.q.doe42'`, readable by every member |
| M1-10 infinite timestamps | Event with `ends_at = 'infinity'` → **ACCEPTED** |
| M1-12 whitespace-only text | `btrim(E'\t\n') <> ''` is true; event titled tab+newline → **ACCEPTED** |
| §5 "API roles can create in `private`" | `CREATE` on `public` and `private` for `anon`/`authenticated` = **false** (no action) |

*Own mistake, recorded:* the first M1-01/M1-04 probe supplied `id` in the INSERT; `authenticated` has no INSERT privilege on `id`, so it failed with 42501 for an unrelated reason and proved nothing. Caught because the error was "permission denied for table" rather than an RLS or FK error; re-run correctly (results above).

## Disposition

**When:** **Now** = corrective migration 2 + tests (next build, after approval) · **Comments** = comments feature migration (P0) · **Events** / **Host apps** = those feature tasks · **Follows** = P1 follows migration · **RPCs** = privileged-function migration · **Quota** = quota migration · **Deploy** = deploy task / pre-deploy checklist.

| ID | Sev. (review → proposed) | Verdict | Technical why | Minimal fix | Tests | When |
|---|---|---|---|---|---|---|
| **M1-01** cascade comment deletion | High → **Medium** | **Partial** | Reproduced. But the cross-event part exists only because `parent_comment_id` is insertable before the reply-rule trigger (D-023) exists; once replies must be same-event + host-only, the remaining effect is "deleting a question deletes its host reply (and reports on that reply)" — a product decision, not an exploit. Soft deletion is disproportionate (new column + every policy/feed filters it) | **Now:** `REVOKE INSERT (parent_comment_id)` until the comments migration (closes cross-event links and M1-04 immediately). **Comments:** reply trigger (D-023) + Hari's choice (Decision 1) + authors cannot delete comments whose `moderation <> 'visible'`, so moderation evidence on hidden/removed content survives | Now: privilege assertion (no INSERT on `parent_comment_id`). Comments: T-DATA-02 (existing), question delete removes only its own replies, author can't delete hidden comment | Now + Comments |
| **M1-02** following non-hosts | Medium | **Accept** (already D-034) — **timing rejected** | No data exposure: `host_follows` rows are own-only and the Following feed still passes `can_view_event`. Nothing justifies pulling P1 work forward. Agree a target-user helper is needed (`has_role()` checks the caller) | Target-role helper in `private` + INSERT policy, as noted in architecture §3 | Follow host ✓; follow student ✗; follow unverified host ✗ (self-follow = existing CHECK; duplicate = PK) | Follows (P1) |
| **M1-03** report receipt after visibility change | Medium | **Accept** — not an ambiguity | FR-36 explicitly lists **reports** among the paths that inherit event visibility, so this is a spec violation, not a tension. Reproduced (reporter saw `actioned` on an event they can no longer see) | Reporter branch also requires the target to be visible: `can_view_event(event_id)` or the comment is visible under RLS | T-ISO-04: report open event → campus-only → other-university reporter sees 0 report rows; same-university reporter still 1 (control) | **Now** |
| **M1-04** parent FK existence oracle | Medium → **Low** | **Accept** | Reproduced. Needs a known UUID (v4, not enumerable). Other FK paths (reports, likes, saves, `comments.event_id`) are uniform **by construction**: RLS `WITH CHECK` (`can_view_event`) fails before the FK trigger runs — to be asserted, not yet tested | **Now:** same revoke as M1-01. **Comments:** BEFORE INSERT trigger rejects invalid/inaccessible/non-top-level/other-event/non-host parents with **one** error, before the FK check | Comments: invisible parent and non-existent parent → identical error. Now: assertion that reports/likes give identical errors for invisible vs non-existent targets | Now + Comments |
| **M1-05** PUBLIC execute default | Medium | **Accept** | Reproduced (`anon` could execute a new public function). The per-schema revoke can't cancel the global PUBLIC default. Existing 9 functions are fine (explicitly revoked). Matters before the privileged RPCs | `ALTER DEFAULT PRIVILEGES FOR ROLE postgres REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;` (global, all schemas); keep explicit per-function revokes | T-SEC-09 extended: a function created inside the test has no `anon`/`authenticated` execute (public and private) | **Now** |
| **M1-06** missing `account_status` fails open | Medium | **Accept** | Reproduced. Cheap to fail closed | `is_suspended()` = "no row with `suspended_at IS NULL`" (missing row ⇒ suspended ⇒ read-only) | T-SEC-14 (new): row deleted → every write denied, reads still work | **Now** |
| **M1-07** broad admin override in `has_role` | Medium → **Low** | **Partial** | Behaviour matches the role matrix (admins can do everything moderators can); every current caller wants role-or-admin. Renaming would churn ~10 policies for no present benefit. Real risk is only future RPCs needing exact-role or target-user checks | **Now:** `COMMENT ON FUNCTION` stating "role OR admin, caller only". **RPCs:** separate exact-role / target-user helpers where `set_moderator` / `suspend_user` need them | Now: unverified moderator gets no privileged data (T-ISO-09). RPCs: role matrix T-RBAC-03/04, T-SEC-07/08 | Now (comment) + RPCs |
| **M1-08** demo account recovery | High if deployed | **Accept** | Correct: "no password" ≠ inaccessible — password recovery and email OTP/magic-link let a mailbox owner in. `cp-demo-admin@charlotte.edu` sits on a real domain we don't control. D-030 kept credentials out of Git but didn't close this | **Option A (recommended):** demo accounts move to a demo-only alias `charlotte-demo.example` mapped to UNC Charlotte **in `seed.sql` only, never in a migration**; nobody can receive mail there, so recovery/OTP are dead ends; `reset-demo.ts` sets passwords privately. Option B: Hari's own plus-addressed UNCC mailboxes (Decision 2) | Pre-deploy checklist query: every seeded/role-holding account uses a `.example` address | Now (seed) or Deploy |
| **M1-09** email local part as display name | Medium | **Accept** | Reproduced. Conflicts with NFR-04 (collect only name/email/university; local parts can be names or student IDs) | Trigger fallback → neutral alias derived from the user id (e.g. `Member-3F9A2C`), never from the email; signup form will require a display name (auth UI) | T-AUTH-05 **expectation changes** (fallback is the alias, never the local part) — a requirement change, not a loosening; oversized metadata truncated to 50 | **Now** |
| **M1-10** infinite timestamps | Medium | **Accept** | Reproduced. No max duration added (no requirement) | `CHECK (isfinite(starts_at) AND isfinite(ends_at))` | T-DATA-03 (new): `infinity` / `-infinity` rejected; finite accepted | **Now** |
| **M1-11** URL validation | Low | **Partial** | DB rule already exceeds §4.9 (prefix + no whitespace); reviewer found no XSS bypass. Worth adding: a host component and **no userinfo** (`https://trusted.edu@evil.example` phishing). SSRF: N/A — the app never fetches user URLs | Host-required, no-`@`-in-authority regex, aligned with the Zod URL schema | Events/Host apps: userinfo URL, missing host, `javascript:` rejected (T-EVT-07) | Events + Host apps |
| **M1-12** whitespace-only text | Low | **Accept** | Reproduced (`btrim` strips spaces only) | Replace `btrim(x) <> ''` with `x ~ '[^[:space:]]'` on title, org_name, org_role, application description, comment body, report reason, display_name | T-DATA-03: empty, spaces, tab, newline, mixed → rejected | **Now** |

### Other points in the review
| Point | Disposition |
|---|---|
| "Cannot certify `private` isn't exposed" (§5) | **Already covered locally (P014 evidence):** `POST /rest/v1/rpc/can_write` → **404 PGRST202**; with `Content-Profile: private` → **406 PGRST106** "Only the following schemas are exposed: public, graphql_public"; `supabase/config.jsonc` `api.schemas = ["public","graphql_public"]`. Remaining for the hosted project → add "exposed schemas = public, graphql_public" to the security.md §10 pre-deploy checklist (Deploy) |
| Deployment checks: API roles can't create in `private`; owners trusted | Verified locally: no CREATE on `public`/`private` for `anon`/`authenticated`; all objects owned by `postgres`. Add as T-SEC-09 assertions (Now) |
| Global AI budget vs per-university local day | **Accept** — define one canonical day boundary for the `global` scope (Quota) |
| Unique dedupe index ≠ working duplicate check | Agree; T-MOD-06 stays "Not run" until the dedupe trigger exists. No action |
| Test headers say "no seed dependency" | **Accept** — clarify: independent of `seed.sql`, require migration reference data (Now) |
| "Anonymous behavioural access tests" | **Reject as redundant** — HTTP 401/42501 for anon (P014) + T-SEC-11 (zero anon table/column grants) already cover it |

## Test triage (~31 proposed)
**Now — High priority (with the corrective migration):**
| Area | Tests (existing matrix ID where one exists) |
|---|---|
| Direct privilege escalation | T-RBAC-05 student inserts a valid event ✗ · T-RBAC-07 *(direct part)* insert/update/delete `user_roles` ✗ · T-MOD-07 *(direct part)* audit_log insert/update/delete ✗ for student, moderator, admin · T-SEC-04 comment `author_id`/`event_id`/`moderation`/`created_at`/`is_host_reply` updates ✗ · **T-SEC-12 (new)** protected columns can't be supplied on INSERT (application `status`/`user_id`/`decided_by`; report `status`/`reporter_id`; comment `author_id`/`is_host_reply`/`moderation`; like/save `user_id`) and `account_status` not writable |
| Suspension | T-RBAC-01 every write ✗ (event create/edit/cancel, comment, like, save, follow, report, application), reads ✓ · T-SEC-06 unlike/unsave/unfollow/delete own comment ✗ · **T-SEC-14 (new)** missing `account_status` ⇒ writes ✗ |
| Other-university moderator | T-ISO-07 moderator sees own university's hidden content only · **T-ISO-09 (new)** other-university moderator can't read UNCC `account_status`, `host_applications`, `audit_log`, `reports`, hidden comments; admin can (global); **unverified** moderator gets nothing · T-ISO-04 open → campus-only removes event, comments, likes, saves **and reports** (M1-03) |
| Effective privileges incl. PUBLIC | **T-SEC-13 (new)** `has_table_privilege` / `has_column_privilege` for `anon` and `authenticated` on every public table equal the §4.3 allow-list exactly (catches PUBLIC inheritance); exact EXECUTE allow-list in `private` = the 6 helpers; new-function default excludes PUBLIC (M1-05); no CREATE on `public`/`private` |
| Proving the fixes | T-AUTH-05 (M1-09), **T-DATA-03 (new)** (M1-10, M1-12), T-AUTH-06 + domain removal also blocks writes |

**Deferred:**
| Test | When |
|---|---|
| Missing coords/URL, invalid category FK | Events |
| Report with 0 or 2 targets (T-DATA-01), duplicate reports (T-MOD-05) | Reports (P1) |
| Duplicate pending application (T-RBAC-02) | Host apps |
| Non-host follow targets | Follows (P1) |
| Hidden/removed comment visibility by role; reply rules | Comments |
| Auth API email-change, confirmation and recovery flows (T-AUTH-04, T-AUTH-07) | Auth UI (E2E/manual) |
| `set_moderator` part of T-RBAC-07; role matrix | RPCs |
| Anonymous behavioural tests | Not added (redundant, see above) |

## Decisions needed from Hari
1. **M1-01 product rule — deleting a question:** **A (recommended)** also deletes its host reply (keep CASCADE; a one-level reply without its question is meaningless) + authors can't delete hidden/removed comments · B: `RESTRICT` — a question can't be deleted once answered.
2. **M1-08 demo identities:** **A (recommended)** demo alias `charlotte-demo.example` → UNC Charlotte in `seed.sql` only, all demo accounts move there, done now · B: your own plus-addressed UNCC mailboxes, at deploy.
3. **M1-09:** approve the neutral alias format (`Member-` + 6 hex chars from the user id) and the changed T-AUTH-05 expectation.
4. **New test IDs** T-SEC-12, T-SEC-13, T-SEC-14, T-ISO-09, T-DATA-03 added to the traceability matrix (planned).
5. **Corrective migration 2 scope** = everything marked *Now* above.
