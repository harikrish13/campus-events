-- supabase/tests/feed_test.sql
-- Feed, search, likes and saves (P025).
-- Test IDs (docs/traceability-matrix.md): T-EVT-02 (feed part), T-EVT-05, T-EVT-06, T-ISO-03,
-- T-SOC-02 (like/save part), T-SOC-04 (D-063). Decisions: D-060 (list_events is SECURITY
-- INVOKER: RLS decides), D-061 (no new likes/saves on cancelled events; D-024 still applies).
-- Runs in one transaction and rolls back. Independent of seed.sql: fixture titles carry the
-- unique words "zqxfeed" / "zqxpage" / "zqxdesc", and assertions filter on them.
-- Fixture rows are inserted as postgres (fixed ids); API-role writes use only granted
-- columns (CLAUDE.md conventions).
begin;
-- The hosted CLI session does not search the `extensions` schema (P028); pgTAP lives there.
set local search_path = public, extensions;
create extension if not exists pgtap with schema extensions;
select plan(47);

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

select pg_temp.new_user('a7000000-0000-4000-8000-000000000001', 't-fd-h1@charlotte.edu');          -- H1 UNCC host
select pg_temp.new_user('a7000000-0000-4000-8000-000000000002', 't-fd-s1@charlotte.edu');          -- S1 UNCC student
select pg_temp.new_user('a7000000-0000-4000-8000-000000000003', 't-fd-ot@test-state.example');     -- OT other university
select pg_temp.new_user('a7000000-0000-4000-8000-000000000004', 't-fd-mod@charlotte.edu');         -- M1 UNCC moderator
select pg_temp.new_user('a7000000-0000-4000-8000-000000000005', 't-fd-ss@charlotte.edu');          -- SS suspended UNCC student
select pg_temp.new_user('a7000000-0000-4000-8000-000000000006', 't-fd-s2@charlotte.edu');          -- S2 UNCC student

insert into public.user_roles (user_id, role, university_id)
select x.uid, x.role::public.app_role, p.university_id
from (values ('a7000000-0000-4000-8000-000000000001'::uuid, 'host'),
             ('a7000000-0000-4000-8000-000000000004'::uuid, 'moderator')) as x(uid, role)
join public.profiles p on p.id = x.uid;
update public.account_status set suspended_at = now() where user_id = 'a7000000-0000-4000-8000-000000000005';

-- Named events (H1, UNCC)
insert into public.events (id, host_id, university_id, title, description, category_id, starts_at, ends_at,
                           event_type, lat, lng, visibility, status, moderation)
select x.id, 'a7000000-0000-4000-8000-000000000001', u.id, x.title, x.descr,
       (select id from public.categories where name = x.cat), now() + x.starts, now() + x.ends,
       'in_person', u.center_lat, u.center_lng, x.vis::public.event_visibility, 'published', x.mod::public.moderation_state
from (values
  ('b7000000-0000-4000-8000-000000000001'::uuid, 'zqxfeed open talk',        '',                   'Tech',   interval '1 day',    interval '1 day 2 hours', 'open',        'visible'),  -- OPEN1
  ('b7000000-0000-4000-8000-000000000002'::uuid, 'zqxfeed campus workshop',  '',                   'Career', interval '2 days',   interval '2 days 2 hours','campus_only', 'visible'),  -- CAMPUS
  ('b7000000-0000-4000-8000-000000000003'::uuid, 'zqxfeed ongoing',          '',                   'Tech',   interval '-1 hour',  interval '1 hour',        'open',        'visible'),  -- ONGOING
  ('b7000000-0000-4000-8000-000000000004'::uuid, 'zqxfeed ended',            '',                   'Tech',   interval '-3 hours', interval '-1 hour',       'open',        'visible'),  -- ENDED
  ('b7000000-0000-4000-8000-000000000005'::uuid, 'zqxfeed cancelled',        '',                   'Tech',   interval '1 day',    interval '1 day 1 hour',  'open',        'visible'),  -- CANC
  ('b7000000-0000-4000-8000-000000000006'::uuid, 'zqxfeed hidden',           '',                   'Tech',   interval '1 day',    interval '1 day 1 hour',  'open',        'hidden'),   -- HIDDEN
  ('b7000000-0000-4000-8000-000000000007'::uuid, 'Plain title',              'has zqxdesc inside', 'Tech',   interval '3 days',   interval '3 days 1 hour', 'open',        'visible'),  -- DESC
  ('b7000000-0000-4000-8000-000000000008'::uuid, 'Will be cancelled',        '',                   'Tech',   interval '4 days',   interval '4 days 1 hour', 'open',        'visible')   -- CANC2
) as x(id, title, descr, cat, starts, ends, vis, mod)
cross join public.universities u where u.slug = 'unc-charlotte';
update public.events set status = 'cancelled' where id = 'b7000000-0000-4000-8000-000000000005';

-- 55 page events; groups of 3 share a start time (ties are broken by id).
insert into public.events (host_id, university_id, title, category_id, starts_at, ends_at, event_type, meeting_url, visibility)
select 'a7000000-0000-4000-8000-000000000001', u.id, 'zqxpage ' || g, (select id from public.categories where name = 'Tech'),
       date_trunc('minute', now()) + interval '5 days' + make_interval(mins => g / 3),
       date_trunc('minute', now()) + interval '5 days 1 hour' + make_interval(mins => g / 3),
       'online', 'https://meet.example/p' || g, 'open'
from generate_series(1, 55) g cross join public.universities u where u.slug = 'unc-charlotte';

-- Likes/saves made before CANC2 was cancelled; OT's save on CAMPUS "from when it was open".
insert into public.event_likes (user_id, event_id) values
  ('a7000000-0000-4000-8000-000000000002', 'b7000000-0000-4000-8000-000000000008'),
  ('a7000000-0000-4000-8000-000000000005', 'b7000000-0000-4000-8000-000000000008');
insert into public.event_saves (user_id, event_id) values
  ('a7000000-0000-4000-8000-000000000003', 'b7000000-0000-4000-8000-000000000002');
update public.events set status = 'cancelled' where id = 'b7000000-0000-4000-8000-000000000008';

-- ===========================================================================
-- D-060  list_events runs as the caller (RLS decides), pinned search_path, no anon
-- ===========================================================================
select is((select prosecdef from pg_proc where oid = 'public.list_events'::regproc), false,
  'D-060: list_events is SECURITY INVOKER (row visibility comes from RLS)');
select ok((select 'search_path=""' = any(proconfig) from pg_proc where oid = 'public.list_events'::regproc),
  'D-060: list_events pins search_path to empty');
select is(has_function_privilege('anon', 'public.list_events'::regproc, 'execute'), false,
  'D-060: anon cannot call list_events');

-- ===========================================================================
-- T-EVT-02 (feed part)  Upcoming + ongoing only; cancelled, hidden and ended excluded — for everyone
-- ===========================================================================
select pg_temp.act_as('a7000000-0000-4000-8000-000000000002');
set local role authenticated;
select set_eq($$ select id from public.list_events('zqxfeed') $$,
  array['b7000000-0000-4000-8000-000000000001', 'b7000000-0000-4000-8000-000000000002', 'b7000000-0000-4000-8000-000000000003']::uuid[],
  'T-EVT-02: a UNCC student gets the open, campus-only and ongoing events — not ended, cancelled or hidden ones');
select results_eq($$ select id from public.list_events('zqxfeed') $$,
  array['b7000000-0000-4000-8000-000000000003', 'b7000000-0000-4000-8000-000000000001', 'b7000000-0000-4000-8000-000000000002']::uuid[],
  'T-EVT-05: ordered by start time (the ongoing event first)');
reset role;
select pg_temp.act_as('a7000000-0000-4000-8000-000000000001');
set local role authenticated;
select set_eq($$ select id from public.list_events('zqxfeed') $$,
  array['b7000000-0000-4000-8000-000000000001', 'b7000000-0000-4000-8000-000000000002', 'b7000000-0000-4000-8000-000000000003']::uuid[],
  'T-EVT-02: the host''s own cancelled and hidden events stay out of the feed (they are in My events)');
reset role;
select pg_temp.act_as('a7000000-0000-4000-8000-000000000004');
set local role authenticated;
select set_eq($$ select id from public.list_events('zqxfeed') $$,
  array['b7000000-0000-4000-8000-000000000001', 'b7000000-0000-4000-8000-000000000002', 'b7000000-0000-4000-8000-000000000003']::uuid[],
  'T-EVT-02: a moderator''s feed excludes hidden events too');
reset role;

-- ===========================================================================
-- T-ISO-03  Another university's user: no campus-only rows through list_events, saves or search
-- ===========================================================================
select pg_temp.act_as('a7000000-0000-4000-8000-000000000003');
set local role authenticated;
select set_eq($$ select id from public.list_events('zqxfeed') $$,
  array['b7000000-0000-4000-8000-000000000001', 'b7000000-0000-4000-8000-000000000003']::uuid[],
  'T-ISO-03: another university''s user gets only the open events');
select is((select count(*) from public.list_events(null, null, null, null, null, null, 50)
           where visibility = 'campus_only' and university_id <> private.current_university()), 0::bigint,
  'T-ISO-03: no campus-only event of another university anywhere in a full page of the feed');
select is((select count(*) from public.event_saves where event_id = 'b7000000-0000-4000-8000-000000000002'), 0::bigint,
  'T-ISO-03: their old save of the campus-only event is not returned');
select is((select count(*) from public.event_saves s join public.events e on e.id = s.event_id
           where e.visibility = 'campus_only' and e.university_id <> private.current_university()), 0::bigint,
  'T-ISO-03: their Saved list contains no campus-only event of another university');
reset role;

-- ===========================================================================
-- T-EVT-06  Keyword (title or description, case-insensitive, literal) + category + date range combine
-- ===========================================================================
select pg_temp.act_as('a7000000-0000-4000-8000-000000000002');
set local role authenticated;
select set_eq($$ select id from public.list_events('ZQXFEED CAMPUS') $$,
  array['b7000000-0000-4000-8000-000000000002']::uuid[], 'T-EVT-06: keyword matches the title, case-insensitively');
select set_eq($$ select id from public.list_events('zqxdesc') $$,
  array['b7000000-0000-4000-8000-000000000007']::uuid[], 'T-EVT-06: keyword matches the description');
select set_eq($$ select id from public.list_events('zqxfeed', (select id from public.categories where name = 'Career')) $$,
  array['b7000000-0000-4000-8000-000000000002']::uuid[], 'T-EVT-06: keyword + category combine');
select set_eq($$ select id from public.list_events('zqxfeed', null, now() + interval '23 hours', now() + interval '25 hours') $$,
  array['b7000000-0000-4000-8000-000000000001']::uuid[], 'T-EVT-06: keyword + date range combine (start within the range)');
select is_empty($$ select id from public.list_events('zqxfeed', (select id from public.categories where name = 'Career'),
                                                     now() + interval '23 hours', now() + interval '25 hours') $$,
  'T-EVT-06: category AND date range must both match (Career is not on that day)');
select is_empty($$ select id from public.list_events('zqx%feed') $$, 'T-EVT-06: % in the keyword is literal, not a wildcard');
select is_empty($$ select id from public.list_events('zqxfee_') $$, 'T-EVT-06: _ in the keyword is literal, not a wildcard');
select ok(exists (select 1 from public.list_events('   ', null, now() + interval '23 hours', now() + interval '25 hours')
                  where id = 'b7000000-0000-4000-8000-000000000001'),
  'T-EVT-06: a blank keyword means no keyword filter');

-- ===========================================================================
-- T-EVT-05  20 per page, ordered by (starts_at, id), keyset pages never overlap or skip
-- ===========================================================================
select is((select count(*) from public.list_events('zqxpage')), 20::bigint, 'T-EVT-05: 20 events per page by default');
select ok((select array_agg(id order by ordinality) from public.list_events('zqxpage') with ordinality)
          = (select array_agg(id order by starts_at, id) from public.list_events('zqxpage')),
  'T-EVT-05: rows come back ordered by (starts_at, id)');
select ok((select count(*) > 0 from (select starts_at from public.list_events('zqxpage', p_limit => 50)
                                     group by starts_at having count(*) = 3) t),
  'T-EVT-05: the fixture has equal start times (so the id tie-break is exercised)');
select is((
  with p1 as (select starts_at, id from public.list_events('zqxpage')),
       l1 as (select starts_at, id from p1 order by starts_at desc, id desc limit 1),
       p2 as (select e.starts_at, e.id from l1, public.list_events('zqxpage', null, null, null, l1.starts_at, l1.id) e),
       l2 as (select starts_at, id from p2 order by starts_at desc, id desc limit 1),
       p3 as (select e.starts_at, e.id from l2, public.list_events('zqxpage', null, null, null, l2.starts_at, l2.id) e)
  select (select count(*) from p1) || '|' || (select count(*) from p2) || '|' || (select count(*) from p3) || '|'
         || (select count(distinct id) from (select id from p1 union all select id from p2 union all select id from p3) u)),
  '20|20|15|55', 'T-EVT-05: three pages of 20, 20, 15 cover all 55 events exactly once');
select is((
  with p1 as (select starts_at, id from public.list_events('zqxpage')),
       l1 as (select starts_at, id from p1 order by starts_at desc, id desc limit 1)
  select count(*) from l1, public.list_events('zqxpage', null, null, null, l1.starts_at, l1.id) e
  where e.id in (select id from p1)), 0::bigint, 'T-EVT-05: page 2 shares no event with page 1');
select is((select count(*) from public.list_events('zqxpage', p_limit => 1000)), 50::bigint, 'T-EVT-05: page size is capped at 50');
select is((select count(*) from public.list_events('zqxpage', p_limit => 0)), 1::bigint, 'T-EVT-05: page size is at least 1');
reset role;

-- ===========================================================================
-- T-SOC-02 + D-061  One like/save per user; not on invisible or cancelled events; unlike still works
-- ===========================================================================
select pg_temp.act_as('a7000000-0000-4000-8000-000000000002');
set local role authenticated;
select lives_ok($$ insert into public.event_likes (event_id) values ('b7000000-0000-4000-8000-000000000001') $$,
  'T-SOC-02: a student likes a visible event');
select throws_ok($$ insert into public.event_likes (event_id) values ('b7000000-0000-4000-8000-000000000001') $$,
  '23505', null, 'T-SOC-02: a second like by the same user is refused (one row)');
select lives_ok($$ insert into public.event_saves (event_id) values ('b7000000-0000-4000-8000-000000000001') $$,
  'T-SOC-02: a student saves a visible event');
select throws_ok($$ insert into public.event_saves (event_id) values ('b7000000-0000-4000-8000-000000000001') $$,
  '23505', null, 'T-SOC-02: a second save by the same user is refused (one row)');
select throws_ok($$ insert into public.event_likes (event_id) values ('b7000000-0000-4000-8000-000000000005') $$,
  'CP007', null, 'D-061: no new like on a cancelled event');
select throws_ok($$ insert into public.event_saves (event_id) values ('b7000000-0000-4000-8000-000000000005') $$,
  'CP007', null, 'D-061: no new save on a cancelled event');
select lives_ok($$ delete from public.event_likes where event_id = 'b7000000-0000-4000-8000-000000000008' $$,
  'D-061: unliking a cancelled event still works');
reset role;
select is((select count(*) from public.event_likes where event_id = 'b7000000-0000-4000-8000-000000000008'
           and user_id = 'a7000000-0000-4000-8000-000000000002'), 0::bigint, 'D-061: the like on the cancelled event is gone');
select pg_temp.act_as('a7000000-0000-4000-8000-000000000003');
set local role authenticated;
select throws_ok($$ insert into public.event_likes (event_id) values ('b7000000-0000-4000-8000-000000000002') $$,
  '42501', null, 'T-SOC-02: another university''s user cannot like a campus-only event');
reset role;
select pg_temp.act_as('a7000000-0000-4000-8000-000000000006');
set local role authenticated;
select lives_ok($$ insert into public.event_likes (event_id) values ('b7000000-0000-4000-8000-000000000001') $$,
  'T-SOC-02: a second student likes the same event');
reset role;

-- ===========================================================================
-- T-SOC-04 (D-063)  like_count: maintained by trigger, not client-writable, hidden with the event
-- ===========================================================================
select is((select like_count from public.events where id = 'b7000000-0000-4000-8000-000000000001'), 2,
  'T-SOC-04: two likes → like_count 2');
select pg_temp.act_as('a7000000-0000-4000-8000-000000000002');
set local role authenticated;
select lives_ok($$ delete from public.event_likes where event_id = 'b7000000-0000-4000-8000-000000000001' $$,
  'T-SOC-04: the student unlikes');
reset role;
select is((select like_count from public.events where id = 'b7000000-0000-4000-8000-000000000001'), 1,
  'T-SOC-04: unlike → like_count 1');
select is((select like_count from public.events where id = 'b7000000-0000-4000-8000-000000000008'), 1,
  'T-SOC-04: the cancelled event''s count dropped with the unlike (SS''s like remains)');
select pg_temp.act_as('a7000000-0000-4000-8000-000000000005');
set local role authenticated;
select lives_ok($$ delete from public.event_likes where event_id = 'b7000000-0000-4000-8000-000000000008' $$,
  'D-024: a suspended user''s unlike raises nothing but is filtered by RLS');
reset role;
select is((select count(*) from public.event_likes where user_id = 'a7000000-0000-4000-8000-000000000005'), 1::bigint,
  'D-024 / D-061: a suspended user still cannot unlike');
select pg_temp.act_as('a7000000-0000-4000-8000-000000000001');
set local role authenticated;
select throws_ok($$ update public.events set like_count = 999 where id = 'b7000000-0000-4000-8000-000000000001' $$,
  '42501', null, 'T-SOC-04: even the host cannot write like_count');
select throws_ok($$ insert into public.events (title, category_id, starts_at, ends_at, event_type, meeting_url, visibility, like_count)
                    values ('Fake popular', (select id from public.categories where name = 'Tech'), now() + interval '1 day',
                            now() + interval '1 day 1 hour', 'online', 'https://meet.example/fake', 'open', 1000) $$,
  '42501', null, 'T-SOC-04: like_count cannot be supplied on insert');
reset role;
select pg_temp.act_as('a7000000-0000-4000-8000-000000000002');
set local role authenticated;
select is((select like_count from public.events where id = 'b7000000-0000-4000-8000-000000000001'), 1,
  'T-SOC-04 (control): a user who can see the event reads its like count');
select is((select like_count from public.events where id = 'b7000000-0000-4000-8000-000000000006'), null::integer,
  'T-SOC-04: a hidden event''s like count is not readable');
reset role;
select pg_temp.act_as('a7000000-0000-4000-8000-000000000003');
set local role authenticated;
select is((select like_count from public.events where id = 'b7000000-0000-4000-8000-000000000002'), null::integer,
  'T-SOC-04: another university''s user cannot read a campus-only event''s like count');
reset role;

select * from finish();
rollback;
