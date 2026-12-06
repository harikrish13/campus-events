-- supabase/tests/domain_check_test.sql
-- public.is_allowed_domain(text): the anon-callable domain pre-check used by the
-- signup form for a friendly message (P019). It must answer exactly "is this an
-- approved domain?" and nothing else; the auth.users trigger stays the real check.
-- Test IDs: T-AUTH-02 (docs/traceability-matrix.md)
-- Runs in one transaction and rolls back. Independent of seed.sql; requires the
-- reference data installed by migration 1 (UNC Charlotte and its domains).
begin;
-- The hosted CLI session does not search the `extensions` schema (P028); pgTAP lives there.
set local search_path = public, extensions;
create extension if not exists pgtap with schema extensions;
select plan(18);

-- ---------------------------------------------------------------------------
-- Shape and privileges
-- ---------------------------------------------------------------------------
select has_function('public', 'is_allowed_domain', array['text'],
  'T-AUTH-02: public.is_allowed_domain(text) exists');
select is((select prorettype::regtype::text from pg_proc where oid = 'public.is_allowed_domain(text)'::regprocedure),
  'boolean', 'T-AUTH-02: it returns only a boolean');
select is((select prosecdef from pg_proc where oid = 'public.is_allowed_domain(text)'::regprocedure), true,
  'T-AUTH-02: SECURITY DEFINER (anon has no access to university_domains)');
select is((select 'search_path=""' = any(coalesce(proconfig, '{}')) from pg_proc
           where oid = 'public.is_allowed_domain(text)'::regprocedure), true,
  'T-AUTH-02: search_path pinned to empty');
select is(has_function_privilege('anon', 'public.is_allowed_domain(text)', 'execute'), true,
  'T-AUTH-02: anon can execute it (signup form, before an account exists)');
select is(has_function_privilege('authenticated', 'public.is_allowed_domain(text)', 'execute'), true,
  'T-AUTH-02: authenticated can execute it');

-- ---------------------------------------------------------------------------
-- Behaviour, as anon (exactly what the browser can do)
-- ---------------------------------------------------------------------------
set local role anon;
select is(public.is_allowed_domain('charlotte.edu'), true,  'T-AUTH-02: charlotte.edu allowed');
select is(public.is_allowed_domain('UNCC.EDU'), true,       'T-AUTH-02: uncc.edu allowed, case-insensitive');
select is(public.is_allowed_domain('  charlotte.edu '), true, 'T-AUTH-02: surrounding whitespace trimmed');
select is(public.is_allowed_domain('alumni.charlotte.edu'), false,   'T-AUTH-02: subdomain rejected (exact match)');
select is(public.is_allowed_domain('charlotte.edu.evil.com'), false, 'T-AUTH-02: look-alike rejected');
select is(public.is_allowed_domain('gmail.com'), false,     'T-AUTH-02: gmail.com rejected');
select is(public.is_allowed_domain('priya@charlotte.edu'), false,
  'T-AUTH-02: a full email address is not accepted (the form sends only the domain)');
select is(public.is_allowed_domain(''), false,              'T-AUTH-02: empty string rejected');
select is(public.is_allowed_domain(null), false,            'T-AUTH-02: NULL gives false, not NULL');
select is(public.is_allowed_domain(repeat('a', 300) || '.edu'), false, 'T-AUTH-02: oversized input rejected');
select throws_ok($$ select count(*) from public.university_domains $$, '42501', null,
  'T-AUTH-02: anon still cannot read university_domains directly');
reset role;

-- NFR-13: a newly inserted university domain works with no code change.
insert into public.universities (name, slug, timezone,
  event_min_lat, event_max_lat, event_min_lng, event_max_lng,
  campus_min_lat, campus_max_lat, campus_min_lng, campus_max_lng, center_lat, center_lng)
values ('Test State', 'test-state', 'America/New_York', 10, 11, 20, 21, 10.2, 10.8, 20.2, 20.8, 10.5, 20.5);
insert into public.university_domains (domain, university_id)
select 'test-state.example', id from public.universities where slug = 'test-state';
set local role anon;
select is(public.is_allowed_domain('test-state.example'), true,
  'T-AUTH-02: a newly added university domain is allowed (NFR-13)');
reset role;

select * from finish();
rollback;
