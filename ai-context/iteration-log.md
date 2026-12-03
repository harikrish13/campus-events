# Iteration Log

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
