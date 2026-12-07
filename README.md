# CampusPulse

**Discover what's happening on and around your campus.**
A social-style events feed for university students, restricted to verified university email addresses, where approved hosts post events and students find, save and ask questions about them.

> Final project for **AI-Assisted Software Engineering** (UNC Charlotte, Fall 2026) · Hari Krishna Rangaraj
> CampusPulse is a student project and is not affiliated with or endorsed by UNC Charlotte.

**Live demo:** https://campus-events-eosin.vercel.app (synthetic demo data; seeded demo events run until about 12 Dec 2026) · Demo credentials are shared privately with the instructor, never in this repo.

---

## 1. Project overview

### Problem
Campus events are scattered across club Instagram pages, email lists and flyers. Students miss talks, workshops and hackathons because they never hear about them.

### What CampusPulse does
| Feature | Status |
|---|---|
| Sign up with a **verified university email** only (UNC Charlotte: `charlotte.edu`, `uncc.edu`); university assigned from the email domain | ✅ Built |
| **Host applications** reviewed by moderators before anyone can post | ✅ Built (P020) |
| Create, edit, cancel events — in-person, online or hybrid; **campus-only** or **open to all universities**; map pin, private flyer images | ✅ Built (P024) |
| Home feed, search, category filters, event detail with **"Get directions"** (Google/Apple Maps) | ✅ Built (P025) |
| Q&A comments with one-level **host replies**, a database-enforced **word filter** and posting limits | ✅ Built (P026) |
| Like and save events | ✅ Built (P025) |
| **AI flyer autofill** — upload a flyer, empty fields fill themselves (marked ✨ AI); the host must tick "I have reviewed the AI-filled details" before Publish | ✅ Built (P027) — evaluation: [`docs/flyer-evaluation.md`](docs/flyer-evaluation.md) |
| Moderators hide / remove / restore content; every action audited | ✅ Built — events (P025) and comments (P026), on the event page |

### Deferred on purpose (D-041)
Follows and Following tab, share button, report button and reports queue, duplicate-event detection, admin page, Happening Now map, notifications, AI comment moderation. The follows and reports tables exist but are closed at the database (no user INSERT); the other deferred items were not built. **Reason:** with a fixed deadline, a secure, tested core was worth more than breadth.

---

## 2. Architecture summary

**Modular monolith:** one Next.js app on Vercel + one Supabase project (Postgres, Auth, Storage). No separate backend.

**Key principle: the database is the security boundary.** Authorization lives in Postgres — Row Level Security for *which rows*, column privileges for *which columns*, triggers and constraints for invariants, and a few audited `SECURITY DEFINER` functions for moderation. Anyone calling the Supabase API directly hits the same rules as the app.

| Layer | Technology |
|---|---|
| Frontend | Next.js (App Router), TypeScript strict, Tailwind CSS, shadcn/ui |
| Auth | Supabase Auth (email + password, email confirmation required) |
| Database | Postgres with RLS, column grants, triggers |
| Storage | Supabase Storage, private bucket, short-lived signed URLs |
| Validation | Zod (UX) + database constraints (enforcement) |
| Maps | Leaflet + OpenStreetMap; external directions links |
| AI | Google Gemini `gemini-3.6-flash` (server-side, image only, JSON-schema output, 15 s timeout) |
| Tests | pgTAP, Vitest, Playwright, two-session concurrency script |
| CI / hosting | GitHub Actions · Vercel + Supabase |

### Important design decisions (full list in `architecture.md` §7 and `ai-context/decision-log.md`)
- **University derived from email domain, exact match** — `alumni.charlotte.edu` and `charlotte.edu.evil.com` are rejected (D-004, D-014).
- **Only approved hosts post**, after moderator review with proof (D-001, D-003).
- **No service-role key in the running app** — even a compromised server only holds user sessions (ADR-004).
- **Column-level privileges** instead of trusting the client for owner, university or moderation fields (ADR-009).
- **Row locks and atomic counters** for anything that could race — approvals use a row lock, proven with a two-session test (T-CON-04); event, comment and flyer-extraction limits use atomic counters (T-MOD-04, T-AI-04/05).
- **Suspended users are strictly read-only**, enforced by one database check on every write (D-024).
- **Demo accounts use a reserved `.example` domain** so password-recovery emails can never reach a real mailbox (D-036).

Details: [`architecture.md`](architecture.md) · [`security.md`](security.md) · [`docs/ui-design.md`](docs/ui-design.md)

---

## 3. AI models and tools used

| Tool | Role |
|---|---|
| **Claude Opus 5.5 (claude.ai)** | Planning, requirements, architecture, security model, UI draft, review dispositions, doc drafts |
| **Claude Code (Opus 5.5, High)** in VS Code | Implementation agent: migrations, tests, UI; ran every command and test |
| **ChatGPT (GPT-6.2)** | Independent reviewer of the plan, specs, design and migration SQL |
| **Gemini** | Final independent security review of migrations 1–10 and `security.md`, with no prior context (P030); all findings Low, dispositioned in D-083 ([raw review](ai-context/reviews/P030_gemini_security_review.md)) |
| **Gemini `gemini-3.6-flash`** | Runtime flyer autofill — chosen on measured spike latency/accuracy over the newer 3.8 ([model-selection.md](ai-context/model-selection.md) §6) |

Every major artifact was written by one model and reviewed by another; Hari decided every disagreement. Full rationale: [`ai-context/model-selection.md`](ai-context/model-selection.md).

---

## 4. AI engineering analysis

### What AI did well
- **Security reasoning at the spec level.** ChatGPT's reviews found real design holes: a host could attach another host's private flyer (P008); concurrent reports could skip the auto-hide (P008); deleting a question could cascade-delete another user's comment on a different event (P015).
- **Verification instead of assertion.** Claude Code reproduced every review claim against the local database in rolled-back transactions before accepting it (P016), and mutation-tested its own tests (P014, P019, P020).
- **Catching privacy leaks in its own code.** It noticed that a distinct "rate limited" message would reveal whether an account exists, and that putting the display name in the confirmation email would let an attacker send text to a real student's inbox (P019).
- **Refusing unsafe shortcuts.** It declined to commit a database password to make a test easier, and designed a two-session test with plain `psql` instead (P020).

### Where AI struggled or failed
*(all caught and logged in `ai-context/iteration-log.md`)*
- **Unchecked "facts":** the planning chat chose `rsu.edu` as a fictional domain — it's a real university (D-029).
- **Self-contradicting specs:** "pre-verified seed accounts" vs "no credentials in the repo" (D-030).
- **Recording decisions it didn't have:** marked decisions approved before Hari approved them (caught by ChatGPT, P005).
- **Misreporting its own work:** a mutation test claimed to remove one condition but removed four; Hari caught it because control tests failed (P014).
- **Guessed API shapes:** error-mapping code assumed an error format the real Supabase client doesn't return; an E2E test caught it (P019).
- **Wrong root cause:** the planning chat guessed rate limiting for intermittent E2E failures; the logs showed a dev-server compile delay (P020).
- **Tests that passed for the wrong reason:** a "card is gone" check passed before the reject happened, because an open dialog hides the page from accessibility queries (P020).
- **Small slips:** tests that failed for the wrong reason, mislabelled evidence IDs, a test-plan count off by one.
- **Bugs in its own migration, found by another model:** ChatGPT's review of migration 4 found that `moderate_content` with a NULL target hid a comment, and that a caller with no role waited on a row lock; both reproduced locally and fixed in migration 5 (P021, P022, D-051).
- **A recurring test mistake:** fixtures acting as a signed-in user wrote a column that role can't write, so tests failed for the wrong reason — the third time (P016, P017, P024); a convention was added to `CLAUDE.md` (P024).
- **A security hole in its own feature:** the "no likes on cancelled events" trigger ran before RLS and revealed that another university's hidden event existed (existence oracle); introduced in P025, found and fixed in P026.
- **"Newest" is not "best":** for flyer autofill Claude Code first picked the newest Gemini Flash; measured, it timed out every call (503 overload), so the slightly older model was chosen on latency and accuracy — and the spike report wrongly called the first pick "the model you asked for" (P027, D-073).
- **The runtime model guessed:** it copied "Location TBA" into the location field instead of leaving it empty; the 10-flyer evaluation met only part of the O5 targets (82.4 % strict accuracy, 83.3 % of missing fields left empty) and a prompt fix could not be re-measured before the free-tier quota ran out (P027, [`docs/flyer-evaluation.md`](docs/flyer-evaluation.md)).
- **Wrong advice from the planning chat:** "use a separate production key" would have shared the same per-project Gemini quota; the production key went into a separate Google project instead (P028, D-079).
- **Diagnosing the wrong session:** when pgTAP failed on the hosted database, Claude Code's diagnostic query ran as a different database role than the test run, so its "fix" was wrong and cost a production run; it was reverted and replaced by read-only catalog checks (P028, D-080).
- **An unchecked commit:** `git add -A` swept a file Claude Code hadn't edited into a pushed commit; it now stages files by name (P028).
- **A visual refresh that slowed the app:** blurred background shapes delayed first paint from 240 ms to 1 384 ms; redrawn as gradients (488 ms), with ~200 ms left unexplained; the first before/after comparison was also unfair (taken at different times) and had to be redone back to back (P029, D-082).

### Trade-offs and challenges
- **Rigor vs. deadline.** Three review rounds and mutation testing produced a much safer foundation, but consumed time; eight features were deferred (D-041).
- **Long agent sessions degrade.** Claude Code sessions reached ~422k and ~523k tokens of context; each time the session was closed and a fresh one started from the repo files.
- **Fast vs. deep review.** ChatGPT's migration review used a fast mode; findings were still useful, but everything had to be reproduced locally.
- **Tool output aimed at AI agents.** Next.js and the Supabase CLI printed instructions to "coding agents"; treated as untrusted and ignored.
- **Secrets near-misses (human, caught by the process).** `.env.local` was attached to a kickoff message (key rotated, P027); a credential was typed into the tracked `.env.example` and caught by Claude Code before any commit (DB password reset, P028). The Supabase CLI also refused production changes from the agent's shell until Hari confirmed them himself (P028).

### Prompting strategies
| Worked | Didn't work / changed |
|---|---|
| **Plan first, wait for OK** (in `CLAUDE.md`) — every task started with a short plan Hari approved | Short auto-suggested replies — once suggested "no restore", the opposite of the agreed decision; always replaced with explicit prompts |
| **Tests first, show them red** | Letting the agent infer evidence IDs — it mislabelled them twice; IDs now given explicitly |
| **Disposition tables** for every review: finding · accept/partial/reject · why · fix · tests | One giant review in one message — split or attached as files |
| **Asking "why did the control test fail?"** instead of accepting green results | Trusting a single passing run — reruns and mutation checks added |
| **Lettered options with a recommendation** for human decisions ("1A 2B…") | |

---

## 5. Engineering reflection

If I had developed CampusPulse without AI, I would have spent most of my time researching the technologies, designing the database and implementing the core features. Given the deadline, I probably would have focused more on getting the application working and less on detailed security reviews, mutation testing and concurrency testing. Using AI allowed me to explore these areas in greater depth while maintaining a structured software development process.

One of the biggest advantages was using different AI models for different responsibilities. I used Claude for planning and development and ChatGPT as an independent reviewer. This approach helped identify issues that a single model might have overlooked, particularly in database authorization, cross-university isolation and access control. Instead of immediately accepting every recommendation, I had the findings reproduced against the local database before deciding which changes were necessary.

However, working with AI was not always straightforward. There were situations where AI made incorrect assumptions, misreported test results or suggested solutions that did not address the actual problem. For example, during mutation testing, I noticed that more conditions had been removed than the AI claimed. Reviewing these outputs and managing the context across different AI sessions required additional effort. I also had to reduce the project scope to balance development time with security and testing.

The most important lesson I learned is that AI can assist with software engineering, but it cannot replace engineering judgment. Maintaining clear requirements, documenting decisions, providing specific instructions and verifying results made the development process more reliable. If I were to approach another project using AI, I would continue using separate models for implementation and review, keep the repository as the main source of context and prioritize verified functionality over the number of features. Ultimately, I remain responsible for the decisions and quality of the software, regardless of how much AI contributes.

---

## 6. Supporting documentation and context files

| File | Purpose |
|---|---|
| [`CLAUDE.md`](CLAUDE.md) | Rules and workflow for AI coding agents |
| [`architecture.md`](architecture.md) | System architecture, data model, mechanisms, ADR summary |
| [`security.md`](security.md) | Threat model (STRIDE), RLS/privilege matrix, function checklist, AI controls |
| [`docs/project-plan.md`](docs/project-plan.md) | Scope, objectives, constraints, risks, schedule |
| [`docs/requirements.md`](docs/requirements.md) | Functional and non-functional requirements |
| [`docs/personas.md`](docs/personas.md) · [`docs/user-stories.md`](docs/user-stories.md) | Personas and stories with acceptance criteria |
| [`docs/ui-design.md`](docs/ui-design.md) | UI/UX design, wireframes, Hari's design review |
| [`docs/test-plan.md`](docs/test-plan.md) · [`docs/test-results.md`](docs/test-results.md) | Test strategy and results (incl. the hosted database checks) |
| [`docs/flyer-evaluation.md`](docs/flyer-evaluation.md) · [`docs/deployment.md`](docs/deployment.md) | AI flyer evaluation (T-AI-01); deployment runbook |
| [`docs/traceability-matrix.md`](docs/traceability-matrix.md) | Requirement → story → test → result |
| [`ai-context/decision-log.md`](ai-context/decision-log.md) | Every AI proposal and Hari's decision |
| [`ai-context/iteration-log.md`](ai-context/iteration-log.md) | Changes per iteration, including AI mistakes caught |
| [`ai-context/prompt-log.md`](ai-context/prompt-log.md) | Every prompt with model, outcome, commit |
| [`ai-context/model-selection.md`](ai-context/model-selection.md) | Tools, roles and why |
| [`ai-context/reviews/`](ai-context/reviews/) | Raw independent reviews and dispositions |
| [`screenshots/`](screenshots/) · [`screenshots/INDEX.md`](screenshots/INDEX.md) | Prompt and process evidence, organised by phase, and the finished app |

---

## Running locally

Prerequisites: Node 22+, Docker Desktop running.

```bash
npm install
npx supabase start          # local Postgres, Auth, Storage, Mailpit
npx supabase db reset       # apply migrations + synthetic seed
cp .env.example .env.local  # fill in values printed by `npx supabase status`
npm run dev                 # http://localhost:3000
```
Emails (verification, reset) appear in Mailpit at http://localhost:54324.

### Tests
```bash
npx supabase test db        # database / security tests (pgTAP)
npm test                    # unit tests (Vitest)
npm run test:e2e            # browser tests (Playwright; builds and starts its own production server on :3000 — stop `npm run dev` first)
npm run test:concurrency    # two-session race tests (local DB only)
```

## Known limitations
See `docs/requirements.md` §4. Highlights: a verified email proves ownership, not enrollment; word filters miss creative spellings; signed flyer URLs stay valid for up to 5 minutes after a visibility change; direct storage uploads skip the server's file-signature check.
