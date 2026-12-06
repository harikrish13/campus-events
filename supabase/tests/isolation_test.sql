-- supabase/tests/isolation_test.sql
-- Cross-university visibility (FR-36) and the verified-member requirement (ARCH-01).
-- Test IDs: T-ISO-01, T-ISO-02, T-ISO-04, T-ISO-07, T-ISO-09, T-SEC-01 (docs/traceability-matrix.md)
-- Runs in one transaction and rolls back. Independent of seed.sql; requires the
-- reference data installed by migration 1 (UNC Charlotte, its domains, categories).
-- Reports are inserted as postgres: the reports feature is deferred (D-041) and
-- authenticated has no INSERT privilege on reports.
begin;
-- The hosted CLI session does not search the `extensions` schema (P028); pgTAP lives there.
set local search_path = public, extensions;
create extension if not exists pgtap with schema extensions;
select plan(60);

create function pg_temp.new_user(p_id uuid, p_email text, p_confirmed boolean default true)
returns void language sql as $$
  insert into auth.users (instance_id, id, aud, role, email, email_confirmed_at,
                          raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
  values ('00000000-0000-0000-0000-000000000000', p_id, 'authenticated', 'authenticated', p_email,
          case when p_confirmed then now() end,
          '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb, now(), now());
$$;
create function pg_temp.act_as(p_id uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', p_id, 'role', 'authenticated')::text, true);
$$;

-- ---------------------------------------------------------------------------
-- Fixtures
-- ---------------------------------------------------------------------------
insert into public.universities (name, slug, timezone,
  event_min_lat, event_max_lat, event_min_lng, event_max_lng,
  campus_min_lat, campus_max_lat, campus_min_lng, campus_max_lng, center_lat, center_lng)
values ('Test State', 'test-state', 'America/New_York', 10, 11, 20, 21, 10.2, 10.8, 20.2, 20.8, 10.5, 20.5);
insert into public.university_domains (domain, university_id)
select 'test-state.example', id from public.universities where slug = 'test-state';

select pg_temp.new_user('b0000000-0000-4000-8000-000000000001', 't-iso-host@charlotte.edu');           -- H1  UNCC host
select pg_temp.new_user('b0000000-0000-4000-8000-000000000002', 't-iso-student@charlotte.edu');        -- S1  UNCC student
select pg_temp.new_user('b0000000-0000-4000-8000-000000000003', 't-iso-visitor@test-state.example');   -- O1  other-university student
select pg_temp.new_user('b0000000-0000-4000-8000-000000000004', 't-iso-mod@charlotte.edu');            -- M1  UNCC moderator
select pg_temp.new_user('b0000000-0000-4000-8000-000000000005', 't-iso-unverified@charlotte.edu', false); -- HU unverified UNCC host

insert into public.user_roles (user_id, role, university_id)
select x.uid, x.role::public.app_role, u.id
from (values ('b0000000-0000-4000-8000-000000000001'::uuid, 'host'),
             ('b0000000-0000-4000-8000-000000000004'::uuid, 'moderator'),
             ('b0000000-0000-4000-8000-000000000005'::uuid, 'host')) as x(uid, role)
cross join public.universities u where u.slug = 'unc-charlotte';

insert into public.events (id, host_id, university_id, title, category_id, starts_at, ends_at,
                           event_type, lat, lng, meeting_url, visibility, moderation)
select x.id, x.host, u.id, x.title, (select id from public.categories where name = 'Tech'),
       now() + interval '1 day', now() + interval '1 day 2 hours',
       x.etype::public.event_type, 35.3071, -80.7337, x.url,
       x.vis::public.event_visibility, x.mod::public.moderation_state
from (values
  ('e1000000-0000-4000-8000-000000000001'::uuid, 'b0000000-0000-4000-8000-000000000001'::uuid,
   'UNCC open hackathon', 'in_person', null, 'open', 'visible'),                                        -- E_OPEN
  ('e1000000-0000-4000-8000-000000000002'::uuid, 'b0000000-0000-4000-8000-000000000001'::uuid,
   'UNCC campus-only meetup', 'hybrid', 'https://meet.example/campus-only', 'campus_only', 'visible'),  -- E_CAMPUS
  ('e1000000-0000-4000-8000-000000000003'::uuid, 'b0000000-0000-4000-8000-000000000001'::uuid,
   'UNCC hidden open event', 'in_person', null, 'open', 'hidden'),                                       -- E_HIDDEN
  ('e1000000-0000-4000-8000-000000000004'::uuid, 'b0000000-0000-4000-8000-000000000005'::uuid,
   'Unverified host event', 'in_person', null, 'campus_only', 'visible')                                 -- E_UNV
) as x(id, host, title, etype, url, vis, mod)
cross join public.universities u where u.slug = 'unc-charlotte';

insert into public.comments (event_id, author_id, body)
values ('e1000000-0000-4000-8000-000000000002', 'b0000000-0000-4000-8000-000000000002', 'Is there parking?');
-- Likes on the campus-only event: one by S1, and one by O1 (as if made while the event was open).
insert into public.event_likes (user_id, event_id) values
  ('b0000000-0000-4000-8000-000000000002', 'e1000000-0000-4000-8000-000000000002'),
  ('b0000000-0000-4000-8000-000000000003', 'e1000000-0000-4000-8000-000000000002');

-- ===========================================================================
-- T-ISO-01  Other-university user sees UNCC's OPEN event
-- ===========================================================================
select pg_temp.act_as('b0000000-0000-4000-8000-000000000003');
set local role authenticated;
select is((select count(*) from public.events where id = 'e1000000-0000-4000-8000-000000000001'), 1::bigint,
  'T-ISO-01: other-university user sees UNCC open event');

-- ===========================================================================
-- T-ISO-02  ...but nothing of UNCC's CAMPUS-ONLY event, by any path
-- ===========================================================================
select is((select count(*) from public.events where id = 'e1000000-0000-4000-8000-000000000002'), 0::bigint,
  'T-ISO-02: other-university user cannot read the campus-only event by ID');
select is((select count(*) from public.comments where event_id = 'e1000000-0000-4000-8000-000000000002'), 0::bigint,
  'T-ISO-02: ...nor its comments');
select is((select count(*) from public.event_likes where event_id = 'e1000000-0000-4000-8000-000000000002'), 0::bigint,
  'T-ISO-02: ...nor its likes (not even their own earlier like)');
select is((select count(*) from public.events
           where id = 'e1000000-0000-4000-8000-000000000002' and meeting_url is not null), 0::bigint,
  'T-ISO-02: ...nor its meeting URL');
select is((select count(*) from public.events where id = 'e1000000-0000-4000-8000-000000000003'), 0::bigint,
  'T-ISO-02: hidden events are invisible even when open to all');
select throws_ok(
  $$ insert into public.comments (event_id, body) values ('e1000000-0000-4000-8000-000000000002', 'hello') $$,
  '42501', null, 'T-ISO-02: other-university user cannot comment on the campus-only event');
reset role;

-- Controls: the same data IS visible to the right people.
select pg_temp.act_as('b0000000-0000-4000-8000-000000000002');
set local role authenticated;
select is((select count(*) from public.events where id = 'e1000000-0000-4000-8000-000000000002'), 1::bigint,
  'T-ISO-02 (control): UNCC student sees the campus-only event');
-- Counts only S1's own fixture comment, so a failed negative above (e.g. #7 letting
-- another user's comment in) cannot also make this control fail (P014).
select is((select count(*) from public.comments
           where event_id = 'e1000000-0000-4000-8000-000000000002'
             and author_id = 'b0000000-0000-4000-8000-000000000002'), 1::bigint,
  'T-ISO-02 (control): UNCC student sees its comments');
select is((select count(*) from public.event_likes where event_id = 'e1000000-0000-4000-8000-000000000002'), 1::bigint,
  'T-ISO-02 (control): UNCC student sees only their own like row');
select is((select meeting_url from public.events where id = 'e1000000-0000-4000-8000-000000000002'),
  'https://meet.example/campus-only', 'T-ISO-02 (control): UNCC student sees the meeting URL');
select is((select count(*) from public.events where id = 'e1000000-0000-4000-8000-000000000003'), 0::bigint,
  'T-ISO-02 (control): UNCC student does not see the hidden event');
reset role;

select pg_temp.act_as('b0000000-0000-4000-8000-000000000001');
set local role authenticated;
select is((select count(*) from public.events where id = 'e1000000-0000-4000-8000-000000000003'), 1::bigint,
  'T-ISO-02 (control): host still sees their own hidden event (FR-37)');
reset role;

select pg_temp.act_as('b0000000-0000-4000-8000-000000000004');
set local role authenticated;
select is((select count(*) from public.events where id = 'e1000000-0000-4000-8000-000000000003'), 1::bigint,
  'T-ISO-02 (control): UNCC moderator sees the hidden event (FR-37)');
reset role;

-- ===========================================================================
-- T-SEC-01  Unverified host can't read even their own event (every branch needs a verified member)
-- ===========================================================================
select pg_temp.act_as('b0000000-0000-4000-8000-000000000005');
set local role authenticated;
select is((select count(*) from public.events where id = 'e1000000-0000-4000-8000-000000000004'), 0::bigint,
  'T-SEC-01: unverified host cannot read their own event');
select is((select count(*) from public.events), 0::bigint,
  'T-SEC-01: unverified host reads no events at all');
reset role;

update auth.users set email_confirmed_at = now() where id = 'b0000000-0000-4000-8000-000000000005';
select pg_temp.act_as('b0000000-0000-4000-8000-000000000005');
set local role authenticated;
select is((select count(*) from public.events where id = 'e1000000-0000-4000-8000-000000000004'), 1::bigint,
  'T-SEC-01 (control): after verifying, the host sees their own event');
reset role;

-- ---------------------------------------------------------------------------
-- More fixtures (T-ISO-02 uniform errors, T-ISO-04, T-ISO-07, T-ISO-09)
-- ---------------------------------------------------------------------------
select pg_temp.new_user('b0000000-0000-4000-8000-000000000006', 't-iso-tsmod@test-state.example');      -- OM  Test State moderator
select pg_temp.new_user('b0000000-0000-4000-8000-000000000007', 't-iso-admin@test-state.example');      -- AD  admin (Test State)
select pg_temp.new_user('b0000000-0000-4000-8000-000000000008', 't-iso-unvmod@charlotte.edu', false);   -- MU  unverified UNCC moderator
select pg_temp.new_user('b0000000-0000-4000-8000-000000000009', 't-iso-tshost@test-state.example');     -- OH  Test State host

insert into public.user_roles (user_id, role, university_id)
select x.uid, x.role::public.app_role, u.id
from (values ('b0000000-0000-4000-8000-000000000006'::uuid, 'moderator', 'test-state'),
             ('b0000000-0000-4000-8000-000000000007'::uuid, 'admin',     'test-state'),
             ('b0000000-0000-4000-8000-000000000008'::uuid, 'moderator', 'unc-charlotte'),
             ('b0000000-0000-4000-8000-000000000009'::uuid, 'host',      'test-state')) as x(uid, role, slug)
join public.universities u on u.slug = x.slug;

insert into public.events (id, host_id, university_id, title, category_id, starts_at, ends_at,
                           event_type, lat, lng, visibility, status, moderation)
select x.id, x.host, p.university_id, x.title, (select id from public.categories where name = 'Tech'),
       now() + interval '1 day', now() + interval '1 day 2 hours', 'in_person', u.center_lat, u.center_lng,
       x.vis::public.event_visibility, x.st::public.event_status, x.mod::public.moderation_state
from (values
  ('e1000000-0000-4000-8000-000000000005'::uuid, 'b0000000-0000-4000-8000-000000000001'::uuid,
   'UNCC open talk (will become campus-only)', 'open', 'published', 'visible'),     -- E_FLIP
  ('e1000000-0000-4000-8000-000000000006'::uuid, 'b0000000-0000-4000-8000-000000000001'::uuid,
   'UNCC cancelled event', 'campus_only', 'cancelled', 'visible'),                  -- E_CANC
  ('e1000000-0000-4000-8000-000000000007'::uuid, 'b0000000-0000-4000-8000-000000000009'::uuid,
   'Test State hidden event', 'open', 'published', 'hidden'),                       -- E_TS_HIDDEN
  ('e1000000-0000-4000-8000-000000000008'::uuid, 'b0000000-0000-4000-8000-000000000009'::uuid,
   'Test State open event', 'open', 'published', 'visible')                         -- E_TS_OPEN
) as x(id, host, title, vis, st, mod)
join public.profiles p on p.id = x.host
join public.universities u on u.id = p.university_id;

-- O1's activity on E_FLIP while it is still open; S1 also reports it.
insert into public.comments (id, event_id, author_id, body, moderation) values
  ('c2000000-0000-4000-8000-000000000001', 'e1000000-0000-4000-8000-000000000005', 'b0000000-0000-4000-8000-000000000003', 'Visitor question', 'visible'),
  ('c2000000-0000-4000-8000-000000000002', 'e1000000-0000-4000-8000-000000000001', 'b0000000-0000-4000-8000-000000000002', 'Hidden UNCC comment', 'hidden'),
  ('c2000000-0000-4000-8000-000000000003', 'e1000000-0000-4000-8000-000000000008', 'b0000000-0000-4000-8000-000000000003', 'Hidden Test State comment', 'hidden');
insert into public.event_likes (user_id, event_id) values ('b0000000-0000-4000-8000-000000000003', 'e1000000-0000-4000-8000-000000000005');
insert into public.event_saves (user_id, event_id) values ('b0000000-0000-4000-8000-000000000003', 'e1000000-0000-4000-8000-000000000005');
insert into public.reports (id, reporter_id, event_id, reason) values
  ('f1000000-0000-4000-8000-000000000001', 'b0000000-0000-4000-8000-000000000003', 'e1000000-0000-4000-8000-000000000005', 'visitor report'),
  ('f1000000-0000-4000-8000-000000000002', 'b0000000-0000-4000-8000-000000000002', 'e1000000-0000-4000-8000-000000000005', 'student report'),
  ('f1000000-0000-4000-8000-000000000003', 'b0000000-0000-4000-8000-000000000002', 'e1000000-0000-4000-8000-000000000002', 'campus-only report');
insert into public.host_applications (user_id, org_name, org_role, description, proof_url)
values ('b0000000-0000-4000-8000-000000000002', 'UNCC Club', 'Lead', 'Pending application', 'https://club.example');
insert into public.audit_log (actor_id, university_id, action, target_table, target_id)
select 'b0000000-0000-4000-8000-000000000004', id, 'test_action', 'events', 'x' from public.universities where slug = 'unc-charlotte';

-- ===========================================================================
-- T-ISO-02 (extended)  M1-04: an invisible event and a non-existent one give the SAME error
-- ===========================================================================
-- E_UNV (campus-only UNCC) is invisible to O1; ...-0000000000ff does not exist.
select pg_temp.act_as('b0000000-0000-4000-8000-000000000003');
set local role authenticated;
select throws_ok($$ insert into public.event_likes (event_id) values ('e1000000-0000-4000-8000-000000000004') $$,
  '42501', 'new row violates row-level security policy for table "event_likes"',
  'T-ISO-02: like on an invisible event is rejected by RLS');
select throws_ok($$ insert into public.event_likes (event_id) values ('e1000000-0000-4000-8000-0000000000ff') $$,
  '42501', 'new row violates row-level security policy for table "event_likes"',
  'T-ISO-02: like on a non-existent event gives the identical error');
select throws_ok($$ insert into public.event_saves (event_id) values ('e1000000-0000-4000-8000-000000000004') $$,
  '42501', 'new row violates row-level security policy for table "event_saves"',
  'T-ISO-02: save on an invisible event is rejected by RLS');
select throws_ok($$ insert into public.event_saves (event_id) values ('e1000000-0000-4000-8000-0000000000ff') $$,
  '42501', 'new row violates row-level security policy for table "event_saves"',
  'T-ISO-02: save on a non-existent event gives the identical error');
select throws_ok($$ insert into public.comments (event_id, body) values ('e1000000-0000-4000-8000-000000000004', 'hi') $$,
  '42501', 'new row violates row-level security policy for table "comments"',
  'T-ISO-02: comment on an invisible event is rejected by RLS');
select throws_ok($$ insert into public.comments (event_id, body) values ('e1000000-0000-4000-8000-0000000000ff', 'hi') $$,
  '42501', 'new row violates row-level security policy for table "comments"',
  'T-ISO-02: comment on a non-existent event gives the identical error');
select throws_ok($$ insert into public.reports (event_id, reason) values ('e1000000-0000-4000-8000-000000000004', 'x') $$,
  '42501', 'permission denied for table reports',
  'T-ISO-02: report on an invisible event is rejected (reports closed, D-041)');
select throws_ok($$ insert into public.reports (event_id, reason) values ('e1000000-0000-4000-8000-0000000000ff', 'x') $$,
  '42501', 'permission denied for table reports',
  'T-ISO-02: report on a non-existent event gives the identical error');

-- ===========================================================================
-- T-ISO-04  Open → campus-only removes the other-university user's access everywhere (M1-03)
-- ===========================================================================
select is((select count(*) from public.events where id = 'e1000000-0000-4000-8000-000000000005'), 1::bigint,
  'T-ISO-04 (before): visitor sees the open event');
select is((select count(*) from public.comments where event_id = 'e1000000-0000-4000-8000-000000000005'), 1::bigint,
  'T-ISO-04 (before): visitor sees their comment');
select is((select count(*) from public.event_likes where event_id = 'e1000000-0000-4000-8000-000000000005'), 1::bigint,
  'T-ISO-04 (before): visitor sees their like');
select is((select count(*) from public.event_saves where event_id = 'e1000000-0000-4000-8000-000000000005'), 1::bigint,
  'T-ISO-04 (before): visitor sees their save');
select is((select count(*) from public.reports where id = 'f1000000-0000-4000-8000-000000000001'), 1::bigint,
  'T-ISO-04 (before): visitor sees their report');
reset role;

update public.events set visibility = 'campus_only' where id = 'e1000000-0000-4000-8000-000000000005';

select pg_temp.act_as('b0000000-0000-4000-8000-000000000003');
set local role authenticated;
select is((select count(*) from public.events where id = 'e1000000-0000-4000-8000-000000000005'), 0::bigint,
  'T-ISO-04: after the change the visitor cannot read the event');
select is((select count(*) from public.comments where event_id = 'e1000000-0000-4000-8000-000000000005'), 0::bigint,
  'T-ISO-04: ...nor its comments (even their own)');
select is((select count(*) from public.event_likes where event_id = 'e1000000-0000-4000-8000-000000000005'), 0::bigint,
  'T-ISO-04: ...nor their like');
select is((select count(*) from public.event_saves where event_id = 'e1000000-0000-4000-8000-000000000005'), 0::bigint,
  'T-ISO-04: ...nor their save (Saved list)');
select is((select count(*) from public.reports where id = 'f1000000-0000-4000-8000-000000000001'), 0::bigint,
  'T-ISO-04: ...nor their report receipt (FR-36 lists reports)');
reset role;

select pg_temp.act_as('b0000000-0000-4000-8000-000000000002');
set local role authenticated;
select is((select count(*) from public.events where id = 'e1000000-0000-4000-8000-000000000005'), 1::bigint,
  'T-ISO-04 (control): UNCC student still sees the now campus-only event');
select is((select count(*) from public.reports where id = 'f1000000-0000-4000-8000-000000000002'), 1::bigint,
  'T-ISO-04 (control): UNCC student still sees their own report');
reset role;

-- ===========================================================================
-- T-ISO-07  Host sees own cancelled event; moderator sees OWN university's hidden content only
-- ===========================================================================
select pg_temp.act_as('b0000000-0000-4000-8000-000000000001');
set local role authenticated;
select is((select count(*) from public.events where id = 'e1000000-0000-4000-8000-000000000006'), 1::bigint,
  'T-ISO-07: host sees their own cancelled event');
reset role;

select pg_temp.act_as('b0000000-0000-4000-8000-000000000004');
set local role authenticated;
select is((select count(*) from public.comments where id = 'c2000000-0000-4000-8000-000000000002'), 1::bigint,
  'T-ISO-07: UNCC moderator sees a hidden comment on a UNCC event');
select is((select count(*) from public.events where id = 'e1000000-0000-4000-8000-000000000007'), 0::bigint,
  'T-ISO-07: UNCC moderator does not see another university''s hidden event');
select is((select count(*) from public.comments where id = 'c2000000-0000-4000-8000-000000000003'), 0::bigint,
  'T-ISO-07: UNCC moderator does not see a hidden comment on another university''s event');
reset role;

-- ===========================================================================
-- T-ISO-09  Other-university moderator: no UNCC privileged data. Admin: global. Unverified moderator: nothing
-- ===========================================================================
select pg_temp.act_as('b0000000-0000-4000-8000-000000000006');
set local role authenticated;
select is((select count(*) from public.account_status where user_id = 'b0000000-0000-4000-8000-000000000002'), 0::bigint,
  'T-ISO-09: other-university moderator cannot read a UNCC user''s account_status');
select is((select count(*) from public.host_applications where user_id = 'b0000000-0000-4000-8000-000000000002'), 0::bigint,
  'T-ISO-09: ...nor UNCC host applications');
select is((select count(*) from public.audit_log), 0::bigint,
  'T-ISO-09: ...nor UNCC audit records');
select is((select count(*) from public.reports), 0::bigint,
  'T-ISO-09: ...nor reports on UNCC content');
select is((select count(*) from public.comments where id = 'c2000000-0000-4000-8000-000000000002'), 0::bigint,
  'T-ISO-09: ...nor hidden UNCC comments');
select is((select count(*) from public.events where id = 'e1000000-0000-4000-8000-000000000003'), 0::bigint,
  'T-ISO-09: ...nor hidden UNCC events');
select is((select count(*) from public.events where id = 'e1000000-0000-4000-8000-000000000007'), 1::bigint,
  'T-ISO-09 (control): the moderator sees their own university''s hidden event');
reset role;

select pg_temp.act_as('b0000000-0000-4000-8000-000000000007');
set local role authenticated;
select is((select count(*) from public.account_status where user_id = 'b0000000-0000-4000-8000-000000000002'), 1::bigint,
  'T-ISO-09: admin (another university) reads a UNCC account_status (global)');
select is((select count(*) from public.host_applications where user_id = 'b0000000-0000-4000-8000-000000000002'), 1::bigint,
  'T-ISO-09: admin reads UNCC host applications');
select is((select count(*) from public.audit_log where action = 'test_action'), 1::bigint,
  'T-ISO-09: admin reads UNCC audit records');
select is((select count(*) from public.reports where id = 'f1000000-0000-4000-8000-000000000003'), 1::bigint,
  'T-ISO-09: admin reads reports on UNCC content');
select is((select count(*) from public.comments where id = 'c2000000-0000-4000-8000-000000000002'), 1::bigint,
  'T-ISO-09: admin reads hidden UNCC comments');
select is((select count(*) from public.events where id = 'e1000000-0000-4000-8000-000000000003'), 1::bigint,
  'T-ISO-09: admin reads hidden UNCC events');
reset role;

select pg_temp.act_as('b0000000-0000-4000-8000-000000000008');
set local role authenticated;
select is((select count(*) from public.account_status), 0::bigint,
  'T-ISO-09: unverified moderator reads no account_status');
select is((select count(*) from public.host_applications), 0::bigint,
  'T-ISO-09: unverified moderator reads no host applications');
select is((select count(*) from public.audit_log), 0::bigint,
  'T-ISO-09: unverified moderator reads no audit records');
select is((select count(*) from public.reports), 0::bigint,
  'T-ISO-09: unverified moderator reads no reports');
select is((select count(*) from public.comments), 0::bigint,
  'T-ISO-09: unverified moderator reads no comments (not even hidden ones)');
select is((select count(*) from public.events), 0::bigint,
  'T-ISO-09: unverified moderator reads no events (not even hidden ones)');
reset role;

select * from finish();
rollback;
