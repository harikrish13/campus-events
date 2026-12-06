-- supabase/tests/rbac_test.sql
-- Role and write-gate enforcement: students can't publish, suspended users are
-- read-only, a missing account_status row fails closed, roles and audit rows
-- can't be written directly.
-- Test IDs: T-RBAC-01, T-RBAC-05, T-RBAC-07 (direct part), T-SEC-06, T-SEC-14, T-MOD-07
-- (docs/traceability-matrix.md)
-- Runs in one transaction and rolls back. Independent of seed.sql; requires the
-- reference data installed by migration 1 (UNC Charlotte, its domains, categories).
-- Not covered here (features not built yet): flyer upload/delete, AI extraction and
-- moderator RPCs for T-RBAC-01/T-SEC-06; follow/report creation is closed for
-- everyone until those features ship (D-041), so it proves nothing about suspension.
begin;
-- The hosted CLI session does not search the `extensions` schema (P028); pgTAP lives there.
set local search_path = public, extensions;
create extension if not exists pgtap with schema extensions;
select plan(52);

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
-- Fixtures (all UNC Charlotte)
-- ---------------------------------------------------------------------------
select pg_temp.new_user('d0000000-0000-4000-8000-000000000001', 't-rbac-host@charlotte.edu');        -- H1  host
select pg_temp.new_user('d0000000-0000-4000-8000-000000000002', 't-rbac-susp-host@charlotte.edu');   -- HS  suspended host
select pg_temp.new_user('d0000000-0000-4000-8000-000000000003', 't-rbac-student@charlotte.edu');     -- S1  student
select pg_temp.new_user('d0000000-0000-4000-8000-000000000004', 't-rbac-susp-student@charlotte.edu');-- SS  suspended student
select pg_temp.new_user('d0000000-0000-4000-8000-000000000005', 't-rbac-mod@charlotte.edu');         -- M1  moderator
select pg_temp.new_user('d0000000-0000-4000-8000-000000000006', 't-rbac-admin@charlotte.edu');       -- A1  admin
select pg_temp.new_user('d0000000-0000-4000-8000-000000000007', 't-rbac-nostatus@charlotte.edu');    -- HN  host, account_status row missing

insert into public.user_roles (user_id, role, university_id)
select x.uid, x.role::public.app_role, u.id
from (values ('d0000000-0000-4000-8000-000000000001'::uuid, 'host'),
             ('d0000000-0000-4000-8000-000000000002'::uuid, 'host'),
             ('d0000000-0000-4000-8000-000000000005'::uuid, 'moderator'),
             ('d0000000-0000-4000-8000-000000000006'::uuid, 'admin'),
             ('d0000000-0000-4000-8000-000000000007'::uuid, 'host')) as x(uid, role)
cross join public.universities u where u.slug = 'unc-charlotte';

insert into public.events (id, host_id, university_id, title, category_id, starts_at, ends_at,
                           event_type, lat, lng, visibility)
select x.id, x.host, u.id, x.title, (select id from public.categories where name = 'Tech'),
       now() + interval '1 day', now() + interval '1 day 2 hours', 'in_person', u.center_lat, u.center_lng, 'open'
from (values ('e4000000-0000-4000-8000-000000000001'::uuid, 'd0000000-0000-4000-8000-000000000001'::uuid, 'H1 event'),
             ('e4000000-0000-4000-8000-000000000002'::uuid, 'd0000000-0000-4000-8000-000000000001'::uuid, 'H1 second event'),
             ('e4000000-0000-4000-8000-000000000003'::uuid, 'd0000000-0000-4000-8000-000000000002'::uuid, 'HS event'),
             ('e4000000-0000-4000-8000-000000000004'::uuid, 'd0000000-0000-4000-8000-000000000007'::uuid, 'HN event'))
     as x(id, host, title)
cross join public.universities u where u.slug = 'unc-charlotte';

-- SS's activity from before the suspension.
insert into public.comments (id, event_id, author_id, body)
values ('c4000000-0000-4000-8000-000000000001', 'e4000000-0000-4000-8000-000000000001',
        'd0000000-0000-4000-8000-000000000004', 'Question from before the suspension');
insert into public.event_likes (user_id, event_id) values ('d0000000-0000-4000-8000-000000000004', 'e4000000-0000-4000-8000-000000000001');
insert into public.event_saves (user_id, event_id) values ('d0000000-0000-4000-8000-000000000004', 'e4000000-0000-4000-8000-000000000001');
insert into public.host_follows (follower_id, host_id) values ('d0000000-0000-4000-8000-000000000004', 'd0000000-0000-4000-8000-000000000001');

update public.profiles set display_name = 'Suspended Student' where id = 'd0000000-0000-4000-8000-000000000004';
update public.account_status set suspended_at = now(), reason = 'test suspension'
where user_id in ('d0000000-0000-4000-8000-000000000002', 'd0000000-0000-4000-8000-000000000004');
delete from public.account_status where user_id = 'd0000000-0000-4000-8000-000000000007';

insert into public.audit_log (actor_id, university_id, action, target_table, target_id, reason)
select 'd0000000-0000-4000-8000-000000000005', id, 'approve_host', 'host_applications', 'x', 'original'
from public.universities where slug = 'unc-charlotte';

-- ===========================================================================
-- T-RBAC-05  A student cannot publish an event directly
-- ===========================================================================
select pg_temp.act_as('d0000000-0000-4000-8000-000000000003');
set local role authenticated;
select throws_ok(
  $$ insert into public.events (title, category_id, starts_at, ends_at, event_type, lat, lng, visibility)
     values ('Student event', (select id from public.categories where name = 'Tech'),
             now() + interval '2 days', now() + interval '2 days 1 hour', 'in_person', 35.3071, -80.7337, 'open') $$,
  '42501', null, 'T-RBAC-05: student inserting a valid event is rejected');
reset role;
select is((select count(*) from public.events where title = 'Student event'), 0::bigint,
  'T-RBAC-05: nothing was saved');

-- ===========================================================================
-- T-RBAC-01  Suspended users: every write rejected, reads still work (FR-05)
-- ===========================================================================
select pg_temp.act_as('d0000000-0000-4000-8000-000000000002');
set local role authenticated;
select throws_ok(
  $$ insert into public.events (title, category_id, starts_at, ends_at, event_type, lat, lng, visibility)
     values ('Suspended host event', (select id from public.categories where name = 'Tech'),
             now() + interval '2 days', now() + interval '2 days 1 hour', 'in_person', 35.3071, -80.7337, 'open') $$,
  '42501', null, 'T-RBAC-01: suspended host cannot create an event');
select lives_ok(
  $$ update public.events set title = 'edited while suspended' where id = 'e4000000-0000-4000-8000-000000000003' $$,
  'T-RBAC-01: suspended host''s edit raises no error (RLS filters it to 0 rows)');
select lives_ok(
  $$ update public.events set status = 'cancelled' where id = 'e4000000-0000-4000-8000-000000000003' $$,
  'T-RBAC-01: suspended host''s cancel raises no error (RLS filters it to 0 rows)');
select is((select count(*) from public.events where id = 'e4000000-0000-4000-8000-000000000003'), 1::bigint,
  'T-RBAC-01: suspended host still reads their own event');
reset role;
select is((select title from public.events where id = 'e4000000-0000-4000-8000-000000000003'), 'HS event',
  'T-RBAC-01: suspended host''s event title unchanged');
select is((select status::text from public.events where id = 'e4000000-0000-4000-8000-000000000003'), 'published',
  'T-RBAC-01: suspended host''s event not cancelled');

select pg_temp.act_as('d0000000-0000-4000-8000-000000000004');
set local role authenticated;
select throws_ok(
  $$ insert into public.comments (event_id, body) values ('e4000000-0000-4000-8000-000000000001', 'new comment') $$,
  '42501', null, 'T-RBAC-01: suspended student cannot comment');
select lives_ok(
  $$ update public.comments set body = 'edited while suspended' where id = 'c4000000-0000-4000-8000-000000000001' $$,
  'T-RBAC-01: suspended student''s comment edit raises no error (RLS filters it)');
select throws_ok(
  $$ insert into public.event_likes (event_id) values ('e4000000-0000-4000-8000-000000000002') $$,
  '42501', null, 'T-RBAC-01: suspended student cannot like');
select throws_ok(
  $$ insert into public.event_saves (event_id) values ('e4000000-0000-4000-8000-000000000002') $$,
  '42501', null, 'T-RBAC-01: suspended student cannot save');
select throws_ok(
  $$ insert into public.host_applications (org_name, org_role, description, proof_url)
     values ('Club', 'Lead', 'Desc', 'https://club.example') $$,
  '42501', null, 'T-RBAC-01: suspended student cannot apply to host');
select lives_ok(
  $$ update public.profiles set display_name = 'renamed while suspended' where id = 'd0000000-0000-4000-8000-000000000004' $$,
  'T-RBAC-01: suspended student''s profile edit raises no error (RLS filters it)');
select is((select count(*) from public.events where id = 'e4000000-0000-4000-8000-000000000001'), 1::bigint,
  'T-RBAC-01: suspended student still reads events');
select is((select count(*) from public.comments where id = 'c4000000-0000-4000-8000-000000000001'), 1::bigint,
  'T-RBAC-01: suspended student still reads comments');
reset role;
select is((select body from public.comments where id = 'c4000000-0000-4000-8000-000000000001'),
  'Question from before the suspension', 'T-RBAC-01: suspended student''s comment unchanged');
select is((select display_name from public.profiles where id = 'd0000000-0000-4000-8000-000000000004'),
  'Suspended Student', 'T-RBAC-01: suspended student''s display name unchanged');

-- Controls: the same writes succeed for active users.
select pg_temp.act_as('d0000000-0000-4000-8000-000000000003');
set local role authenticated;
select lives_ok(
  $$ insert into public.comments (event_id, body) values ('e4000000-0000-4000-8000-000000000001', 'active comment') $$,
  'T-RBAC-01 (control): active student can comment');
reset role;
select pg_temp.act_as('d0000000-0000-4000-8000-000000000001');
set local role authenticated;
select lives_ok(
  $$ insert into public.events (title, category_id, starts_at, ends_at, event_type, lat, lng, visibility)
     values ('Active host event', (select id from public.categories where name = 'Tech'),
             now() + interval '2 days', now() + interval '2 days 1 hour', 'in_person', 35.3071, -80.7337, 'open') $$,
  'T-RBAC-01 (control): active host can create an event');
reset role;

-- ===========================================================================
-- T-SEC-06  Suspended users can't delete either: unlike, unsave, unfollow, delete comment (D-024)
-- ===========================================================================
select pg_temp.act_as('d0000000-0000-4000-8000-000000000004');
set local role authenticated;
select lives_ok($$ delete from public.event_likes where user_id = 'd0000000-0000-4000-8000-000000000004' $$,
  'T-SEC-06: suspended unlike raises no error (RLS filters it)');
select lives_ok($$ delete from public.event_saves where user_id = 'd0000000-0000-4000-8000-000000000004' $$,
  'T-SEC-06: suspended unsave raises no error (RLS filters it)');
select lives_ok($$ delete from public.host_follows where follower_id = 'd0000000-0000-4000-8000-000000000004' $$,
  'T-SEC-06: suspended unfollow raises no error (RLS filters it)');
select lives_ok($$ delete from public.comments where id = 'c4000000-0000-4000-8000-000000000001' $$,
  'T-SEC-06: suspended comment delete raises no error (RLS filters it)');
reset role;
select is((select count(*) from public.event_likes where user_id = 'd0000000-0000-4000-8000-000000000004'), 1::bigint,
  'T-SEC-06: like still there');
select is((select count(*) from public.event_saves where user_id = 'd0000000-0000-4000-8000-000000000004'), 1::bigint,
  'T-SEC-06: save still there');
select is((select count(*) from public.host_follows where follower_id = 'd0000000-0000-4000-8000-000000000004'), 1::bigint,
  'T-SEC-06: follow still there');
select is((select count(*) from public.comments where id = 'c4000000-0000-4000-8000-000000000001'), 1::bigint,
  'T-SEC-06: comment still there');

select pg_temp.act_as('d0000000-0000-4000-8000-000000000003');
set local role authenticated;
select lives_ok($$ delete from public.comments where body = 'active comment' $$,
  'T-SEC-06 (control): active student deletes own comment');
reset role;
select is((select count(*) from public.comments where body = 'active comment'), 0::bigint,
  'T-SEC-06 (control): the active student''s comment is gone');

-- ===========================================================================
-- T-SEC-14  Missing account_status row fails CLOSED (M1-06): no writes, reads still work
-- ===========================================================================
select pg_temp.act_as('d0000000-0000-4000-8000-000000000007');
set local role authenticated;
select is(private.is_suspended(), true, 'T-SEC-14: a user without an account_status row counts as suspended');
select throws_ok(
  $$ insert into public.events (title, category_id, starts_at, ends_at, event_type, lat, lng, visibility)
     values ('No-status host event', (select id from public.categories where name = 'Tech'),
             now() + interval '2 days', now() + interval '2 days 1 hour', 'in_person', 35.3071, -80.7337, 'open') $$,
  '42501', null, 'T-SEC-14: host without account_status cannot create an event');
select throws_ok(
  $$ insert into public.comments (event_id, body) values ('e4000000-0000-4000-8000-000000000001', 'x') $$,
  '42501', null, 'T-SEC-14: ...cannot comment');
select throws_ok(
  $$ insert into public.event_likes (event_id) values ('e4000000-0000-4000-8000-000000000001') $$,
  '42501', null, 'T-SEC-14: ...cannot like');
select lives_ok(
  $$ update public.events set title = 'edited without status' where id = 'e4000000-0000-4000-8000-000000000004' $$,
  'T-SEC-14: ...edit of own event raises no error (RLS filters it)');
select is((select count(*) from public.events where id = 'e4000000-0000-4000-8000-000000000001'), 1::bigint,
  'T-SEC-14: ...but can still read events');
reset role;
select is((select title from public.events where id = 'e4000000-0000-4000-8000-000000000004'), 'HN event',
  'T-SEC-14: own event unchanged');

-- ===========================================================================
-- T-RBAC-07 (direct part)  No role can write user_roles directly (set_moderator RPC deferred, D-041)
-- ===========================================================================
select pg_temp.act_as('d0000000-0000-4000-8000-000000000003');
set local role authenticated;
select throws_ok(
  $$ insert into public.user_roles (user_id, role, university_id)
     values ('d0000000-0000-4000-8000-000000000003', 'host', (select university_id from public.profiles where id = 'd0000000-0000-4000-8000-000000000003')) $$,
  '42501', null, 'T-RBAC-07: student cannot grant themselves a role');
reset role;
select pg_temp.act_as('d0000000-0000-4000-8000-000000000006');
set local role authenticated;
select throws_ok(
  $$ insert into public.user_roles (user_id, role, university_id)
     values ('d0000000-0000-4000-8000-000000000003', 'moderator', (select university_id from public.profiles where id = 'd0000000-0000-4000-8000-000000000003')) $$,
  '42501', null, 'T-RBAC-07: even an admin cannot insert into user_roles directly');
select throws_ok($$ delete from public.user_roles where user_id = 'd0000000-0000-4000-8000-000000000001' $$,
  '42501', null, 'T-RBAC-07: admin cannot delete roles directly');
reset role;
select pg_temp.act_as('d0000000-0000-4000-8000-000000000005');
set local role authenticated;
select throws_ok($$ update public.user_roles set role = 'admin' where user_id = 'd0000000-0000-4000-8000-000000000005' $$,
  '42501', null, 'T-RBAC-07: moderator cannot update their own role');
reset role;
select is((select count(*) from public.user_roles where user_id = 'd0000000-0000-4000-8000-000000000003'), 0::bigint,
  'T-RBAC-07: student still has no role');

-- ===========================================================================
-- T-MOD-07  Audit log is append-only for every user role (student, moderator, admin)
-- ===========================================================================
select pg_temp.act_as('d0000000-0000-4000-8000-000000000003');
set local role authenticated;
select throws_ok($$ insert into public.audit_log (university_id, action, target_table, target_id)
                    values ((select university_id from public.profiles limit 1), 'fake', 'events', 'x') $$,
  '42501', null, 'T-MOD-07: student cannot insert audit rows');
select throws_ok($$ update public.audit_log set reason = 'tampered' $$, '42501', null, 'T-MOD-07: student cannot update audit rows');
select throws_ok($$ delete from public.audit_log $$, '42501', null, 'T-MOD-07: student cannot delete audit rows');
reset role;
select pg_temp.act_as('d0000000-0000-4000-8000-000000000005');
set local role authenticated;
select throws_ok($$ insert into public.audit_log (university_id, action, target_table, target_id)
                    values ((select university_id from public.profiles limit 1), 'fake', 'events', 'x') $$,
  '42501', null, 'T-MOD-07: moderator cannot insert audit rows');
select throws_ok($$ update public.audit_log set reason = 'tampered' $$, '42501', null, 'T-MOD-07: moderator cannot update audit rows');
select throws_ok($$ delete from public.audit_log $$, '42501', null, 'T-MOD-07: moderator cannot delete audit rows');
reset role;
select pg_temp.act_as('d0000000-0000-4000-8000-000000000006');
set local role authenticated;
select throws_ok($$ insert into public.audit_log (university_id, action, target_table, target_id)
                    values ((select university_id from public.profiles limit 1), 'fake', 'events', 'x') $$,
  '42501', null, 'T-MOD-07: admin cannot insert audit rows');
select throws_ok($$ update public.audit_log set reason = 'tampered' $$, '42501', null, 'T-MOD-07: admin cannot update audit rows');
select throws_ok($$ delete from public.audit_log $$, '42501', null, 'T-MOD-07: admin cannot delete audit rows');
reset role;
select is((select count(*) from public.audit_log where action = 'approve_host' and reason = 'original'
           and actor_id = 'd0000000-0000-4000-8000-000000000005'), 1::bigint,
  'T-MOD-07: the audit row is unchanged');

select * from finish();
rollback;
