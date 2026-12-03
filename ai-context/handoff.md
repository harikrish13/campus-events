# Handoff — from planning chat (Claude, claude.ai) to Claude Code

**Written:** 3 Dec 2026, 00:02 ET, by Claude (Opus 5.5) at the end of the planning and design phase (P001–P011).
**Purpose:** Claude Code can't see the planning conversation. This file carries the context that isn't already in the spec files. Read it after `CLAUDE.md`. If this file and a spec file disagree, the spec file wins; ask Hari.

---

## 1. What this project is

- **Course:** AI-Assisted Software Engineering — final project. Full brief: `docs/assignment-brief.md`.
- **Due:** Sunday 6 Dec 2026. Submission = the public GitHub repo URL only.
- **Repo:** https://github.com/harikrish13/campus-events (public, branch `main`).
- **App:** CampusPulse (working name) — a social-style events feed for university students. Verified `.edu` signup (UNC Charlotte: `charlotte.edu`, `uncc.edu`), approved hosts post events, students like/save/comment/follow, moderators approve hosts and handle reports, AI autofills event forms from flyers.
- **Grading weights process over features:** prompt quality, engineering rigor, AI orchestration, SDLC completeness, critical reflection. A secure, tested app with fewer features beats a big app with weak authorization. Screenshots of **every** prompt are required.

## 2. Who you're working with

- **Hari Krishna Rangaraj** — MS IT student at UNC Charlotte, HCI lab TA. Backend, ML/AI and UI/UX background.
- **Working style:** brief and informal messages; prefers iterative refinement; expects you to infer intent and use the repo's files rather than asking many questions. Ask only when a decision is genuinely his (scope, security trade-offs, anything irreversible) — and then offer lettered options with a recommendation, e.g. "1A 2B". He answers in that format.
- **His role as defined for the course:** AI proposes, Hari approves or rejects. Keep that visible: plan → wait → implement → show real test output.
- **Environment:** Windows, VS Code, **PowerShell** (give PowerShell syntax, not bash). Git connected in VS Code. Docker Desktop installed and running. Node version not yet confirmed — check.

## 3. How we got here (short history)

| Step | What happened | Evidence |
|---|---|---|
| Ideation (29 Nov) | Hari described the app by voice; Claude helped shape roles, features, scope | P001 |
| Plan critique | ChatGPT critiqued; Claude counter-reviewed (accepted ~80%, 4 pushbacks) | P002, P003 |
| Spec v1.0 (30 Nov) | Plan, requirements, personas, stories, decision log. Web-verified: Supabase default mailer = 2 emails/hour and team-only recipients; UNC Charlotte uses `charlotte.edu` + `uncc.edu` alias; `alumni.charlotte.edu` must be rejected | P004 |
| Spec review | ChatGPT: 8.4/10, conditional. Claude dispositioned; Hari chose 1A–7A | P005–P007 |
| Design v1.0 | architecture.md, security.md, CLAUDE.md | (part of P007 work) |
| Design review | ChatGPT: 8.8/10, 27 findings incl. real holes (flyer-path borrowing, concurrent reports, column-level gaps). Claude dispositioned; Hari chose 1A–4A | P008, P010, P011 |
| Spec v1.2 / design v1.1 | All approved changes applied | iteration-log.md |
| Setup | Repo published; Docker installed (Engine running, 2 Dec) | — |

**Mistake worth remembering:** in spec v1.0 Claude marked decisions as approved before Hari had approved them, and ChatGPT caught it (P005). Never record a decision or a reason on Hari's behalf. Use "Proposed" until he confirms; quote him or write "no reason given".

## 4. Where things stand right now

- **Done:** all specs approved; repo public; Docker running.
- **Not done:** no application code, no migrations, no tests. `docs/traceability-matrix.md` lists 67 planned tests; all "Not run".
- **Possibly pending:** Hari may not yet have committed the v1.2 docs zip — check `git log` and `git status` first.
- **Schedule:** the plan in `docs/project-plan.md` §7 assumed the build started 30 Nov; it actually starts 3 Dec. Hari said not to worry about the schedule and to continue. Don't re-plan unprompted, but if P1 work threatens a working, tested P0 by the deadline, raise it once with a cut list (suggested cut order in project-plan §7 contingencies: admin page → duplicate check → share → follows; flyer autofill protected).

## 5. Next tasks, in order

1. **P012 — Scaffolding + local env** (no SQL): Next.js App Router + TS strict + Tailwind + ESLint in the existing folder without overwriting docs; shadcn/ui, `@supabase/supabase-js`, `@supabase/ssr`, zod, vitest, `@playwright/test` (confirm versions); `supabase init` + `supabase start`; confirm Mailpit; folder structure from architecture §5; `src/lib/supabase/{server,client,middleware}.ts`; `.env.example`; npm scripts. Plan first, wait for approval.
2. **P013 — Migration 1 (plan, then build):** tables (architecture §3), revoke default grants + column grants (§4.3), `private` helpers (§4.2), `auth.users` domain trigger (§4.1), RLS (security §4), indexes (§4.10), synthetic seed (UNC Charlotte + fictional Riverside State `riverside-state.example` (was `rsu.edu`, a real university's domain — D-029), one pre-verified account per role, no passwords in the seed (D-030), admin via seed). SQL tests first: T-AUTH-01/03/05/06, T-ISO-01/02, T-SEC-01/02/09/11.
3. **Independent review of migration 1** — Hari pastes the SQL into ChatGPT before approving. Disposition its findings the same way as P005/P008 (table: finding · accept/partial/reject · why · fix · tests).
4. P0 features: host apply/approve → events CRUD + flyer upload → feed/search/detail + directions → comments + host replies + word filter + quotas.
5. First deploy (Vercel + Supabase project) + custom SMTP; NFR-15 gate. **Needs Hari's approval for every remote step.**
6. **AI provider spike:** 2 synthetic flyers; check image input, structured output, free tier, latency — before building FR-32.
7. P1: flyer autofill + 10-flyer evaluation (T-AI-01), likes/saves, follows, share, reports queue, duplicate check, admin page.
8. Gemini security review of actual migrations/policies (no prior context).
9. Docs: README (6 required sections — §7 below), `docs/test-plan.md`, `docs/test-results.md`, `docs/ui-design.md`, `docs/engineering-reflection.md`, `docs/adr/` files, `ai-context/model-selection.md`, `AGENTS.md`.
10. Final: secret scan, screenshot review, repo opened in incognito.

## 6. Evidence conventions

- **IDs:** sequential `P0xx`, one per AI interaction or human decision. **Next free ID: P012.** (ChatGPT sometimes proposes its own numbers — e.g. it called P008 "P009". Always renumber to the log's sequence.)
- **Log:** append to `ai-context/prompt-log.md` after each task (CLAUDE.md workflow step 7). Screenshot column stays `[Hari to add]`.
- **Screenshots:** Hari takes them. Folders `screenshots/01-planning` … `07-final-app`; name `P0xx_<tool>_<topic>.png`. Never claim one exists.
- **Commits:** `type(scope): summary (FR-xx, US-xx) [P0xx]`. Commit locally; Hari pushes.
- **Decisions:** new rows in `ai-context/decision-log.md` (next: **D-028**) with proposer, alternatives, Hari's decision, his words, consequences, evidence.
- **Iterations:** summarize each meaningful change in `ai-context/iteration-log.md`.
- **AI mistakes:** whenever an AI (you, ChatGPT, Gemini, the runtime model) gets something wrong and it's caught, note it in the iteration log — the README needs real examples, never staged ones.

## 7. README must contain (from the brief)
1. Project overview — name, purpose, main features
2. Architecture summary — architecture, technologies, key decisions
3. AI models and tools used — each tool and its role
4. AI engineering analysis — what AI did well, where it failed, trade-offs, prompting strategies that worked/didn't
5. Engineering reflection — without AI, what AI helped, what it made worse, lessons
6. Supporting documentation and context files — link architecture.md, security.md, CLAUDE.md and the rest

Plus: `/screenshots` organized, demo-account note **without credentials** (shared privately with the instructor), known limitations, how to run locally.

## 8. AI orchestration (who does what)

| Role | Tool |
|---|---|
| Specs, architecture, security docs, disposition of reviews | Claude (Opus 5.5) in claude.ai — Hari may come back there for second opinions |
| Implementation, tests, repo edits | Claude Code (Opus 5.5) in VS Code — you |
| Independent reviewer: requirements, design, migration SQL, diffs | ChatGPT (GPT-6.2) |
| Final security review (Dec 4–5), docs review | Gemini |
| UI layouts (optional) | v0 |
| Runtime flyer extraction | Vision LLM chosen in the spike (ADR-005) |

Record actual model names/versions in `ai-context/model-selection.md` (to be created).

## 9. Real "AI caught/made mistakes" so far (for the README)
- Claude suggested `endsWith('.edu')`-style domain checks early; web check showed `alumni.charlotte.edu` would slip through → exact allow-list (D-014).
- Claude proposed using Supabase's default mailer; docs showed 2 emails/hour, team-only → Mailpit + custom SMTP (D-013).
- ChatGPT proposed itself as lead author for most phases and a Dec 5 freeze; Claude pushed back, Hari agreed (D-009, D-010).
- ChatGPT proposed a separate hosted demo; Claude argued the single deployed app is the demo; Hari chose that (D-015).
- Claude recorded Hari's decisions before he approved them; ChatGPT flagged it (P005) → corrected with history kept.
- ChatGPT's design review found holes Claude missed: host could attach another host's private flyer path; concurrent reports could skip the auto-hide; RLS alone can't protect columns; burst limit reset at midnight; transaction-setting authorization trick (P008).
- Claude pushed back on 4 ChatGPT recommendations as disproportionate (views for profiles, last-admin logic, trusted upload pipeline, CAPTCHA) → simpler equivalents (D-025, D-026, D-027).

## 10. Open risks to watch
- Custom SMTP must work before deploy (R4, NFR-15); fallback = pre-verified demo accounts.
- `auth.users` triggers: verify they apply locally and on the hosted project; fall back to the "Before User Created" hook only if the trigger can't be created (ADR-003).
- Column grants: Supabase grants broad privileges by default — the first migration must revoke them, and tests must prove it (T-SEC-02, T-SEC-04).
- AI provider free tier and structured-output support unverified (spike first).
- Time: keep P0 working and tested before starting P1.
