-- supabase/tests/auth_test.sql
-- Signup, verification, university assignment, email re-validation.
-- Test IDs: T-AUTH-01, T-AUTH-03, T-AUTH-05, T-AUTH-06 (docs/traceability-matrix.md)
-- Runs in one transaction and rolls back. Independent of seed.sql; requires the
-- reference data installed by migration 1 (UNC Charlotte, its domains, categories).
begin;
-- The hosted CLI session does not search the `extensions` schema (P028); pgTAP lives there.
set local search_path = public, extensions;
create extension if not exists pgtap with schema extensions;
select plan(34);

-- ---------------------------------------------------------------------------
-- Helpers (session-temporary; dropped by the rollback)
-- ---------------------------------------------------------------------------
-- Insert an auth user the way GoTrue does; the real auth.users triggers fire.
create function pg_temp.new_user(p_id uuid, p_email text, p_confirmed boolean default true, p_name text default null)
returns void language sql as $$
  insert into auth.users (instance_id, id, aud, role, email, email_confirmed_at,
                          raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
  values ('00000000-0000-0000-0000-000000000000', p_id, 'authenticated', 'authenticated', p_email,
          case when p_confirmed then now() end,
          '{"provider":"email","providers":["email"]}'::jsonb,
          case when p_name is null then '{}'::jsonb else jsonb_build_object('display_name', p_name) end,
          now(), now());
$$;

-- Simulate PostgREST: JWT claims for this transaction (auth.uid() reads them).
create function pg_temp.act_as(p_id uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', p_id, 'role', 'authenticated')::text, true);
$$;

-- A second university (stands in for Riverside State; self-contained fixture).
insert into public.universities (name, slug, timezone,
  event_min_lat, event_max_lat, event_min_lng, event_max_lng,
  campus_min_lat, campus_max_lat, campus_min_lng, campus_max_lng, center_lat, center_lng)
values ('Test State', 'test-state', 'America/New_York', 10, 11, 20, 21, 10.2, 10.8, 20.2, 20.8, 10.5, 20.5);
insert into public.university_domains (domain, university_id)
select 'test-state.example', id from public.universities where slug = 'test-state';

-- ===========================================================================
-- T-AUTH-01  Domain allow-list enforced at the database (any route, incl. direct Auth API)
-- ===========================================================================
select throws_ok(
  $$ select pg_temp.new_user('a0000000-0000-4000-8000-000000000001', 'priya@gmail.com') $$,
  '23514', 'Email domain is not an approved university domain',
  'T-AUTH-01: gmail.com signup rejected');
select throws_ok(
  $$ select pg_temp.new_user('a0000000-0000-4000-8000-000000000002', 'priya@alumni.charlotte.edu') $$,
  '23514', 'Email domain is not an approved university domain',
  'T-AUTH-01: subdomain alumni.charlotte.edu rejected');
select throws_ok(
  $$ select pg_temp.new_user('a0000000-0000-4000-8000-000000000003', 'x@charlotte.edu.evil.com') $$,
  '23514', 'Email domain is not an approved university domain',
  'T-AUTH-01: look-alike charlotte.edu.evil.com rejected');
select throws_ok(
  $$ select pg_temp.new_user('a0000000-0000-4000-8000-000000000004', null) $$,
  '23514', 'Email domain is not an approved university domain',
  'T-AUTH-01: user without an email rejected');
select is(
  (select count(*) from auth.users where id::text like 'a0000000-0000-4000-8000-00000000000%')
  + (select count(*) from public.profiles where id::text like 'a0000000-0000-4000-8000-00000000000%'),
  0::bigint,
  'T-AUTH-01: rejected signups leave no auth user and no profile');

select lives_ok(
  $$ select pg_temp.new_user('a1000000-0000-4000-8000-000000000001', 'Priya@Charlotte.EDU', true, 'Priya S') $$,
  'T-AUTH-01: charlotte.edu accepted (domain match is case-insensitive)');
select is(
  (select university_id from public.profiles where id = 'a1000000-0000-4000-8000-000000000001'),
  (select id from public.universities where slug = 'unc-charlotte'),
  'T-AUTH-01: charlotte.edu user assigned to UNC Charlotte');
select lives_ok(
  $$ select pg_temp.new_user('a1000000-0000-4000-8000-000000000002', 't-auth-alias@uncc.edu') $$,
  'T-AUTH-01: uncc.edu alias accepted');
select is(
  (select university_id from public.profiles where id = 'a1000000-0000-4000-8000-000000000002'),
  (select id from public.universities where slug = 'unc-charlotte'),
  'T-AUTH-01: uncc.edu user assigned to UNC Charlotte');

-- ===========================================================================
-- T-AUTH-05  University set by the database; user can't change it
-- ===========================================================================
select is(
  (select display_name from public.profiles where id = 'a1000000-0000-4000-8000-000000000001'),
  'Priya S', 'T-AUTH-05: display name taken from signup metadata');
-- M1-09 / D-037: without a usable display name the fallback is a neutral alias
-- from the user id ('Member-' + first 6 hex chars, upper case) — never the email local part.
select is(
  (select display_name from public.profiles where id = 'a1000000-0000-4000-8000-000000000002'),
  'Member-A10000', 'T-AUTH-05: display name falls back to a neutral alias, not the email local part');
select lives_ok(
  $$ select pg_temp.new_user('a1b2c3d4-0000-4000-8000-000000000003', 't-auth-ws@charlotte.edu', true, E'\t\n ') $$,
  'T-AUTH-05: whitespace-only display name in metadata does not block signup');
select is(
  (select display_name from public.profiles where id = 'a1b2c3d4-0000-4000-8000-000000000003'),
  'Member-A1B2C3', 'T-AUTH-05: whitespace-only display name falls back to the alias (derived from the user id)');
select pg_temp.new_user('a1000000-0000-4000-8000-000000000004', 't-auth-long@charlotte.edu', true, repeat('x', 80));
select is(
  (select char_length(display_name) from public.profiles where id = 'a1000000-0000-4000-8000-000000000004'),
  50, 'T-AUTH-05: oversized display name truncated to 50 characters');
select pg_temp.new_user('a1000000-0000-4000-8000-000000000005', 't-auth-pad@charlotte.edu', true, E'\t Priya K \n');
select is(
  (select display_name from public.profiles where id = 'a1000000-0000-4000-8000-000000000005'),
  'Priya K', 'T-AUTH-05: display name trimmed of leading/trailing whitespace incl. tabs and newlines');
select is(
  (select count(*) from public.account_status where user_id = 'a1000000-0000-4000-8000-000000000001'),
  1::bigint, 'T-AUTH-05: account_status row created at signup');

select pg_temp.act_as('a1000000-0000-4000-8000-000000000001');
set local role authenticated;
select throws_ok(
  $$ update public.profiles set university_id = (select id from public.universities where slug = 'test-state')
     where id = 'a1000000-0000-4000-8000-000000000001' $$,
  '42501', null,
  'T-AUTH-05: user cannot update own university_id (no column privilege)');
select lives_ok(
  $$ update public.profiles set display_name = 'Priya R' where id = 'a1000000-0000-4000-8000-000000000001' $$,
  'T-AUTH-05: user can update own display_name');
select lives_ok(
  $$ update public.profiles set display_name = 'hacked' where id = 'a1000000-0000-4000-8000-000000000002' $$,
  'T-AUTH-05: updating another user''s profile raises no error (RLS filters it to 0 rows)');
reset role;
select is(
  (select display_name from public.profiles where id = 'a1000000-0000-4000-8000-000000000001'),
  'Priya R', 'T-AUTH-05: own display_name changed');
select is(
  (select display_name from public.profiles where id = 'a1000000-0000-4000-8000-000000000002'),
  'Member-A10000', 'T-AUTH-05: other user''s display_name unchanged');

-- ===========================================================================
-- T-AUTH-03  Unverified user gets no data
-- ===========================================================================
-- Fixture: a verified host with an OPEN published event (visible to any verified member).
select pg_temp.new_user('a3000000-0000-4000-8000-000000000001', 't-auth-host@charlotte.edu');
insert into public.user_roles (user_id, role, university_id)
select 'a3000000-0000-4000-8000-000000000001', 'host', id from public.universities where slug = 'unc-charlotte';
insert into public.events (id, host_id, university_id, title, category_id, starts_at, ends_at,
                           event_type, lat, lng, visibility)
select 'e3000000-0000-4000-8000-000000000001', 'a3000000-0000-4000-8000-000000000001', u.id,
       'Open event', (select id from public.categories where name = 'Tech'),
       now() + interval '1 day', now() + interval '1 day 2 hours', 'in_person', 35.3071, -80.7337, 'open'
from public.universities u where u.slug = 'unc-charlotte';

select lives_ok(
  $$ select pg_temp.new_user('a3000000-0000-4000-8000-000000000002', 't-auth-unverified@charlotte.edu', false) $$,
  'T-AUTH-03: unverified signup creates the account (email not yet confirmed)');

select pg_temp.act_as('a3000000-0000-4000-8000-000000000002');
set local role authenticated;
select is((select count(*) from public.universities), 0::bigint, 'T-AUTH-03: unverified user reads no universities');
select is((select count(*) from public.categories), 0::bigint, 'T-AUTH-03: unverified user reads no categories');
select is((select count(*) from public.profiles), 0::bigint, 'T-AUTH-03: unverified user reads no profiles, not even their own');
select is((select count(*) from public.events), 0::bigint, 'T-AUTH-03: unverified user reads no events, not even open ones');
select throws_ok(
  $$ insert into public.host_applications (org_name, org_role, description, proof_url)
     values ('Club', 'President', 'We run events', 'https://club.example') $$,
  '42501', null, 'T-AUTH-03: unverified user cannot write (host application rejected)');
reset role;

-- Positive control: the same queries return data for a verified user.
select pg_temp.act_as('a1000000-0000-4000-8000-000000000001');
set local role authenticated;
select is((select count(*) from public.events where id = 'e3000000-0000-4000-8000-000000000001'), 1::bigint,
  'T-AUTH-03 (control): verified user sees the open event');
reset role;

-- ===========================================================================
-- T-AUTH-06  Email change re-validated; access lost if the domain no longer matches
-- ===========================================================================
select throws_ok(
  $$ update auth.users set email = 'priya@gmail.com' where id = 'a1000000-0000-4000-8000-000000000001' $$,
  '23514', 'Email domain is not an approved university domain',
  'T-AUTH-06: email change to gmail.com blocked');
select throws_ok(
  $$ update auth.users set email = 'priya@test-state.example' where id = 'a1000000-0000-4000-8000-000000000001' $$,
  '23514', 'Email change to another university is not allowed',
  'T-AUTH-06: email change to another university''s domain blocked');
select lives_ok(
  $$ update auth.users set email = 'priya@uncc.edu' where id = 'a1000000-0000-4000-8000-000000000001' $$,
  'T-AUTH-06: email change between the same university''s domains allowed');
select is(
  (select university_id from public.profiles where id = 'a1000000-0000-4000-8000-000000000001'),
  (select id from public.universities where slug = 'unc-charlotte'),
  'T-AUTH-06: university unchanged after alias email change');

-- Re-validation on every check (D-032): if the user's domain stops mapping to their
-- university (here: the uncc.edu alias is removed), data access stops immediately.
delete from public.university_domains where domain = 'uncc.edu';
select pg_temp.act_as('a1000000-0000-4000-8000-000000000001');
set local role authenticated;
select is((select count(*) from public.universities), 0::bigint,
  'T-AUTH-06: user whose email domain no longer matches their university loses data access');
select throws_ok(
  $$ insert into public.host_applications (org_name, org_role, description, proof_url)
     values ('Club', 'President', 'We run events', 'https://club.example') $$,
  '42501', null, 'T-AUTH-06: ...and can no longer write');
reset role;

select * from finish();
rollback;
