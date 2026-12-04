# Project Plan — Campus Events App (working name: CampusPulse)

| | |
|---|---|
| **Course** | AI-Assisted Software Engineering — Final Project |
| **Owner** | Hari Krishna Rangaraj |
| **Due** | 6 Dec 2026 (internal target: feature-complete and tested by 3 Dec) |
| **Status** | v1.2 — scope cut 3 Dec 2026 (D-041); v1.1 revised after independent review P005, 30 Nov 2026 |
| **Sources** | Planning session with Claude (29 Nov), ChatGPT critique (P002), Claude counter-review (P003), ChatGPT spec review (P005), Claude disposition (P006), Hari's decisions (P007) |

---

## 1. Purpose

University events are scattered across club Instagram pages, email lists, flyers and word of mouth. Students miss talks, workshops and hackathons simply because they never heard about them.

This app gives students at a university **one verified, social feed of events happening on and around campus**: talks, TED-style sessions, webinars, club and sponsor events, hackathons, and student-run meetups.

## 2. Objectives and success criteria

| # | Objective | Measurable success criterion |
|---|---|---|
| O1 | Restrict access to users with verified email addresses on approved university domains | 100% of signups on non-approved domains are rejected, including direct Auth API calls; unverified users get no data (tests T-AUTH-*) |
| O2 | Only trusted hosts can post | A student account cannot create an event through the UI **or** a direct database API call (T-RBAC-*) |
| O3 | Campus-only events stay on campus | A user from University B cannot read a University A campus-only event, its comments or its flyer (T-ISO-*) |
| O4 | Students can find and engage with events | A student can discover, open, like, save and comment on an event in under 1 minute in the demo (share deferred, D-041) |
| O5 | AI makes posting faster, not riskier | On 10 synthetic flyers with expected values for 6 fields (title, date, start, end, location, category): ≥ 85% accuracy on fields that are clearly present; 100% of intentionally missing fields left empty; 100% of invalid outputs handled safely; 0 automatic publishes; 0 privilege changes from prompt-injection flyers. *Targets, not results.* |
| O6 | Spam stays contained | Rate limits and word filter pass their tests (T-MOD-01–04, T-CON-02); moderators can hide/remove content. Duplicate check and report threshold deferred (D-041) |
| O7 | The process is fully evidenced | Every AI interaction has an evidence ID, a screenshot and a decision in `ai-context/prompt-log.md` |

**Minimum release** = O1, O2, O3, O6 (P0 parts) and O7. **Target release** adds O4 and O5 (needs P1).

## 3. Scope

### In scope (MoSCoW)

**P0 — Must have (Nov 30 – Dec 1)**
- University email signup with verification, enforced at the auth/database layer; university assigned from the email domain; no email changes
- Roles: student, host, moderator, admin (additive); admin and moderator **seeded**
- Host application form (organization, role, `https://` proof link) → **basic host-approval screen** → atomic approve/reject
- Audit records for privileged P0 actions (host approval, role changes)
- Hosts create, edit and cancel events: title, description, category, start/end time, event type (in-person / online / hybrid), pin inside the event area (campus + ~5 km) + room note, or meeting link; visibility (campus-only / open to all); flyer image in private storage
- Main feed, event detail page, search with combined filters
- Q&A comments; host replies; database-enforced word filter
- Atomic daily post and comment limits
- Suspended users read-only (enforcement; suspend UI is P1)
- "Get directions" handoff to Google Maps / Apple Maps
- Row Level Security (RLS) on every table and storage bucket
- Responsive UI (mobile bottom nav, desktop sidebar)
- Synthetic seed data, one pre-verified demo account per role, reset script

**P1 — Should have** *(revised by the 3 Dec scope cut, D-041)*
- Likes and saves, Saved tab (FR-20, FR-17)
- **AI flyer autofill** (flagship AI feature; FR-32–35, FR-39)
- **Minimal moderator Hide/Remove** on events and comments: `moderate_content` RPC, own university (admin: any), audit row, **no reports queue** — kept because it was part of Hari's original requirement

**Deferred — 3 Dec scope cut (D-041).** Reason (Hari): *time; a secure, tested core beats breadth.* Requirement IDs and stories stay in `requirements.md` for a later release; their tests are marked *Deferred* in the traceability matrix.
- Follow hosts + Following tab (FR-21, FR-16). Closed at the database: no INSERT on `host_follows` (P017)
- Copy-link share (FR-22)
- Report button, auto-hide, reports queue (FR-26, FR-27). Closed at the database: no INSERT on `reports` (P017)
- Duplicate-event detection (FR-28)
- Admin page: assign moderators, suspend accounts (FR-30); remaining audit logging that depends on it
- All P2: "Happening Now" map (FR-18), notifications and reminders (FR-23), AI comment moderation (FR-31)

### Out of scope (Won't have)
- Calendar import from university systems
- Push / SMS / email notifications (beyond auth emails)
- Real multi-university data (the schema supports it; only UNC Charlotte + one fictional test university are seeded)
- Turn-by-turn navigation inside the app
- Direct messaging or friend/connection requests
- Native mobile apps

## 4. Constraints

| Type | Constraint |
|---|---|
| Time | ~3 working days of build (Nov 30 – Dec 2), Dec 3 feature freeze, Dec 4–5 review and trial run |
| People | One engineer (Hari) directing AI tools |
| Cost | Free tiers only: Supabase Free, Vercel Hobby, free AI tiers / existing subscriptions |
| Email | Supabase's built-in mailer sends only to project-team addresses and only **2 emails/hour** → custom SMTP required for the deployed app; local dev uses Mailpit |
| Course | Multiple AI tools, all six SDLC phases, screenshots of every prompt, public GitHub repo with README, `architecture.md`, `security.md`, `CLAUDE.md` |
| Privacy | No real student data in the repo or screenshots; no keys committed |

## 5. Assumptions

- UNC Charlotte's primary student domain is `charlotte.edu`; `uncc.edu` is still a valid alias. `alumni.charlotte.edu` is **not** a student domain and must be rejected (exact-match domain check, not "ends with").
- A verified email proves ownership of an approved university address, **not** current enrollment. This is an accepted, documented limitation.
- Event hosts can supply a public link (club page, org site) as proof; we do not collect ID documents.
- The single deployed app **is** the demo environment: it holds synthetic data only (UNC Charlotte + fictional Riverside State), there is no separate production with real users, and demo credentials are shared with the instructor privately, never in the repo.
- Campus building coordinates can be entered by the host via map pin; no official campus GIS data is required.
- Events may be "on and around campus": pins are valid within the university's event area (campus + ~5 km). The Happening Now map is bounded more tightly to campus.

## 6. Technology baseline

Next.js (App Router, TypeScript) · Tailwind + shadcn/ui · Supabase (Auth, Postgres, RLS, Storage) · Zod · Leaflet + OpenStreetMap tiles · vision-capable LLM for flyer extraction (server-side only) · Vitest · Playwright · Supabase SQL tests for RLS · GitHub Actions · Vercel.

Details and reasoning live in `architecture.md` and `docs/adr/`.

## 7. Schedule

| Day | Focus | Exit criteria |
|---|---|---|
| **Nov 29 (Sun)** | Ideation and plan critique (Claude + ChatGPT) | Scope agreed ✅ |
| **Nov 30 (Mon)** | Finalize specs (incl. architecture, security, CLAUDE.md) + independent review → database schema, signup/auth, RLS, seed data | Approved-domain signup works locally (Mailpit); RLS tests for auth and isolation pass |
| **Dec 1 (Tue)** | Host application + approval, events CRUD, feed, search, detail + directions, comments + word filter, rate limits. **First deploy** + custom SMTP | All P0 tests pass; deployment gate (NFR-15) met or fallback used |
| **Dec 2 (Wed)** | P1: likes, saves, follows, share, reports queue, duplicate check, flyer autofill + 10-flyer evaluation, admin page | P1 tests pass; flyer evaluation recorded |
| **Dec 3 (Thu)** | **Feature freeze.** Full test pass, documentation, README | Test results recorded; README complete |
| **Dec 4 (Fri)** | Security review (Gemini), corrections, deployment verification | No open critical findings |
| **Dec 5 (Sat)** | Final trial run, final-app screenshots, submission prep | Repo verified public from an incognito window |
| **Dec 6 (Sun)** | Submit URL | Submitted |

P2 is attempted only in leftover time before Dec 3 and only if all P0/P1 tests pass.

### Pre-deploy gate (D-031, extended by D-033)
No deploy — neither Vercel nor `supabase db push` — until **all** of these database controls exist and their tests pass locally:

| Control | Requirement | Test |
|---|---|---|
| Word-filter trigger | FR-24 | T-MOD-01 |
| Daily quotas + date-independent burst limit | FR-25 | T-MOD-03, T-MOD-04, T-CON-02 |
| Flyer-ownership check (own folder, object exists) | FR-13 | T-SEC-03 |
| Event-area pin check | FR-10 | T-EVT-08 |

This is in addition to the NFR-15 email gate and the security.md §10 pre-deploy checklist. Every remote step still needs Hari's explicit approval (CLAUDE.md rule 13).

### Contingencies
| If… | Then… |
|---|---|
| Custom SMTP isn't working by end of Dec 1 | Keep email verification on; create demo accounts pre-verified via the admin API so grading doesn't depend on email; document the gap |
| AI provider quota exhausted or down | Manual form entry always works (NFR-12); run the flyer evaluation with a second vision-capable provider and record which was used |
| Vercel deploy fails | Fix from build logs; worst case, document local run steps and submit with screenshots of the local app |
| P1 slips past Dec 2 | Cut in order: admin page → duplicate check → share → follows; flyer autofill is protected. **Applied 3 Dec (D-041)**, together with reports and all P2 |

## 8. AI orchestration

Each tool has one primary job; a **different** model reviews it, so no model grades its own work.

| Phase | Primary (author) | Independent reviewer | Why this split |
|---|---|---|---|
| Planning | Claude (Opus) | ChatGPT | Claude held the planning conversation; ChatGPT critiqued it (P002) |
| Requirements | Claude | ChatGPT | Fresh eyes catch missing requirements — proven in P005 (security gaps, missing negative cases) |
| Architecture & data model | Claude | ChatGPT | Same reviewer already holds the requirements context, so it can check architecture against them |
| Security & RLS | Claude | ChatGPT (spec) → **Gemini** (Dec 4 final review) | A third model with no prior context gives an unbiased look at the highest-risk area |
| UI design | v0 / Claude | Hari (HCI background) | v0 is fast at shadcn/Tailwind layouts; UX judgment stays human |
| Implementation | **Claude Code** (agent, in repo) | ChatGPT (diff review) | An agent with repo, terminal and test access, steered by `CLAUDE.md`; a non-author reviews diffs |
| Testing | Claude Code writes tests | ChatGPT proposes adversarial cases | Author ≠ attacker |
| Runtime AI feature | Vision LLM via API | Zod validation + human confirm | Never trust model output directly |
| Documentation | Claude | Gemini | Reviewer that didn't write the code checks the docs match reality |

Actual model names/versions are recorded per interaction in `ai-context/prompt-log.md`.

### Engineering loop (every feature)
1. Hari writes/approves the story and acceptance criteria
2. AI proposes an approach → Hari approves or rejects **with a reason**
3. AI implements one bounded module
4. Run tests (automated + manual)
5. Independent model reviews the diff
6. Hari accepts or requests changes → commit with evidence ID in the message

**Rules for coding agents:** never weaken an RLS policy to make something work, never delete or skip a failing test, never touch unrelated modules, never change requirements without approval.

## 9. Risk register

| ID | Risk | Likelihood | Impact | Mitigation | Owner |
|---|---|---|---|---|---|
| R1 | RLS misconfigured → data leaks across roles/universities | M | Critical | RLS on by default; SQL tests per policy; second fictional university | Hari |
| R2 | Privilege escalation (student sets own role) | M | Critical | Roles in a separate table writable only by admin functions | Hari |
| R3 | Scope creep | H | High | P0/P1/P2; freeze Dec 3 | Hari |
| R4 | Auth emails don't arrive | **H** (confirmed) | High | Mailpit locally; custom SMTP by Dec 1; deployment gate NFR-15; pre-verified demo accounts as fallback | Hari |
| R5 | AI-generated insecure code | M | High | Independent review + security tests | Hari |
| R6 | Flyer autofill hallucinates fields | H | Medium | Nullable schema, Zod validation, host must confirm | Hari |
| R7 | Prompt injection via flyer text | M | Medium | Model output is data only; no tools; schema-bound | Hari |
| R8 | Missing prompt screenshots | M | High | Screenshot immediately; log entry per prompt | Hari |
| R9 | Instructor can't log in | M | High | Pre-verified demo account per role; credentials shared privately | Hari |
| R9b | Public visitors misuse demo privileges | M | High | No credentials in the repo; synthetic data only; reset script | Hari |
| R10 | Coordinated false reporting | L | Medium | Temporary, reversible hide + human review | Hari |
| R11 | Word filter false positives / bypass | M | Low | Normalization; documented limitation; moderator override | Hari |
| R12 | Deployment surprise late in the week | M | High | Deploy a first version on Dec 1 | Hari |
| R13 | Map tile usage policy violated | L | Low | Attribution shown; low traffic; directions via external links | Hari |
| R14 | AI provider quota/outage | M | Medium | Manual entry fallback; per-host quota; backup provider for evaluation | Hari |
| R15 | Race conditions bypass limits or duplicates | M | Medium | Atomic counters and unique constraints; concurrency tests | Hari |
| R16 | Cached user-specific pages leak across users | L | High | Dynamic rendering for authenticated routes; no shared caching of user data | Hari |

## 10. Deliverables

`README.md`, `architecture.md`, `security.md`, `CLAUDE.md`, `AGENTS.md`, `docs/` (this plan, requirements, personas, user stories, ADRs, test plan, test results, traceability matrix, reflection), `ai-context/` (prompt log, model selection, decision log, iteration log), `screenshots/01-planning … 07-final-app`, source code, migrations, tests, CI workflow.
