# Iteration Log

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
