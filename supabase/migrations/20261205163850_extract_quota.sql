-- =============================================================================
-- CampusPulse — migration 9: AI flyer extraction quota (P027)
-- =============================================================================
-- Implements: FR-39 / FR-25 for flyer autofill — architecture §4.5 / §4.7 step 1.
-- The route handler /api/flyer/extract calls this RPC with the host's own session BEFORE
-- it calls the AI provider (after its file checks, D-069). One call = one extraction.
--
-- public.consume_extract_quota():
--   * caller must be an active member, not suspended (can_write) and hold the host role for
--     their own university (same check as creating an event; has_role includes admin);
--   * then private.consume_quota('extract') (migration 6): limits come only from
--     quota_limits (20 per host per day in the university's time zone, 200 per day across
--     all hosts by UTC date), applied atomically under concurrency (ADR-008). The function
--     takes no argument, so a caller can't supply a limit, role or university (T-SEC-10).
--   * Raised inside one statement: if the global budget refuses, the per-host increment is
--     rolled back with it.
-- Errors: 42501 "Autofill not available" (not allowed) · CP004 daily limit reached.
-- No audit row: extraction is not a privileged action (FR-29); usage rows are the record.
-- Tests: supabase/tests/flyer_ai_test.sql (T-AI-04, T-AI-05, T-SEC-10), security_test.sql
-- (T-SEC-09 search_path, T-SEC-13 allow-list, D-072).
-- =============================================================================

create function public.consume_extract_quota()
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not private.can_write()
     or not private.has_role('host', private.current_university()) then
    raise exception 'Autofill not available' using errcode = '42501';
  end if;

  perform private.consume_quota('extract');
end;
$$;

comment on function public.consume_extract_quota() is
  'P027: counts one AI flyer extraction for the calling host (FR-25, FR-39). Caller must be an '
  'active, non-suspended host; limits come only from quota_limits. 42501 not allowed, CP004 limit.';

revoke execute on function public.consume_extract_quota() from public, anon;
grant execute on function public.consume_extract_quota() to authenticated;
