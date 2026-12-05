# Requirements Specification

**Version 1.2** (30 Nov 2026) — v1.1 revised after review P005; v1.2 after architecture review P008 and Hari's decisions P011. Changes listed in `ai-context/iteration-log.md`. IDs are preserved; new requirements are appended. *3 Dec: §4 known limitations extended (D-042). Release scope cut on 3 Dec (D-041, see `project-plan.md` §3): deferred requirements keep their ID and text and are marked **Deferred (D-041)** in the priority column (D-046).*

Priorities: **P0** must-have · **P1** should-have · **P2** stretch (built only after P0 and P1 pass testing). Every requirement maps to user stories (`user-stories.md`) and tests (`traceability-matrix.md`).

## 1. Roles

| Role | How obtained | Can do |
|---|---|---|
| Student | Verified email on an approved university domain | Browse, search, like, save, comment, follow hosts, report, apply to host |
| Host | Approved host application | Everything a student can + create/edit/cancel own events, reply to comments on own events, use flyer autofill |
| Moderator | Seeded (P0) / assigned by admin (P1); scoped to one university | Approve/reject host applications, hide/restore/remove content, suspend students/hosts — **own university only** |
| Admin | Seed/SQL only — never granted or removed through the app (D-026) | Everything + assign/remove moderators, suspend students, hosts and moderators in any university |

Roles are additive (a moderator may also be a host). Roles live in a separate table that no user can write to directly; changes go only through privileged database functions.

## 2. Functional requirements

### Authentication and university identity
| ID | Requirement | Pri |
|---|---|---|
| FR-01 | Users sign up with email + password. The email domain must **exactly match** an approved domain (`charlotte.edu`, `uncc.edu`). Subdomains (`alumni.charlotte.edu`) and look-alikes (`charlotte.edu.evil.com`) are rejected. **Enforced at the authentication/database layer**, so calling the Supabase Auth API directly cannot bypass it. The form check is only for a friendly message. | P0 |
| FR-02 | Users must verify their email before any protected page **or any data access**; database policies deny access to users without a verified profile. | P0 |
| FR-03 | The user's university is assigned by the database from the email domain at signup; users cannot choose or change it. Self-service email change is not offered. If an account's email is changed by any route, the domain is re-validated and access is blocked if it no longer matches the assigned university. | P0 |
| FR-04 | Users can log out and reset their password. | P0 |
| FR-05 | **Suspended users are read-only**: they may read content they are otherwise allowed to see, but every write is blocked — creating/editing/cancelling events, comments (including deleting them), likes and unlikes, saves and unsaves, follows and unfollows, reports, host applications, flyer uploads and deletions, AI extraction, and moderator/admin actions (D-024). Enforced by one database check used by every write policy and privileged function. They see a suspension notice. | P0 (enforcement) |

### Host onboarding
| ID | Requirement | Pri |
|---|---|---|
| FR-06 | A student can submit a host application: organization name, their role in it, description, proof URL (`https://` only). One pending application per user. After rejection, the user may submit a new application. | P0 |
| FR-07 | A **basic host-approval screen** lists pending applications from the moderator's own university, with approve and reject (reason required). | P0 |
| FR-08 | Approval is **atomic**: application status, host role grant and audit record succeed or fail together. A moderator cannot approve their own application or one from another university, and approval can only grant the host role. The applicant sees the outcome on their profile. | P0 |

### Events
| ID | Requirement | Pri |
|---|---|---|
| FR-09 | Hosts create events with: title (≤ 120 chars), description (≤ 2,000), category, start and end time (**end strictly after start**), event type (in-person / online / hybrid), visibility (campus-only / open to all), optional flyer image. | P0 |
| FR-10 | In-person and hybrid events require a map pin **inside the university's event area** (campus plus ~5 km, stored per university) and allow a room/floor note (≤ 200 chars). Online and hybrid events require a meeting URL (`https://` only). | P0 |
| FR-11 | Hosts can edit and cancel their own events. Cancelled-event behavior: excluded from Home feed, Following feed and Happening Now; shown with a "Cancelled" label in Saved, via direct link (if authorized) and in the host's own list. | P0 |
| FR-12 | Event detail shows all fields, host name with verified badge, and a "Get directions" link (Google Maps / Apple Maps) to the pin. Directions are building-level; the room note gives indoor guidance. | P0 |
| FR-13 | Flyer images: JPEG/PNG/WebP, verified by file signature (not just extension), ≤ 4 MB (*was 5 MB; changed 5 Dec by Hari, D-074: Vercel Hobby caps request bodies at 4.5 MB*), stored in a **private** bucket owned by the uploading host. Viewers receive short-lived signed URLs (5 minutes) only if they may see the event. Changing visibility applies to all newly issued URLs. An event may reference only a flyer in its own host's folder; a flyer attached to an event cannot be deleted. | P0 |
| FR-38 | Hosts cannot change an event's owner, university, or moderation fields (hidden/removed status); these change only through moderation functions. Editing an event does not unhide it. | P0 |

### Discovery
| ID | Requirement | Pri |
|---|---|---|
| FR-14 | Home feed lists upcoming and ongoing events the user may see, ordered by start time then ID (stable pagination), 20 per page. | P0 |
| FR-15 | Search by keyword; filter by category and date range; filters combine. Results respect FR-36. | P0 |
| FR-16 | Following tab lists events from followed hosts (respecting FR-36). | ~~P1~~ **Deferred (D-041)** |
| FR-17 | Saved tab lists the user's saved events (respecting FR-36; cancelled shown labelled). | P1 |
| FR-18 | "Happening Now" map shows ongoing physical events, bounded to **campus** (tighter than the event area), with a minimum zoom. | ~~P2~~ **Deferred (D-041)** |

### Social
| ID | Requirement | Pri |
|---|---|---|
| FR-19 | Users can ask questions (top-level comments, ≤ 500 chars) on events. Only the event's host can reply, one level deep: a reply belongs to one question on the same event (D-023). Users can edit only the text of their own comments. | P0 |
| FR-20 | Users can like/unlike and save/unsave events they can see; one like and one save per user per event. | P1 |
| FR-21 | Users can follow/unfollow hosts; one follow per pair. | ~~P1~~ **Deferred (D-041)** |
| FR-22 | Share copies the event URL; a signed-out visitor is asked to log in and is returned to the event, which is shown only if visibility allows. | ~~P1~~ **Deferred (D-041)** |
| FR-23 | In-app notifications (host replied, host application decided) and event reminders; notifications never reveal events the recipient can't see. | ~~P2~~ **Deferred (D-041)** |

### Moderation and anti-spam
| ID | Requirement | Pri |
|---|---|---|
| FR-24 | Comments and event text containing blocked words are rejected **before saving**, enforced in the database. Matching is case-insensitive and normalized (e.g. `$`→`s`, repeated letters). There is no moderator override in this release; the user rephrases. | P0 |
| FR-25 | Limits: 5 events per host per day; 30 comments per user per day; 1 comment per 10 s (independent of the date, so it doesn't reset at midnight); 20 flyer extractions per host per day and 200 across all hosts. Enforced atomically in the database (concurrent requests cannot exceed them). Daily limits reset at midnight in the university's time zone. Limits come from database configuration, never from the caller. | P0 |
| FR-26 | Users can report an event or comment they can see, once each, with a reason. Each report references exactly one existing event or comment. | ~~P1~~ **Deferred (D-041)** |
| FR-27 | Reports have states: **pending**, **dismissed**, **actioned**. When content has 5 distinct pending reports it is temporarily hidden and queued. Restoring it dismisses those reports, so they can't hide it again; new reports start a new count. Reports are handled by moderators of the event's home university. Concurrent reports are counted correctly, and removed content is never downgraded to hidden. | ~~P1~~ **Deferred (D-041)** — moderator hide/remove/restore *without* report logic is kept via `moderate_content` (D-041, D-044) |
| FR-28 | A new event whose normalized title (case/whitespace-insensitive) + host + start time + location matches an existing event is rejected as a duplicate, including when submitted concurrently. | ~~P1~~ **Deferred (D-041)** |
| FR-29 | Privileged actions (host approve/reject, role changes, hide/restore/remove, suspensions) write an audit record (actor, university, action, target, reason, timestamp). Audit records are append-only; no user can edit or delete them. **P0 for host approval and role changes**, P1 for the rest. | P0 / P1 |
| FR-30 | Admins assign/remove moderators and suspend students, hosts and moderators; moderators may suspend students/hosts in their own university only. Nobody can suspend an admin or grant/remove the admin role through the app. (P0 uses seeded admin/moderator roles; this UI is P1.) | ~~P1~~ **Deferred (D-041)** |
| FR-31 | AI moderation check on comments as a second layer after the word filter. | ~~P2~~ **Deferred (D-041)** |

### AI flyer autofill
Extraction fields (the evaluation schema): **title, date, start time, end time, location text, category.** Description is extracted as a bonus field but not scored.

| ID | Requirement | Pri |
|---|---|---|
| FR-32 | On the create-event form, a host uploads a flyer image; the server extracts the fields above and pre-fills the form. | P1 |
| FR-33 | Output is validated against a schema (types, lengths, ISO date/time, category from the allowed list). Fields not clearly present return empty — never guessed. Invalid output falls back to manual entry with a message. | P1 |
| FR-34 | Autofill never publishes; the host reviews, edits and submits through the normal validation path. AI-filled fields are visibly marked. | P1 |
| FR-35 | Text inside the flyer is treated as data only; instructions in it are ignored and can't trigger any action. | P1 |
| FR-39 | Endpoint controls: approved, non-suspended hosts only; same file limits as FR-13; per-host and global quotas (FR-25) plus a provider-side spending cap where supported; 15 s timeout with a friendly fallback; only the image is sent to the model (no account data or secrets); anything the host already typed is preserved on failure; the app does not store raw flyer text or model responses. The upload form tells hosts the image is processed by an external AI provider whose own data policy applies. | P1 |

### Visibility (cross-cutting)
| ID | Requirement | Pri |
|---|---|---|
| FR-36 | A user can read an event only if it is published, not hidden, and either open to all **or** from the user's university. **Every path that exposes event data inherits this rule**: comments, likes and like counts, saves, follows/Following feed, search results, meeting URLs, flyer files, share links, reports and notifications. User-specific responses are never cached and shared between users. | P0 |
| FR-37 | Hosts always see their own events (including hidden/cancelled); moderators see their own university's hidden content. | P0 |

### Input safety (cross-cutting)
| ID | Requirement | Pri |
|---|---|---|
| FR-40 | All text has maximum lengths (above); user text is rendered as plain text (no raw HTML); all user-supplied links must be `https://`. | P0 |

## 3. Non-functional requirements

| ID | Category | Requirement | Pri |
|---|---|---|---|
| NFR-01 | Security | Authorization enforced by Postgres RLS on every table and storage bucket; the UI is never the only check. Privileged database functions check the caller's role and university, have restricted execute permissions and a fixed `search_path`. | P0 |
| NFR-02 | Security | No service-role keys, AI keys or passwords in client code or Git. `.env.example` only. | P0 |
| NFR-03 | Security | All write inputs validated with Zod on the server, plus DB constraints. | P0 |
| NFR-04 | Privacy | Collect only name, email and university. No ID documents. No real user data in seed files or screenshots. | P0 |
| NFR-05 | Performance | Feed's first page loads in < 2 s with ≤ 200 seeded events; 20 per page. | P1 |
| NFR-06 | Usability | Find and open an event in ≤ 3 taps from home. Empty, loading and error states on every list. | P0 |
| NFR-07 | Accessibility | WCAG 2.1 AA basics: keyboard navigable, visible focus, labelled form fields, 4.5:1 text contrast, alt text on flyers. | P1 |
| NFR-08 | Responsiveness | Works from 360 px (mobile) to 1440 px (desktop). | P0 |
| NFR-09 | Time | Times stored in UTC; displayed in the university's time zone (`America/New_York` for UNC Charlotte). | P0 |
| NFR-10 | Maintainability | TypeScript strict; schema changes only via migrations; generated DB types; feature folders. | P0 |
| NFR-11 | Testability | Every P0 security requirement has an automated test listed in `traceability-matrix.md`; CI runs lint + tests on each push. | P0 |
| NFR-12 | Reliability | If the AI, email or map service fails, the user can still complete the task manually. | P1 |
| NFR-13 | Extensibility | Adding a university is a database operation (insert university, domains, event area, campus bounds, time zone) — no code change and no admin UI. | P0 |
| NFR-14 | Evaluability | The deployed app is the demo and contains **synthetic data only**. One demo account per role, pre-verified. **Credentials are never in the repo**; they are shared with the instructor privately. A reset script restores the demo data. | P0 |
| NFR-15 | Deployment gate | The deployment counts as done only when a signup verification email and a password reset email arrive in the deployed environment. | P0 |
| NFR-16 | Security | Authentication abuse is handled with provider settings: Supabase Auth rate limits on, redirect URLs restricted to the app's origin, and login/reset messages that don't reveal whether an account exists. No CAPTCHA in this release. | P0 |
| NFR-17 | Security | Column-level protection: users can change only the columns listed in `architecture.md` §4.3; profiles expose public fields only. | P0 |

## 4. Known limitations (accepted)
- A verified email proves ownership of an approved university address, not current enrollment.
- Word lists miss creative spellings and can block innocent words; blocked text must be rephrased (no override).
- Coordinated users can trigger a temporary hide; mitigated by human review and report dismissal on restore.
- Flyer extraction may misread fields; mitigated by mandatory human confirmation.
- A signed flyer URL issued before a visibility change stays valid until it expires (≤ 5 minutes); downloaded images can't be recalled.
- Uploads made directly to the Storage API skip the server's file-signature check; bucket type/size limits still apply and flyers are shown only as images (D-025).
- The AI provider's own data retention is outside the app's control.
- Abandoned flyer uploads (form never submitted) are not cleaned up automatically in this release.
- An account that hosts events cannot be deleted: events keep a reference to their host (composite foreign key, no cascade), so removing such a user needs a manual database procedure (D-034).
- A comment that has any report (pending, dismissed or actioned) cannot be deleted, by its author or indirectly (deleting the question it replies to). The database returns a foreign-key error; the UI must show the neutral message **"This comment can't be deleted right now"** and never the raw error (D-035, D-042). Authors also cannot delete their hidden or removed comments (moderation evidence).
- For the same reason, deleting a user account fails while any of that user's comments has a report; it needs a manual database procedure (D-042).
- Required-text checks reject text made only of whitespace using the database's `[[:space:]]` class (spaces, tabs, line breaks). Some Unicode spaces (e.g. non-breaking or zero-width spaces) may not be caught (D-042).
