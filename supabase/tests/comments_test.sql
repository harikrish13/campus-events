-- supabase/tests/comments_test.sql
-- Q&A comments and host replies (P026).
-- Test IDs (docs/traceability-matrix.md): T-SOC-01, T-SEC-05, T-DATA-02 (+ M1-04 same error),
-- T-ISO-02 (comments re-check), T-SOC-05 (D-064 cancelled events, D-065 replies under hidden
-- questions), T-MOD-01 / T-MOD-03 (comments), T-CON-02 (real trigger), T-SEC-04 (body only),
-- T-DATA-04 (D-045 extension). Also the P026 fix of the P025 like oracle on cancelled events.
-- Runs in one transaction and rolls back. Independent of seed.sql. Fixtures are inserted as
-- postgres with no JWT claims (fixed ids); API-role writes use only granted columns.
-- Error contract: P0002 "Question not available" (every invalid reply, M1-04) · CP001 blocked
-- words · CP004 daily limit · CP005 too fast · CP007 cancelled event · CP008 question can't be
-- deleted while a reply under it is hidden/removed (D-045).
begin;
-- The hosted CLI session does not search the `extensions` schema (P028); pgTAP lives there.
set local search_path = public, extensions;
create extension if not exists pgtap with schema extensions;
select plan(47);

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
create function pg_temp.no_user() returns void language sql as $$
  select set_config('request.jwt.claims', '', true);
$$;
-- Transaction time is frozen in a test, so a second successful comment by the same user would
-- always hit the 10 s burst limit; tests that aren't about the burst clear it first.
create function pg_temp.reset_burst(p_id uuid) returns void language sql as $$
  delete from public.burst_usage where user_id = p_id;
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

select pg_temp.new_user('a8000000-0000-4000-8000-000000000001', 't-cm-h1@charlotte.edu');        -- H1 host of EV1, EVC, EVX, EVCC
select pg_temp.new_user('a8000000-0000-4000-8000-000000000002', 't-cm-h2@charlotte.edu');        -- H2 host of EV2
select pg_temp.new_user('a8000000-0000-4000-8000-000000000003', 't-cm-s1@charlotte.edu');        -- S1 student
select pg_temp.new_user('a8000000-0000-4000-8000-000000000004', 't-cm-s2@charlotte.edu');        -- S2 student
select pg_temp.new_user('a8000000-0000-4000-8000-000000000005', 't-cm-ot@test-state.example');   -- OT other university
select pg_temp.new_user('a8000000-0000-4000-8000-000000000006', 't-cm-mod@charlotte.edu');       -- M1 UNCC moderator
insert into public.user_roles (user_id, role, university_id)
select x.uid, x.role::public.app_role, p.university_id
from (values ('a8000000-0000-4000-8000-000000000001'::uuid, 'host'), ('a8000000-0000-4000-8000-000000000002'::uuid, 'host'),
             ('a8000000-0000-4000-8000-000000000006'::uuid, 'moderator')) as x(uid, role)
join public.profiles p on p.id = x.uid;
insert into public.blocked_terms (term) values ('blorp'), ('spamz');

insert into public.events (id, host_id, university_id, title, category_id, starts_at, ends_at, event_type, meeting_url, visibility)
select x.id, x.host, u.id, x.title, (select id from public.categories where name = 'Tech'),
       now() + interval '1 day', now() + interval '1 day 1 hour', 'online', 'https://meet.example/c', x.vis::public.event_visibility
from (values ('b8000000-0000-4000-8000-000000000001'::uuid, 'a8000000-0000-4000-8000-000000000001'::uuid, 'EV1', 'open'),
             ('b8000000-0000-4000-8000-000000000002'::uuid, 'a8000000-0000-4000-8000-000000000002'::uuid, 'EV2', 'open'),
             ('b8000000-0000-4000-8000-000000000003'::uuid, 'a8000000-0000-4000-8000-000000000001'::uuid, 'EVC campus', 'campus_only'),
             ('b8000000-0000-4000-8000-000000000004'::uuid, 'a8000000-0000-4000-8000-000000000001'::uuid, 'EVX to cancel', 'open'),
             ('b8000000-0000-4000-8000-000000000005'::uuid, 'a8000000-0000-4000-8000-000000000001'::uuid, 'EVCC campus to cancel', 'campus_only'))
     as x(id, host, title, vis)
cross join public.universities u where u.slug = 'unc-charlotte';

-- Questions (top-level), then replies (separate statements: a reply's parent must exist first).
insert into public.comments (id, event_id, author_id, body, moderation) values
  ('c8000000-0000-4000-8000-000000000001', 'b8000000-0000-4000-8000-000000000001', 'a8000000-0000-4000-8000-000000000003', 'Q1 is it beginner friendly?', 'visible'),  -- Q1
  ('c8000000-0000-4000-8000-000000000002', 'b8000000-0000-4000-8000-000000000002', 'a8000000-0000-4000-8000-000000000003', 'Q2 on EV2', 'visible'),                   -- Q2 (other event)
  ('c8000000-0000-4000-8000-000000000003', 'b8000000-0000-4000-8000-000000000001', 'a8000000-0000-4000-8000-000000000004', 'QH hidden question', 'hidden'),           -- QH
  ('c8000000-0000-4000-8000-000000000005', 'b8000000-0000-4000-8000-000000000003', 'a8000000-0000-4000-8000-000000000003', 'QC campus question', 'visible'),          -- QC
  ('c8000000-0000-4000-8000-000000000006', 'b8000000-0000-4000-8000-000000000004', 'a8000000-0000-4000-8000-000000000003', 'QX on the event to cancel', 'visible'),   -- QX
  ('c8000000-0000-4000-8000-000000000007', 'b8000000-0000-4000-8000-000000000001', 'a8000000-0000-4000-8000-000000000004', 'QV will be hidden', 'visible'),           -- QV
  ('c8000000-0000-4000-8000-000000000009', 'b8000000-0000-4000-8000-000000000001', 'a8000000-0000-4000-8000-000000000003', 'QD reply will be hidden', 'visible'),     -- QD
  ('c8000000-0000-4000-8000-00000000000b', 'b8000000-0000-4000-8000-000000000001', 'a8000000-0000-4000-8000-000000000003', 'QF reply will be removed', 'visible'),    -- QF
  ('c8000000-0000-4000-8000-00000000000d', 'b8000000-0000-4000-8000-000000000001', 'a8000000-0000-4000-8000-000000000003', 'QE reply stays visible', 'visible');     -- QE
insert into public.comments (id, event_id, author_id, parent_comment_id, body) values
  ('c8000000-0000-4000-8000-000000000004', 'b8000000-0000-4000-8000-000000000001', 'a8000000-0000-4000-8000-000000000001', 'c8000000-0000-4000-8000-000000000001', 'R0 yes'),         -- R0
  ('c8000000-0000-4000-8000-000000000008', 'b8000000-0000-4000-8000-000000000001', 'a8000000-0000-4000-8000-000000000001', 'c8000000-0000-4000-8000-000000000007', 'RH quoting QV'),  -- RH
  ('c8000000-0000-4000-8000-00000000000a', 'b8000000-0000-4000-8000-000000000001', 'a8000000-0000-4000-8000-000000000001', 'c8000000-0000-4000-8000-000000000009', 'RD'),             -- RD
  ('c8000000-0000-4000-8000-00000000000c', 'b8000000-0000-4000-8000-000000000001', 'a8000000-0000-4000-8000-000000000001', 'c8000000-0000-4000-8000-00000000000b', 'RF'),             -- RF
  ('c8000000-0000-4000-8000-00000000000e', 'b8000000-0000-4000-8000-000000000001', 'a8000000-0000-4000-8000-000000000001', 'c8000000-0000-4000-8000-00000000000d', 'RE');            -- RE
update public.events set status = 'cancelled' where id in ('b8000000-0000-4000-8000-000000000004', 'b8000000-0000-4000-8000-000000000005');

-- ===========================================================================
-- T-SEC-05  is_host_reply is computed by the database and can't be supplied
-- ===========================================================================
select pg_temp.act_as('a8000000-0000-4000-8000-000000000001');
set local role authenticated;
select lives_ok($$ insert into public.comments (event_id, parent_comment_id, body)
                   values ('b8000000-0000-4000-8000-000000000001', 'c8000000-0000-4000-8000-000000000001', 'Host answer') $$,
  'T-SEC-05: the event''s host replies to a visible question (parent_comment_id is insertable now)');
reset role;
select is((select is_host_reply from public.comments where body = 'Host answer'), true, 'T-SEC-05: the host''s reply is marked is_host_reply');
select pg_temp.act_as('a8000000-0000-4000-8000-000000000004');
set local role authenticated;
select lives_ok($$ insert into public.comments (event_id, body) values ('b8000000-0000-4000-8000-000000000001', 'Student question two') $$,
  'T-SEC-05 (control): a student asks a question');
reset role;
select is((select is_host_reply from public.comments where body = 'Student question two'), false, 'T-SEC-05: a student''s comment is not a host reply');
select pg_temp.act_as('a8000000-0000-4000-8000-000000000004');
set local role authenticated;
select throws_ok($$ insert into public.comments (event_id, body, is_host_reply) values ('b8000000-0000-4000-8000-000000000001', 'Fake host', true) $$,
  '42501', null, 'T-SEC-05: is_host_reply cannot be supplied');

-- ===========================================================================
-- T-SOC-01 / T-DATA-02  Reply rules — every invalid reply gets the SAME error (M1-04)
-- ===========================================================================
select throws_ok($$ insert into public.comments (event_id, parent_comment_id, body)
                    values ('b8000000-0000-4000-8000-000000000001', 'c8000000-0000-4000-8000-000000000001', 'Not the host') $$,
  'P0002', 'Question not available', 'T-SOC-01: a student (not the event''s host) cannot reply');
reset role;
select pg_temp.act_as('a8000000-0000-4000-8000-000000000001');
set local role authenticated;
select throws_ok($$ insert into public.comments (event_id, parent_comment_id, body)
                    values ('b8000000-0000-4000-8000-000000000001', 'c8000000-0000-4000-8000-000000000002', 'Cross-event') $$,
  'P0002', 'Question not available', 'T-DATA-02: a reply to another event''s comment is rejected');
select throws_ok($$ insert into public.comments (event_id, parent_comment_id, body)
                    values ('b8000000-0000-4000-8000-000000000001', 'c8000000-0000-4000-8000-000000000004', 'Reply to a reply') $$,
  'P0002', 'Question not available', 'T-DATA-02: a reply to a reply is rejected (one level only)');
select throws_ok($$ insert into public.comments (event_id, parent_comment_id, body)
                    values ('b8000000-0000-4000-8000-000000000001', 'c8000000-0000-4000-8000-000000000003', 'To hidden') $$,
  'P0002', 'Question not available', 'T-DATA-02: a reply to a hidden question is rejected');
select throws_ok($$ insert into public.comments (event_id, parent_comment_id, body)
                    values ('b8000000-0000-4000-8000-000000000001', 'c8000000-0000-4000-8000-0000000000ff', 'To nothing') $$,
  'P0002', 'Question not available', 'T-DATA-02 / M1-04: a non-existent parent gives the identical error (no existence oracle)');
reset role;
select pg_temp.act_as('a8000000-0000-4000-8000-000000000002');
set local role authenticated;
select throws_ok($$ insert into public.comments (event_id, parent_comment_id, body)
                    values ('b8000000-0000-4000-8000-000000000001', 'c8000000-0000-4000-8000-000000000001', 'Other host') $$,
  'P0002', 'Question not available', 'T-SOC-01: a host of ANOTHER event cannot reply here');
reset role;
select is((select count(*) from public.comments where parent_comment_id = 'c8000000-0000-4000-8000-000000000001'), 2::bigint,
  'T-DATA-02: only the valid replies exist under Q1');

-- ===========================================================================
-- T-ISO-02 (comments)  Another university: campus-only event → uniform 42501
-- ===========================================================================
select pg_temp.act_as('a8000000-0000-4000-8000-000000000005');
set local role authenticated;
select throws_ok($$ insert into public.comments (event_id, body) values ('b8000000-0000-4000-8000-000000000003', 'hi') $$,
  '42501', null, 'T-ISO-02: another university''s user cannot ask on a campus-only event');
select throws_ok($$ insert into public.comments (event_id, parent_comment_id, body)
                    values ('b8000000-0000-4000-8000-000000000003', 'c8000000-0000-4000-8000-000000000005', 'hi') $$,
  '42501', null, 'T-ISO-02: …nor reply there (same error as any invisible event)');
select throws_ok($$ insert into public.comments (event_id, body) values ('b8000000-0000-4000-8000-0000000000ff', 'hi') $$,
  '42501', null, 'T-ISO-02: a non-existent event gives the identical error');

-- ===========================================================================
-- T-SOC-05 (D-064)  No new comments on cancelled events — without revealing invisible ones
-- ===========================================================================
select throws_ok($$ insert into public.comments (event_id, body) values ('b8000000-0000-4000-8000-000000000005', 'hi') $$,
  '42501', null, 'T-SOC-05: a cancelled event the user can''t see gives the uniform 42501, not "cancelled"');
select throws_ok($$ insert into public.event_likes (event_id) values ('b8000000-0000-4000-8000-000000000005') $$,
  '42501', null, 'P026 fix of P025: liking an invisible cancelled event gives 42501, not CP007 (no existence oracle)');
reset role;
select pg_temp.act_as('a8000000-0000-4000-8000-000000000003');
set local role authenticated;
select throws_ok($$ insert into public.comments (event_id, body) values ('b8000000-0000-4000-8000-000000000004', 'Still on?') $$,
  'CP007', null, 'T-SOC-05 / D-064: no new question on a cancelled event');
select lives_ok($$ update public.comments set body = 'QX edited after cancel' where id = 'c8000000-0000-4000-8000-000000000006' $$,
  'T-SOC-05 / D-064: editing an existing comment on a cancelled event still works');
reset role;
select pg_temp.reset_burst('a8000000-0000-4000-8000-000000000001');
select pg_temp.act_as('a8000000-0000-4000-8000-000000000001');
set local role authenticated;
select throws_ok($$ insert into public.comments (event_id, parent_comment_id, body)
                    values ('b8000000-0000-4000-8000-000000000004', 'c8000000-0000-4000-8000-000000000006', 'Reply after cancel') $$,
  'CP007', null, 'T-SOC-05 / D-064: no new reply on a cancelled event');
reset role;

-- ===========================================================================
-- T-SOC-05 (D-065)  A reply under a hidden question is unreadable via the API
-- ===========================================================================
update public.comments set moderation = 'hidden' where id = 'c8000000-0000-4000-8000-000000000007';
select pg_temp.act_as('a8000000-0000-4000-8000-000000000003');
set local role authenticated;
select is((select count(*) from public.comments where id = 'c8000000-0000-4000-8000-000000000008'), 0::bigint,
  'T-SOC-05 / D-065: another student cannot read the host''s reply while its question is hidden');
select is((select count(*) from public.comments where id = 'c8000000-0000-4000-8000-000000000007'), 0::bigint,
  'T-SOC-05: …nor the hidden question itself');
reset role;
select pg_temp.act_as('a8000000-0000-4000-8000-000000000001');
set local role authenticated;
select is((select count(*) from public.comments where id = 'c8000000-0000-4000-8000-000000000008'), 1::bigint,
  'T-SOC-05 (control): the reply''s author still sees it');
reset role;
select pg_temp.act_as('a8000000-0000-4000-8000-000000000006');
set local role authenticated;
select is((select count(*) from public.comments where id = 'c8000000-0000-4000-8000-000000000008'), 1::bigint,
  'T-SOC-05 (control): a moderator of the university sees it');
reset role;
update public.comments set moderation = 'visible' where id = 'c8000000-0000-4000-8000-000000000007';
select pg_temp.act_as('a8000000-0000-4000-8000-000000000003');
set local role authenticated;
select is((select count(*) from public.comments where id = 'c8000000-0000-4000-8000-000000000008'), 1::bigint,
  'T-SOC-05 (control): after the question is restored the reply is readable again');

-- ===========================================================================
-- T-MOD-01 (comments)  Blocked words on insert and edit
-- ===========================================================================
select throws_ok($$ insert into public.comments (event_id, body) values ('b8000000-0000-4000-8000-000000000001', 'What a BL0RP!') $$,
  'CP001', null, 'T-MOD-01: blocked word (upper case + 0 for o) in a question');
select throws_ok($$ insert into public.comments (event_id, body) values ('b8000000-0000-4000-8000-000000000001', 'free $pamz here') $$,
  'CP001', null, 'T-MOD-01: blocked word with $ for s');
select throws_ok($$ update public.comments set body = 'b.l.o.r.p' where id = 'c8000000-0000-4000-8000-000000000001' $$,
  'CP001', null, 'T-MOD-01: blocked word added by an edit');
reset role;
select pg_temp.act_as('a8000000-0000-4000-8000-000000000001');
set local role authenticated;
select throws_ok($$ insert into public.comments (event_id, parent_comment_id, body)
                    values ('b8000000-0000-4000-8000-000000000001', 'c8000000-0000-4000-8000-000000000001', 'bloooorp to you') $$,
  'CP001', null, 'T-MOD-01: blocked word (repeated letters) in a host reply');
reset role;

-- ===========================================================================
-- Burst + T-CON-02 (real trigger) + T-MOD-03 (comments)
-- ===========================================================================
select pg_temp.act_as('a8000000-0000-4000-8000-000000000003');
set local role authenticated;
select lives_ok($$ insert into public.comments (event_id, body) values ('b8000000-0000-4000-8000-000000000001', 'Blorpington lecture question') $$,
  'T-MOD-01 (control): a longer word containing the term is accepted');
select throws_ok($$ insert into public.comments (event_id, body) values ('b8000000-0000-4000-8000-000000000001', 'Second one right away') $$,
  'CP005', null, 'FR-25: a second comment within 10 s is rejected (burst)');
reset role;
update public.burst_usage set last_at = now() - interval '3 seconds'
 where user_id = 'a8000000-0000-4000-8000-000000000003' and action = 'comment';
update public.quota_usage set day = day - 1
 where scope = 'a8000000-0000-4000-8000-000000000003' and action = 'comment';
set local role authenticated;
select throws_ok($$ insert into public.comments (event_id, body) values ('b8000000-0000-4000-8000-000000000001', 'Just after midnight') $$,
  'CP005', null, 'T-CON-02: 23:59:58 then 00:00:01 — the burst still applies across midnight (real comments trigger)');
reset role;
update public.burst_usage set last_at = now() - interval '11 seconds'
 where user_id = 'a8000000-0000-4000-8000-000000000003' and action = 'comment';
set local role authenticated;
select lives_ok($$ insert into public.comments (event_id, body) values ('b8000000-0000-4000-8000-000000000001', 'Eleven seconds later') $$,
  'T-CON-02 (control): accepted after 10 s');
reset role;
update public.quota_usage set count = 30
 where scope = 'a8000000-0000-4000-8000-000000000003' and action = 'comment'
   and day = (now() at time zone 'America/New_York')::date;
update public.burst_usage set last_at = now() - interval '1 minute'
 where user_id = 'a8000000-0000-4000-8000-000000000003' and action = 'comment';
set local role authenticated;
select throws_ok($$ insert into public.comments (event_id, body) values ('b8000000-0000-4000-8000-000000000001', 'Thirty-first') $$,
  'CP004', null, 'T-MOD-03 / US-05: the 31st comment today is rejected');
reset role;
select is((select count from public.quota_usage where scope = 'a8000000-0000-4000-8000-000000000001' and action = 'comment'), 1,
  'T-MOD-03: host replies count too, and rejected ones don''t (H1: 1 saved reply)');

-- ===========================================================================
-- T-SEC-04  The author edits only the body; nobody else edits it
-- ===========================================================================
select pg_temp.act_as('a8000000-0000-4000-8000-000000000003');
set local role authenticated;
select lives_ok($$ update public.comments set body = 'Edited question' where id = 'c8000000-0000-4000-8000-000000000001' $$,
  'T-SEC-04: the author edits their question');
reset role;
select pg_temp.act_as('a8000000-0000-4000-8000-000000000004');
set local role authenticated;
select lives_ok($$ update public.comments set body = 'hijack' where id = 'c8000000-0000-4000-8000-000000000001' $$,
  'T-SEC-04: another user''s edit raises nothing (RLS filters it)');
reset role;
select is((select body from public.comments where id = 'c8000000-0000-4000-8000-000000000001'), 'Edited question',
  'T-SEC-04: only the author''s edit took effect');
-- Proposed D-067: a hidden comment can't be edited by its author (moderation evidence, like D-042 for deletes)
select pg_temp.act_as('a8000000-0000-4000-8000-000000000004');
set local role authenticated;
select lives_ok($$ update public.comments set body = 'Rewritten after moderation' where id = 'c8000000-0000-4000-8000-000000000003' $$,
  'D-067: the author''s edit of their hidden comment raises nothing (RLS filters it)');
reset role;
select is((select body from public.comments where id = 'c8000000-0000-4000-8000-000000000003'), 'QH hidden question',
  'D-067: the hidden comment keeps its original text');

-- ===========================================================================
-- T-DATA-04 (D-045)  A question can't be deleted while a reply under it is hidden or removed
-- ===========================================================================
update public.comments set moderation = 'hidden'  where id = 'c8000000-0000-4000-8000-00000000000a';
update public.comments set moderation = 'removed' where id = 'c8000000-0000-4000-8000-00000000000c';
select pg_temp.act_as('a8000000-0000-4000-8000-000000000003');
set local role authenticated;
select throws_ok($$ delete from public.comments where id = 'c8000000-0000-4000-8000-000000000009' $$,
  'CP008', null, 'T-DATA-04 / D-045: a question with a hidden reply cannot be deleted');
select throws_ok($$ delete from public.comments where id = 'c8000000-0000-4000-8000-00000000000b' $$,
  'CP008', null, 'T-DATA-04 / D-045: a question with a removed reply cannot be deleted');
select lives_ok($$ delete from public.comments where id = 'c8000000-0000-4000-8000-00000000000d' $$,
  'T-DATA-04 (control): a question whose reply is visible can be deleted');
reset role;
select is((select count(*) from public.comments where id in ('c8000000-0000-4000-8000-000000000009', 'c8000000-0000-4000-8000-00000000000a',
                                                            'c8000000-0000-4000-8000-00000000000b', 'c8000000-0000-4000-8000-00000000000c')),
  4::bigint, 'T-DATA-04: the blocked questions and their moderated replies are all still there');
select is((select count(*) from public.comments where id in ('c8000000-0000-4000-8000-00000000000d', 'c8000000-0000-4000-8000-00000000000e')),
  0::bigint, 'T-DATA-04 (D-035 1A): deleting a question removes its visible host reply with it');

-- ===========================================================================
-- D-065 helper: SECURITY DEFINER with an empty search_path (Hari's condition)
-- ===========================================================================
select is((select prosecdef from pg_proc where oid = 'private.comment_parent_visible'::regproc), true,
  'D-065: comment_parent_visible is SECURITY DEFINER (avoids recursive RLS on comments)');
select ok((select 'search_path=""' = any(proconfig) from pg_proc where oid = 'private.comment_parent_visible'::regproc),
  'D-065: comment_parent_visible pins search_path to empty');

select * from finish();
rollback;
