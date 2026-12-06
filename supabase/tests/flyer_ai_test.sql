-- supabase/tests/flyer_ai_test.sql
-- AI flyer autofill quota (P027, migration 9): public.consume_extract_quota().
-- Test IDs (docs/traceability-matrix.md): T-AI-04 (students, non-host moderators, suspended,
-- unverified and status-less hosts refused; 21st extraction of the day refused), T-AI-05
-- (global budget: 201st extraction refused; manual entry still works), T-SEC-10 (no limit
-- argument; limits only from quota_limits), T-RBAC-01 (AI part: suspended host).
-- Runs in one transaction and rolls back. Independent of seed.sql; requires the reference
-- data installed by migration 1 (UNC Charlotte, its domains, categories) and the
-- quota_limits rows of migration 6 (extract: 20 per host per day, 200 per day globally).
--
-- Error contract: 42501 "Autofill not available" (not an active, non-suspended host) ·
-- CP004 daily limit (per host, or the global budget).
begin;
-- The hosted CLI session does not search the `extensions` schema (P028); pgTAP lives there.
set local search_path = public, extensions;
create extension if not exists pgtap with schema extensions;
select plan(29);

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
create function pg_temp.as_admin_sql() returns void language sql as $$
  select set_config('request.jwt.claims', '', true);
$$;
-- Extraction usage rows of one scope (a user id or 'global'), any day.
create function pg_temp.used(p_scope text) returns integer language sql as $$
  select coalesce(sum(count), 0)::integer from public.quota_usage where action = 'extract' and scope = p_scope;
$$;

-- ---------------------------------------------------------------------------
-- Fixtures
-- ---------------------------------------------------------------------------
select pg_temp.new_user('e0000000-0000-4000-8000-000000000001', 't-ai-h1@charlotte.edu');          -- H1 host (per-host cap)
select pg_temp.new_user('e0000000-0000-4000-8000-000000000002', 't-ai-s1@charlotte.edu');          -- S1 student
select pg_temp.new_user('e0000000-0000-4000-8000-000000000003', 't-ai-hs@charlotte.edu');          -- HS suspended host
select pg_temp.new_user('e0000000-0000-4000-8000-000000000004', 't-ai-hu@charlotte.edu', false);   -- HU unverified host
select pg_temp.new_user('e0000000-0000-4000-8000-000000000005', 't-ai-hn@charlotte.edu');          -- HN host, no account_status row
select pg_temp.new_user('e0000000-0000-4000-8000-000000000006', 't-ai-m1@charlotte.edu');          -- M1 moderator, not a host
select pg_temp.new_user('e0000000-0000-4000-8000-000000000007', 't-ai-h2@charlotte.edu');          -- H2 host (global cap)

insert into public.user_roles (user_id, role, university_id)
select x.uid, x.role::public.app_role, p.university_id
from (values ('e0000000-0000-4000-8000-000000000001'::uuid, 'host'),
             ('e0000000-0000-4000-8000-000000000003'::uuid, 'host'),
             ('e0000000-0000-4000-8000-000000000004'::uuid, 'host'),
             ('e0000000-0000-4000-8000-000000000005'::uuid, 'host'),
             ('e0000000-0000-4000-8000-000000000006'::uuid, 'moderator'),
             ('e0000000-0000-4000-8000-000000000007'::uuid, 'host')) as x(uid, role)
join public.profiles p on p.id = x.uid;

update public.account_status set suspended_at = now(), reason = 'test suspension'
 where user_id = 'e0000000-0000-4000-8000-000000000003';
delete from public.account_status where user_id = 'e0000000-0000-4000-8000-000000000005';

-- Start from a clean global counter for today (the suite rolls back; local only).
delete from public.quota_usage where action = 'extract';


-- ---------------------------------------------------------------------------
-- Function shape (SEC-07 checklist, T-SEC-10)
-- ---------------------------------------------------------------------------
select has_function('public', 'consume_extract_quota', array[]::text[],
  'consume_extract_quota() exists in public');
select is(pg_get_function_identity_arguments('public.consume_extract_quota'::regproc), '',
  'T-SEC-10: consume_extract_quota takes no argument (no limit, role or university can be supplied)');
select is((select prosecdef from pg_proc where oid = 'public.consume_extract_quota'::regproc), true,
  'consume_extract_quota is SECURITY DEFINER');
select is((select proconfig from pg_proc where oid = 'public.consume_extract_quota'::regproc), array['search_path=""'],
  'consume_extract_quota pins search_path to empty');
select is(has_function_privilege('anon', 'public.consume_extract_quota()', 'execute'), false,
  'anon cannot execute consume_extract_quota');
select is(has_function_privilege('authenticated', 'public.consume_extract_quota()', 'execute'), true,
  'authenticated can execute consume_extract_quota (the function checks the caller itself)');
select results_eq(
  $$ select per_user_daily, global_daily from public.quota_limits where action = 'extract' $$,
  $$ values (20, 200) $$,
  'T-SEC-10 / FR-25: extraction limits come from quota_limits: 20 per host per day, 200 globally');


-- ---------------------------------------------------------------------------
-- T-AI-04  Only active, non-suspended hosts may extract; nothing is counted otherwise
-- ---------------------------------------------------------------------------
select pg_temp.act_as('e0000000-0000-4000-8000-000000000002');
set local role authenticated;
select throws_ok($$ select public.consume_extract_quota() $$, '42501', 'Autofill not available',
  'T-AI-04: a student cannot extract');
reset role;

select pg_temp.act_as('e0000000-0000-4000-8000-000000000006');
set local role authenticated;
select throws_ok($$ select public.consume_extract_quota() $$, '42501', 'Autofill not available',
  'T-AI-04: a moderator without the host role cannot extract');
reset role;

select pg_temp.act_as('e0000000-0000-4000-8000-000000000003');
set local role authenticated;
select throws_ok($$ select public.consume_extract_quota() $$, '42501', 'Autofill not available',
  'T-AI-04 / T-RBAC-01 (AI part): a suspended host cannot extract');
reset role;

select pg_temp.act_as('e0000000-0000-4000-8000-000000000004');
set local role authenticated;
select throws_ok($$ select public.consume_extract_quota() $$, '42501', 'Autofill not available',
  'T-AI-04: an unverified host cannot extract');
reset role;

select pg_temp.act_as('e0000000-0000-4000-8000-000000000005');
set local role authenticated;
select throws_ok($$ select public.consume_extract_quota() $$, '42501', 'Autofill not available',
  'T-AI-04 / T-SEC-14: a host with no account_status row counts as suspended and cannot extract');
reset role;

select pg_temp.as_admin_sql();
select throws_ok($$ select public.consume_extract_quota() $$, '42501', 'Autofill not available',
  'T-AI-04: a database session with no user cannot extract');

select is((select count(*)::integer from public.quota_usage where action = 'extract'), 0,
  'T-AI-04: refused callers consumed nothing (no per-user or global usage rows)');

-- Per-host cap: 20 succeed, the 21st is refused.
select pg_temp.act_as('e0000000-0000-4000-8000-000000000001');
set local role authenticated;
select lives_ok($$ select public.consume_extract_quota() from generate_series(1, 20) $$,
  'T-AI-04: a host can extract 20 times in one day');
select throws_ok($$ select public.consume_extract_quota() $$, 'CP004', null,
  'T-AI-04 / US-15 AC6: the host''s 21st extraction today is refused');
reset role;
select pg_temp.as_admin_sql();
select is(pg_temp.used('e0000000-0000-4000-8000-000000000001'), 20,
  'T-AI-04: the host''s counter stops at 20 (the refused call is not counted)');
select is(pg_temp.used('global'), 20,
  'T-AI-04: the global counter counts the 20 successful extractions only');
select is((select day from public.quota_usage where action = 'extract' and scope = 'e0000000-0000-4000-8000-000000000001'),
          (now() at time zone 'America/New_York')::date,
  'FR-25: the per-host day is the university''s local date (resets at midnight Eastern)');
select is((select day from public.quota_usage where action = 'extract' and scope = 'global'),
          (now() at time zone 'UTC')::date,
  'FR-25: the global day is the UTC date');


-- ---------------------------------------------------------------------------
-- T-AI-05  Global daily budget (200 across all hosts)
-- ---------------------------------------------------------------------------
-- Fixture: 199 used today by other hosts.
update public.quota_usage set count = 199 where action = 'extract' and scope = 'global';

select pg_temp.act_as('e0000000-0000-4000-8000-000000000007');
set local role authenticated;
select lives_ok($$ select public.consume_extract_quota() $$,
  'T-AI-05 (control): the 200th extraction of the day across all hosts is accepted');
select throws_ok($$ select public.consume_extract_quota() $$, 'CP004', null,
  'T-AI-05: the 201st extraction of the day across all hosts is refused');
reset role;
select pg_temp.as_admin_sql();
select is(pg_temp.used('global'), 200, 'T-AI-05: the global counter stops at 200');
select is(pg_temp.used('e0000000-0000-4000-8000-000000000007'), 1,
  'T-AI-05: a call refused by the global budget does not use up the host''s own quota');

-- A host with nothing used today is refused too while the global budget is spent.
select pg_temp.act_as('e0000000-0000-4000-8000-000000000001');
delete from public.quota_usage where action = 'extract' and scope = 'e0000000-0000-4000-8000-000000000001';
set local role authenticated;
select throws_ok($$ select public.consume_extract_quota() $$, 'CP004', null,
  'T-AI-05: a fresh host is refused once the global budget is spent');
reset role;
select pg_temp.as_admin_sql();
select is(pg_temp.used('e0000000-0000-4000-8000-000000000001'), 0,
  'T-AI-05: that refused call left no per-host usage behind (one atomic statement)');

-- Manual entry still works: the extraction budget never blocks creating an event.
select pg_temp.act_as('e0000000-0000-4000-8000-000000000007');
set local role authenticated;
select lives_ok($$ insert into public.events (title, category_id, starts_at, ends_at, event_type, meeting_url, visibility)
                   values ('Typed by hand', (select id from public.categories where name = 'Tech'),
                           now() + interval '2 days', now() + interval '2 days 1 hour', 'online',
                           'https://meet.example/manual', 'open') $$,
  'T-AI-05 / NFR-12: with the extraction budget spent, the host can still publish an event manually');
reset role;


-- ---------------------------------------------------------------------------
-- Limits can't be changed by API roles (SEC-07)
-- ---------------------------------------------------------------------------
select pg_temp.act_as('e0000000-0000-4000-8000-000000000001');
set local role authenticated;
select throws_ok($$ update public.quota_limits set per_user_daily = 1000 where action = 'extract' $$, '42501', null,
  'T-SEC-10: a host cannot raise the extraction limit');
select throws_ok($$ delete from public.quota_usage where action = 'extract' $$, '42501', null,
  'T-SEC-10: a host cannot reset the extraction counters');
reset role;

select * from finish();
rollback;
