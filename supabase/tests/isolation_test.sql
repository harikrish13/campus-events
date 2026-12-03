-- supabase/tests/isolation_test.sql
-- Cross-university visibility (FR-36) and the verified-member requirement (ARCH-01).
-- Test IDs: T-ISO-01, T-ISO-02, T-SEC-01 (docs/traceability-matrix.md)
-- Runs in one transaction and rolls back; builds its own fixtures (no seed dependency).
begin;
create extension if not exists pgtap with schema extensions;
select plan(17);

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

select * from finish();
rollback;
