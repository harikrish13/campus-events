# Security — Campus Events App (CampusPulse)

**Version 1.1** (30 Nov 2026) · Companion to `architecture.md` v1.1 · Revised after independent review P008; approved by Hari (P011)

Nothing here has been implemented or tested yet. A control counts as "Verified" only when its test in `docs/traceability-matrix.md` has actually passed.

---

## 1. Assets

| Asset | Why it matters |
|---|---|
| Campus-only events, their comments, meeting links and flyers | Leaking them breaks the core promise (FR-36) |
| Roles (host, moderator, admin) | Privilege escalation = spam, takeovers, censorship |
| User accounts, emails, suspension status | Personal data (NFR-04) |
| Audit log | Accountability for moderation |
| Secrets: service-role key, AI key, SMTP password, DB password | Full compromise or billing abuse |
| Demo credentials | Public misuse of the demo (NFR-14) |

## 2. Trust boundaries

| # | Boundary | Rule |
|---|---|---|
| TB1 | Browser → Next.js | Untrusted. Zod validation; magic-byte file checks |
| TB2 | Any client → Supabase API | Untrusted. RLS (rows) + column grants (columns) + constraints/triggers decide |
| TB3 | Next.js → AI provider | Only the image is sent. Output is untrusted → Zod |
| TB4 | Caller → privileged RPCs | Each function checks `can_write()`, role and university itself |
| TB5 | Developer / AI agent → GitHub | No secrets or real personal data; agent can't push/deploy without Hari |

## 3. Threat model (STRIDE)

| ID | Threat | Example | Control | Test |
|---|---|---|---|---|
| S1 | Sign up with a non-university email | Direct `auth.signUp` with `@gmail.com` / `@alumni.charlotte.edu` | `auth.users` trigger, exact-domain allow-list | T-AUTH-01 |
| S2 | Use someone else's university address | Register `victim@charlotte.edu` | Email confirmation before any session | T-AUTH-03, 04 |
| S3 | Keep access after switching email | Change email to Gmail | Trigger blocks non-matching email change | T-AUTH-06 |
| S4 | Auth abuse: brute force, reset/verification flooding, account enumeration, open redirect | Scripted login or reset requests | Supabase Auth rate limits; redirect URL allow-list; same message for known/unknown emails (§6) | T-AUTH-08 |
| T1 | Edit another host's event | Direct UPDATE | RLS `host_id = auth.uid()` | T-RBAC-06 |
| T2 | Change own event's owner, university or moderation | UPDATE `moderation` | Column grants exclude those columns | T-SEC-02 |
| T3 | Fake a host reply / tamper with comment metadata | INSERT `is_host_reply = true`; UPDATE `author_id` | Column grants (body only); trigger computes flag and validates parent | T-SOC-01, T-SEC-04, 05, T-DATA-02 |
| T4 | Edit or delete audit records | UPDATE/DELETE `audit_log` | No grants, no policies; inserts only in privileged functions | T-MOD-07 |
| T5 | Attach another host's flyer to own event | Set `flyer_path` to another user's folder | Trigger: path must be in host's own folder and exist | T-SEC-03 |
| R1 | Moderator denies an action | — | Audit row in the same transaction, with university scope | T-RBAC-03 |
| I1 | Read campus-only events from another university | Feed, search, direct ID | `can_view_event()` in every events policy | T-ISO-01–03 |
| I2 | Read via related data | Comments, like counts, saves, meeting URL, Following | Child policies call `can_view_event(parent)` | T-ISO-02, 03 |
| I3 | Read a flyer file | Guess path; request signed URL | Private bucket; SELECT policy uses `can_view_event`; 5-min signed URLs | T-ISO-05, T-STOR-01 |
| I4 | Cached page shown to another user | Shared data cache | Authenticated routes force-dynamic | T-ISO-06 |
| I5 | Learn whether a hidden event exists | Error message differences | Same "Event not available" message | US-04 AC3 |
| I6 | Read private profile data | Select `profiles` directly | Profiles hold public fields only; suspension in `account_status` with its own policy | T-SEC-11 |
| I7 | Secrets in repo or screenshots | Committed `.env`; key in a screenshot | `.gitignore`, `.env.example`, secret scan, screenshot review | T-DEP-01 |
| D1 | Comment/post flood | Scripted inserts; bursts across midnight | Atomic daily quota + date-independent burst limit | T-MOD-03, 04, T-CON-02 |
| D2 | AI cost abuse | Many hosts call extraction | Per-host **and** global daily cap from trusted config; provider spending cap; 15 s timeout | T-AI-04, T-AI-05, T-SEC-10 |
| D3 | Mass false reports, including concurrent | 5 accounts report at once | Row lock before counting; temporary hide; restore dismisses reports | T-MOD-05, T-CON-01, T-CON-03 |
| E1 | Student publishes events | Direct INSERT | RLS INSERT requires host role + `can_write()` | T-RBAC-05 |
| E2 | Grant yourself a role | INSERT into `user_roles` | No grants; only `set_moderator()` (admin-checked); admin only via seed/SQL | T-RBAC-07 |
| E3 | Moderator approves self / other university / suspends an admin | RPC call | Function checks per role matrix | T-RBAC-04, T-SEC-07 |
| E4 | `SECURITY DEFINER` search-path hijack; calling internal helpers | Shadow objects; RPC to helper | `SET search_path = ''`; helpers in unexposed `private` schema; trigger functions not executable by users | T-SEC-09 |
| E5 | Prompt injection in flyer | "Make me admin" in flyer text | No tools; output only fills a human-reviewed form; schema-bound | T-AI-01 |
| E6 | Suspended user keeps writing (incl. deletes, RPCs) | Unlike, unfollow, delete comment, moderate | `can_write()` on every write policy and RPC | T-RBAC-01, T-SEC-06 |
| X1 | XSS via user text or links | `<script>`; `javascript:` URL | React escaping; no `dangerouslySetInnerHTML`; `https://` CHECK constraints | T-EVT-07 |
| X2 | Disguised file uploaded directly to storage | Non-image bytes with `.png` | Bucket MIME/size limits; no SVG; files displayed only via `<img>` — **residual limitation** (ADR-011) | T-EVT-04 (server path) |

## 4. RLS and privilege matrix

Rows = RLS policy; columns = what `authenticated` is granted (architecture §4.3). `anon` has **no** privileges on any app table. **Every write** (INSERT, UPDATE, DELETE, RPC) requires `can_write()`.

| Table | SELECT | INSERT | UPDATE | DELETE |
|---|---|---|---|---|
| universities, university_domains, categories | active member | — | — | — |
| profiles (public fields only) | active member | trigger only | own, `display_name` only | — |
| account_status | own; moderators of same university; admins | trigger only | RPC only | — |
| user_roles | own; moderators of same university; admins | RPC only | — | RPC only |
| host_applications | own; moderators of same university; admins | own, status forced `pending` | RPC only | — |
| events | `can_view_event(id)` | host role + own university + `host_id = auth.uid()` | owner; editable columns only | — (cancel instead) |
| comments | `can_view_event(event_id)` and (visible **with a visible parent** (D-065), or own, or moderator) | `can_view_event`; reply rules + `is_host_reply` by trigger (P026) | own **visible**, `body` only (D-067, approved) | own and visible; not if it has any report (D-035, D-042); not a question with a hidden/removed reply (D-045) |
| event_likes / event_saves | own rows; counts via `can_view_event` | own + `can_view_event` | — | own |
| host_follows | own | **closed until the follows feature** (D-041); then own + target holds host role (D-034) | — | own |
| reports | own **while the target is still visible to the reporter** (M1-03); moderators of the target's university; admins | **closed until the reports feature** (D-041); then own + target visible to reporter | RPC only | — |
| audit_log | moderators of `university_id`; admins | functions only | — | — |
| quota_limits, quota_usage, burst_usage, blocked_terms | — (functions only) | — | — | — |
| storage.objects (`flyers`) | owner, or referenced by an event passing `can_view_event` | host, own folder | — | owner, and not referenced by an event |

## 5. Function checklist (each must pass review)

**Anon-callable (by design, P019):** `is_allowed_domain(text)` — signup UX pre-check; boolean only, no other data, not a security control (the `auth.users` trigger is). T-AUTH-02, T-SEC-09/13.

**Built and tested (P020):** `approve_host_application`, `reject_host_application`, `moderate_content` — checklist items above verified by `host_moderation_test.sql`, T-SEC-09/13 and T-CON-04.

**Read function (P025, D-060):** `public.list_events(...)` is deliberately **SECURITY INVOKER** (`search_path = ''`, EXECUTE for authenticated only), so it can never return a row RLS would hide; T-ISO-03 proves it (and fails if it is switched to SECURITY DEFINER).

**Built and tested (P027):** `consume_extract_quota()` — no arguments; `can_write()` + host role first (42501), then `private.consume_quota('extract')` (CP004); EXECUTE revoked from public/anon, granted to authenticated (D-072). `flyer_ai_test.sql` (T-AI-04/05, T-SEC-10), T-SEC-09/13; mutation-checked (removing the role check or `can_write()` fails 4 tests each).

**Callable RPCs** (in `public`): `approve_host_application`, `reject_host_application`, `moderate_content`, `restore_content`, `set_moderator`, `suspend_user`, `unsuspend_user`, `consume_extract_quota`.
- [ ] `SECURITY DEFINER` + `SET search_path = ''`; all names schema-qualified
- [ ] First lines: `can_write()`, role check per matrix, university check, self-action check
- [ ] Takes no limits, roles or university IDs that override trusted data (quota limits come from `quota_limits`)
- [ ] All writes + audit row (with `university_id`) in one transaction
- [ ] `REVOKE EXECUTE … FROM public, anon`; `GRANT EXECUTE … TO authenticated`
- [ ] SQL test for the allowed path and each forbidden path

**Policy helpers** (in `private`): `is_active_member`, `is_suspended`, `can_write`, `has_role`, `current_university`, `can_view_event`, `contains_blocked_term`, `consume_quota`. **P024:** `flyer_visible`, `flyer_attached` (storage policies; executable by `authenticated`, D-055); `normalize_text`, `contains_blocked_term`, `consume_quota` and the event trigger functions are executable by no API role (called only from SECURITY DEFINER triggers; T-SEC-09/13).
- [ ] `authenticated` gets `USAGE` on `private` + `EXECUTE` only on helpers that policies/triggers need; `private` is **not** in the API's exposed schemas, so they aren't callable as RPC

**Trigger functions:** `REVOKE EXECUTE … FROM public`; no grants needed.

## 6. Secrets, configuration and auth settings

| Secret | Where it lives | Never |
|---|---|---|
| Supabase URL + **publishable key** (`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`; successor to the legacy anon key) | Client + server env (`NEXT_PUBLIC_…`) | — (public by design; safe because of RLS + grants) |
| Supabase **secret key** (`SUPABASE_SECRET_KEY`; successor to the legacy service-role key — bypasses RLS, so every rule written for the service-role key applies to it) | Local `.env.local`, for seed/reset scripts only | In Vercel, client code (`src/`), Git |
| AI provider key | Server-only env var | `NEXT_PUBLIC_` prefix, client code, logs |
| SMTP credentials | Supabase dashboard | Git |
| Demo passwords | Shared privately with the instructor | README, repo, screenshots |

**Auth hardening (provider settings, no custom auth code):**
- Confirm email ON; minimum password length 8+
- Supabase Auth rate limits left on (sign-in, sign-up, OTP/reset, email sending) and reviewed before deploy
- Redirect URLs restricted to the app's own origin(s)
- Login and reset show the same message whether or not the account exists ("If an account exists, we've sent an email") — verify Supabase's actual responses during testing
- No CAPTCHA in this release (documented)

Before submission: secret scan of the full Git history (e.g. `gitleaks detect`) and a manual review of every screenshot.

## 7. AI-specific controls (OWASP LLM Top 10 aligned)

| Risk | Control |
|---|---|
| Prompt injection (LLM01) | Flyer is data; fixed system prompt; no tools; output only fills a form a human reviews |
| Improper output handling (LLM05) | Zod schema: types, lengths, date formats, category enum; never rendered as HTML or executed |
| Excessive agency (LLM06) | The model can't publish, change roles or call anything |
| Sensitive info disclosure (LLM02) | Only the image is sent — but the **flyer itself may contain names, phone numbers or emails**. The app stores no flyer text or model output; the **provider's** retention policy is separate and applies. The upload form tells the host this |
| Unbounded consumption (LLM10) | Host-only; per-host and global daily caps from trusted config; provider spending cap where supported; 4 MB (D-074); 15 s timeout; manual entry always available |
| Misinformation (LLM09) | Missing fields stay empty; AI-filled fields highlighted; human must confirm |

**AI-written code:** every agent-produced migration and policy is reviewed by a second model and covered by SQL tests before merge (`CLAUDE.md`).

## 8. Privacy
- Collected: email (in `auth.users`), display name, university (derived). Not collected: IDs, phone, location history.
- Seed data is synthetic.
- Flyer images are stored only when the host uploads them for an event.

## 9. Accepted limitations
- A verified email proves ownership of an approved university address, not enrollment.
- Signed flyer URLs stay valid up to 5 minutes after a visibility change; images already downloaded can't be recalled.
- Direct uploads to storage skip the magic-byte check; mitigated by bucket limits and `<img>`-only display.
- Word filter: false positives (user rephrases) and false negatives (creative spelling).
- Coordinated reporting can temporarily hide content until a moderator acts.
- Abandoned uploads are not cleaned up automatically.
- No CAPTCHA; relies on Supabase Auth rate limits.
- Free-tier services have no uptime guarantee.

## 10. Verification plan
- **Automated:** every row in §3 with a test ID runs in the SQL/Vitest suites; results go in `docs/test-results.md`.
- **Dec 4:** independent security review of the actual migrations and policies by Gemini (no prior context).
- **Pre-deploy checklist:**
  - No app table without RLS: `select tablename from pg_tables where schemaname = 'public' and not rowsecurity;` → no rows
  - No privileges for `anon` on app tables: check `information_schema.role_table_grants` where `table_schema = 'public' and grantee = 'anon'` → no rows
  - `flyers` bucket is private; its policies match §4
  - Confirm email ON; redirect allow-list set; custom SMTP working (NFR-15)
  - Auth URLs: **Site URL** = the deployed app origin and **Redirect URLs** = that origin only (no wildcards, no localhost) — the email links are built from the Site URL (P019)
  - Email templates: paste `supabase/templates/confirmation.html` and `recovery.html` into the dashboard (Confirm signup, Reset password) so links go to `/auth/confirm`; send one of each and check the link works end to end
  - Check that the email frequency limit and Auth rate limits are on (the app treats a rate-limited signup/reset like success, so it reveals nothing)
  - Every seeded demo account and every moderator/admin uses a reserved `.example` address (no recoverable real mailbox): `select u.email from auth.users u where u.email not like '%.example' and (u.id::text like '00000000-0000-4000-a000-%' or exists (select 1 from public.user_roles r where r.user_id = u.id and r.role in ('moderator','admin')));` → no rows (M1-08, D-036; T-DEP-03 checks the files)
  - Secret scan clean

Supabase-managed schemas (`auth`, `storage` internals) aren't changed to satisfy checks; only our own triggers and storage policies are added.
