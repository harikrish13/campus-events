# Traceability Matrix

Links each requirement → story → test. **Test types:** SQL = database/RLS test against local Supabase · Unit = Vitest · E2E = Playwright · Manual = scripted manual check · Eval = flyer evaluation run.

Status and evidence columns are filled in only after a test has actually been run. As of 3 Dec (P014): 10 SQL tests passed (T-AUTH-01/03/05/06, T-ISO-01/02, T-SEC-01/02/09/11); everything else is not run.

| Req | Story / AC | Test ID | Type | What it proves | Status | Evidence / commit |
|---|---|---|---|---|---|---|
| FR-01 | US-01 | T-AUTH-01 | SQL | Signup with `gmail.com`, `alumni.charlotte.edu`, `charlotte.edu.evil.com` rejected **at auth layer** (direct API) | Passed (3 Dec) | P014 · `supabase test db` 75/75 · mutation-checked · bb5ea49 · Auth API HTTP 500 23514 for gmail/look-alike |
| FR-01 | US-01 | T-AUTH-02 | Unit | Domain check function: exact match, case-insensitive, trims whitespace | Not run | |
| FR-02 | US-01 | T-AUTH-03 | SQL | Unverified user's queries return no rows | Passed (3 Dec) | P014 · `supabase test db` 75/75 · mutation-checked · bb5ea49 |
| FR-02 | US-01 | T-AUTH-04 | E2E | Signup → Mailpit email → verify → feed | Not run | |
| FR-03 | US-01 | T-AUTH-05 | SQL | University set from domain; user can't update `university_id` | Passed (3 Dec) | P014 · `supabase test db` 75/75 · mutation-checked · bb5ea49 |
| FR-03 | US-01 | T-AUTH-06 | SQL | Email changed to non-matching domain → data access denied | Passed (3 Dec) | P014 · `supabase test db` 75/75 · mutation-checked · bb5ea49 · incl. domain re-check (D-032 i) |
| FR-04 | US-01 | T-AUTH-07 | Manual | Logout and password reset work | Not run | |
| FR-05 | US-05, US-21 | T-RBAC-01 | SQL | Suspended user: each write (event, comment, like, save, follow, report, application, upload) rejected; reads still work | Not run | |
| FR-06 | US-14 | T-RBAC-02 | SQL | Second pending application rejected; re-apply after rejection allowed; non-https proof rejected | Not run | |
| FR-07/08 | US-18 | T-RBAC-03 | SQL | Approve: status + role + audit row created together | Not run | |
| FR-08 | US-18 | T-RBAC-04 | SQL | Cross-university approval, self-approval, and student calling approve all rejected; no state change | Not run | |
| FR-09 | US-06 | T-RBAC-05 | SQL | Student inserting an event directly → rejected | Not run | |
| FR-09/10 | US-06 | T-EVT-01 | Unit | Zod: end ≤ start, missing pin (in-person), pin outside event area, non-https meeting URL, over-length fields rejected | Not run | |
| FR-11 | US-02, US-07 | T-EVT-02 | SQL | Cancelled event excluded from feed query, visible via direct read and host list | Not run | |
| FR-12 | US-04 | T-EVT-03 | Unit | Directions URL builder for Google/Apple Maps | Not run | |
| FR-13 | US-06 | T-EVT-04 | Unit | File signature check rejects renamed non-image; > 5 MB rejected | Not run | |
| FR-13/36 | US-09, US-24 | T-ISO-05 | SQL | Storage: other-university user can't read campus-only flyer object (see also T-STOR-01) | Not run | |
| FR-38 | US-07 | T-RBAC-06 | SQL | Host can't update another host's event, or own event's host/university/hidden fields | Not run | |
| FR-14 | US-02 | T-EVT-05 | SQL | Feed ordering by (start_time, id); pages don't overlap | Not run | |
| FR-15 | US-03 | T-EVT-06 | SQL | Search + combined filters; never returns non-visible events | Not run | |
| FR-19 | US-08 | T-SOC-01 | SQL | Non-host can't insert a host-marked reply | Not run | |
| FR-20/21 | US-10, US-11 | T-SOC-02 | SQL | Duplicate like/save/follow → one row; can't like/save non-visible event | Not run | |
| FR-22 | US-12 | T-SOC-03 | E2E | Signed-out share link → login → back to event | Not run | |
| FR-24 | US-05 | T-MOD-01 | SQL | Blocked word (case and `$` variants) rejected on direct insert | Not run | |
| FR-24 | US-05 | T-MOD-02 | Unit | Normalization function cases | Not run | |
| FR-25 | US-05, US-17 | T-MOD-03 | SQL | 30/day comment limit, 5/day event limit, 10 s burst limit | Not run | |
| FR-25 | US-05, US-17 | T-MOD-04 | SQL | Concurrent requests at the limit → exactly one succeeds | Not run | |
| FR-26/27 | US-13, US-19 | T-MOD-05 | SQL | One report per user per item; 5 pending → hidden; restore dismisses; can't re-hide with same reports | Not run | |
| FR-28 | US-16 | T-MOD-06 | SQL | Duplicate (case/whitespace variants, concurrent) rejected | Not run | |
| FR-29 | US-20 | T-MOD-07 | SQL | Audit rows can't be updated or deleted by any user role | Not run | |
| FR-30 | US-22 | T-RBAC-07 | SQL | Non-admin can't grant the moderator role; no role can be inserted directly into `user_roles` | Not run | |
| FR-32–35, 39 | US-15 | T-AI-01 | Eval | 10-flyer evaluation: field accuracy, missing-field handling, injection flyers | Not run | |
| FR-33 | US-15 | T-AI-02 | Unit | Schema rejects malformed / wrong-type / over-length model output | Not run | |
| FR-39 | US-15 | T-AI-03 | Unit | Timeout and provider error → fallback; form data preserved | Not run | |
| FR-39 | US-15 | T-AI-04 | SQL/Unit | Student and suspended host denied; 21st extraction rejected | Not run | |
| FR-36 | US-24 | T-ISO-01 | SQL | Riverside State user sees UNCC open event | Passed (3 Dec) | P014 · `supabase test db` 75/75 · mutation-checked · bb5ea49 |
| FR-36 | US-24 | T-ISO-02 | SQL | Riverside State user can't read UNCC campus-only event, its comments, like count, meeting URL | Passed (3 Dec) — like **rows** only; like-count mechanism is P1 (planned trigger-maintained column) | P014 · `supabase test db` 75/75 · mutation-checked · bb5ea49 |
| FR-36, FR-16/17 | US-24, US-10, US-11 | T-ISO-03 | SQL | Same for saves, Following feed and search | Not run | |
| FR-36 | US-09 | T-ISO-04 | SQL | Open → campus-only change removes access everywhere | Not run | |
| FR-36 | — | T-ISO-06 | Manual | Authenticated routes are dynamically rendered (no shared cache) — check build output | Not run | |
| FR-37 | US-07 | T-ISO-07 | SQL | Host sees own hidden/cancelled events; moderator sees own university's hidden content only | Not run | |
| FR-40 | — | T-EVT-07 | Unit | User text rendered as plain text; `javascript:` and `http:` links rejected | Not run | |
| NFR-06/08 | US-02 | T-UI-01 | E2E | Core flow at 360 px: login → feed → open event (≤ 3 taps) | Not run | |
| NFR-07 | — | T-UI-02 | Manual | Keyboard-only walkthrough + 150% zoom (Dr. Ruiz persona) | Not run | |
| NFR-13 | US-23 | T-ISO-08 | SQL | Insert new university rows → signup works for its domain; duplicate domain rejected | Not run | |
| NFR-14 | — | T-DEP-01 | Manual | Repo contains no credentials (secret scan); reset script restores demo | Not run | |
| NFR-15 | — | T-DEP-02 | Manual | Deployed signup + password-reset emails arrive | Not run | |

### Added in v1.2 (from review P008, approved P011)

| Req | Story / AC | Test ID | Type | What it proves | Status | Evidence / commit |
|---|---|---|---|---|---|---|
| FR-02, FR-37 | US-01 | T-SEC-01 | SQL | Unverified host can't read even their own events (every `can_view_event` branch needs a verified member) | Passed (3 Dec) | P014 · `supabase test db` 75/75 · mutation-checked · bb5ea49 |
| FR-38, NFR-17 | US-07 | T-SEC-02 | SQL | Host direct UPDATE of `moderation`, `host_id`, `university_id` → permission denied | Passed (3 Dec) | P014 · `supabase test db` 75/75 · mutation-checked · bb5ea49 · incl. exact UPDATE/INSERT column sets |
| FR-13 | US-06 | T-SEC-03 | SQL | Host sets `flyer_path` to another host's file or a missing file → rejected | Not run | |
| FR-19, NFR-17 | US-05 | T-SEC-04 | SQL | Student UPDATE of comment `author_id`, `event_id`, `moderation`, `created_at` → denied | Not run | |
| FR-19 | US-08 | T-SEC-05 | SQL | Client-supplied `is_host_reply` is ignored/recomputed | Not run | |
| FR-05 | US-21 | T-SEC-06 | SQL | Suspended user: unlike, unsave, unfollow, delete own comment, delete flyer → denied | Not run | |
| FR-30 | US-22 | T-SEC-07 | SQL | Moderator suspends an admin or a moderator → denied | Not run | |
| FR-30 | US-22 | T-SEC-08 | SQL | No callable function can grant or revoke `admin` | Not run | |
| NFR-01 | — | T-SEC-09 | SQL/E2E | `private.*` helpers not callable via the API (RPC returns not found); trigger functions not executable by `authenticated` | Passed (3 Dec) — SQL part + local HTTP (rpc → 404 PGRST202; private schema → 406 PGRST106) | P014 · `supabase test db` 75/75 · mutation-checked · bb5ea49 |
| FR-25, FR-39 | US-15 | T-SEC-10 | SQL | Quota functions accept no limit argument; limits come only from `quota_limits` | Not run | |
| NFR-17 | — | T-SEC-11 | SQL | `account_status` of another user not readable by a student; `profiles` has no private columns | Passed (3 Dec) | P014 · `supabase test db` 75/75 · mutation-checked · bb5ea49 |
| NFR-16 | US-01 | T-AUTH-08 | Manual | Login/reset messages identical for existing and unknown emails; redirect to a foreign origin refused | Not run | |
| FR-27 | US-13 | T-CON-01 | SQL (2 sessions) | Reports #4 and #5 submitted concurrently → content hidden | Not run | |
| FR-25 | US-05 | T-CON-02 | SQL | Comment at 23:59:58 then 00:00:01 → second rejected by burst limit | Not run | |
| FR-27 | US-19 | T-CON-03 | SQL (2 sessions) | Report during restore → consistent final state; removed content never becomes hidden | Not run | |
| FR-26 | US-13 | T-DATA-01 | SQL | Report with no target, both targets, or a nonexistent target → rejected | Not run | |
| FR-19 | US-08 | T-DATA-02 | SQL | Reply pointing to another event's comment, or to a reply, or by a non-host → rejected | Not run | |
| FR-13 | US-24 | T-STOR-01 | SQL/E2E | Other-university user can't obtain a signed URL for a campus-only flyer | Not run | |
| FR-13 | US-07 | T-STOR-02 | SQL | Host deleting a flyer attached to an event → rejected | Not run | |
| FR-39 | US-15 | T-AI-05 | SQL/Unit | Global daily extraction budget exhausted → 201st call rejected; manual entry still works | Not run | |

### Added in P014 approval round (D-033: pre-deploy gate)

| Req | Story / AC | Test ID | Type | What it proves | Status | Evidence / commit |
|---|---|---|---|---|---|---|
| FR-10 | US-06 AC3 | T-EVT-08 | SQL | In-person/hybrid event with a pin outside the university's event area → rejected **by the database** (direct insert and update) | Not run | |

*(ChatGPT's proposed "T-AI-01 global budget" was renumbered T-AI-05 to avoid clashing with the existing T-AI-01 flyer evaluation.)*

P2 requirements (FR-18, FR-23, FR-31) get tests only if they are built.

**P0 security coverage check:** FR-01–03, FR-05, FR-08, FR-09, FR-13, FR-19, FR-24, FR-25, FR-36, FR-38, NFR-01, NFR-17 each have at least one automated (SQL/Unit) test. NFR-16 is checked manually (provider settings).
