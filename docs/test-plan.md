# Test Plan — CampusPulse

**Version 1.0** (4 Dec 2026) · Drafted by Claude (planning chat) from the tests actually built in P012–P020; reviewed by Hari.
Results of each run are recorded in `docs/test-results.md`; requirement-to-test links are in `docs/traceability-matrix.md`.

---

## 1. Strategy

CampusPulse's main risk is **authorization**: a student seeing another university's campus-only events, a non-host posting, or a user escalating their role. So the test strategy is **security-first and database-first**:

1. **The database is the security boundary** (architecture §1), so most security tests run **directly against Postgres** as a simulated logged-in user. They bypass the app entirely — the same thing an attacker calling the Supabase API would do.
2. **Tests are written before the code** and shown failing ("red") before the implementation exists, then passing ("green") after.
3. **Tests are tested.** For the most important controls we deliberately break the code (mutation testing) and confirm the right tests fail.
4. **Independent review.** A different AI (ChatGPT) reviews migrations; every claim it makes is reproduced against the local database before being accepted or rejected (P016).

## 2. Test levels

| Level | Tool | What it covers | Location |
|---|---|---|---|
| Database / security | **pgTAP** via `supabase test db` | RLS policies, column grants, triggers, privileged functions, constraints, cross-university isolation, suspension | `supabase/tests/*.sql` |
| Concurrency | Node script with **two real `psql` sessions** | Row locks under simultaneous requests (e.g. two moderators approving at once) | `npm run test:concurrency` |
| Unit | **Vitest** | Zod schemas (incl. Zod pattern = DB pattern), error-message mapping, safe redirect helper, env helpers, repo scans (demo identities) | `tests/unit/` |
| End-to-end | **Playwright** (Chromium) + Mailpit, against a **production build** (`next build && next start`, D-050) | Real browser flows: signup → email → verify → home; login; reset; host apply → approve / reject | `tests/e2e/` |
| Static | ESLint, TypeScript (strict) | Code quality, type safety | `npm run lint`, `npm run typecheck` |
| Manual | Checklists | Accessibility (keyboard, 150% zoom, 360 px), auth-provider settings, deployed email | §6 below |
| CI | GitHub Actions | Lint, typecheck, unit tests on every push | `.github/workflows/ci.yml` |

## 3. How database security tests work

Each pgTAP file runs in **one transaction that is rolled back**, so tests never leave data behind. Tests create their own users by inserting into `auth.users` — so the **real signup trigger runs** — then impersonate a user with:

```sql
select set_config('request.jwt.claims', json_build_object('sub', '<user id>', 'role', 'authenticated')::text, true);
set local role authenticated;
```

Every security rule is tested from **both sides**:
- **Positive control** — the allowed user *can* do it (proves the test isn't passing because everything is blocked).
- **Negative case** — the wrong user *can't*, including via direct API calls, other universities, suspended or unverified accounts, and concurrent requests.

Because Postgres RLS silently filters unauthorized UPDATEs to zero rows (rather than raising an error), negative UPDATE tests check the **final database state**, not just for an exception.

Tests don't depend on the demo seed, but they do rely on reference data installed by migration 1 (UNC Charlotte, its domains, categories).

## 4. Test design techniques used

| Technique | Example |
|---|---|
| **Test-first (red → green)** | P014: 0 of 75 assertions ran before migration 1 existed → 75/75 after. P017: 39 of 236 failing → 236/236. P020: 46 of 54 host-moderation tests failing → all passing |
| **Mutation testing** | P014: four deliberate breakages (visibility rule, column grant, email check, domain trigger) each failed the expected tests. P019: making the error mapper "any 500 = wrong domain" failed 3 tests including "Hari's rule". P020: removing the row lock made the race test fail (two audit rows) |
| **Boundary values** | Burst limit across midnight (T-CON-02, planned with quotas); end time equal to start time; infinite timestamps; whitespace-only text (tabs/newlines) |
| **Equivalence partitioning** | Email domains: approved (`charlotte.edu`), alias (`UNCC.EDU`), subdomain (`alumni.charlotte.edu`), look-alike (`charlotte.edu.evil.com`), other (`gmail.com`) |
| **Adversarial / abuse cases** | Direct API signup with a disallowed domain; attaching another host's flyer; cross-event replies; self-approval; account enumeration via error messages |
| **Concurrency** | T-CON-04: session B blocks on session A's row lock, then gets "Application already decided" |
| **Reproduction before acceptance** | P016: each ChatGPT finding reproduced in a rolled-back probe before being accepted |
| **Evidence-based debugging of flaky tests** | P020: intermittent E2E failures traced through Auth logs (zero 429s, one 504 after 12.7 s) and Playwright snapshots to dev-server first-compile load — fixed by testing a production build, not by longer waits (a 15 s wait was tried, failed, and removed) |

## 5. Test data

- **Synthetic only.** No real people or emails.
- Demo accounts use **`@charlotte-demo.example`** (reserved domain, mapped to UNC Charlotte in `seed.sql` only) and a fictional second university, **Riverside State (`riverside-state.example`)**, used to prove cross-university isolation.
- Seed accounts have **no passwords** in the repo. Local passwords are set through the reset flow (Mailpit); deployed demo passwords are set privately.
- E2E tests create throwaway `e2e-<timestamp>@charlotte.edu` accounts on the **local stack only**; Mailpit captures all mail, nothing leaves the machine.

## 6. Manual checks

| Check | How | When |
|---|---|---|
| Keyboard-only use | Tab through signup, feed, event detail, create event | Before submission |
| 150% zoom + 360 px width | Browser zoom; device toolbar | Before submission |
| Screen-reader announcements | AI autofill result and form errors announced (`aria-live`) | With flyer feature |
| Auth settings on hosted project | Confirm email ON, redirect allow-list, email templates, Site URL | Deploy |
| Deployed email | Signup and password-reset emails arrive (NFR-15) | Deploy |
| Secret scan | `gitleaks detect` on full history; review every screenshot | Before submission |

## 7. Entry and exit criteria

- **Entry (per feature):** story and acceptance criteria exist; tests written and shown red.
- **Exit (per feature):** all new tests green; full suite green; lint + typecheck clean; CI green; traceability matrix updated **only for tests that actually ran**.
- **Release exit:** all P0 security tests green; deployment gate (NFR-15) met; no open critical findings from the final security review.

## 8. Known gaps

- `[[:space:]]` may not match non-breaking or zero-width spaces (documented limitation).
- Parts of suspension tests that depend on features not yet built (uploads, AI, moderator RPC UI) are marked "not run" in the matrix.
- The deployed Supabase project's settings can only be checked manually.
- Deferred features (D-041) have no feature tests; their tables are locked down at the database level instead.
- Flyer-extraction evaluation (T-AI-01) ran in P027 (`docs/flyer-evaluation.md`); comment and word-filter tests were added in P026 (`supabase/tests/comments_test.sql`). Current status of every test: `docs/traceability-matrix.md` and `docs/test-results.md`.
