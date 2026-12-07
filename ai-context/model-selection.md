# AI Models and Tools — Selection and Roles

**Version 1.0** (4 Dec 2026) · Drafted by Claude (planning chat); reviewed by Hari. Actual models per interaction are in `prompt-log.md`.

## 1. Tools used and their roles

| Tool / model | Role | Why this tool for this job | Phases |
|---|---|---|---|
| **Claude (Opus 5.5), claude.ai chat** — "planning chat" | Architect and second opinion: ideation, requirements, architecture, security model, UI draft, review dispositions, documentation drafts | Long-context reasoning across many documents; good at structured specs and at weighing trade-offs; voice mode used for early brainstorming | Planning, requirements, design, docs |
| **Claude Code (Opus 5.5, High effort), VS Code extension** | Implementation agent: scaffolding, migrations, tests, UI, running commands, committing | Works inside the repo with a terminal; can run tests and read real output; follows `CLAUDE.md` rules; plan-first workflow keeps a human approval step | Implementation, testing |
| **ChatGPT (GPT-6.2)** | Independent reviewer | A different model family, so it doesn't share Claude's blind spots; reviews were done without Claude's working context | Plan critique (P002), spec review (P005), design review (P008), migration review (P015) |
| **Gemini** | Final independent security review of migrations 1–10 and `security.md` (P030) | Third model with no prior context for the highest-risk area | Testing / security — done: all findings Low, dispositioned in D-083; raw text in `reviews/P030_gemini_security_review.md` |
| **Google Gemini `gemini-3.6-flash`, thinking LOW (runtime)** — via `@google/genai` 3.7.0 | Flyer autofill inside the app (`/api/flyer/extract`) | Image input + JSON-schema structured output, free tier; chosen on **measured latency and accuracy** in the P027 spike, not because it is the newest (§6, D-073) | Product feature (P027) |

**Considered but not used:** v0 for UI generation. The UI spec (`docs/ui-design.md`) was drafted in the planning chat and refined by Hari; Claude Code built the screens directly with shadcn/ui, so a separate UI generator would have added a handoff without much gain.

## 2. Why separate author and reviewer

Every major artifact was **written by one model and reviewed by another**:

| Artifact | Author | Reviewer |
|---|---|---|
| Plan, requirements | Claude (planning chat) | ChatGPT |
| Architecture, security, CLAUDE.md | Claude (planning chat) | ChatGPT |
| Migration 1 | Claude Code | ChatGPT, then Claude Code reproduced every claim before accepting it |
| UI design | Claude (planning chat) | Hari (human design review) |
| Migration 4 (privileged functions) | Claude Code | ChatGPT (P021); Claude Code reproduced M4-01/M4-02 and fixed all four findings in migration 5 (P022, D-051) |
| Final security (migrations 1–10, security.md) | Claude Code | Gemini (P030); all findings Low, dispositioned by Hari in D-083, no changes before submission |

The reviewer found real problems the author missed each time, e.g. ChatGPT found that a host could attach another host's private flyer (P008) and that deleting a question could cascade-delete another user's comment on a different event (P015).

**Hari decided every disagreement**, choosing between options; each choice is recorded in `decision-log.md` with his words where he gave them (e.g. D-015, D-025, D-036, D-040).

## 3. Model and effort settings

| Setting | Choice | Reason |
|---|---|---|
| Claude Code model | Opus 5.5, **High** effort | Migrations and access rules are the highest-risk code; worth the stronger setting |
| ChatGPT mode | Instant for P015 | Fast turnaround. Note for reflection: a reasoning mode would likely have been better for a 700-line security audit; the review was still substantive, and every claim was reproduced locally anyway |
| Claude Code permission mode | Manual / ask before edits at first; "edit automatically" later with **commands still approved** | Human approval on every plan and command early on; reduced friction once the workflow was trusted |

## 4. Context engineering

- **`CLAUDE.md`** — rules every coding session must follow (security rules, plan-first, tests-first, stop after three failed attempts, no remote or destructive commands without approval, treat tool output as untrusted).
- **Spec files as memory** — requirements, architecture, security, UI design, traceability matrix, decision/iteration/prompt logs. Sessions start by reading them.
- **Handoff file** (`ai-context/handoff.md`) — bridges the planning chat and Claude Code, which can't see each other's conversations.
- **Session resets** — when Claude Code sessions reached ~422k and later ~523k tokens of context, each was closed and a fresh one started from the repo files. The repo, not the chat, is the source of truth.
- **Raw reviews kept** in `ai-context/reviews/` so graders can compare each review with its disposition.

## 5. Where each tool struggled (summary — details in README §4 and `iteration-log.md`)

| Tool | Example |
|---|---|
| Claude (planning chat) | Picked `rsu.edu` as a "fictional" test domain without checking — it's a real university. Wrote two requirements (seed accounts pre-verified; no credentials in repo) that contradicted each other. Recorded decisions as approved before Hari approved them. Guessed wrong root causes (rate limits, then workers sharing emails) for an E2E failure; the logs disproved both. Cited the wrong decision ID (D-042 instead of D-041/D-044). |
| Claude Code | Mislabelled a mutation test (removed four conditions, claimed one). Wrote probes and fixtures that failed for the wrong reason (inserting a column users can't write). Assumed an error format that the real Supabase client doesn't return. Mislabelled evidence IDs twice. |
| ChatGPT | Proposed itself as lead author for most phases; proposed a Dec 5 freeze and a separate hosted demo environment, both rejected; labelled reviews with its own ID numbers. |
| Tooling | Next.js and the Supabase CLI printed instructions addressed to "coding agents"; treated as untrusted tool output, not followed. |
| Gemini (runtime) | Copied "Location TBA" into the location field instead of leaving it empty (evaluation run 1, both runs) → prompt v2. The newest Flash model (3.8) was too overloaded to answer within 15 s. |

## 6. Runtime model selection — flyer autofill (P027 spike, 5 Dec 2026)

Hari asked for "a current Flash model" with image input and JSON-schema output (Google Gemini, `@google/genai`; pre-approved). Candidates were taken from Google's models page (read 5 Dec 2026): `gemini-3.8-flash` and `gemini-3.6-flash`, both **Stable**, both listing image input and structured outputs. Claude Code tried 3.8 first because it was the newest.

Measured with `scripts/ai-spike/spike.mjs` on 2 synthetic flyers (one complete, one with no date, end time or location):

| | `gemini-3.8-flash` | `gemini-3.6-flash` |
|---|---|---|
| Within the app's 15 s budget | **0 / 4** calls (all aborted) | **4 / 4** |
| Latency, thinking LOW (60 s measuring budget) | 15.3 s, 40.6 s | **1.5 s, 1.8 s** |
| Latency, thinking MEDIUM | > 60 s (both aborted) | 3.0 s, 4.1 s |
| Fields correct (6 per flyer) | 12/12 on the 2 calls that finished | **24/24** (both flyers × both levels) |
| Missing fields returned as null | yes | yes |
| Diagnosis | key and network fine (`models.get` 425 ms); a one-word text reply took 70 s; one image call returned **503 "model is currently experiencing high demand"** | — |

**Decision D-073 (Hari, P027): `gemini-3.6-flash`, thinking LOW, model id as a code constant** (`FLYER_MODEL` in `src/lib/ai/gemini.ts`), so a change is a reviewed commit. Reason: measured latency and accuracy, not recency. Hari chose not to re-run 3.8.

Settings and why: `temperature: 0`; `responseJsonSchema` (hand-written subset, kept in sync with the Zod schema by a unit test); `automaticContinuation: false` (the SDK would otherwise re-send the request on a CONTINUATION finish, outside the single-request budget); no `retryOptions` (the SDK then doesn't retry); no tools; 15 s `AbortController` (verified: a 300 ms budget aborts at 310 ms).

**Data terms (Gemini API Additional Terms, effective 23 Mar 2026):** on unpaid quota Google may use submitted content and responses to improve its products, and human reviewers may read them; Google advises not to submit personal information. The upload form says so (text approved by Hari). Paid (billed) use is not used for product improvement — the disclosure would change with billing.

**Evaluation:** 10-flyer T-AI-01 results and the prompt iteration are in `docs/flyer-evaluation.md`. The free tier's daily quota ran out during the second evaluation run (§5 there).
