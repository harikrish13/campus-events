-- supabase/tests/host_moderation_test.sql
-- Host applications (approve / reject RPCs) and moderator content actions (moderate_content).
-- Test IDs: T-RBAC-02, T-RBAC-03, T-RBAC-04, T-SEC-07 (broadened, P020), T-MOD-07, T-MOD-08
-- (docs/traceability-matrix.md). The two-session approve race is T-CON-04
-- (tests/concurrency/approve-race.mjs — pgTAP runs in one session); T-CON-05/06/07 are in
-- tests/concurrency/moderation-races.mjs. P022 (ChatGPT review P021, D-051): reject by self /
-- student / suspended / unverified, comment moderation (other university, own, admin's),
-- unverified moderator, NULL target/action (M4-02), forced audit failure leaves no partial state.
-- Runs in one transaction and rolls back. Independent of seed.sql; requires the
-- reference data installed by migration 1 (UNC Charlotte, its domains, categories).
-- Decisions: D-041 / D-044 (moderate_content = hide, remove, restore), D-047 (removed is
-- final in the app), D-048 (no self-moderation; moderators can't act on admin-owned content).
begin;
-- The hosted CLI session does not search the `extensions` schema (P028); pgTAP lives there.
set local search_path = public, extensions;
create extension if not exists pgtap with schema extensions;
select plan(69);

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

select pg_temp.new_user('f0000000-0000-4000-8000-000000000001', 't-hm-s1@charlotte.edu');           -- S1 applicant (approved)
select pg_temp.new_user('f0000000-0000-4000-8000-000000000002', 't-hm-s2@charlotte.edu');           -- S2 applicant (rejected)
select pg_temp.new_user('f0000000-0000-4000-8000-000000000003', 't-hm-s3@charlotte.edu');           -- S3 plain student
select pg_temp.new_user('f0000000-0000-4000-8000-000000000004', 't-hm-mod@charlotte.edu');          -- M1 UNCC moderator
select pg_temp.new_user('f0000000-0000-4000-8000-000000000005', 't-hm-tsmod@test-state.example');   -- M2 Test State moderator
select pg_temp.new_user('f0000000-0000-4000-8000-000000000006', 't-hm-admin@test-state.example');   -- AD admin (Test State)
select pg_temp.new_user('f0000000-0000-4000-8000-000000000007', 't-hm-suspmod@charlotte.edu');      -- MS suspended UNCC moderator
select pg_temp.new_user('f0000000-0000-4000-8000-000000000008', 't-hm-unvmod@charlotte.edu', false);-- MU unverified UNCC moderator
select pg_temp.new_user('f0000000-0000-4000-8000-000000000009', 't-hm-modapp@charlotte.edu');       -- MA UNCC moderator with own application
select pg_temp.new_user('f0000000-0000-4000-8000-00000000000a', 't-hm-host@charlotte.edu');         -- H1 UNCC host
select pg_temp.new_user('f0000000-0000-4000-8000-00000000000b', 't-hm-adminhost@charlotte.edu');    -- HA UNCC host who is also admin
select pg_temp.new_user('f0000000-0000-4000-8000-00000000000c', 't-hm-tsstudent@test-state.example');-- OT Test State applicant

insert into public.user_roles (user_id, role, university_id)
select x.uid, x.role::public.app_role, p.university_id
from (values ('f0000000-0000-4000-8000-000000000004'::uuid, 'moderator'),
             ('f0000000-0000-4000-8000-000000000005'::uuid, 'moderator'),
             ('f0000000-0000-4000-8000-000000000006'::uuid, 'admin'),
             ('f0000000-0000-4000-8000-000000000007'::uuid, 'moderator'),
             ('f0000000-0000-4000-8000-000000000008'::uuid, 'moderator'),
             ('f0000000-0000-4000-8000-000000000009'::uuid, 'moderator'),
             ('f0000000-0000-4000-8000-00000000000a'::uuid, 'host'),
             ('f0000000-0000-4000-8000-00000000000b'::uuid, 'host'),
             ('f0000000-0000-4000-8000-00000000000b'::uuid, 'admin'),
             ('f0000000-0000-4000-8000-000000000004'::uuid, 'host')) as x(uid, role)
join public.profiles p on p.id = x.uid;
update public.account_status set suspended_at = now() where user_id = 'f0000000-0000-4000-8000-000000000007';

insert into public.host_applications (id, user_id, org_name, org_role, description, proof_url) values
  ('a5000000-0000-4000-8000-000000000001', 'f0000000-0000-4000-8000-000000000001', 'AI Club', 'President', 'We run AI talks', 'https://club.example/ai'),        -- A1
  ('a5000000-0000-4000-8000-000000000002', 'f0000000-0000-4000-8000-000000000002', 'Chess Club', 'Lead', 'Weekly games', 'https://club.example/chess'),        -- A2
  ('a5000000-0000-4000-8000-000000000003', 'f0000000-0000-4000-8000-000000000009', 'Mod Club', 'Lead', 'Moderator applies', 'https://club.example/mod'),      -- A3 (MA's own)
  ('a5000000-0000-4000-8000-000000000004', 'f0000000-0000-4000-8000-00000000000c', 'TS Club', 'Lead', 'Test State club', 'https://club.example/ts');         -- A4 (Test State)

insert into public.events (id, host_id, university_id, title, category_id, starts_at, ends_at, event_type, lat, lng, visibility)
select x.id, x.host, u.id, x.title, (select id from public.categories where name = 'Tech'),
       now() + interval '1 day', now() + interval '1 day 2 hours', 'in_person', u.center_lat, u.center_lng, 'open'
from (values ('e6000000-0000-4000-8000-000000000001'::uuid, 'f0000000-0000-4000-8000-00000000000a'::uuid, 'H1 event'),        -- E1
             ('e6000000-0000-4000-8000-000000000002'::uuid, 'f0000000-0000-4000-8000-00000000000b'::uuid, 'Admin-hosted event'),-- E2
             ('e6000000-0000-4000-8000-000000000003'::uuid, 'f0000000-0000-4000-8000-000000000004'::uuid, 'Moderator''s own'),  -- E3
             ('e6000000-0000-4000-8000-000000000004'::uuid, 'f0000000-0000-4000-8000-00000000000a'::uuid, 'H1 second event'))   -- E4
     as x(id, host, title)
cross join public.universities u where u.slug = 'unc-charlotte';
insert into public.comments (id, event_id, author_id, body)
values ('c6000000-0000-4000-8000-000000000001', 'e6000000-0000-4000-8000-000000000004', 'f0000000-0000-4000-8000-000000000003', 'Student comment'),       -- C1
       ('c6000000-0000-4000-8000-000000000002', 'e6000000-0000-4000-8000-000000000004', 'f0000000-0000-4000-8000-000000000004', 'Moderator''s own comment'),-- C2 (M1's)
       ('c6000000-0000-4000-8000-000000000003', 'e6000000-0000-4000-8000-000000000004', 'f0000000-0000-4000-8000-00000000000b', 'Admin''s comment'),       -- C3 (HA's)
       ('c6000000-0000-4000-8000-000000000004', 'e6000000-0000-4000-8000-000000000004', 'f0000000-0000-4000-8000-000000000003', 'Another student comment'); -- C4

-- ===========================================================================
-- T-RBAC-02  One pending application; https proof link with a real host and no userinfo (M1-11)
-- ===========================================================================
select pg_temp.act_as('f0000000-0000-4000-8000-000000000001');
set local role authenticated;
select throws_ok($$ insert into public.host_applications (org_name, org_role, description, proof_url)
                    values ('AI Club', 'President', 'Again', 'https://club.example/ai2') $$,
  '23505', null, 'T-RBAC-02: a second pending application is rejected');
reset role;

select pg_temp.act_as('f0000000-0000-4000-8000-000000000003');
set local role authenticated;
select throws_ok($$ insert into public.host_applications (org_name, org_role, description, proof_url)
                    values ('Club', 'Lead', 'Desc', 'http://club.example') $$,
  '23514', null, 'T-RBAC-02: non-https proof link rejected');
select throws_ok($$ insert into public.host_applications (org_name, org_role, description, proof_url)
                    values ('Club', 'Lead', 'Desc', 'https://clubs.charlotte.edu@evil.example/login') $$,
  '23514', null, 'T-RBAC-02: proof link with userinfo (phishing form) rejected');
select throws_ok($$ insert into public.host_applications (org_name, org_role, description, proof_url)
                    values ('Club', 'Lead', 'Desc', 'https:///no-host') $$,
  '23514', null, 'T-RBAC-02: proof link without a host rejected');
select throws_ok($$ insert into public.host_applications (org_name, org_role, description, proof_url)
                    values ('Club', 'Lead', 'Desc', 'javascript:alert(1)') $$,
  '23514', null, 'T-RBAC-02: javascript: proof link rejected');
select lives_ok($$ insert into public.host_applications (org_name, org_role, description, proof_url)
                   values ('Club', 'Lead', 'Desc', 'https://clubs.charlotte.edu/org/ai-club?ref=1') $$,
  'T-RBAC-02 (control): a normal https proof link is accepted');
reset role;

-- ===========================================================================
-- T-RBAC-03  Approve: status + host role + audit row together; no double-apply
-- ===========================================================================
select pg_temp.act_as('f0000000-0000-4000-8000-000000000004');
set local role authenticated;
select lives_ok($$ select public.approve_host_application('a5000000-0000-4000-8000-000000000001') $$,
  'T-RBAC-03: UNCC moderator approves a UNCC application');
reset role;
select is((select count(*) from public.host_applications
           where id = 'a5000000-0000-4000-8000-000000000001' and status = 'approved'
             and decided_by = 'f0000000-0000-4000-8000-000000000004' and decided_at is not null), 1::bigint,
  'T-RBAC-03: application approved, decided_by and decided_at set');
select is((select count(*) from public.user_roles
           where user_id = 'f0000000-0000-4000-8000-000000000001' and role = 'host'
             and university_id = (select id from public.universities where slug = 'unc-charlotte')
             and granted_by = 'f0000000-0000-4000-8000-000000000004'), 1::bigint,
  'T-RBAC-03: applicant now holds the host role for their own university');
select is((select count(*) from public.audit_log
           where action = 'approve_host_application' and target_table = 'host_applications'
             and target_id = 'a5000000-0000-4000-8000-000000000001'
             and actor_id = 'f0000000-0000-4000-8000-000000000004'
             and university_id = (select id from public.universities where slug = 'unc-charlotte')), 1::bigint,
  'T-RBAC-03: audit row written (actor, university, target)');

select pg_temp.act_as('f0000000-0000-4000-8000-000000000004');
set local role authenticated;
select throws_ok($$ select public.approve_host_application('a5000000-0000-4000-8000-000000000001') $$,
  '55000', 'Application already decided', 'T-RBAC-03: approving twice is refused');
reset role;
select is((select count(*) from public.audit_log where target_id = 'a5000000-0000-4000-8000-000000000001'), 1::bigint,
  'T-RBAC-03: still exactly one audit row (no double-apply)');

-- Reject (reason required), applicant sees the reason, may re-apply (FR-06, FR-08)
select pg_temp.act_as('f0000000-0000-4000-8000-000000000004');
set local role authenticated;
select throws_ok($$ select public.reject_host_application('a5000000-0000-4000-8000-000000000002', E' \t ') $$,
  '22023', 'A reason is required', 'T-RBAC-03: reject without a real reason is refused');
select throws_ok($$ select public.reject_host_application('a5000000-0000-4000-8000-000000000002', null) $$,
  '22023', 'A reason is required', 'T-RBAC-03: reject with a NULL reason is refused');
select lives_ok($$ select public.reject_host_application('a5000000-0000-4000-8000-000000000002', '  Proof link does not mention the club  ') $$,
  'T-RBAC-03: reject with a reason');
reset role;
select is((select status::text || '|' || decision_reason from public.host_applications where id = 'a5000000-0000-4000-8000-000000000002'),
  'rejected|Proof link does not mention the club', 'T-RBAC-03: rejected, trimmed reason stored');
select is((select count(*) from public.audit_log where action = 'reject_host_application'
           and target_id = 'a5000000-0000-4000-8000-000000000002' and reason = 'Proof link does not mention the club'), 1::bigint,
  'T-RBAC-03: reject audit row with the reason');
select is((select count(*) from public.user_roles where user_id = 'f0000000-0000-4000-8000-000000000002'), 0::bigint,
  'T-RBAC-03: rejected applicant gets no role');

select pg_temp.act_as('f0000000-0000-4000-8000-000000000002');
set local role authenticated;
select is((select decision_reason from public.host_applications where id = 'a5000000-0000-4000-8000-000000000002'),
  'Proof link does not mention the club', 'T-RBAC-03: applicant can read the rejection reason (FR-08)');
select lives_ok($$ insert into public.host_applications (org_name, org_role, description, proof_url)
                   values ('Chess Club', 'Lead', 'Second try', 'https://club.example/chess-2') $$,
  'T-RBAC-02: after a rejection the user may apply again');
reset role;

-- Atomicity (P022, D-051): if the audit insert (the function's LAST statement) fails, the
-- call fails and leaves no status change or role behind. A temporary CHECK (false) on
-- audit_log forces the failure; it exists only inside this rolled-back test transaction.
-- Regression value: catches an exception handler that swallows an audit failure.
alter table public.audit_log add constraint t_force_audit_failure check (false) not valid;
select pg_temp.act_as('f0000000-0000-4000-8000-000000000005');   -- Test State moderator, A4 is Test State
set local role authenticated;
select throws_ok($$ select public.approve_host_application('a5000000-0000-4000-8000-000000000004') $$,
  '23514', null, 'T-RBAC-03: a failing audit insert makes the approval fail');
reset role;
alter table public.audit_log drop constraint t_force_audit_failure;
select is((select status::text from public.host_applications where id = 'a5000000-0000-4000-8000-000000000004')
          || '|' || (select count(*) from public.user_roles where user_id = 'f0000000-0000-4000-8000-00000000000c' and role = 'host')
          || '|' || (select count(*) from public.audit_log where target_id = 'a5000000-0000-4000-8000-000000000004'),
  'pending|0|0', 'T-RBAC-03: after the failed audit insert: still pending, no host role, no audit row');

-- ===========================================================================
-- T-RBAC-04  Wrong caller → refused with the same error, no state change
-- ===========================================================================
select pg_temp.act_as('f0000000-0000-4000-8000-000000000003');
set local role authenticated;
select throws_ok($$ select public.approve_host_application('a5000000-0000-4000-8000-000000000003') $$,
  'P0002', 'Application not available', 'T-RBAC-04: a student cannot approve');
select throws_ok($$ select public.approve_host_application('a5000000-0000-4000-8000-0000000000ff') $$,
  'P0002', 'Application not available', 'T-RBAC-04: a non-existent application gives the identical error');
reset role;
select pg_temp.act_as('f0000000-0000-4000-8000-000000000004');
set local role authenticated;
select throws_ok($$ select public.approve_host_application('a5000000-0000-4000-8000-000000000004') $$,
  'P0002', 'Application not available', 'T-RBAC-04: UNCC moderator cannot approve a Test State application');
reset role;
select pg_temp.act_as('f0000000-0000-4000-8000-000000000005');
set local role authenticated;
select throws_ok($$ select public.reject_host_application('a5000000-0000-4000-8000-000000000003', 'no') $$,
  'P0002', 'Application not available', 'T-RBAC-04: Test State moderator cannot reject a UNCC application');
reset role;
select pg_temp.act_as('f0000000-0000-4000-8000-000000000009');
set local role authenticated;
select throws_ok($$ select public.approve_host_application('a5000000-0000-4000-8000-000000000003') $$,
  'P0002', 'Application not available', 'T-RBAC-04: a moderator cannot approve their own application');
reset role;
select pg_temp.act_as('f0000000-0000-4000-8000-000000000007');
set local role authenticated;
select throws_ok($$ select public.approve_host_application('a5000000-0000-4000-8000-000000000003') $$,
  'P0002', 'Application not available', 'T-RBAC-04: a suspended moderator cannot approve');
reset role;
select pg_temp.act_as('f0000000-0000-4000-8000-000000000008');
set local role authenticated;
select throws_ok($$ select public.approve_host_application('a5000000-0000-4000-8000-000000000003') $$,
  'P0002', 'Application not available', 'T-RBAC-04: an unverified moderator cannot approve');
select throws_ok($$ select public.reject_host_application('a5000000-0000-4000-8000-000000000003', 'no') $$,
  'P0002', 'Application not available', 'T-RBAC-04: an unverified moderator cannot reject');
reset role;
select pg_temp.act_as('f0000000-0000-4000-8000-000000000009');
set local role authenticated;
select throws_ok($$ select public.reject_host_application('a5000000-0000-4000-8000-000000000003', 'no') $$,
  'P0002', 'Application not available', 'T-RBAC-04: a moderator cannot reject their own application');
reset role;
select pg_temp.act_as('f0000000-0000-4000-8000-000000000003');
set local role authenticated;
select throws_ok($$ select public.reject_host_application('a5000000-0000-4000-8000-000000000003', 'no') $$,
  'P0002', 'Application not available', 'T-RBAC-04: a student cannot reject');
reset role;
select pg_temp.act_as('f0000000-0000-4000-8000-000000000007');
set local role authenticated;
select throws_ok($$ select public.reject_host_application('a5000000-0000-4000-8000-000000000003', 'no') $$,
  'P0002', 'Application not available', 'T-RBAC-04: a suspended moderator cannot reject');
reset role;
select is(
  (select count(*) from public.host_applications where id in ('a5000000-0000-4000-8000-000000000003', 'a5000000-0000-4000-8000-000000000004') and status = 'pending')
  + (select count(*) from public.user_roles where user_id in ('f0000000-0000-4000-8000-000000000009', 'f0000000-0000-4000-8000-00000000000c') and role = 'host')
  + (select count(*) from public.audit_log where target_id in ('a5000000-0000-4000-8000-000000000003', 'a5000000-0000-4000-8000-000000000004')),
  2::bigint, 'T-RBAC-04: both applications still pending, no role granted, no audit row');

select pg_temp.act_as('f0000000-0000-4000-8000-000000000006');
set local role authenticated;
select lives_ok($$ select public.approve_host_application('a5000000-0000-4000-8000-000000000003') $$,
  'T-RBAC-04 (control): an admin of another university can approve (admins: any university)');
reset role;
select is((select university_id from public.audit_log where target_id = 'a5000000-0000-4000-8000-000000000003'),
  (select id from public.universities where slug = 'unc-charlotte'),
  'T-RBAC-04: the admin''s audit row is scoped to the applicant''s university');

-- ===========================================================================
-- T-MOD-08  moderate_content: hide / remove / restore, reason required, audit row each time
-- ===========================================================================
select pg_temp.act_as('f0000000-0000-4000-8000-000000000004');
set local role authenticated;
select lives_ok($$ select public.moderate_content('event', 'e6000000-0000-4000-8000-000000000001', 'hide', 'Spam') $$,
  'T-MOD-08: moderator hides a UNCC event');
reset role;
select is((select moderation::text from public.events where id = 'e6000000-0000-4000-8000-000000000001'), 'hidden',
  'T-MOD-08: event is hidden');
select pg_temp.act_as('f0000000-0000-4000-8000-000000000004');
set local role authenticated;
select throws_ok($$ select public.moderate_content('event', 'e6000000-0000-4000-8000-000000000001', 'hide', 'again') $$,
  '55000', null, 'T-MOD-08: hiding hidden content is refused');
select lives_ok($$ select public.moderate_content('event', 'e6000000-0000-4000-8000-000000000001', 'restore', 'Reviewed, fine') $$,
  'T-MOD-08: moderator restores the hidden event');
select lives_ok($$ select public.moderate_content('event', 'e6000000-0000-4000-8000-000000000001', 'remove', 'Confirmed spam') $$,
  'T-MOD-08: moderator removes the event');
select throws_ok($$ select public.moderate_content('event', 'e6000000-0000-4000-8000-000000000001', 'restore', 'undo') $$,
  '55000', null, 'T-MOD-08: removed content cannot be restored in the app (D-047)');
select throws_ok($$ select public.moderate_content('event', 'e6000000-0000-4000-8000-000000000001', 'hide', 'downgrade') $$,
  '55000', null, 'T-MOD-08: removed content cannot be downgraded to hidden');
select lives_ok($$ select public.moderate_content('comment', 'c6000000-0000-4000-8000-000000000001', 'hide', 'Rude') $$,
  'T-MOD-08: moderator hides a comment on a UNCC event');
select throws_ok($$ select public.moderate_content('comment', 'c6000000-0000-4000-8000-000000000001', 'remove', '   ') $$,
  '22023', null, 'T-MOD-08: a reason is required');
select throws_ok($$ select public.moderate_content('event', 'e6000000-0000-4000-8000-000000000004', 'delete', 'x') $$,
  '22023', null, 'T-MOD-08: unknown action refused');
select throws_ok($$ select public.moderate_content('profile', 'e6000000-0000-4000-8000-000000000004', 'hide', 'x') $$,
  '22023', null, 'T-MOD-08: unknown target refused');
-- M4-02 (P021): NULL must not slip past NOT IN (a NULL target used to fall into the comment branch)
select throws_ok($$ select public.moderate_content(null, 'c6000000-0000-4000-8000-000000000004', 'hide', 'x') $$,
  '22023', null, 'T-MOD-08: NULL target refused (M4-02)');
select throws_ok($$ select public.moderate_content('event', 'e6000000-0000-4000-8000-000000000004', null, 'x') $$,
  '22023', null, 'T-MOD-08: NULL action refused (M4-02)');
reset role;
select is((select moderation::text from public.comments where id = 'c6000000-0000-4000-8000-000000000004'), 'visible',
  'T-MOD-08: the comment targeted with a NULL target is unchanged (M4-02)');
select is((select moderation::text from public.events where id = 'e6000000-0000-4000-8000-000000000001')
          || '|' || (select moderation::text from public.comments where id = 'c6000000-0000-4000-8000-000000000001'),
  'removed|hidden', 'T-MOD-08: final states: event removed, comment hidden');
select set_eq(
  $$ select action || ':' || target_table || ':' || coalesce(reason, '') from public.audit_log
     where target_id in ('e6000000-0000-4000-8000-000000000001', 'c6000000-0000-4000-8000-000000000001') $$,
  array['moderate_content:hide:events:Spam', 'moderate_content:restore:events:Reviewed, fine',
        'moderate_content:remove:events:Confirmed spam', 'moderate_content:hide:comments:Rude'],
  'T-MOD-08: one audit row per successful action, with its reason (refused actions leave none)');

-- ===========================================================================
-- T-SEC-07 (broadened, P020)  Moderators can't act on admin-owned or own content, nor on another university
-- ===========================================================================
select pg_temp.act_as('f0000000-0000-4000-8000-000000000004');
set local role authenticated;
select throws_ok($$ select public.moderate_content('event', 'e6000000-0000-4000-8000-000000000002', 'hide', 'x') $$,
  '42501', null, 'T-SEC-07: a moderator cannot moderate an admin''s content (D-048)');
select throws_ok($$ select public.moderate_content('event', 'e6000000-0000-4000-8000-000000000003', 'hide', 'x') $$,
  '42501', null, 'T-SEC-07: a moderator cannot moderate their own content (D-048)');
reset role;
select pg_temp.act_as('f0000000-0000-4000-8000-000000000005');
set local role authenticated;
select throws_ok($$ select public.moderate_content('event', 'e6000000-0000-4000-8000-000000000004', 'hide', 'x') $$,
  'P0002', 'Content not available', 'T-SEC-07: another university''s moderator cannot moderate UNCC content');
select throws_ok($$ select public.moderate_content('event', 'e6000000-0000-4000-8000-0000000000ff', 'hide', 'x') $$,
  'P0002', 'Content not available', 'T-SEC-07: non-existent content gives the identical error');
select throws_ok($$ select public.moderate_content('comment', 'c6000000-0000-4000-8000-000000000004', 'hide', 'x') $$,
  'P0002', 'Content not available', 'T-SEC-07: another university''s moderator cannot moderate a UNCC comment');
reset role;
select pg_temp.act_as('f0000000-0000-4000-8000-000000000004');
set local role authenticated;
select throws_ok($$ select public.moderate_content('comment', 'c6000000-0000-4000-8000-000000000002', 'hide', 'x') $$,
  '42501', null, 'T-SEC-07: a moderator cannot moderate their own comment (D-048)');
select throws_ok($$ select public.moderate_content('comment', 'c6000000-0000-4000-8000-000000000003', 'hide', 'x') $$,
  '42501', null, 'T-SEC-07: a moderator cannot moderate an admin''s comment (D-048)');
reset role;
select pg_temp.act_as('f0000000-0000-4000-8000-000000000008');
set local role authenticated;
select throws_ok($$ select public.moderate_content('event', 'e6000000-0000-4000-8000-000000000004', 'hide', 'x') $$,
  'P0002', 'Content not available', 'T-SEC-07: an unverified moderator cannot moderate an event');
select throws_ok($$ select public.moderate_content('comment', 'c6000000-0000-4000-8000-000000000004', 'hide', 'x') $$,
  'P0002', 'Content not available', 'T-SEC-07: an unverified moderator cannot moderate a comment');
reset role;
select pg_temp.act_as('f0000000-0000-4000-8000-000000000007');
set local role authenticated;
select throws_ok($$ select public.moderate_content('event', 'e6000000-0000-4000-8000-000000000004', 'hide', 'x') $$,
  'P0002', 'Content not available', 'T-SEC-07: a suspended moderator cannot moderate');
reset role;
select pg_temp.act_as('f0000000-0000-4000-8000-000000000003');
set local role authenticated;
select throws_ok($$ select public.moderate_content('event', 'e6000000-0000-4000-8000-000000000004', 'hide', 'x') $$,
  'P0002', 'Content not available', 'T-SEC-07: a student cannot moderate');
reset role;
select is((select count(*) from public.events where id in ('e6000000-0000-4000-8000-000000000002',
             'e6000000-0000-4000-8000-000000000003', 'e6000000-0000-4000-8000-000000000004') and moderation = 'visible'),
  3::bigint, 'T-SEC-07: none of those events changed');
select is((select count(*) from public.comments where id in ('c6000000-0000-4000-8000-000000000002',
             'c6000000-0000-4000-8000-000000000003', 'c6000000-0000-4000-8000-000000000004') and moderation = 'visible'),
  3::bigint, 'T-SEC-07: none of those comments changed');
select pg_temp.act_as('f0000000-0000-4000-8000-000000000006');
set local role authenticated;
select lives_ok($$ select public.moderate_content('event', 'e6000000-0000-4000-8000-000000000002', 'hide', 'Admin review') $$,
  'T-SEC-07 (control): an admin can moderate another admin''s content');
reset role;

-- ===========================================================================
-- T-MOD-07  Audit rows written by the RPCs stay append-only
-- ===========================================================================
select pg_temp.act_as('f0000000-0000-4000-8000-000000000004');
set local role authenticated;
select throws_ok($$ update public.audit_log set reason = 'tampered' where actor_id = 'f0000000-0000-4000-8000-000000000004' $$,
  '42501', null, 'T-MOD-07: the moderator cannot edit their own audit rows');
select throws_ok($$ delete from public.audit_log where actor_id = 'f0000000-0000-4000-8000-000000000004' $$,
  '42501', null, 'T-MOD-07: the moderator cannot delete their own audit rows');
select is((select count(*) from public.audit_log where actor_id = 'f0000000-0000-4000-8000-000000000004'), 6::bigint,
  'T-MOD-07: the moderator can read their 6 audit rows (approve, reject, hide, restore, remove, hide comment)');
reset role;

select * from finish();
rollback;
