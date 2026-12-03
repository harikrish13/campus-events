Campus Events App — Engineering Plan Review

This is a stronger final project than a standard CRUD application. It demonstrates role-based access control, multi-tenant architecture, social interactions, AI integration, content moderation, geolocation and database-level security. It also provides plenty of opportunities to demonstrate the engineering practices your professor expects.

However, the biggest risk is trying to implement too many features before December 6. Authentication, authorization, university isolation and moderation alone require substantial engineering and testing.

I would keep the project idea but restructure the implementation plan.

1. Overall project assessment

Project relevance

9/10

Portfolio value

9/10

Software engineering depth

10/10

AI integration potential

9/10

Technology selection

9/10

Current timeline feasibility

6/10

Current security planning

6/10

Qualitative assessment of the proposed plan, not an official grading prediction.

The application has enough technical depth to make an excellent submission without completing every stretch feature.

2. What is missing from the current plan?

Missing requirement	Why it matters	Priority
Email verification	Prevents users from registering with someone else’s .edu address	Critical
Event start and end times	Required for upcoming and ongoing events	Critical
Event editing and cancellation	Hosts need control over published events	High
Event categories	Improves discovery and filtering	High
Search and filters	A feed alone becomes difficult to navigate	High
Moderation dashboard	Moderators need a dedicated workflow	Critical
Audit logs	Records administrative and moderation actions	High
Private proof storage	Host verification documents may contain sensitive information	Critical
Account suspension	Handles abusive students and hosts	High
Empty, loading and error states	Makes the application feel complete	High
Demo accounts and seed data	Allows the professor to evaluate the system	Critical
Accessibility requirements	Demonstrates non-functional engineering practices	High
Time zone handling	Supports future universities in different locations	High
Privacy and data retention	Protects student information	High

One particularly important missing feature is the instructor evaluation workflow. Your professor should be able to test student, host, moderator and admin functionality without manually creating multiple university email accounts.

I would provide an isolated local demo environment with synthetic accounts and seeded events. We should never introduce an authentication bypass into the production application.

3. Revised feature scope

I would divide the application into three priority levels.

P0

Must-have — Core application

Verified .edu authentication

University identification

Role-based access

Host application form

Moderator approval

Create/edit/cancel events

Campus-only/open visibility

Main event feed

Search and category filters

Event details

Location pin and directions

Comments and word filter

Post and comment limits

Reporting and moderation

Database RLS policies

Responsive interface

P1

Should-have — Social and AI features

Likes

Saved events

Follow hosts

Following feed

Shareable event links

AI flyer autofill

Duplicate event detection

Basic admin dashboard

P2

Stretch — Only after core testing

Happening Now map

In-app notifications

Event reminders

AI content moderation

Real-time feed updates

Advanced recommendations

I would specifically prioritize AI flyer autofill over AI moderation. Flyer autofill provides a more visible demonstration of AI integration, with clearer inputs, outputs and acceptance criteria.

4. Proposed UI and user experience

The application should feel like a combination of Instagram, Eventbrite and a university community platform rather than a traditional event management website.

Visual design references, not final application screens.

Application navigation

Page	Purpose
Home	Discover upcoming events
Following	Events from followed hosts
Explore	Search and filter events
Saved	Bookmarked events
Happening Now	Campus map of ongoing events
Create Event	Approved hosts only
Become a Host	Host application form
Moderation	Applications, reports and content review
Admin	Moderator and account management
Profile	User details and preferences

For the initial version, I would use a desktop sidebar and mobile bottom navigation.

Each event card should include a flyer, event title, host verification badge, category, date, location, visibility, like count, comments, save button and share button.

5. Architecture review

Next.js and Supabase are a good combination for this deadline. They reduce infrastructure complexity while still allowing you to demonstrate proper backend engineering.

I would use a modular monolith, not microservices.

Proposed high-level system architecture

Recommended technology stack

Component	Technology
Framework	Next.js App Router
Language	TypeScript
UI	Tailwind CSS + shadcn/ui
Authentication	Supabase Auth
Database	PostgreSQL
Authorization	Supabase RLS
File storage	Supabase Storage
Input validation	Zod
Maps	Leaflet + OpenStreetMap-compatible tiles
Directions	Google Maps / Apple Maps links
Flyer extraction	Vision-capable Gemini or OpenAI model
Unit testing	Vitest
End-to-end testing	Playwright
Database testing	pgTAP / Supabase local tests
Deployment	Vercel + Supabase
CI	GitHub Actions

Important architectural decisions

* Use Server Actions or Route Handlers for sensitive operations.
* Enforce authorization in PostgreSQL, not just the frontend.
* Use database migrations instead of relying on manual dashboard configuration.
* Generate TypeScript database types from the schema.
* Keep AI API calls on the server.
* Avoid adding a separate Express or Python backend.
* Avoid real-time subscriptions until the core application is stable.

These decisions should be documented as Architecture Decision Records (ADRs).

6. Database design

Your database needs to support multiple universities from day one, even though the initial launch is limited to UNC Charlotte.

Simplified conceptual entity relationship diagram

Recommended database tables

Table	Responsibility
universities	University name, campus coordinates and status
university_domains	Approved email domains and aliases
profiles	Student identity and university
user_roles	Protected role assignments
host_applications	Host verification workflow
events	Event content, dates, location and visibility
categories	Event classifications
comments	Event Q&A and host replies
event_likes	User likes
event_saves	Bookmarked events
host_follows	Host following relationships
reports	Content reports
moderation_actions	Moderation audit history
rate_limit_counters	Database-enforced usage limits

I would avoid creating separate databases or tables for each university. A shared schema with university identifiers and carefully tested RLS policies is sufficient.

7. Security — the most important improvement

This is where your project can distinguish itself from other AI-generated applications.

A. A .edu email is not enough

Checking whether an email ends in .edu is insufficient.

The authentication workflow should be:

Enter university email

Validate against approved university domains

Verify email ownership using Supabase Auth

Assign university on the server

Create student profile

Allow access to authorized events

For UNC Charlotte, we should verify the official student email domains and configure them explicitly.

Do not allow users to select or modify their own university. Also, a verified university email proves email ownership, not necessarily current student enrollment. That limitation should be documented.

B. Role-based access control

Permission	Student	Host	Moderator	Admin
Browse events	✓	✓	✓	✓
Like, save, comment	✓	✓	✓	✓
Apply to become host	✓	—	—	—
Publish events	—	✓	—	—
Edit own events	—	✓	—	—
Approve hosts	—	—	✓	✓
Moderate content	—	—	✓	✓
Suspend accounts	—	—	Scoped	✓
Assign moderators	—	—	—	✓

I recommend allowing users to hold multiple roles. A moderator who is also an approved event host should be able to publish events.

Role assignments must not be stored in user-editable metadata or fields that students can modify directly.

C. University isolation

The event visibility rule should effectively be:

ALLOW event access when:
User is authenticated
AND event is published
AND event is not hidden
AND (
    event is open to all universities
    OR event university matches user university
)

Authorized hosts and moderators need separate policies for managing their own or assigned content.

The same visibility rules must extend to comments, likes, event flyers, shared links and related data.

A common security mistake would be protecting the events table while leaving the comments or storage files publicly accessible.

D. Privileged credentials

Never expose these to the browser or commit them to GitHub:

* Supabase service-role or secret keys.
* AI API keys.
* Database passwords.
* Real user information.
* Host verification documents.

The public Supabase client key can be used in the frontend when RLS is correctly configured.

E. Host verification proof

Host applications should use a private storage bucket. Only the applicant and authorized moderators should have access to the relevant documents.

For the initial project, I would request an official club website, organization page or university affiliation evidence rather than government-issued IDs.

That reduces privacy risks and unnecessary data collection.

8. Spam and moderation strategy

Your moderation approach is good, but several mechanisms need refinement.

Mechanism	Proposed implementation
Post limits	Maximum 5 events per host per day
Comment limits	Maximum 30 comments per user per day
Burst protection	Limit rapid consecutive submissions
Word filter	Case-insensitive, normalized server/database validation
Duplicate posts	Compare normalized title, host, location and start time
Duplicate reports	One report per user per content item
Auto-hide	Temporarily hide after 5 distinct eligible reports
Moderation	Human review, restore or remove
Audit logging	Record moderator, reason and timestamp

These thresholds are proposed defaults and should be configurable.

Risk: coordinated false reporting

Five students could intentionally report a legitimate event to remove it from the feed.

Therefore, automatic hiding should be temporary and reversible. It should create a moderation queue entry rather than permanently deleting content.

Risk: bypassing the word filter

A frontend-only word filter can be bypassed by directly calling the database API.

Filtering and rate limits must be enforced at a trusted write boundary that cannot be bypassed through direct Supabase requests. Database functions or triggers are suitable options.

Also, word filters can incorrectly block legitimate words and fail to catch disguised abusive language. We should explicitly document these limitations.

9. AI flyer autofill

This should be the application’s signature AI feature.

UNC CHARLOTTE · SAMPLE EVENT

AI Innovation Summit

December 4, 2026

2:00 PM – 4:00 PM

Student Union · Room 340

Hosted by AI Student Club

Example input flyer

Extracted details

Title

AI Innovation Summit

Date

December 4, 2026

Time

2:00 PM – 4:00 PM

Location

Student Union, Room 340

Category

Technology

Review extracted information before publishing. AI-generated fields may contain errors.

Illustrative mockup using fictional event information.

Engineering workflow

* Host uploads or pastes a flyer image.
* Server validates image type and size.
* A vision-capable AI model extracts structured event information.
* Zod validates the returned JSON.
* Extracted values populate the event creation form.
* Host reviews and corrects the information.
* Normal event validation runs before publication.

Important AI constraints

The AI must never automatically publish an event, invent missing dates or locations, assign permissions, execute instructions embedded in a flyer, or override application validation.

Missing information should return null rather than a guessed value.

This feature also gives us excellent material for the course’s critical AI analysis. We can test blurry flyers, ambiguous dates, missing locations, conflicting information and prompt injection attempts.

10. Map implementation

For the first release, I would avoid building a full navigation system.

Feature	Implementation
Event location	Building name, latitude and longitude
Room information	Separate room or floor field
Location selection	Campus building selector or map pin
Directions	External Google Maps or Apple Maps
Happening Now	Events filtered by current start/end time
Campus map	University-specific center and geographic bounds
Online events	Meeting link instead of a physical map pin

Your original requirement says every event must have a map pin, but webinars may not have physical locations. Introduce three event types: in-person, online and hybrid.

Store campus map settings in the universities table rather than hardcoding UNC Charlotte throughout the application.

For the map provider, we must also respect attribution, tile usage policies and any API limits.

11. Testing strategy

Testing should happen during implementation, not only on December 3–4.

These are the minimum critical test scenarios I would require.

Test	Expected result
Register with Gmail	Rejected
Register with unsupported university	Rejected
Unverified university email	Cannot access protected features
Student attempts to publish	Denied by database
Student attempts to change role	Denied
Approved host publishes event	Successful
Host edits another host’s event	Denied
University B reads University A private event	Denied
University B reads open event	Allowed
Direct API request with prohibited comment	Rejected
User exceeds daily posting limit	Rejected
User submits duplicate like	No duplicate record
User repeatedly reports same event	Counted once
Report threshold reached	Temporarily hidden
Unauthorized moderator approves host	Denied
Student accesses verification documents	Denied unless authorized owner
AI returns invalid JSON	Safe error or manual entry
AI extracts incorrect event date	Host can correct before publishing
Event is cancelled	Clearly marked and excluded from ongoing events

Even though UNC Charlotte is the only launch university, we should create a second fictional university in the test environment to verify cross-university isolation.

Otherwise, we cannot demonstrate that the multi-university architecture actually works.

12. Revised development timeline

Your original schedule concentrates too much foundational work into November 30 and leaves testing too late.

I would use tonight for planning and architecture, then follow this schedule.

Development schedule

Nov 29 – Dec 6

29

30

1

2

3

4

5

6

Planning & design

Auth, DB & RLS

Events & feed

Social features

Moderation

AI flyer autofill

Testing

Stretch features

Documentation

Final verification

Submission

Date	Deliverables
Nov 29	Planning, requirements, architecture, security and AI context
Nov 30	Authentication, database, RLS, host approval and basic posting
Dec 1	Complete feed, comments, maps, likes, saves and follows
Dec 2	Reporting, moderation, duplicate detection and AI flyer autofill
Dec 3	Integration testing, bug fixes and optional Happening Now map
Dec 4	Security testing, UI refinement and README
Dec 5	Feature freeze, deployment, screenshots and final verification
Dec 6	Submit public GitHub URL

December 5 should be our internal deadline. December 6 should be reserved for submission and unexpected issues.

13. AI orchestration across the SDLC

We should deliberately separate the responsibilities of each AI model.

Phase	Primary AI	Independent reviewer
Planning	ChatGPT	Gemini
Requirements	ChatGPT	Claude
Architecture	ChatGPT	Claude
UI design	Claude	ChatGPT
Implementation	Claude Code	ChatGPT
Security review	Gemini	Claude
Testing	ChatGPT	Claude Code
Documentation	ChatGPT	Gemini

These are proposed assignments. We will record the actual models and versions used during each interaction.

Our engineering loop

Human defines requirements and acceptance criteria

AI proposes implementation

Human reviews and approves approach

AI implements a limited module

Run automated and manual tests

Independent AI reviews defects

Human accepts or requests corrections

Commit verified implementation

We should never allow an AI coding agent to rewrite unrelated modules, weaken security policies to fix errors, delete failing tests or change requirements without approval.

14. Repository structure

I recommend the following organization:

campus-events/ ├── README.md ├── architecture.md ├── security.md ├── CLAUDE.md ├── AGENTS.md ├── .env.example ├── .gitignore ├── package.json ├── src/ │ ├── app/ │ ├── components/ │ ├── features/ │ ├── lib/ │ ├── services/ │ ├── schemas/ │ └── types/ ├── public/ ├── supabase/ │ ├── migrations/ │ ├── tests/ │ └── seed.sql ├── tests/ │ ├── unit/ │ ├── integration/ │ └── e2e/ ├── docs/ │ ├── project-plan.md │ ├── requirements.md │ ├── personas.md │ ├── user-stories.md │ ├── risk-register.md │ ├── ui-design.md │ ├── test-plan.md │ ├── test-results.md │ ├── traceability-matrix.md │ ├── engineering-reflection.md │ └── adr/ ├── ai-context/ │ ├── prompt-log.md │ ├── model-selection.md │ ├── decision-log.md │ └── iteration-log.md ├── screenshots/ │ ├── 01-planning/ │ ├── 02-requirements/ │ ├── 03-design/ │ ├── 04-implementation/ │ ├── 05-testing/ │ ├── 06-documentation/ │ └── 07-final-app/ └── .github/ └── workflows/ └── ci.yml

Every AI interaction should have an evidence ID, screenshot, prompt, model name, evaluation, decision and associated Git commit where applicable.

Screenshots must not expose API keys, passwords, private email addresses or verification documents.

15. Project risk register

Risk	Severity	Mitigation
RLS misconfiguration	Critical	Database-level authorization tests
Privilege escalation	Critical	Protected role assignments
Scope creep	High	P0/P1/P2 prioritization
Email delivery issues	High	Configure and test email delivery early
AI-generated insecure code	High	Independent review and tests
AI flyer hallucinations	High	Human confirmation and schema validation
Missing AI screenshots	High	Capture immediately after each interaction
Instructor unable to log in	High	Isolated demo environment
False reporting	Medium	Reversible hiding and human review
External API failure	Medium	Manual entry fallback
Map service limitations	Medium	External directions links and provider compliance
Deployment failure	High	Deploy an early working version

16. Project name and branding

My suggested name is CampusPulse.

CampusPulse

Discover. Connect. Experience.

Discover what’s happening around your campus.

Campus green

#005035

Gold

#A49665

Off-white

#F5F7F6

Charcoal

#111827

Proposed branding concept, not an official UNC Charlotte product.

The branding can initially use UNC Charlotte-inspired colors while supporting university-specific themes in future releases.

17. What we should do next

Before writing any application code, we should complete the following planning deliverables.

Phase 1 — Pre-development

0/12

Finalize CampusPulse project scope

Define objectives and measurable success criteria

Create comprehensive project-plan.md

Define functional and non-functional requirements

Create user personas and user stories

Define acceptance criteria

Create system architecture and database design

Define security and RLS policies

Create UI wireframes and user flows

Create CLAUDE.md and AGENTS.md

Obtain independent AI review

Approve specifications and begin implementation

Final recommendation

Keep the Campus Events App, with these five major changes:

* Make authentication, university isolation and database security the foundation.
* Make AI flyer autofill the flagship AI feature.
* Treat notifications, reminders and AI moderation as optional.
* Test continuously and freeze features by December 5.
* Document every engineering decision and AI interaction from today.

The proposed name, technology additions, moderation thresholds and revised timeline are recommendations, not finalized decisions. No implementation or security testing has been performed yet, and external service configurations still need verification.

Take a screenshot of this entire planning review. Save it under screenshots/01-planning/ as P002_chatgpt_project_plan_critique. This is genuine evidence of critically evaluating and refining the initial project proposal before implementation.

Our next step should be Phase 1: Comprehensive Project Planning, where we produce the actual project-plan.md and risk-register.md files that will guide the rest of the development process.