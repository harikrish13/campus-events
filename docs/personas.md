# User Personas

**Version 1.1** (30 Nov 2026) — minor revisions after review P005.

Personas are fictional and based on typical campus roles. They drive the user stories and the demo accounts.

---

## 1. Priya — the busy grad student (Student)
- **Who:** 24, MS Computer Science, international student, part-time research assistant
- **Goals:** find talks and networking events that help her job search without scrolling ten Instagram accounts
- **Frustrations:** hears about great events the day after; can't find rooms in buildings she's never been to
- **Tech:** phone-first, checks events between classes
- **What she needs from us:** a clean feed, search by category, save for later, directions to the right building plus a room note (e.g. "Room 340, 3rd floor") for the last few meters
- **Stories:** US-01–US-05, US-10–US-14

## 2. Marcus — the club president (Host)
- **Who:** 21, undergraduate, president of the AI Student Club
- **Goals:** fill seats at club events; answer attendee questions in one place
- **Frustrations:** retyping the same flyer details into every platform; random people spamming his posts
- **Tech:** laptop for planning, phone for quick replies
- **What he needs from us:** a quick host approval, flyer autofill, edit/cancel, replying to questions
- **Stories:** US-06–US-09, US-15–US-17

## 3. Dr. Elena Ruiz — the student-life moderator (Moderator)
- **Who:** 38, staff coordinator in Student Engagement
- **Goals:** keep the platform trustworthy without spending hours on it
- **Frustrations:** unclear reports, no history of who did what
- **Tech:** desktop during office hours; uses keyboard shortcuts and browser zoom at 150% because of eye strain, so screens must be keyboard-navigable and not break when zoomed
- **What she needs from us:** a host-approval screen (P0), a reports queue with reasons and restore/remove (P1), and an audit trail
- **Stories:** US-18–US-21

## 4. Sam — the platform admin (Admin)
- **Who:** 29, IT staff member maintaining the app
- **Goals:** manage moderators, handle abusive accounts, add a new university later without code changes
- **What he needs from us:** moderator assignment and suspension (P1 UI), an audit log, and a documented database procedure for adding a university (no admin UI)
- **Stories:** US-22–US-23

## 5. Jordan — the visitor from another university (cross-campus Student)
- **Who:** 22, student at a fictional university ("Riverside State", domain `riverside-state.example` — a reserved, never-real domain (RFC 2606); test data only — D-029)
- **Goals:** attend an open hackathon at UNC Charlotte
- **What they need from us:** see open-to-all events — and **not** see UNC Charlotte's campus-only events
- **Purpose in the project:** proves university isolation works
- **Stories:** US-24
