-- supabase/tests/security_test.sql
-- Column privileges, function/schema exposure, private data placement, RLS coverage.
-- Test IDs: T-SEC-02, T-SEC-04, T-SEC-09, T-SEC-11, T-SEC-12, T-SEC-13 (docs/traceability-matrix.md)
-- Runs in one transaction and rolls back. Independent of seed.sql; requires the
-- reference data installed by migration 1 (UNC Charlotte, its domains, categories).
begin;
-- The hosted CLI session does not search the `extensions` schema (P028); pgTAP lives there.
set local search_path = public, extensions;
create extension if not exists pgtap with schema extensions;
select plan(67);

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
-- P026: cancel the event created above, not e2…01 — the comment tests below need a
-- published event (no new comments on cancelled events, D-064). Same assertions.
select lives_ok(
  $$ update public.events set status = 'cancelled' where title = 'Default owner test' $$,
  'T-SEC-02: host can cancel their own event');
select throws_ok(
  $$ update public.events set status = 'published' where title = 'Default owner test' $$,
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
-- P024: event triggers and the word-filter / quota internals are not callable by API roles.
select is(
  (select count(*) from unnest(array[
     'private.events_check_area()', 'private.events_check_flyer()', 'private.events_check_blocked_terms()',
     'private.events_consume_quota()', 'private.events_no_edit_when_cancelled()',
     'private.normalize_text(text)', 'private.contains_blocked_term(text)', 'private.consume_quota(text)']) f(sig)
   where has_function_privilege('authenticated', f.sig::regprocedure, 'execute')
      or has_function_privilege('anon', f.sig::regprocedure, 'execute')),
  0::bigint, 'T-SEC-09: event trigger functions, the word filter and consume_quota are not executable by API roles (P024)');
select is(
  (select count(*) from unnest(array['private.event_likes_count()', 'private.likes_saves_not_cancelled()']) f(sig)
   where has_function_privilege('authenticated', f.sig::regprocedure, 'execute')
      or has_function_privilege('anon', f.sig::regprocedure, 'execute')),
  0::bigint, 'T-SEC-09: like-count and cancelled-event trigger functions are not executable by API roles (P025)');
select is(
  (select count(*) from unnest(array['private.comments_before_insert()', 'private.comments_check_blocked_terms()',
                                     'private.comments_consume_quota()', 'private.comments_block_question_delete()']) f(sig)
   where has_function_privilege('authenticated', f.sig::regprocedure, 'execute')
      or has_function_privilege('anon', f.sig::regprocedure, 'execute')),
  0::bigint, 'T-SEC-09: comment trigger functions are not executable by API roles (P026)');
select is(
  (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'private' and has_function_privilege('anon', p.oid, 'execute')),
  0::bigint, 'T-SEC-09: anon can execute no private function');
select is(has_schema_privilege('anon', 'private', 'usage'), false,
  'T-SEC-09: anon has no usage on schema private');
-- P019 (approved): the only anon-callable function is the signup domain pre-check.
select set_eq(
  $$ select p.oid::regprocedure::text from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and has_function_privilege('anon', p.oid, 'execute') $$,
  array['is_allowed_domain(text)'],
  'T-SEC-09: anon can execute exactly one function in public: is_allowed_domain(text)');
select is(
  (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'private' and not ('search_path=""' = any(coalesce(p.proconfig, '{}')))),
  0::bigint, 'T-SEC-09: every private function pins search_path to empty');
select is(
  (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'private' and p.prorettype <> 'trigger'::regtype and not p.prosecdef),
  0::bigint, 'T-SEC-09: every private helper is SECURITY DEFINER');
select is(
  (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.prosecdef and not ('search_path=""' = any(coalesce(p.proconfig, '{}')))),
  0::bigint, 'T-SEC-09: every SECURITY DEFINER function in public (RPCs) pins search_path to empty (P020)');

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

-- ===========================================================================
-- T-SEC-04  Comment author can change the body only
-- ===========================================================================
-- Fixture (as postgres): S1's comment on H1's event.
insert into public.comments (id, event_id, author_id, body)
values ('c1000000-0000-4000-8000-000000000001', 'e2000000-0000-4000-8000-000000000001',
        'c0000000-0000-4000-8000-000000000003', 'Original question');

select pg_temp.act_as('c0000000-0000-4000-8000-000000000003');
set local role authenticated;
select throws_ok($$ update public.comments set author_id = 'c0000000-0000-4000-8000-000000000004'
                    where id = 'c1000000-0000-4000-8000-000000000001' $$,
  '42501', null, 'T-SEC-04: author cannot update author_id');
select throws_ok($$ update public.comments set event_id = 'e2000000-0000-4000-8000-000000000002'
                    where id = 'c1000000-0000-4000-8000-000000000001' $$,
  '42501', null, 'T-SEC-04: author cannot update event_id');
select throws_ok($$ update public.comments set moderation = 'visible'
                    where id = 'c1000000-0000-4000-8000-000000000001' $$,
  '42501', null, 'T-SEC-04: author cannot update moderation');
select throws_ok($$ update public.comments set created_at = now() - interval '1 year'
                    where id = 'c1000000-0000-4000-8000-000000000001' $$,
  '42501', null, 'T-SEC-04: author cannot update created_at');
select throws_ok($$ update public.comments set is_host_reply = true
                    where id = 'c1000000-0000-4000-8000-000000000001' $$,
  '42501', null, 'T-SEC-04: author cannot update is_host_reply');
select throws_ok($$ update public.comments set parent_comment_id = null
                    where id = 'c1000000-0000-4000-8000-000000000001' $$,
  '42501', null, 'T-SEC-04: author cannot update parent_comment_id');
select lives_ok($$ update public.comments set body = 'Edited question'
                   where id = 'c1000000-0000-4000-8000-000000000001' $$,
  'T-SEC-04 (control): author can update the body');

-- ===========================================================================
-- T-SEC-12  Protected columns cannot be supplied on INSERT; deferred features closed
-- ===========================================================================
select throws_ok($$ insert into public.host_applications (org_name, org_role, description, proof_url, status)
                    values ('Club', 'Lead', 'Desc', 'https://club.example', 'approved') $$,
  '42501', null, 'T-SEC-12: applicant cannot supply application status');
select throws_ok($$ insert into public.host_applications (org_name, org_role, description, proof_url, user_id)
                    values ('Club', 'Lead', 'Desc', 'https://club.example', 'c0000000-0000-4000-8000-000000000004') $$,
  '42501', null, 'T-SEC-12: applicant cannot supply user_id');
select throws_ok($$ insert into public.host_applications (org_name, org_role, description, proof_url, decided_by)
                    values ('Club', 'Lead', 'Desc', 'https://club.example', 'c0000000-0000-4000-8000-000000000005') $$,
  '42501', null, 'T-SEC-12: applicant cannot supply decided_by');
select throws_ok($$ insert into public.comments (event_id, body, author_id)
                    values ('e2000000-0000-4000-8000-000000000001', 'x', 'c0000000-0000-4000-8000-000000000004') $$,
  '42501', null, 'T-SEC-12: commenter cannot supply author_id');
select throws_ok($$ insert into public.comments (event_id, body, is_host_reply)
                    values ('e2000000-0000-4000-8000-000000000001', 'x', true) $$,
  '42501', null, 'T-SEC-12: commenter cannot supply is_host_reply');
select throws_ok($$ insert into public.comments (event_id, body, moderation)
                    values ('e2000000-0000-4000-8000-000000000001', 'x', 'visible') $$,
  '42501', null, 'T-SEC-12: commenter cannot supply moderation');
-- M1-01 / M1-04: parent_comment_id became insertable in P026 together with the reply-rules
-- trigger (D-023): a non-host supplying it is rejected, with the uniform "not available" error.
select throws_ok($$ insert into public.comments (event_id, body, parent_comment_id)
                    values ('e2000000-0000-4000-8000-000000000001', 'x', 'c1000000-0000-4000-8000-000000000001') $$,
  'P0002', 'Question not available', 'T-SEC-12 → T-DATA-02 (P026): a non-host who supplies parent_comment_id is rejected by the reply rules');
select throws_ok($$ insert into public.event_likes (event_id, user_id)
                    values ('e2000000-0000-4000-8000-000000000001', 'c0000000-0000-4000-8000-000000000004') $$,
  '42501', null, 'T-SEC-12: cannot supply user_id on a like');
select throws_ok($$ insert into public.event_saves (event_id, user_id)
                    values ('e2000000-0000-4000-8000-000000000001', 'c0000000-0000-4000-8000-000000000004') $$,
  '42501', null, 'T-SEC-12: cannot supply user_id on a save');
-- D-041 scope cut: reports and follows are closed at the database until their feature migrations.
select throws_ok($$ insert into public.reports (event_id, reason)
                    values ('e2000000-0000-4000-8000-000000000001', 'spam') $$,
  '42501', null, 'T-SEC-12: reports cannot be inserted (feature deferred)');
select throws_ok($$ insert into public.host_follows (host_id) values ('c0000000-0000-4000-8000-000000000001') $$,
  '42501', null, 'T-SEC-12: follows cannot be inserted (feature deferred; resolves M1-02)');
select throws_ok($$ insert into public.account_status (user_id) values ('c0000000-0000-4000-8000-000000000003') $$,
  '42501', null, 'T-SEC-12: account_status cannot be inserted');
select throws_ok($$ update public.account_status set suspended_at = null
                    where user_id = 'c0000000-0000-4000-8000-000000000003' $$,
  '42501', null, 'T-SEC-12: account_status cannot be updated');
select throws_ok($$ delete from public.account_status where user_id = 'c0000000-0000-4000-8000-000000000003' $$,
  '42501', null, 'T-SEC-12: account_status cannot be deleted');
select lives_ok($$ insert into public.host_applications (org_name, org_role, description, proof_url)
                   values ('Club', 'Lead', 'Desc', 'https://club.example') $$,
  'T-SEC-12 (control): applicant can insert the user-supplied columns');
select lives_ok($$ insert into public.comments (event_id, body)
                   values ('e2000000-0000-4000-8000-000000000001', 'A plain question') $$,
  'T-SEC-12 (control): commenter can insert event_id + body');
reset role;

-- ===========================================================================
-- T-SEC-13  Effective privileges (incl. those inherited through PUBLIC) equal the
--           architecture §4.3 allow-list exactly; function defaults exclude PUBLIC
-- ===========================================================================
select set_eq(
  $$ select c.relname || ':' || p.priv
     from pg_class c join pg_namespace n on n.oid = c.relnamespace and n.nspname = 'public'
     cross join unnest(array['SELECT','INSERT','UPDATE','DELETE','TRUNCATE','REFERENCES','TRIGGER']) as p(priv)
     where c.relkind in ('r', 'p', 'v', 'm') and has_table_privilege('authenticated', c.oid, p.priv) $$,
  array['universities:SELECT','university_domains:SELECT','categories:SELECT','profiles:SELECT',
        'account_status:SELECT','user_roles:SELECT','audit_log:SELECT','host_applications:SELECT',
        'events:SELECT','comments:SELECT','event_likes:SELECT','event_saves:SELECT',
        'host_follows:SELECT','reports:SELECT',
        'comments:DELETE','event_likes:DELETE','event_saves:DELETE','host_follows:DELETE'],
  'T-SEC-13: authenticated table-level privileges equal the allow-list exactly');
select set_eq(
  $$ select c.relname || '.' || a.attname || ':' || p.priv
     from pg_class c join pg_namespace n on n.oid = c.relnamespace and n.nspname = 'public'
     join pg_attribute a on a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped
     cross join unnest(array['SELECT','INSERT','UPDATE','REFERENCES']) as p(priv)
     where c.relkind in ('r', 'p', 'v', 'm')
       and has_column_privilege('authenticated', c.oid, a.attnum, p.priv)
       and not has_table_privilege('authenticated', c.oid, p.priv) $$,
  array['profiles.display_name:UPDATE',
        'host_applications.org_name:INSERT','host_applications.org_role:INSERT',
        'host_applications.description:INSERT','host_applications.proof_url:INSERT',
        'events.title:INSERT','events.description:INSERT','events.category_id:INSERT','events.starts_at:INSERT',
        'events.ends_at:INSERT','events.event_type:INSERT','events.lat:INSERT','events.lng:INSERT',
        'events.room_note:INSERT','events.meeting_url:INSERT','events.visibility:INSERT','events.flyer_path:INSERT',
        'events.title:UPDATE','events.description:UPDATE','events.category_id:UPDATE','events.starts_at:UPDATE',
        'events.ends_at:UPDATE','events.event_type:UPDATE','events.lat:UPDATE','events.lng:UPDATE',
        'events.room_note:UPDATE','events.meeting_url:UPDATE','events.visibility:UPDATE','events.flyer_path:UPDATE',
        'events.status:UPDATE',
        'comments.event_id:INSERT','comments.body:INSERT','comments.parent_comment_id:INSERT','comments.body:UPDATE',
        'event_likes.event_id:INSERT','event_saves.event_id:INSERT'],
  'T-SEC-13: authenticated column-level privileges equal the allow-list exactly');
select is(
  (select count(*)
   from pg_class c join pg_namespace n on n.oid = c.relnamespace and n.nspname = 'public'
   join pg_attribute a on a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped
   cross join unnest(array['SELECT','INSERT','UPDATE','REFERENCES']) as p(priv)
   where c.relkind in ('r', 'p', 'v', 'm')
     and (has_column_privilege('anon', c.oid, a.attnum, p.priv)
          or has_table_privilege('anon', c.oid, p.priv)
          or has_table_privilege('anon', c.oid, 'DELETE')
          or has_table_privilege('anon', c.oid, 'TRUNCATE'))),
  0::bigint, 'T-SEC-13: anon has no effective table or column privilege in public (incl. via PUBLIC)');
select set_eq(
  $$ select p.proname::text from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'private' and has_function_privilege('authenticated', p.oid, 'execute') $$,
  array['is_active_member','is_suspended','can_write','has_role','current_university','can_view_event',
        'flyer_visible','flyer_attached','comment_parent_visible'],
  'T-SEC-13: authenticated can execute exactly the 6 private policy helpers + 2 flyer storage-policy helpers (P024, D-055) + comment_parent_visible (P026, D-065)');
select set_eq(
  $$ select p.oid::regprocedure::text from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and has_function_privilege('authenticated', p.oid, 'execute') $$,
  array['is_allowed_domain(text)',
        'approve_host_application(uuid)', 'reject_host_application(uuid,text)',
        'moderate_content(text,uuid,text,text)',
        'list_events(text,smallint,timestamp with time zone,timestamp with time zone,timestamp with time zone,uuid,integer)',
        'consume_extract_quota()'],
  'T-SEC-13: authenticated can execute exactly these functions in public: is_allowed_domain (P019), approve/reject_host_application, moderate_content (P020), list_events (P025, D-060), consume_extract_quota (P027, D-072)');

-- M1-05: a function created later by the migration role must not inherit PUBLIC execute.
create function public.t_sec_13_probe() returns integer language sql as 'select 1';
create function private.t_sec_13_probe() returns integer language sql as 'select 1';
select is(has_function_privilege('anon', 'public.t_sec_13_probe()', 'execute'), false,
  'T-SEC-13: a new public function is not executable by anon by default');
select is(has_function_privilege('authenticated', 'public.t_sec_13_probe()', 'execute'), false,
  'T-SEC-13: a new public function is not executable by authenticated by default');
select is(has_function_privilege('anon', 'private.t_sec_13_probe()', 'execute'), false,
  'T-SEC-13: a new private function is not executable by anon by default');
select is(has_function_privilege('authenticated', 'private.t_sec_13_probe()', 'execute'), false,
  'T-SEC-13: a new private function is not executable by authenticated by default');

-- ===========================================================================
-- T-SEC-09 (extended)  API roles can't create objects; app objects owned by postgres
-- ===========================================================================
select is(
  (select count(*) from unnest(array['anon','authenticated']) r(role)
   cross join unnest(array['public','private']) s(schema)
   where has_schema_privilege(r.role, s.schema, 'create')),
  0::bigint, 'T-SEC-09: anon/authenticated have no CREATE on schemas public or private');
select is(
  (select count(*) from (
     select c.relowner as owner from pg_class c join pg_namespace n on n.oid = c.relnamespace
     where n.nspname in ('public', 'private') and c.relkind in ('r', 'p', 'v', 'm', 'S')
     union all
     select p.proowner from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname in ('public', 'private')
   ) o where o.owner <> 'postgres'::regrole),
  0::bigint, 'T-SEC-09: every table, sequence and function in public/private is owned by postgres');

select * from finish();
rollback;
