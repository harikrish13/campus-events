-- supabase/tests/storage_test.sql
-- Flyer storage (P024, FR-13, architecture §4.6, security.md §4 storage row).
-- Test IDs (docs/traceability-matrix.md): T-SEC-03, T-STOR-01 (SQL part), T-STOR-02,
-- T-ISO-05, T-ISO-04 (flyer part), T-RBAC-01 (upload part), T-SEC-06 (flyer-delete part).
-- Runs in one transaction and rolls back. Independent of seed.sql.
--
-- Note on deletes: Supabase's own trigger storage.protect_delete blocks every direct SQL
-- DELETE on storage.objects unless storage.allow_delete_query = 'true', which the Storage
-- API sets for its own deletes. The delete tests set it the same way, so what they
-- measure is OUR RLS policy (the authorization), not Supabase's safety trigger.
begin;
-- The hosted CLI session does not search the `extensions` schema (P028); pgTAP lives there.
set local search_path = public, extensions;
create extension if not exists pgtap with schema extensions;
select plan(26);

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

select pg_temp.new_user('d1000000-0000-4000-8000-000000000001', 't-st-h1@charlotte.edu');            -- H1 UNCC host
select pg_temp.new_user('d1000000-0000-4000-8000-000000000002', 't-st-h2@charlotte.edu');            -- H2 UNCC host
select pg_temp.new_user('d1000000-0000-4000-8000-000000000003', 't-st-s1@charlotte.edu');            -- S1 UNCC student
select pg_temp.new_user('d1000000-0000-4000-8000-000000000004', 't-st-ot@test-state.example');       -- OT Test State student
select pg_temp.new_user('d1000000-0000-4000-8000-000000000005', 't-st-sh@charlotte.edu');            -- SH suspended UNCC host
select pg_temp.new_user('d1000000-0000-4000-8000-000000000006', 't-st-uv@charlotte.edu', false);     -- UV unverified UNCC student

insert into public.user_roles (user_id, role, university_id)
select x.uid, 'host', p.university_id
from (values ('d1000000-0000-4000-8000-000000000001'::uuid), ('d1000000-0000-4000-8000-000000000002'::uuid),
             ('d1000000-0000-4000-8000-000000000005'::uuid)) as x(uid)
join public.profiles p on p.id = x.uid;
update public.account_status set suspended_at = now() where user_id = 'd1000000-0000-4000-8000-000000000005';

-- Objects (as postgres, like files already uploaded). o1/o2 get attached below.
insert into storage.objects (bucket_id, name) values
  ('flyers', 'd1000000-0000-4000-8000-000000000001/aa000000-0000-4000-8000-000000000001.png'),   -- o1 H1 (campus-only event)
  ('flyers', 'd1000000-0000-4000-8000-000000000001/aa000000-0000-4000-8000-000000000002.png'),   -- o2 H1 (open event)
  ('flyers', 'd1000000-0000-4000-8000-000000000001/aa000000-0000-4000-8000-000000000003.png'),   -- o3 H1 unattached
  ('flyers', 'd1000000-0000-4000-8000-000000000002/aa000000-0000-4000-8000-000000000004.png'),   -- o4 H2 unattached
  ('flyers', 'd1000000-0000-4000-8000-000000000005/aa000000-0000-4000-8000-000000000005.png'),   -- o5 SH unattached
  ('flyers', 'd1000000-0000-4000-8000-000000000001/aa000000-0000-4000-8000-000000000006.webp');  -- o6 H1 unattached

insert into public.events (id, host_id, university_id, title, category_id, starts_at, ends_at, event_type, lat, lng, visibility, flyer_path)
select x.id, 'd1000000-0000-4000-8000-000000000001', u.id, x.title, (select id from public.categories where name = 'Tech'),
       now() + interval '1 day', now() + interval '1 day 2 hours', 'in_person', u.center_lat, u.center_lng,
       x.vis::public.event_visibility, x.flyer
from (values ('e8000000-0000-4000-8000-000000000001'::uuid, 'Campus-only with flyer', 'campus_only',
              'd1000000-0000-4000-8000-000000000001/aa000000-0000-4000-8000-000000000001.png'),          -- EC
             ('e8000000-0000-4000-8000-000000000002'::uuid, 'Open with flyer', 'open',
              'd1000000-0000-4000-8000-000000000001/aa000000-0000-4000-8000-000000000002.png'),          -- EO
             ('e8000000-0000-4000-8000-000000000003'::uuid, 'No flyer yet', 'open', null))               -- EF
     as x(id, title, vis, flyer)
cross join public.universities u where u.slug = 'unc-charlotte';

-- ===========================================================================
-- Bucket: private, 4 MB, jpeg/png/webp only (FR-13, architecture §4.6; D-074 lowered 5 → 4 MB)
-- ===========================================================================
select is((select public from storage.buckets where id = 'flyers'), false, 'FR-13: the flyers bucket is private');
select is((select file_size_limit::text || '|' || array_to_string(allowed_mime_types, ',') from storage.buckets where id = 'flyers'),
  '4194304|image/jpeg,image/png,image/webp', 'FR-13 / D-074: bucket limits — 4 MB, JPEG/PNG/WebP only (no SVG)');

-- ===========================================================================
-- Upload policy: a host who can write, own folder, {host_id}/{uuid}.{jpg|png|webp}
-- ===========================================================================
select pg_temp.act_as('d1000000-0000-4000-8000-000000000001');
set local role authenticated;
select lives_ok($$ insert into storage.objects (bucket_id, name)
                   values ('flyers', 'd1000000-0000-4000-8000-000000000001/aa000000-0000-4000-8000-0000000000a1.jpg') $$,
  'Upload (control): a host uploads into their own folder');
select throws_ok($$ insert into storage.objects (bucket_id, name)
                    values ('flyers', 'd1000000-0000-4000-8000-000000000002/aa000000-0000-4000-8000-0000000000a2.jpg') $$,
  '42501', null, 'Upload: a host cannot upload into another host''s folder');
select throws_ok($$ insert into storage.objects (bucket_id, name)
                    values ('flyers', 'd1000000-0000-4000-8000-000000000001/flyer.svg') $$,
  '42501', null, 'Upload: a name that is not {uuid}.{jpg|png|webp} is refused');
reset role;
select pg_temp.act_as('d1000000-0000-4000-8000-000000000003');
set local role authenticated;
select throws_ok($$ insert into storage.objects (bucket_id, name)
                    values ('flyers', 'd1000000-0000-4000-8000-000000000003/aa000000-0000-4000-8000-0000000000a3.png') $$,
  '42501', null, 'Upload: a student (no host role) cannot upload flyers');
reset role;
select pg_temp.act_as('d1000000-0000-4000-8000-000000000005');
set local role authenticated;
select throws_ok($$ insert into storage.objects (bucket_id, name)
                    values ('flyers', 'd1000000-0000-4000-8000-000000000005/aa000000-0000-4000-8000-0000000000a5.png') $$,
  '42501', null, 'T-RBAC-01 (upload part): a suspended host cannot upload a flyer');
reset role;

-- No UPDATE policy: an uploaded flyer can't be overwritten or moved.
select pg_temp.act_as('d1000000-0000-4000-8000-000000000001');
set local role authenticated;
select lives_ok($$ update storage.objects set name = 'd1000000-0000-4000-8000-000000000001/aa000000-0000-4000-8000-0000000000ff.png'
                   where name = 'd1000000-0000-4000-8000-000000000001/aa000000-0000-4000-8000-000000000003.png' $$,
  'No update: a rename attempt raises nothing but is filtered by RLS');
reset role;
select is((select count(*) from storage.objects where name = 'd1000000-0000-4000-8000-000000000001/aa000000-0000-4000-8000-000000000003.png'),
  1::bigint, 'No update: the object kept its name (no overwrite / move)');

-- ===========================================================================
-- T-ISO-05 / T-STOR-01 (SQL part)  Who can read a flyer object (needed to get a signed URL)
-- ===========================================================================
select pg_temp.act_as('d1000000-0000-4000-8000-000000000004');
set local role authenticated;
select is((select count(*) from storage.objects where name = 'd1000000-0000-4000-8000-000000000001/aa000000-0000-4000-8000-000000000001.png'),
  0::bigint, 'T-ISO-05 / T-STOR-01: another university''s student cannot read a campus-only event''s flyer');
select is((select count(*) from storage.objects where name = 'd1000000-0000-4000-8000-000000000001/aa000000-0000-4000-8000-000000000002.png'),
  1::bigint, 'T-ISO-05 (control): they can read an open event''s flyer');
reset role;
select pg_temp.act_as('d1000000-0000-4000-8000-000000000003');
set local role authenticated;
select is((select count(*) from storage.objects where name = 'd1000000-0000-4000-8000-000000000001/aa000000-0000-4000-8000-000000000001.png'),
  1::bigint, 'T-ISO-05 (control): a same-university student can read the campus-only flyer');
select is((select count(*) from storage.objects where name = 'd1000000-0000-4000-8000-000000000001/aa000000-0000-4000-8000-000000000003.png'),
  0::bigint, 'T-ISO-05: nobody but the owner can read a flyer not attached to a visible event');
reset role;
select pg_temp.act_as('d1000000-0000-4000-8000-000000000001');
set local role authenticated;
select is((select count(*) from storage.objects where name like 'd1000000-0000-4000-8000-000000000001/%'),
  5::bigint, 'T-ISO-05 (control): the owner reads all their own flyers, attached or not');
reset role;
select pg_temp.act_as('d1000000-0000-4000-8000-000000000006');
set local role authenticated;
select is((select count(*) from storage.objects where bucket_id = 'flyers'), 0::bigint,
  'T-ISO-05: an unverified user reads no flyer at all');
reset role;

-- T-ISO-04 (flyer part): open → campus-only removes the other university's access
update public.events set visibility = 'campus_only' where id = 'e8000000-0000-4000-8000-000000000002';
select pg_temp.act_as('d1000000-0000-4000-8000-000000000004');
set local role authenticated;
select is((select count(*) from storage.objects where name = 'd1000000-0000-4000-8000-000000000001/aa000000-0000-4000-8000-000000000002.png'),
  0::bigint, 'T-ISO-04: after open → campus-only, the other university can no longer read the flyer (no new signed URL)');
reset role;

-- ===========================================================================
-- T-SEC-03  An event may reference only an existing flyer in its own host's folder
-- ===========================================================================
select pg_temp.act_as('d1000000-0000-4000-8000-000000000001');
set local role authenticated;
select throws_ok($$ update public.events set flyer_path = 'd1000000-0000-4000-8000-000000000002/aa000000-0000-4000-8000-000000000004.png'
                    where id = 'e8000000-0000-4000-8000-000000000003' $$,
  'CP003', null, 'T-SEC-03: attaching another host''s (existing) flyer is rejected');
select throws_ok($$ update public.events set flyer_path = 'd1000000-0000-4000-8000-000000000001/aa000000-0000-4000-8000-0000000000ee.png'
                    where id = 'e8000000-0000-4000-8000-000000000003' $$,
  'CP003', null, 'T-SEC-03: attaching a flyer that does not exist is rejected');
select throws_ok($$ update public.events set flyer_path = 'd1000000-0000-4000-8000-000000000001/../d1000000-0000-4000-8000-000000000002/aa000000-0000-4000-8000-000000000004.png'
                    where id = 'e8000000-0000-4000-8000-000000000003' $$,
  'CP003', null, 'T-SEC-03: a path that is not {own id}/{uuid}.{ext} is rejected');
select throws_ok($$ insert into public.events (title, category_id, starts_at, ends_at, event_type, lat, lng, visibility, flyer_path)
                    values ('Borrowed flyer', (select id from public.categories where name = 'Tech'), now() + interval '1 day',
                            now() + interval '1 day 1 hour', 'in_person', 35.3071, -80.7337, 'open',
                            'd1000000-0000-4000-8000-000000000002/aa000000-0000-4000-8000-000000000004.png') $$,
  'CP003', null, 'T-SEC-03: creating an event with another host''s flyer is rejected');
select lives_ok($$ update public.events set flyer_path = 'd1000000-0000-4000-8000-000000000001/aa000000-0000-4000-8000-000000000003.png'
                   where id = 'e8000000-0000-4000-8000-000000000003' $$,
  'T-SEC-03 (control): attaching your own existing flyer is accepted');
reset role;

-- ===========================================================================
-- T-STOR-02 / T-SEC-06  Deleting flyers: owner, can_write, and not attached to an event
-- ===========================================================================
select set_config('storage.allow_delete_query', 'true', true);   -- as the Storage API does (see header)
select pg_temp.act_as('d1000000-0000-4000-8000-000000000001');
set local role authenticated;
delete from storage.objects where name = 'd1000000-0000-4000-8000-000000000001/aa000000-0000-4000-8000-000000000001.png';
delete from storage.objects where name = 'd1000000-0000-4000-8000-000000000001/aa000000-0000-4000-8000-000000000003.png';
delete from storage.objects where name = 'd1000000-0000-4000-8000-000000000001/aa000000-0000-4000-8000-000000000006.webp';
reset role;
select is((select count(*) from storage.objects where name = 'd1000000-0000-4000-8000-000000000001/aa000000-0000-4000-8000-000000000001.png'),
  1::bigint, 'T-STOR-02: a host cannot delete a flyer attached to an event');
select is((select count(*) from storage.objects where name = 'd1000000-0000-4000-8000-000000000001/aa000000-0000-4000-8000-000000000003.png'),
  1::bigint, 'T-STOR-02: a flyer attached by an edit is protected too');
select is((select count(*) from storage.objects where name = 'd1000000-0000-4000-8000-000000000001/aa000000-0000-4000-8000-000000000006.webp'),
  0::bigint, 'T-STOR-02 (control): the owner can delete an unattached flyer');
select pg_temp.act_as('d1000000-0000-4000-8000-000000000002');
set local role authenticated;
delete from storage.objects where name like 'd1000000-0000-4000-8000-000000000001/%';
reset role;
select is((select count(*) from storage.objects where name like 'd1000000-0000-4000-8000-000000000001/%'), 4::bigint,
  'T-STOR-02: another host cannot delete any of H1''s flyers');
select pg_temp.act_as('d1000000-0000-4000-8000-000000000005');
set local role authenticated;
delete from storage.objects where name = 'd1000000-0000-4000-8000-000000000005/aa000000-0000-4000-8000-000000000005.png';
reset role;
select is((select count(*) from storage.objects where name = 'd1000000-0000-4000-8000-000000000005/aa000000-0000-4000-8000-000000000005.png'),
  1::bigint, 'T-SEC-06 (flyer part): a suspended host cannot delete even an unattached own flyer');

select * from finish();
rollback;
