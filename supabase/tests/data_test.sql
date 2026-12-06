-- supabase/tests/data_test.sql
-- Data integrity: finite event times, no whitespace-only text, moderation evidence
-- on comments can't be deleted by the author.
-- Test IDs: T-DATA-03, T-DATA-04 (docs/traceability-matrix.md)
-- Runs in one transaction and rolls back. Independent of seed.sql; requires the
-- reference data installed by migration 1 (UNC Charlotte, its domains, categories).
-- Reports and replies are inserted as postgres: the reports feature is deferred
-- (D-041); fixture replies are inserted as postgres too (fixed ids; they still pass the P026
-- reply-rules trigger: the author is the event's host and the parent a visible question).
begin;
-- The hosted CLI session does not search the `extensions` schema (P028); pgTAP lives there.
set local search_path = public, extensions;
create extension if not exists pgtap with schema extensions;
select plan(27);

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
-- Insert an event as the current (host) caller with the given title and times.
create function pg_temp.host_event(p_title text, p_start timestamptz, p_end timestamptz)
returns void language sql as $$
  insert into public.events (title, category_id, starts_at, ends_at, event_type, lat, lng, visibility)
  values (p_title, (select id from public.categories where name = 'Tech'), p_start, p_end,
          'in_person', 35.3071, -80.7337, 'open');
$$;
grant execute on function pg_temp.host_event(text, timestamptz, timestamptz) to authenticated;

-- ---------------------------------------------------------------------------
-- Fixtures (UNC Charlotte)
-- ---------------------------------------------------------------------------
select pg_temp.new_user('d1000000-0000-4000-8000-000000000001', 't-data-host@charlotte.edu');     -- H1 host
select pg_temp.new_user('d1000000-0000-4000-8000-000000000002', 't-data-student@charlotte.edu');  -- S1 student
select pg_temp.new_user('d1000000-0000-4000-8000-000000000003', 't-data-student2@charlotte.edu'); -- S2 reporter
insert into public.user_roles (user_id, role, university_id)
select 'd1000000-0000-4000-8000-000000000001', 'host', id from public.universities where slug = 'unc-charlotte';
insert into public.events (id, host_id, university_id, title, category_id, starts_at, ends_at, event_type, lat, lng, visibility)
select 'e5000000-0000-4000-8000-000000000001', 'd1000000-0000-4000-8000-000000000001', u.id, 'H1 event',
       (select id from public.categories where name = 'Tech'),
       now() + interval '1 day', now() + interval '1 day 2 hours', 'in_person', u.center_lat, u.center_lng, 'open'
from public.universities u where u.slug = 'unc-charlotte';

-- ===========================================================================
-- T-DATA-03  Infinite timestamps rejected (M1-10)
-- ===========================================================================
select pg_temp.act_as('d1000000-0000-4000-8000-000000000001');
set local role authenticated;
select throws_ok($$ select pg_temp.host_event('Starts at -infinity', '-infinity', now() + interval '1 day') $$,
  '23514', null, 'T-DATA-03: starts_at = -infinity rejected');
select throws_ok($$ select pg_temp.host_event('Ends at infinity', now() + interval '1 day', 'infinity') $$,
  '23514', null, 'T-DATA-03: ends_at = infinity rejected');
select throws_ok($$ update public.events set ends_at = 'infinity' where id = 'e5000000-0000-4000-8000-000000000001' $$,
  '23514', null, 'T-DATA-03: updating ends_at to infinity rejected');
select lives_ok($$ select pg_temp.host_event('Finite event', now() + interval '1 day', now() + interval '1 day 1 hour') $$,
  'T-DATA-03 (control): finite times accepted');

-- ===========================================================================
-- T-DATA-03  Whitespace-only text rejected (M1-12): empty, spaces, tab, newline, mixed
-- ===========================================================================
select throws_ok($$ select pg_temp.host_event('', now() + interval '1 day', now() + interval '1 day 1 hour') $$,
  '23514', null, 'T-DATA-03: empty title rejected');
select throws_ok($$ select pg_temp.host_event('   ', now() + interval '1 day', now() + interval '1 day 1 hour') $$,
  '23514', null, 'T-DATA-03: spaces-only title rejected');
select throws_ok($$ select pg_temp.host_event(E'\t', now() + interval '1 day', now() + interval '1 day 1 hour') $$,
  '23514', null, 'T-DATA-03: tab-only title rejected');
select throws_ok($$ select pg_temp.host_event(E'\n', now() + interval '1 day', now() + interval '1 day 1 hour') $$,
  '23514', null, 'T-DATA-03: newline-only title rejected');
select throws_ok($$ select pg_temp.host_event(E' \t\r\n ', now() + interval '1 day', now() + interval '1 day 1 hour') $$,
  '23514', null, 'T-DATA-03: mixed-whitespace title rejected');
reset role;

select pg_temp.act_as('d1000000-0000-4000-8000-000000000002');
set local role authenticated;
select throws_ok($$ insert into public.comments (event_id, body) values ('e5000000-0000-4000-8000-000000000001', E'\t\n') $$,
  '23514', null, 'T-DATA-03: whitespace-only comment rejected');
select throws_ok($$ update public.profiles set display_name = E'\n\t' where id = 'd1000000-0000-4000-8000-000000000002' $$,
  '23514', null, 'T-DATA-03: whitespace-only display name rejected');
select throws_ok($$ insert into public.host_applications (org_name, org_role, description, proof_url)
                    values (E'\t', 'Lead', 'Desc', 'https://club.example') $$,
  '23514', null, 'T-DATA-03: whitespace-only org_name rejected');
select throws_ok($$ insert into public.host_applications (org_name, org_role, description, proof_url)
                    values ('Club', E'\n', 'Desc', 'https://club.example') $$,
  '23514', null, 'T-DATA-03: whitespace-only org_role rejected');
select throws_ok($$ insert into public.host_applications (org_name, org_role, description, proof_url)
                    values ('Club', 'Lead', E' \t ', 'https://club.example') $$,
  '23514', null, 'T-DATA-03: whitespace-only application description rejected');
select lives_ok($$ insert into public.comments (event_id, body) values ('e5000000-0000-4000-8000-000000000001', E'Hi\t') $$,
  'T-DATA-03 (control): text with whitespace around real content accepted');
reset role;
select throws_ok($$ insert into public.reports (reporter_id, event_id, reason)
                    values ('d1000000-0000-4000-8000-000000000003', 'e5000000-0000-4000-8000-000000000001', E'\r\n') $$,
  '23514', null, 'T-DATA-03: whitespace-only report reason rejected');

-- ===========================================================================
-- T-DATA-04  Moderation evidence survives: a reported comment (any report status) and a
--            hidden/removed comment can't be deleted by its author — directly or by cascade
--            (D-035, D-042)
-- ===========================================================================
-- Fixtures as a database session with no user (P026: otherwise the comment quota/burst
-- would count them for whoever was impersonated last — CLAUDE.md fixture convention).
select set_config('request.jwt.claims', '', true);
insert into public.comments (id, event_id, author_id, parent_comment_id, body, is_host_reply, moderation) values
  ('c5000000-0000-4000-8000-000000000001', 'e5000000-0000-4000-8000-000000000001', 'd1000000-0000-4000-8000-000000000002', null, 'Reported comment', false, 'visible'),  -- C_REP
  ('c5000000-0000-4000-8000-000000000002', 'e5000000-0000-4000-8000-000000000001', 'd1000000-0000-4000-8000-000000000002', null, 'Plain comment', false, 'visible'),     -- C_FREE
  ('c5000000-0000-4000-8000-000000000003', 'e5000000-0000-4000-8000-000000000001', 'd1000000-0000-4000-8000-000000000002', null, 'Question', false, 'visible'),          -- Q
  ('c5000000-0000-4000-8000-000000000005', 'e5000000-0000-4000-8000-000000000001', 'd1000000-0000-4000-8000-000000000002', null, 'Hidden comment', false, 'hidden'),     -- C_HID
  ('c5000000-0000-4000-8000-000000000006', 'e5000000-0000-4000-8000-000000000001', 'd1000000-0000-4000-8000-000000000002', null, 'Removed comment', false, 'removed');  -- C_REM
insert into public.comments (id, event_id, author_id, parent_comment_id, body, is_host_reply) values
  ('c5000000-0000-4000-8000-000000000004', 'e5000000-0000-4000-8000-000000000001', 'd1000000-0000-4000-8000-000000000001',
   'c5000000-0000-4000-8000-000000000003', 'Host reply', true);                                                                                                                -- R (reply to Q)
insert into public.reports (reporter_id, comment_id, reason, status) values
  ('d1000000-0000-4000-8000-000000000003', 'c5000000-0000-4000-8000-000000000001', 'already reviewed', 'dismissed'),  -- a DISMISSED report still blocks
  ('d1000000-0000-4000-8000-000000000003', 'c5000000-0000-4000-8000-000000000004', 'reported reply', 'pending');

select pg_temp.act_as('d1000000-0000-4000-8000-000000000002');
set local role authenticated;
select throws_ok($$ delete from public.comments where id = 'c5000000-0000-4000-8000-000000000001' $$,
  '23503', null, 'T-DATA-04: author cannot delete a comment that has a (dismissed) report');
select throws_ok($$ delete from public.comments where id = 'c5000000-0000-4000-8000-000000000003' $$,
  '23503', null, 'T-DATA-04: deleting a question whose host reply is reported is blocked (cascade)');
select lives_ok($$ delete from public.comments where id = 'c5000000-0000-4000-8000-000000000005' $$,
  'T-DATA-04: author''s delete of a hidden comment raises no error (RLS filters it)');
select lives_ok($$ delete from public.comments where id = 'c5000000-0000-4000-8000-000000000006' $$,
  'T-DATA-04: author''s delete of a removed comment raises no error (RLS filters it)');
select lives_ok($$ delete from public.comments where id = 'c5000000-0000-4000-8000-000000000002' $$,
  'T-DATA-04 (control): author deletes an unreported visible comment');
reset role;
select is((select count(*) from public.comments where id = 'c5000000-0000-4000-8000-000000000001'), 1::bigint,
  'T-DATA-04: reported comment still exists');
select is((select count(*) from public.comments where id in ('c5000000-0000-4000-8000-000000000003', 'c5000000-0000-4000-8000-000000000004')), 2::bigint,
  'T-DATA-04: question and its reported reply both still exist');
select is((select count(*) from public.comments where id = 'c5000000-0000-4000-8000-000000000005'), 1::bigint,
  'T-DATA-04: hidden comment still exists');
select is((select count(*) from public.comments where id = 'c5000000-0000-4000-8000-000000000006'), 1::bigint,
  'T-DATA-04: removed comment still exists');
select is((select count(*) from public.comments where id = 'c5000000-0000-4000-8000-000000000002'), 0::bigint,
  'T-DATA-04 (control): unreported comment is gone');
select is((select confdeltype::text from pg_constraint where conname = 'reports_comment_id_fkey'), 'r',
  'T-DATA-04: reports.comment_id is ON DELETE RESTRICT');

select * from finish();
rollback;
