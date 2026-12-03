-- supabase/tests/security_test.sql
-- Column privileges, function/schema exposure, private data placement, RLS coverage.
-- Test IDs: T-SEC-02, T-SEC-09, T-SEC-11 (docs/traceability-matrix.md)
-- Runs in one transaction and rolls back; builds its own fixtures (no seed dependency).
begin;
create extension if not exists pgtap with schema extensions;
select plan(29);

create function pg_temp.new_user(p_id uuid, p_email text)
returns void language sql as $$
  insert into auth.users (instance_id, id, aud, role, email, email_confirmed_at,
                          raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
  values ('00000000-0000-0000-0000-000000000000', p_id, 'authenticated', 'authenticated', p_email, now(),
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

select pg_temp.new_user('c0000000-0000-4000-8000-000000000001', 't-sec-host1@charlotte.edu');    -- H1
select pg_temp.new_user('c0000000-0000-4000-8000-000000000002', 't-sec-host2@charlotte.edu');    -- H2
select pg_temp.new_user('c0000000-0000-4000-8000-000000000003', 't-sec-student1@charlotte.edu'); -- S1
select pg_temp.new_user('c0000000-0000-4000-8000-000000000004', 't-sec-student2@charlotte.edu'); -- S2
select pg_temp.new_user('c0000000-0000-4000-8000-000000000005', 't-sec-mod@charlotte.edu');      -- M1

insert into public.user_roles (user_id, role, university_id)
select x.uid, x.role::public.app_role, u.id
from (values ('c0000000-0000-4000-8000-000000000001'::uuid, 'host'),
             ('c0000000-0000-4000-8000-000000000002'::uuid, 'host'),
             ('c0000000-0000-4000-8000-000000000005'::uuid, 'moderator')) as x(uid, role)
cross join public.universities u where u.slug = 'unc-charlotte';

insert into public.events (id, host_id, university_id, title, category_id, starts_at, ends_at,
                           event_type, lat, lng, visibility)
select x.id, x.host, u.id, x.title, (select id from public.categories where name = 'Tech'),
       now() + interval '1 day', now() + interval '1 day 2 hours', 'in_person', 35.3071, -80.7337, 'open'
from (values ('e2000000-0000-4000-8000-000000000001'::uuid, 'c0000000-0000-4000-8000-000000000001'::uuid, 'H1 event'),
             ('e2000000-0000-4000-8000-000000000002'::uuid, 'c0000000-0000-4000-8000-000000000002'::uuid, 'H2 event'))
     as x(id, host, title)
cross join public.universities u where u.slug = 'unc-charlotte';

-- ===========================================================================
-- T-SEC-02  Host can't change owner, university or moderation of an event
-- ===========================================================================
select pg_temp.act_as('c0000000-0000-4000-8000-000000000001');
set local role authenticated;
select lives_ok(
  $$ update public.events set title = 'H1 event (edited)' where id = 'e2000000-0000-4000-8000-000000000001' $$,
  'T-SEC-02: host can edit an editable column of their own event');
reset role;
select is((select title from public.events where id = 'e2000000-0000-4000-8000-000000000001'),
  'H1 event (edited)', 'T-SEC-02: edit was applied');

select pg_temp.act_as('c0000000-0000-4000-8000-000000000001');
set local role authenticated;
select throws_ok(
  $$ update public.events set moderation = 'visible' where id = 'e2000000-0000-4000-8000-000000000001' $$,
  '42501', null, 'T-SEC-02: host cannot update moderation');
select throws_ok(
  $$ update public.events set host_id = 'c0000000-0000-4000-8000-000000000002' where id = 'e2000000-0000-4000-8000-000000000001' $$,
  '42501', null, 'T-SEC-02: host cannot update host_id');
select throws_ok(
  $$ update public.events set university_id = (select id from public.universities where slug = 'test-state')
     where id = 'e2000000-0000-4000-8000-000000000001' $$,
  '42501', null, 'T-SEC-02: host cannot update university_id');
select lives_ok(
  $$ update public.events set title = 'pwned' where id = 'e2000000-0000-4000-8000-000000000002' $$,
  'T-SEC-02: updating another host''s event raises no error (RLS filters it to 0 rows)');
reset role;
select is((select title from public.events where id = 'e2000000-0000-4000-8000-000000000002'),
  'H2 event', 'T-SEC-02: another host''s event unchanged');

select pg_temp.act_as('c0000000-0000-4000-8000-000000000001');
set local role authenticated;
select throws_ok(
  $$ insert into public.events (host_id, title, category_id, starts_at, ends_at, event_type, lat, lng, visibility)
     values ('c0000000-0000-4000-8000-000000000002', 'Spoofed owner', (select id from public.categories where name = 'Tech'),
             now() + interval '2 days', now() + interval '2 days 1 hour', 'in_person', 35.3071, -80.7337, 'open') $$,
  '42501', null, 'T-SEC-02: host cannot supply host_id on insert');
select lives_ok(
  $$ insert into public.events (title, category_id, starts_at, ends_at, event_type, lat, lng, visibility)
     values ('Default owner test', (select id from public.categories where name = 'Tech'),
             now() + interval '2 days', now() + interval '2 days 1 hour', 'in_person', 35.3071, -80.7337, 'open') $$,
  'T-SEC-02: host can create an event without owner columns');
reset role;
select is(
  (select count(*) from public.events
   where title = 'Default owner test'
     and host_id = 'c0000000-0000-4000-8000-000000000001'
     and university_id = (select id from public.universities where slug = 'unc-charlotte')
     and status = 'published' and moderation = 'visible'),
  1::bigint, 'T-SEC-02: owner, university, status and moderation set by the database');

select pg_temp.act_as('c0000000-0000-4000-8000-000000000001');
set local role authenticated;
select lives_ok(
  $$ update public.events set status = 'cancelled' where id = 'e2000000-0000-4000-8000-000000000001' $$,
  'T-SEC-02: host can cancel their own event');
select throws_ok(
  $$ update public.events set status = 'published' where id = 'e2000000-0000-4000-8000-000000000001' $$,
  '23514', 'A cancelled event cannot be re-published', 'T-SEC-02: a cancelled event cannot be re-published');
reset role;

select set_eq(
  $$ select column_name::text from information_schema.column_privileges
     where table_schema = 'public' and table_name = 'events' and grantee = 'authenticated' and privilege_type = 'UPDATE' $$,
  array['title','description','category_id','starts_at','ends_at','event_type','lat','lng',
        'room_note','meeting_url','visibility','flyer_path','status'],
  'T-SEC-02: authenticated may UPDATE exactly the editable event columns (architecture §4.3)');
select set_eq(
  $$ select column_name::text from information_schema.column_privileges
     where table_schema = 'public' and table_name = 'events' and grantee = 'authenticated' and privilege_type = 'INSERT' $$,
  array['title','description','category_id','starts_at','ends_at','event_type','lat','lng',
        'room_note','meeting_url','visibility','flyer_path'],
  'T-SEC-02: authenticated may INSERT exactly the user-supplied event columns (no owner/university/status/moderation)');

-- ===========================================================================
-- T-SEC-09  private.* helpers and trigger functions are not callable by API roles
-- ===========================================================================
select is(has_function_privilege('authenticated', 'private.enforce_university_email()', 'execute'), false,
  'T-SEC-09: authenticated cannot execute the auth.users domain-check trigger function');
select is(has_function_privilege('authenticated', 'private.handle_new_user()', 'execute'), false,
  'T-SEC-09: authenticated cannot execute the new-user trigger function');
select is(has_function_privilege('authenticated', 'private.events_guard_status()', 'execute'), false,
  'T-SEC-09: authenticated cannot execute the event status trigger function');
select is(
  (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'private' and has_function_privilege('anon', p.oid, 'execute')),
  0::bigint, 'T-SEC-09: anon can execute no private function');
select is(has_schema_privilege('anon', 'private', 'usage'), false,
  'T-SEC-09: anon has no usage on schema private');
select is(
  (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and has_function_privilege('anon', p.oid, 'execute')),
  0::bigint, 'T-SEC-09: anon can execute no function in public');
select is(
  (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'private' and not ('search_path=""' = any(coalesce(p.proconfig, '{}')))),
  0::bigint, 'T-SEC-09: every private function pins search_path to empty');
select is(
  (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'private' and p.prorettype <> 'trigger'::regtype and not p.prosecdef),
  0::bigint, 'T-SEC-09: every private helper is SECURITY DEFINER');

-- ===========================================================================
-- T-SEC-11  Private data: account_status scoped; profiles public-only; no anon access; RLS everywhere
-- ===========================================================================
select pg_temp.act_as('c0000000-0000-4000-8000-000000000003');
set local role authenticated;
select is((select count(*) from public.account_status where user_id = 'c0000000-0000-4000-8000-000000000004'), 0::bigint,
  'T-SEC-11: student cannot read another student''s account_status');
select is((select count(*) from public.account_status where user_id = 'c0000000-0000-4000-8000-000000000003'), 1::bigint,
  'T-SEC-11: student can read their own account_status');
reset role;

select pg_temp.act_as('c0000000-0000-4000-8000-000000000005');
set local role authenticated;
select is((select count(*) from public.account_status where user_id = 'c0000000-0000-4000-8000-000000000004'), 1::bigint,
  'T-SEC-11 (control): same-university moderator can read a student''s account_status');
reset role;

select columns_are('public', 'profiles', array['id', 'university_id', 'display_name', 'created_at'],
  'T-SEC-11: profiles holds public fields only');
select is(
  (select count(*) from information_schema.role_table_grants where table_schema = 'public' and grantee = 'anon'),
  0::bigint, 'T-SEC-11: anon has no table privileges in public');
select is(
  (select count(*) from information_schema.column_privileges where table_schema = 'public' and grantee = 'anon'),
  0::bigint, 'T-SEC-11: anon has no column privileges in public');
select is(
  (select count(*) from pg_tables where schemaname = 'public' and not rowsecurity),
  0::bigint, 'T-SEC-11: every table in public has RLS enabled');

select * from finish();
rollback;
