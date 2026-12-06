-- supabase/tests/events_test.sql
-- Events (P024): create / edit / cancel rules enforced by the database.
-- Test IDs (docs/traceability-matrix.md): T-EVT-02 (DB part), T-EVT-07 (DB part: meeting URL),
-- T-EVT-08, T-RBAC-06, T-MOD-01 (events), T-MOD-02 (SQL, D-056), T-MOD-03 (events + burst at
-- function level), T-CON-02 (function level), T-SEC-10. D-054 (no event burst), D-057 (a
-- cancelled event can't be edited). Flyer rules (T-SEC-03, storage) are in storage_test.sql.
-- Runs in one transaction and rolls back. Independent of seed.sql; requires the reference
-- data installed by migration 1 (UNC Charlotte, its domains, categories).
--
-- Error contract (migration 6): CP001 blocked words · CP002 pin outside the event area ·
-- CP003 flyer not available · CP004 daily limit · CP005 posting too fast · CP006 cancelled
-- event can't be edited.
begin;
-- The hosted CLI session does not search the `extensions` schema (P028); pgTAP lives there.
set local search_path = public, extensions;
create extension if not exists pgtap with schema extensions;
select plan(65);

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
-- Fixture inserts as postgres must not be attributed to the last impersonated user.
create function pg_temp.as_admin_sql() returns void language sql as $$
  select set_config('request.jwt.claims', '', true);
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

select pg_temp.new_user('d0000000-0000-4000-8000-000000000001', 't-ev-h1@charlotte.edu');       -- H1 UNCC host
select pg_temp.new_user('d0000000-0000-4000-8000-000000000002', 't-ev-h2@charlotte.edu');       -- H2 UNCC host (quota)
select pg_temp.new_user('d0000000-0000-4000-8000-000000000003', 't-ev-s1@charlotte.edu');       -- S1 UNCC student
select pg_temp.new_user('d0000000-0000-4000-8000-000000000004', 't-ev-ot@test-state.example');  -- OT Test State student
select pg_temp.new_user('d0000000-0000-4000-8000-000000000005', 't-ev-mod@charlotte.edu');      -- M1 UNCC moderator
select pg_temp.new_user('d0000000-0000-4000-8000-000000000006', 't-ev-h3@charlotte.edu');       -- H3 UNCC host (owner of E1)

insert into public.user_roles (user_id, role, university_id)
select x.uid, x.role::public.app_role, p.university_id
from (values ('d0000000-0000-4000-8000-000000000001'::uuid, 'host'),
             ('d0000000-0000-4000-8000-000000000002'::uuid, 'host'),
             ('d0000000-0000-4000-8000-000000000005'::uuid, 'moderator'),
             ('d0000000-0000-4000-8000-000000000006'::uuid, 'host')) as x(uid, role)
join public.profiles p on p.id = x.uid;

-- Test-only blocked terms (the suite doesn't depend on the shipped starter list).
insert into public.blocked_terms (term) values ('blorp'), ('spamz');

-- E1 (H3's, open) for edit tests; E2 (H3's, hidden by moderation) for "editing doesn't unhide".
insert into public.events (id, host_id, university_id, title, category_id, starts_at, ends_at, event_type, lat, lng, visibility, moderation)
select x.id, 'd0000000-0000-4000-8000-000000000006', u.id, x.title, (select id from public.categories where name = 'Tech'),
       now() + interval '2 days', now() + interval '2 days 2 hours', 'in_person', u.center_lat, u.center_lng, 'open',
       x.state::public.moderation_state
from (values ('e7000000-0000-4000-8000-000000000001'::uuid, 'H3 open event', 'visible'),
             ('e7000000-0000-4000-8000-000000000002'::uuid, 'H3 hidden event', 'hidden')) as x(id, title, state)
cross join public.universities u where u.slug = 'unc-charlotte';

-- ===========================================================================
-- T-SEC-10  Quota function takes no limit argument; limits come from quota_limits only
-- ===========================================================================
select is(pg_get_function_identity_arguments('private.consume_quota'::regproc), 'p_action text',
  'T-SEC-10: consume_quota takes only the action name (no limit argument)');
select set_eq(
  $$ select action || ':' || per_user_daily || ':' || coalesce(global_daily::text, '-') || ':' || burst_seconds from public.quota_limits $$,
  array['event:5:-:0', 'comment:30:-:10', 'extract:20:200:0'],
  'T-SEC-10 / FR-25: trusted limits — 5 events/day (no event burst, D-054), 30 comments/day + 10 s burst, 20 extractions/day + 200 global');
select is(has_function_privilege('authenticated', 'private.consume_quota(text)', 'execute'), false,
  'T-SEC-10: authenticated cannot call consume_quota directly (only the triggers do)');

-- ===========================================================================
-- T-EVT-08  Pin must be inside the university's event area (insert and update)
-- ===========================================================================
select pg_temp.act_as('d0000000-0000-4000-8000-000000000001');
set local role authenticated;
select throws_ok($$ insert into public.events (title, category_id, starts_at, ends_at, event_type, lat, lng, visibility)
                    values ('Too far north', (select id from public.categories where name = 'Tech'), now() + interval '1 day',
                            now() + interval '1 day 1 hour', 'in_person', 35.40, -80.73, 'open') $$,
  'CP002', null, 'T-EVT-08: in-person pin north of the event area is rejected');
select throws_ok($$ insert into public.events (title, category_id, starts_at, ends_at, event_type, lat, lng, meeting_url, visibility)
                    values ('Hybrid far east', (select id from public.categories where name = 'Tech'), now() + interval '1 day',
                            now() + interval '1 day 1 hour', 'hybrid', 35.30, -80.60, 'https://meet.example/x', 'open') $$,
  'CP002', null, 'T-EVT-08: hybrid pin east of the event area is rejected');
select throws_ok($$ insert into public.events (title, category_id, starts_at, ends_at, event_type, lat, lng, visibility)
                    values ('Other campus', (select id from public.categories where name = 'Tech'), now() + interval '1 day',
                            now() + interval '1 day 1 hour', 'in_person', 10.5, 20.5, 'open') $$,
  'CP002', null, 'T-EVT-08: a pin inside ANOTHER university''s area is rejected (own area only)');
select throws_ok($$ insert into public.events (title, category_id, starts_at, ends_at, event_type, lat, lng, visibility)
                    values ('No pin', (select id from public.categories where name = 'Tech'), now() + interval '1 day',
                            now() + interval '1 day 1 hour', 'in_person', null, null, 'open') $$,
  '23514', null, 'T-EVT-08 / FR-10: an in-person event without a pin is rejected');
select lives_ok($$ insert into public.events (title, category_id, starts_at, ends_at, event_type, lat, lng, room_note, visibility)
                   values ('Inside the area', (select id from public.categories where name = 'Tech'),
                           now() + interval '1 day', now() + interval '1 day 1 hour', 'in_person', 35.3071, -80.7337, 'Room 340', 'campus_only') $$,
  'T-EVT-08 (control): a pin inside the event area is accepted');
select lives_ok($$ insert into public.events (title, category_id, starts_at, ends_at, event_type, meeting_url, visibility)
                   values ('Online talk', (select id from public.categories where name = 'Tech'),
                           now() + interval '1 day', now() + interval '1 day 1 hour', 'online', 'https://meet.example/talk', 'open') $$,
  'T-EVT-08 (control): an online event needs no pin');
-- API users can't supply id; re-key the two rows (as postgres) so later steps can name them.
reset role;
update public.events set id = 'e7000000-0000-4000-8000-000000000011' where title = 'Inside the area';
update public.events set id = 'e7000000-0000-4000-8000-000000000012' where title = 'Online talk';
set local role authenticated;
select throws_ok($$ update public.events set lat = 35.10 where id = 'e7000000-0000-4000-8000-000000000011' $$,
  'CP002', null, 'T-EVT-08: moving the pin outside the area on UPDATE is rejected');
select throws_ok($$ update public.events set event_type = 'hybrid', lat = 35.30, lng = -80.85, meeting_url = 'https://meet.example/y'
                    where id = 'e7000000-0000-4000-8000-000000000012' $$,
  'CP002', null, 'T-EVT-08: switching to hybrid with a pin outside the area is rejected');

-- ===========================================================================
-- T-EVT-07 (DB part)  Meeting URL: https, a real host, no userinfo (M1-11 rule, same as proof_url)
-- ===========================================================================
select throws_ok($$ update public.events set meeting_url = 'http://meet.example/x' where id = 'e7000000-0000-4000-8000-000000000012' $$,
  '23514', null, 'T-EVT-07: http:// meeting link rejected');
select throws_ok($$ update public.events set meeting_url = 'javascript:alert(1)' where id = 'e7000000-0000-4000-8000-000000000012' $$,
  '23514', null, 'T-EVT-07: javascript: meeting link rejected');
select throws_ok($$ update public.events set meeting_url = 'https://zoom.us@evil.example/j/1' where id = 'e7000000-0000-4000-8000-000000000012' $$,
  '23514', null, 'T-EVT-07: meeting link with userinfo (host spoofing) rejected');
select throws_ok($$ update public.events set meeting_url = 'https:///nohost' where id = 'e7000000-0000-4000-8000-000000000012' $$,
  '23514', null, 'T-EVT-07: meeting link without a host rejected');
select throws_ok($$ update public.events set event_type = 'online', meeting_url = null, lat = null, lng = null
                    where id = 'e7000000-0000-4000-8000-000000000011' $$,
  '23514', null, 'FR-10: an online event without a meeting link is rejected');
select lives_ok($$ update public.events set meeting_url = 'https://meet.example:8443/room?id=7#top' where id = 'e7000000-0000-4000-8000-000000000012' $$,
  'T-EVT-07 (control): a normal https meeting link with port, query and fragment is accepted');

-- ===========================================================================
-- T-MOD-01 (events)  Blocked words rejected on direct insert/update (case, leetspeak, repeats, dots)
-- ===========================================================================
select throws_ok($$ insert into public.events (title, category_id, starts_at, ends_at, event_type, meeting_url, visibility)
                    values ('Big BLORP night', (select id from public.categories where name = 'Tech'), now() + interval '1 day',
                            now() + interval '1 day 1 hour', 'online', 'https://meet.example/a', 'open') $$,
  'CP001', null, 'T-MOD-01: blocked word in the title (upper case) rejected');
select throws_ok($$ insert into public.events (title, description, category_id, starts_at, ends_at, event_type, meeting_url, visibility)
                    values ('Fine title', 'Totally $pamz offer', (select id from public.categories where name = 'Tech'), now() + interval '1 day',
                            now() + interval '1 day 1 hour', 'online', 'https://meet.example/a', 'open') $$,
  'CP001', null, 'T-MOD-01: blocked word in the description with $ for s rejected');
select throws_ok($$ update public.events set room_note = 'Room b.l.0.r.p' where id = 'e7000000-0000-4000-8000-000000000011' $$,
  'CP001', null, 'T-MOD-01: blocked word in the room note (dots + 0 for o) rejected on UPDATE');
select throws_ok($$ update public.events set title = 'Bloooorrrp party' where id = 'e7000000-0000-4000-8000-000000000011' $$,
  'CP001', null, 'T-MOD-01: blocked word with repeated letters rejected on UPDATE');
select lives_ok($$ update public.events set title = 'Blorpington lecture' where id = 'e7000000-0000-4000-8000-000000000011' $$,
  'T-MOD-01 (control): a longer word that merely contains the term is accepted (whole-word match)');
reset role;
select is((select title from public.events where id = 'e7000000-0000-4000-8000-000000000011'), 'Blorpington lecture',
  'T-MOD-01: rejected updates left the event unchanged');

-- ===========================================================================
-- T-MOD-02 (SQL, D-056)  Normalization and matching cases
-- ===========================================================================
select is(private.normalize_text('H3LL0 W0RLD!'), 'hello world', 'T-MOD-02: digits mapped (3→e, 0→o), punctuation stripped, lower case');
select is(private.normalize_text('$@1457'), 'saiast', 'T-MOD-02: $→s @→a 1→i 4→a 5→s 7→t');
select is(private.normalize_text('s.p-a_m'), 'sp a m', 'T-MOD-02: hyphen and underscore become spaces; dots are removed');
select is(private.normalize_text(null), '', 'T-MOD-02: NULL normalizes to empty text');
select ok(private.contains_blocked_term('BLORP'), 'T-MOD-02: upper case matches');
select ok(private.contains_blocked_term('bl0rp!!'), 'T-MOD-02: leetspeak + punctuation matches');
select ok(private.contains_blocked_term('blllorrrrp'), 'T-MOD-02: repeated letters match');
select ok(private.contains_blocked_term('say $pamz now'), 'T-MOD-02: $ for s inside a sentence matches');
select ok(not private.contains_blocked_term('blorpington'), 'T-MOD-02: a longer word containing the term does not match');
select ok(not private.contains_blocked_term('blor p'), 'T-MOD-02: a term split by a space does not match (known limitation)');
select ok(not private.contains_blocked_term(null), 'T-MOD-02: NULL text does not match');

-- ===========================================================================
-- T-RBAC-06 / FR-38  Hosts edit only their own events; protected fields stay protected
-- ===========================================================================
select pg_temp.act_as('d0000000-0000-4000-8000-000000000001');
set local role authenticated;
select lives_ok($$ update public.events set title = 'Hijacked' where id = 'e7000000-0000-4000-8000-000000000001' $$,
  'T-RBAC-06: updating another host''s event raises nothing (RLS filters it to 0 rows; state checked below)');
select throws_ok($$ update public.events set host_id = 'd0000000-0000-4000-8000-000000000001' where id = 'e7000000-0000-4000-8000-000000000011' $$,
  '42501', null, 'T-RBAC-06: a host cannot change the owner of their own event');
select throws_ok($$ update public.events set moderation = 'visible' where id = 'e7000000-0000-4000-8000-000000000011' $$,
  '42501', null, 'T-RBAC-06: a host cannot change the moderation state');
reset role;
select is((select title from public.events where id = 'e7000000-0000-4000-8000-000000000001'), 'H3 open event',
  'T-RBAC-06: the other host''s event is unchanged');
select pg_temp.act_as('d0000000-0000-4000-8000-000000000006');
set local role authenticated;
select lives_ok($$ update public.events set title = 'H3 hidden event (edited)' where id = 'e7000000-0000-4000-8000-000000000002' $$,
  'US-07 AC1: the host can edit their own hidden event');
reset role;
select is((select title || '|' || moderation from public.events where id = 'e7000000-0000-4000-8000-000000000002'),
  'H3 hidden event (edited)|hidden', 'US-07 AC1 / FR-38: editing a hidden event does not unhide it');

-- ===========================================================================
-- T-EVT-02 (DB part) + D-057  Cancel: stays readable, labelled by status, can't be re-published or edited
-- ===========================================================================
select pg_temp.act_as('d0000000-0000-4000-8000-000000000006');
set local role authenticated;
select lives_ok($$ update public.events set status = 'cancelled' where id = 'e7000000-0000-4000-8000-000000000001' $$,
  'T-EVT-02: the host cancels their event');
select throws_ok($$ update public.events set status = 'published' where id = 'e7000000-0000-4000-8000-000000000001' $$,
  '23514', null, 'T-EVT-02: a cancelled event cannot be re-published');
select throws_ok($$ update public.events set title = 'Changed after cancel' where id = 'e7000000-0000-4000-8000-000000000001' $$,
  'CP006', null, 'D-057: a cancelled event cannot be edited');
select throws_ok($$ update public.events set visibility = 'campus_only' where id = 'e7000000-0000-4000-8000-000000000001' $$,
  'CP006', null, 'D-057: a cancelled event''s visibility cannot be changed either');
select is((select status::text from public.events where id = 'e7000000-0000-4000-8000-000000000001'), 'cancelled',
  'T-EVT-02 / FR-37: the host still sees their cancelled event');
reset role;
select pg_temp.act_as('d0000000-0000-4000-8000-000000000004');
set local role authenticated;
select is((select status::text from public.events where id = 'e7000000-0000-4000-8000-000000000001'), 'cancelled',
  'T-EVT-02 / FR-11: a user who may see the event reads it by id, with status cancelled (for the label)');
reset role;
select pg_temp.act_as('d0000000-0000-4000-8000-000000000005');
set local role authenticated;
select lives_ok($$ select public.moderate_content('event', 'e7000000-0000-4000-8000-000000000001', 'hide', 'Spam') $$,
  'D-057 (control): a moderator can still hide a cancelled event (moderation is not a host edit)');
reset role;

-- ===========================================================================
-- T-MOD-03 (events)  5 events per host per university-local day; 6th rejected; reset at local midnight
-- ===========================================================================
-- Yesterday's usage must not count today (US-17 AC2: reset at midnight Eastern).
select pg_temp.as_admin_sql();
insert into public.quota_usage (scope, action, day, count)
values ('d0000000-0000-4000-8000-000000000002', 'event', (now() at time zone 'America/New_York')::date - 1, 5);
select pg_temp.act_as('d0000000-0000-4000-8000-000000000002');
set local role authenticated;
select lives_ok($$ insert into public.events (title, category_id, starts_at, ends_at, event_type, meeting_url, visibility)
                   select 'Quota event ' || g, (select id from public.categories where name = 'Tech'), now() + interval '1 day',
                          now() + interval '1 day 1 hour', 'online', 'https://meet.example/q' || g, 'open'
                   from generate_series(1, 4) g $$,
  'T-MOD-03: events 1-4 today are accepted (yesterday''s 5 don''t count)');
select lives_ok($$ insert into public.events (title, category_id, starts_at, ends_at, event_type, meeting_url, visibility)
                   values ('Quota event 5', (select id from public.categories where name = 'Tech'), now() + interval '1 day',
                           now() + interval '1 day 1 hour', 'online', 'https://meet.example/q5', 'open') $$,
  'T-MOD-03: the 5th event today is accepted');
select throws_ok($$ insert into public.events (title, category_id, starts_at, ends_at, event_type, meeting_url, visibility)
                    values ('Quota event 6', (select id from public.categories where name = 'Tech'), now() + interval '1 day',
                            now() + interval '1 day 1 hour', 'online', 'https://meet.example/q6', 'open') $$,
  'CP004', null, 'T-MOD-03 / US-17 AC1: the 6th event today is rejected');
reset role;
select is((select count from public.quota_usage where scope = 'd0000000-0000-4000-8000-000000000002' and action = 'event'
           and day = (now() at time zone 'America/New_York')::date), 5,
  'US-17 AC2: usage is counted on the university-local (Eastern) date');
select is((select count(*) from public.events where host_id = 'd0000000-0000-4000-8000-000000000002'), 5::bigint,
  'T-MOD-03: exactly 5 events were saved');
select pg_temp.act_as('d0000000-0000-4000-8000-000000000001');
set local role authenticated;
select lives_ok($$ insert into public.events (title, category_id, starts_at, ends_at, event_type, meeting_url, visibility)
                   values ('Another host is unaffected', (select id from public.categories where name = 'Tech'), now() + interval '1 day',
                           now() + interval '1 day 1 hour', 'online', 'https://meet.example/other', 'open') $$,
  'T-MOD-03 (control): another host''s quota is separate');
select is((select count(*) from public.events where host_id = 'd0000000-0000-4000-8000-000000000001'), 3::bigint,
  'T-MOD-03: failed inserts (area, filter, URL) consumed no quota rows — H1 saved 3 events');
reset role;
select is((select count from public.quota_usage where scope = 'd0000000-0000-4000-8000-000000000001' and action = 'event'), 3,
  'T-MOD-03: H1''s usage counter equals the events actually saved (rejected inserts rolled back)');
-- Edits and cancellations do not consume quota.
select is((select count from public.quota_usage where scope = 'd0000000-0000-4000-8000-000000000006' and action = 'event'), null::integer,
  'T-MOD-03: editing and cancelling (H3) consumed no quota');

-- ===========================================================================
-- Burst limit + T-CON-02 (function level; the comments trigger arrives with comments)
-- ===========================================================================
-- Called as postgres with S1's JWT claims: auth.uid() is S1.
select pg_temp.act_as('d0000000-0000-4000-8000-000000000003');
select lives_ok($$ select private.consume_quota('comment') $$, 'Burst: first comment-quota call accepted');
select throws_ok($$ select private.consume_quota('comment') $$, 'CP005', null,
  'Burst (FR-25): a second comment within 10 s is rejected');
-- T-CON-02: last comment at 23:59:58 yesterday, next at 00:00:01 today → still rejected by the burst
update public.burst_usage set last_at = now() - interval '3 seconds'
 where user_id = 'd0000000-0000-4000-8000-000000000003' and action = 'comment';
update public.quota_usage set day = day - 1
 where scope = 'd0000000-0000-4000-8000-000000000003' and action = 'comment';
select throws_ok($$ select private.consume_quota('comment') $$, 'CP005', null,
  'T-CON-02: the burst limit does not reset at midnight (3 s later, new day) — rejected');
update public.burst_usage set last_at = now() - interval '11 seconds'
 where user_id = 'd0000000-0000-4000-8000-000000000003' and action = 'comment';
select lives_ok($$ select private.consume_quota('comment') $$, 'Burst (control): accepted again after 10 s');
-- Daily comment cap: 30
update public.quota_usage set day = (now() at time zone 'America/New_York')::date, count = 30
 where scope = 'd0000000-0000-4000-8000-000000000003' and action = 'comment'
   and day = (now() at time zone 'America/New_York')::date;
update public.burst_usage set last_at = now() - interval '1 minute'
 where user_id = 'd0000000-0000-4000-8000-000000000003' and action = 'comment';
select throws_ok($$ select private.consume_quota('comment') $$, 'CP004', null,
  'FR-25: the 31st comment today is rejected (daily cap from quota_limits)');
-- Global cap (scope 'global', UTC day) — used by flyer extraction later (T-AI-05 not run yet)
update public.quota_limits set global_daily = 1 where action = 'extract';
select lives_ok($$ select private.consume_quota('extract') $$, 'Global cap: first extraction across all hosts accepted');
select pg_temp.act_as('d0000000-0000-4000-8000-000000000001');
select throws_ok($$ select private.consume_quota('extract') $$, 'CP004', null,
  'Global cap: another host''s extraction is rejected once the global budget is used');
select throws_ok($$ select private.consume_quota('bogus') $$, '22023', null,
  'consume_quota: unknown action refused');
select pg_temp.as_admin_sql();
select throws_ok($$ select private.consume_quota('event') $$, '22023', null,
  'consume_quota: refuses to run without a user (no JWT)');

select * from finish();
rollback;
