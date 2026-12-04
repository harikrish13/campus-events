-- =============================================================================
-- CampusPulse — migration 3: signup domain pre-check (P019, auth UI)
-- =============================================================================
-- public.is_allowed_domain(text) lets the signup form say "use your university
-- email" while the user types, before any account exists — so it is callable by
-- anon. Approved by Hari for the auth UI (P013 open item, P019 plan).
--
-- It answers ONLY "is this exact domain on the allow-list?" with a boolean. It
-- returns no university, id or other data, and takes a bare domain, not an email
-- address (the form never sends the full address while typing). The approved
-- domains themselves are public information (they are the universities' own
-- email domains).
--
-- It is NOT the security control: the auth.users trigger (migration 1,
-- private.enforce_university_email) still rejects every non-approved signup,
-- whatever the form says. Tests: T-AUTH-02 (supabase/tests/domain_check_test.sql),
-- T-SEC-09 / T-SEC-13 allow-lists (exactly this function in public).
-- =============================================================================

create function public.is_allowed_domain(p_domain text)
returns boolean
language sql stable security definer      -- anon has no privileges on university_domains
set search_path = ''
as $$
  select coalesce(char_length(p_domain) <= 253, false)          -- NULL / oversized → false
     and exists (
           select 1 from public.university_domains d
           where d.domain = lower(btrim(p_domain))
         );
$$;

comment on function public.is_allowed_domain(text) is
  'Signup UX pre-check: TRUE iff the exact (trimmed, lower-cased) domain is an approved university '
  'domain. Anon-callable by design; returns nothing else. The auth.users trigger is the real check (P019).';

-- Migration 2 removed the EXECUTE-to-PUBLIC default; grant exactly what is needed.
revoke all on function public.is_allowed_domain(text) from public, anon, authenticated;
grant execute on function public.is_allowed_domain(text) to anon, authenticated;
