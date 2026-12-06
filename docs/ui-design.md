# UI / UX Design — CampusPulse

**Version 1.2** (6 Dec 2026) · v1.0 drafted by Claude (planning chat) from `requirements.md` v1.2 and `user-stories.md`. v1.1 applies Hari's human design review (§10). **v1.2 = visual refresh (P029, §11)**: independent palette, glassy header with active state, 3-column feed, restyled cards, CSS-only background effects — no change to behaviour, routes or data. Covers the **in-scope** release after the 3 Dec scope cut.

---

## 1. Design goals

| Goal | What it means in the UI | Source |
|---|---|---|
| **Find an event in ≤ 3 taps** | Feed is the home screen; search and categories one tap away; detail opens from any card | NFR-06, US-02 |
| **Trust at a glance** | Verified-host badge on every event; visibility label (Campus only / Open to all) on every card | FR-12, FR-09 |
| **Phone-first** | Designed at 360 px first, scaled up to desktop | NFR-08, Priya persona |
| **Honest AI** | AI-filled fields are visibly marked and never auto-submitted | FR-34, US-15 |
| **Accessible** | Keyboard navigable, visible focus, labelled inputs, 4.5:1 contrast, 44 × 44 px touch targets, works at 150% zoom, AI results and errors announced to screen readers | NFR-07, Dr. Ruiz persona, §10 |
| **Never a dead end** | Every list has empty, loading and error states with a next action | NFR-06 |

## 2. Scope of this release

**In scope:** sign up, verify, log in, reset password · home feed · explore (search + filters) · event detail with directions · Q&A comments with host replies · like and save · saved list · become a host (application) · create / edit / cancel event with flyer upload and **AI autofill** · my events (host) · moderation: host-application queue · profile.

**Deferred (3 Dec scope cut):** Following tab and follows, share button, report button and reports queue, duplicate-event warning, admin page, Happening Now map, notifications and reminders.

## 3. Information architecture

```
Public
 ├─ /login
 ├─ /signup
 ├─ /verify            ("check your email")
 └─ /reset

Signed in (all roles)
 ├─ /                  Home feed
 ├─ /explore           Search + category + date filters
 ├─ /events/[id]       Event detail + Q&A
 ├─ /saved             Saved events
 ├─ /host/apply        Become a host (students)
 └─ /profile           Name, university, role badges, log out

Host
 ├─ /events/new        Create event (+ AI flyer autofill)
 ├─ /events/[id]/edit  Edit / cancel
 └─ /host/events       My events (incl. hidden + cancelled)

Moderator
 └─ /moderation        Pending host applications (approve / reject)
```

### Navigation
- **Mobile (< 768 px):** bottom bar with 4 items — **Home · Explore · Saved · Profile**. Hosts get a floating **＋ Create** button on Home and Explore. **Role shortcuts live on the Profile page:** hosts see **My events**, moderators see **Moderation**, students see **Become a host** (§10.1 change 2).
- **Desktop (≥ 768 px):** left sidebar with the same items, plus **Create event** (hosts), **My events** (hosts) and **Moderation** (moderators). Items a user can't use are **not shown** (rather than shown disabled), but the server still enforces every rule.

*Why bottom nav on mobile:* thumb reach on large phones; four destinations fit without a "More" menu. *Why hide rather than disable:* fewer dead ends for students, who are most users.

## 4. Key screens (wireframes)

### 4.1 Sign up
```
┌──────────────────────────────┐
│        CampusPulse           │
│  Events at your university   │
│                              │
│  Display name  [__________]  │
│  University email            │
│  [you@charlotte.edu______]   │
│  Password      [__________]  │
│  (8+ characters)             │
│                              │
│  [      Create account     ] │
│                              │
│  Already have an account?    │
│  Log in                      │
└──────────────────────────────┘
 Error (wrong domain):
 "Use your university email (for UNC Charlotte: @charlotte.edu or @uncc.edu)."
```
- **Display name is required** (M1-09: never derive it from the email).
- Domain is checked as you type (friendly message), but the **database decides** (FR-01).
- Login and reset use the same message whether or not the account exists (NFR-16).

### 4.2 Home feed
```
┌──────────────────────────────┐
│ CampusPulse          (avatar)│
│ [🔍 Search events…         ] │
│ [All][Tech][Career][Arts]→   │  ← category chips, horizontal scroll
├──────────────────────────────┤
│ ┌──────────────────────────┐ │
│ │ [ flyer image          ] │ │
│ │ AI Innovation Summit     │ │
│ │ ✔ AI Student Club        │ │  ← verified host badge
│ │ Thu 4 Dec · 2:00–4:00 PM │ │
│ │ Student Union · Rm 340   │ │
│ │ [Campus only]  Tech      │ │
│ │ ♡ Like      🔖 Save       │ │  ← actions only; no counts on cards
│ └──────────────────────────┘ │
│ ┌──────────────────────────┐ │
│ │ …next card               │ │
├──────────────────────────────┤
│  Home  Explore  Saved  Me    │
└──────────────────────────────┘
```
- Sorted by start time, then ID; 20 per page with **Load more** (stable pagination, FR-14).
- Cancelled, hidden and ended events never appear here (FR-11).
- Cards without a flyer show a category-coloured placeholder with the category icon.
- **Like counts are not shown on cards** — only on the event detail page, so students pick events by interest rather than popularity (§10.1 change 1). Like and Save remain available on cards.

### 4.3 Event detail
```
┌──────────────────────────────┐
│ ←                            │
│ [ flyer image            ]   │
│ AI Innovation Summit         │
│ ✔ AI Student Club            │
│ [Open to all]  Tech          │
│                              │
│ 🗓 Thu 4 Dec, 2:00–4:00 PM ET │
│ 📍 Student Union, Room 340    │
│    [ Get directions ▾ ]      │  ← Google Maps / Apple Maps
│ 💻 Join online (hybrid only)  │
│                              │
│ About                        │
│ Lorem ipsum event text…      │
│                              │
│ ♡ Like (12)    🔖 Save        │
├──────────────────────────────┤
│ Questions (3)                │
│  Priya: Is it beginner-      │
│  friendly?                   │
│   ↳ [Host] Marcus: Yes!      │
│  [Ask a question…    ][Send] │
└──────────────────────────────┘
```
- **Cancelled** events show a red "Cancelled" banner at the top; actions are disabled.
- Non-existent or not-visible events show the same "Event not available" page (US-04 AC3).
- Host replies are indented under the question with a **Host** badge; only the host sees a **Reply** link (D-023).
- Blocked words: the message is rejected with "Please rephrase — that comment contains words we don't allow." (FR-24).

### 4.4 Create event (host) with AI autofill
```
┌──────────────────────────────┐
│ ← Create event               │
│ ┌──────────────────────────┐ │
│ │ ✨ Autofill from a flyer  │ │
│ │ [ Upload image ]         │ │
│ │ JPG/PNG/WebP · max 4 MB  │ │  ← was 5 MB (D-074)
│ │ Processed by an external │ │
│ │ AI service.              │ │  ← SEC-10 disclosure
│ └──────────────────────────┘ │
│ Title*      [AI Innov…] ✨AI  │  ← AI-filled marker
│ Category*   [Tech ▾]   ✨AI   │
│ Date*       [2026-12-04] ✨AI │
│ Start* [14:00] End* [16:00]  │
│ Type*  (•) In person ( ) Online ( ) Hybrid │
│ Location    [map pin picker] │
│ Room note   [Room 340     ]  │
│ Visibility* (•) Campus only  ( ) Open to all │
│ Description [            ]   │
│                              │
│ ✨ 5 fields were filled by AI │  ← summary, announced to screen readers
│ [ ] I have reviewed the       │
│     AI-filled details         │  ← required before Publish
│ [ Publish ]   [ Cancel ]     │
└──────────────────────────────┘
```
- Autofill **only fills empty fields** and marks them **✨ AI** until the host edits them (FR-34).
- After autofill, a summary states **how many fields** were filled, and **Publish stays disabled** until the host ticks "I have reviewed the AI-filled details" (§10.1 change 3). The checkbox only appears when AI filled at least one field.
- The autofill result and any validation errors are announced via an `aria-live` region (§10.1 change 4).
- Missing information stays empty, never guessed (FR-33). On failure: "Couldn't read the flyer — please fill in manually." Typed values are kept (FR-39).
- The map picker is bounded to the university's event area; the server re-checks it.
- Inline validation on blur (end after start; https meeting link; pin required for in-person/hybrid).

### 4.5 Become a host
Simple form: organization name, your role, description, proof link (https). After submitting: **status card** — Pending / Approved / Rejected (with the moderator's reason and an **Apply again** button).

### 4.6 Moderation — host applications (moderator)
```
┌──────────────────────────────────────────┐
│ Host applications (3 pending)            │
├──────────────────────────────────────────┤
│ AI Student Club · Marcus (President)     │
│ "We run monthly AI talks…"               │
│ Proof: https://clubs.charlotte.edu/ai ↗  │
│ [ Approve ]  [ Reject… ]                 │
├──────────────────────────────────────────┤
│ …                                        │
└──────────────────────────────────────────┘
 Reject opens a dialog with a required reason.
```
Desktop-first (moderator persona works at a desk), still usable on mobile.

## 5. States (every list and form)

| State | Pattern |
|---|---|
| Loading | Skeleton cards (same shape as real cards) |
| Empty feed | "No upcoming events yet." + hosts see **Create event** |
| Empty search | "No events match." + **Clear filters** |
| Empty saved | "Save events to find them here." |
| Saved list | Upcoming events first; past events in a separate **Past events** section (still readable contrast, not greyed out) |
| Error | Short message + **Try again** |
| Rate-limited | "You're posting fast — try again in a moment." |
| Suspended | Banner on every page: "Your account is read-only." Write controls hidden |

## 6. Visual design

- **Components:** shadcn/ui (Radix primitives) for accessible dialogs, menus, forms and focus handling.
- **Branding:** independent CampusPulse identity — **no university logos or seals** — and a footer disclaimer: "CampusPulse is a student project and is not affiliated with or endorsed by UNC Charlotte." *(v1.2: the UNC Charlotte–inspired colours were replaced by an independent palette, because the app is unofficial — Hari, P029.)*
- **Palette (v1.2):** indigo `#4338CA` (primary: buttons, active nav, date lines, links), coral `#F2694B` (highlight, decorative only), warm neutral `#FAF7F2` (background), white cards, stone `#1C1917` (text), `#57534E` (secondary text). Tags: "Campus only" `#3730A3` on `#EEF0FF`, "Open to all" `#9A3412` on `#FFECE5`, category `#1C1917`/80 on `#F3EFE8`, Cancelled `#B91C1C` on red/10. **All 18 text/background pairs checked: 5.45:1 – 17.5:1 (WCAG AA ≥ 4.5:1)**; coral never carries text. *(v1.1 palette: green `#005035`, gold `#A49665`, off-white `#F5F7F6`, charcoal `#111827`.)*
- **Typography:** system font stack; 16 px body minimum on mobile (prevents iOS zoom on inputs).
- **Iconography:** lucide icons, always paired with a text label (no icon-only buttons except with `aria-label`).
- **Badges:** verified host (✔ green), visibility (Campus only = green outline, Open to all = gold outline), Cancelled (red).

## 7. Accessibility checklist (NFR-07)
- [ ] Every input has a visible label; errors linked with `aria-describedby`
- [ ] Logical tab order; visible focus ring on all interactive elements
- [ ] Flyer images have alt text (event title + "flyer")
- [ ] Colour is never the only signal (badges have text)
- [ ] Layout holds at 150% browser zoom and 360 px width
- [ ] Dialogs trap focus and close on Esc
- [ ] Interactive controls are at least 44 × 44 CSS px
- [ ] AI autofill results and validation errors are announced (`aria-live="polite"`; errors `assertive` on submit)

## 8. Design decisions (and alternatives rejected)

| Decision | Rejected alternative | Why |
|---|---|---|
| Feed as home | Map as home | Hari's call (D-005): maps confuse; feed matches social-app habits |
| Bottom nav (mobile), sidebar (desktop) | Hamburger menu | Visible navigation beats hidden; 4 destinations fit |
| Hide unavailable actions | Show them disabled | Less clutter for students; server still enforces |
| "Event not available" for both missing and forbidden | Distinct 404/403 | Doesn't reveal that a hidden event exists (I5) |
| AI fills only empty fields, marked ✨ | AI overwrites the form | Human stays in control; host's typing is never lost |
| External directions | In-app navigation | Navigation apps already solve routing (ADR-007) |
| One-level host replies | Threaded discussion | Q&A is the use case; simpler moderation (D-023) |
| Like counts on detail page only | Counts on every card | Choose by interest, not popularity; cleaner cards (Hari, §10) |
| Role shortcuts on Profile (mobile) | 5th bottom-nav item / hamburger | Keeps 4-item nav; role features stay reachable (Hari, §10) |
| AI field count + required review checkbox | Field markers only | Markers alone are easy to ignore; explicit confirmation reduces wrong details being published (Hari, §10) |
| Independent indigo + coral palette (v1.2) | UNC green/gold | The app is unofficial; borrowed university colours suggest an endorsement it doesn't have (Hari, P029) |
| Aurora drawn with radial gradients (v1.2) | `filter: blur()` blobs | Blur delayed first paint by ~0.9 s without GPU rasterization (measured, P029) |

## 9. User flows

**Student finds and saves an event:** Home → tap card → detail → Save → Saved tab shows it.
**Student becomes a host:** Profile → Become a host → submit → moderator approves → Create button appears.
**Host posts with AI:** Create → upload flyer → review ✨ fields, fix the date → pick pin → Publish → appears in feed.
**Cross-campus (Jordan):** Riverside student sees UNCC's *Open to all* hackathon; UNCC's *Campus only* events never appear, and their links show "Event not available".

## 10. Human design review — Hari Krishna

After reviewing Claude's initial UI design, I found that the overall layout was suitable for a campus-focused application. However, I wanted to make a few changes from a usability and accessibility perspective.

### 10.1 Changes to the proposed design

**1. Simplifying event cards**

I decided to remove like counts from the home feed and display them only on the event detail page. Students should be encouraged to explore events based on their interests rather than how popular an event already is. This also makes the cards cleaner and easier to scan.

**2. Improving mobile navigation**

The original design provides direct access to My Events and Moderation on desktop but does not clearly explain how users access these features on mobile. I decided to include role-specific shortcuts within the Profile page while retaining the four-item bottom navigation.

**3. Improving AI autofill feedback**

Since AI-generated information may not always be accurate, simply marking the fields is not enough. I want the interface to show how many fields were automatically filled and ask the host to confirm that they have reviewed the information before publishing. This gives users more control and reduces the possibility of publishing incorrect event details.

**4. Improving accessibility**

I would use a minimum touch target size of 44 × 44 CSS pixels for interactive controls. AI autofill results and validation errors should also be announced to screen readers. These changes make the application easier to use on mobile devices and more accessible to users with different needs.

### 10.2 Resolution of open questions

| Question | Final decision |
|---|---|
| Where should like counts appear? | Event detail page only. Like and Save actions remain available on event cards. |
| Should saved events include past events? | Yes. Display upcoming events first and past events in a separate labelled section. Maintain readable text contrast. |
| How should university branding be handled? | Use UNC Charlotte-inspired colours without official logos or seals. Maintain an independent CampusPulse identity and include a disclaimer in the footer. |

### 10.3 Reflection

My main priority was to make CampusPulse easy to navigate without overwhelming users with unnecessary information. From an HCI perspective, I believe that an interface should communicate its purpose clearly, provide meaningful feedback and help users avoid mistakes.

Claude provided a useful starting point, but the mobile navigation and AI review process needed further consideration. The proposed changes focus on improving usability rather than adding new features. This also helps keep the implementation realistic within the project deadline.

These decisions should be reflected in the final implementation and verified during usability and accessibility testing.

*All four changes and the three answers above have been applied to §§1–8 of this document (v1.1).*

## 11. Visual refresh — v1.2 (P029, 6 Dec 2026)

Requested by Hari: a younger, more energetic look with **CSS, Tailwind and copy changes only** — no logic, data, routes, auth, security headers or new dependencies — keeping every §10 item.

| Area | What changed | Why |
|---|---|---|
| Theme | Palette in §6; radius 0.75 rem; soft card shadow and an indigo glow on hover | One confident accent + one warm tone; unofficial app, so no UNC colours |
| Header | Sticky, semi-transparent with backdrop blur; small logo mark + "CampusPulse" wordmark; the current page is marked with `aria-current="page"` (pill on desktop, indigo bar + colour on the mobile tab) | Orientation: users see where they are. Implemented as one small presentational client component (reads the path only; role links still come from the server) — D-082 |
| Feed | Title bolder (3xl–4xl, extra-bold); subtitle "`{university}` events, plus events open to all universities" (university stays dynamic for other campuses, NFR-13); wider container; grid 1 column (mobile) → 2 (md) → 3 (xl) | Scanability on desktop; same text as Hari's proposal for UNC Charlotte users |
| Cards | Solid white; banner about half the old height; date line first, in indigo with an icon; bolder title; place with a pin icon; colour-coded visibility tag (indigo "Campus only", coral "Open to all") distinct from the neutral category tag; pill Like/Save buttons | The date is what students scan for; visibility must not be confused with category. **Still no like counts on cards (§10)** |
| Background | Static warm gradient everywhere; on browse pages 3 large radial-gradient "aurora" shapes drift slowly (transform only); faint SVG grain overlay; form and auth pages show the static gradient only | Energy without distraction; transform-only animation causes no layout shift |
| Motion | Card hover lift on hover-capable devices; feed cards slide in once (no fade — a fade from transparent delayed LCP); Like/Save micro-bounce on press | Feedback and liveliness; all motion is disabled with `prefers-reduced-motion` (static gradient, no movement or bounce) |
| Other pages | Same tokens and bolder headings on Explore, Saved, Profile, event detail, Create/Edit, Login/Signup/Reset; detail/profile/moderation keep a narrow centred column, forms sit on a white card | Consistency without restructuring any layout |

**Kept from §10:** 44 × 44 px touch targets · no like counts on cards (detail page only) · `aria-live` announcements · AI field count + review checkbox · footer disclaimer · Saved: past events in their own section.

**Measured (local production build, headless Chromium without GPU, median of 7 loads of the feed):**

| Build | FCP | LCP | CLS |
|---|---|---|---|
| main (v1.1) | 240 ms | 240 ms | 0.0014 |
| v1.2 first version (blurred aurora) | 1 384 ms | 1 424 ms | 0 |
| v1.2 with gradient aurora | 488 ms | 768 ms | 0 |
| v1.2 final (gradient aurora + slide-only cards), one run | 492 ms | 908 ms | 0.0164 |

First paint is ~250 ms slower than v1.1 in this no-GPU setting; about 200 ms of that remains even with every effect disabled and was **not investigated further** (timebox, Hari). The slide-only change did not improve LCP in its single measurement. These are not Lighthouse scores — Hari runs Lighthouse in Chrome DevTools on production (before) and the Vercel preview (after).

**Not verified:** a manual `prefers-reduced-motion` check in a real browser; Lighthouse; real-device GPU performance.
