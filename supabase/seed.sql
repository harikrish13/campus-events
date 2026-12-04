-- =============================================================================
-- CampusPulse — synthetic demo seed (applied by `npx supabase db reset`, LOCAL)
-- =============================================================================
-- Synthetic data only (NFR-04, NFR-14). UNC Charlotte and its domains come from
-- the migration; Riverside State is fictional and uses a reserved, never-real
-- domain (RFC 2606 `.example`, D-029).
--
-- DEMO IDENTITIES (M1-08, D-036). UNC Charlotte demo accounts use the reserved
-- alias `charlotte-demo.example`, mapped to UNC Charlotte HERE ONLY — never in a
-- migration (T-DEP-03 checks this). Nobody can receive mail on a `.example`
-- domain, so password recovery / OTP / magic links for demo accounts are dead
-- ends for everyone; no demo account may use a real `@charlotte.edu` /
-- `@uncc.edu` mailbox, whose owner could recover it.
--
-- NO PASSWORDS (D-030). Demo accounts are pre-verified but cannot sign in until
-- a password is set: locally via the forgot-password flow (email lands in
-- Mailpit) or the Auth admin API from a local shell; for the deployed demo via
-- scripts/reset-demo.ts reading .env.local. Credentials never enter Git.
--
-- Every insert into auth.users goes through the migration's domain trigger, so
-- the seed itself is checked against the allow-list.
-- =============================================================================

-- Fictional second university (cross-campus persona "Jordan").
insert into public.universities (name, slug, timezone,
  event_min_lat, event_max_lat, event_min_lng, event_max_lng,
  campus_min_lat, campus_max_lat, campus_min_lng, campus_max_lng,
  center_lat, center_lng)
values ('Riverside State University', 'riverside-state', 'America/New_York',
  35.8550, 35.9450, -79.5550, -79.4450,
  35.8900, 35.9100, -79.5120, -79.4880,
  35.9000, -79.5000);

insert into public.university_domains (domain, university_id)
select 'riverside-state.example', id from public.universities where slug = 'riverside-state';

-- Demo-only alias for UNC Charlotte (seed only — see header).
insert into public.university_domains (domain, university_id)
select 'charlotte-demo.example', id from public.universities where slug = 'unc-charlotte';

-- -----------------------------------------------------------------------------
-- Demo accounts: one pre-verified account per role (UNCC) + two Riverside State
-- -----------------------------------------------------------------------------
-- Token columns are set to '' (not NULL): GoTrue fails to load users whose
-- token columns are NULL. encrypted_password = '' means "no password set".
insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
                        confirmation_token, recovery_token, email_change_token_new, email_change,
                        raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
select '00000000-0000-0000-0000-000000000000', u.id, 'authenticated', 'authenticated', u.email, '', now(),
       '', '', '', '',
       '{"provider":"email","providers":["email"]}'::jsonb,
       jsonb_build_object('display_name', u.display_name),
       now(), now()
from (values
  ('00000000-0000-4000-a000-000000000001'::uuid, 'cp-demo-student@charlotte-demo.example',    'Priya (demo student)'),
  ('00000000-0000-4000-a000-000000000002'::uuid, 'cp-demo-host@charlotte-demo.example',       'Marcus (demo host)'),
  ('00000000-0000-4000-a000-000000000003'::uuid, 'cp-demo-moderator@charlotte-demo.example',  'Dr. Ruiz (demo moderator)'),
  ('00000000-0000-4000-a000-000000000004'::uuid, 'cp-demo-admin@charlotte-demo.example',      'Sam (demo admin)'),
  ('00000000-0000-4000-a000-000000000005'::uuid, 'cp-demo-student@riverside-state.example',   'Jordan (demo visitor)'),
  ('00000000-0000-4000-a000-000000000006'::uuid, 'cp-demo-host@riverside-state.example',      'Riverside Robotics (demo host)')
) as u(id, email, display_name);

-- Email identities so the accounts can use email sign-in once a password is set.
insert into auth.identities (provider_id, user_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
select u.id::text, u.id,
       jsonb_build_object('sub', u.id::text, 'email', u.email, 'email_verified', true, 'phone_verified', false),
       'email', null, now(), now()
from auth.users u
where u.id::text like '00000000-0000-4000-a000-%';

-- Roles (admin only via seed/SQL — D-026). University must match the user's (composite FK).
insert into public.user_roles (user_id, role, university_id)
select r.user_id, r.role::public.app_role, p.university_id
from (values
  ('00000000-0000-4000-a000-000000000002'::uuid, 'host'),
  ('00000000-0000-4000-a000-000000000003'::uuid, 'moderator'),
  ('00000000-0000-4000-a000-000000000004'::uuid, 'admin'),
  ('00000000-0000-4000-a000-000000000006'::uuid, 'host')
) as r(user_id, role)
join public.profiles p on p.id = r.user_id;

-- A pending host application, so the moderator queue has something to show.
insert into public.host_applications (user_id, org_name, org_role, description, proof_url)
values ('00000000-0000-4000-a000-000000000001', 'Demo Coding Club', 'Treasurer',
        'Synthetic application for the demo moderator queue.', 'https://club.example/demo-coding-club');

-- -----------------------------------------------------------------------------
-- Demo events (times relative to the reset, so they stay upcoming)
-- -----------------------------------------------------------------------------
insert into public.events (id, host_id, university_id, title, description, category_id,
                           starts_at, ends_at, event_type, lat, lng, room_note, meeting_url,
                           visibility, status, moderation)
select e.id, e.host_id, p.university_id, e.title, e.description,
       (select c.id from public.categories c where c.name = e.category),
       date_trunc('hour', now()) + e.starts_in, date_trunc('hour', now()) + e.starts_in + e.duration,
       e.event_type::public.event_type, e.lat, e.lng, e.room_note, e.meeting_url,
       e.visibility::public.event_visibility, e.status::public.event_status, e.moderation::public.moderation_state
from (values
  -- UNC Charlotte (host: Marcus)
  ('00000000-0000-4000-b000-000000000001'::uuid, '00000000-0000-4000-a000-000000000002'::uuid,
   'AI Hackathon 2026', 'Build something with AI in 8 hours. Open to all universities.', 'Tech',
   interval '3 days', interval '8 hours', 'in_person', 35.3086, -80.7330, 'Student Union, 3rd floor', null,
   'open', 'published', 'visible'),
  ('00000000-0000-4000-b000-000000000002'::uuid, '00000000-0000-4000-a000-000000000002'::uuid,
   'Career Fair Prep Workshop', 'Resume reviews and mock interviews. UNC Charlotte students only.', 'Career',
   interval '5 days', interval '2 hours', 'hybrid', 35.3060, -80.7320, 'Room 120', 'https://meet.example/career-prep',
   'campus_only', 'published', 'visible'),
  ('00000000-0000-4000-b000-000000000003'::uuid, '00000000-0000-4000-a000-000000000002'::uuid,
   'Intro to Data Visualization', 'Online workshop for beginners.', 'Workshop',
   interval '7 days', interval '90 minutes', 'online', null, null, null, 'https://meet.example/dataviz',
   'open', 'published', 'visible'),
  ('00000000-0000-4000-b000-000000000004'::uuid, '00000000-0000-4000-a000-000000000002'::uuid,
   'Board Games Night', 'Cancelled demo event.', 'Social',
   interval '2 days', interval '3 hours', 'in_person', 35.3050, -80.7350, null, null,
   'campus_only', 'cancelled', 'visible'),
  ('00000000-0000-4000-b000-000000000005'::uuid, '00000000-0000-4000-a000-000000000002'::uuid,
   'Hidden demo event', 'Hidden by moderation (demo).', 'Other',
   interval '4 days', interval '1 hour', 'in_person', 35.3070, -80.7340, null, null,
   'open', 'published', 'hidden'),
  ('00000000-0000-4000-b000-000000000006'::uuid, '00000000-0000-4000-a000-000000000002'::uuid,
   'Welcome Week Mixer', 'Already ended (demo).', 'Social',
   interval '-1 day', interval '2 hours', 'in_person', 35.3075, -80.7345, null, null,
   'open', 'published', 'visible'),
  -- Riverside State (fictional)
  ('00000000-0000-4000-b000-000000000007'::uuid, '00000000-0000-4000-a000-000000000006'::uuid,
   'Riverside Robotics Open House', 'See our robots. Everyone welcome.', 'Tech',
   interval '6 days', interval '3 hours', 'in_person', 35.9005, -79.4995, 'Engineering Hall', null,
   'open', 'published', 'visible'),
  ('00000000-0000-4000-b000-000000000008'::uuid, '00000000-0000-4000-a000-000000000006'::uuid,
   'Riverside Study Jam', 'Riverside State students only.', 'Academic',
   interval '2 days', interval '4 hours', 'in_person', 35.8995, -79.5005, 'Library, 2nd floor', null,
   'campus_only', 'published', 'visible')
) as e(id, host_id, title, description, category, starts_in, duration, event_type, lat, lng, room_note,
       meeting_url, visibility, status, moderation)
join public.profiles p on p.id = e.host_id;

-- A visitor's question on the open hackathon.
insert into public.comments (event_id, author_id, body)
values ('00000000-0000-4000-b000-000000000001', '00000000-0000-4000-a000-000000000005',
        'Can students from other universities join a team?');
