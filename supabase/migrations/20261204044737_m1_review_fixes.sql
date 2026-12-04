-- =============================================================================
-- CampusPulse — migration 2: fixes from the migration-1 security review
-- =============================================================================
-- Review: ai-context/reviews/P015_chatgpt_migration1_review.md (ChatGPT)
-- Disposition: ai-context/reviews/P016_claude_disposition_migration1.md (approved)
-- Decisions: D-035 – D-042. Scope = every "Now" row of P016 (D-039), plus Hari's
-- additions: reported comments can't be deleted (D-035), authors can't delete
-- hidden/removed comments (D-042), deferred features closed at the database (D-041).
-- Migration 1 is applied and is NOT edited (CLAUDE.md rule 4).
-- Tests: supabase/tests/*_test.sql (T-SEC-12/13/14, T-ISO-04/07/09, T-DATA-03/04, ...).
-- =============================================================================


-- -----------------------------------------------------------------------------
-- 1. M1-05: functions created later by the migration role get NO execute via PUBLIC.
-- -----------------------------------------------------------------------------
-- Migration 1 only revoked the Supabase per-schema defaults from anon/authenticated;
-- PostgreSQL's built-in default (EXECUTE to PUBLIC) still applied, so a new function
-- was callable by every role. This global revoke covers every schema. Each privileged
-- function must still REVOKE/GRANT explicitly (CLAUDE.md rule 7).
alter default privileges for role postgres revoke execute on functions from public;


-- -----------------------------------------------------------------------------
-- 2. M1-06: a missing account_status row fails CLOSED (counts as suspended).
-- -----------------------------------------------------------------------------
-- Not suspended = a row exists AND suspended_at is null. CREATE OR REPLACE keeps the
-- function's owner and its grants (authenticated EXECUTE, nothing for public/anon).
create or replace function private.is_suspended()
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select not exists (
    select 1 from public.account_status s
    where s.user_id = auth.uid()
      and s.suspended_at is null
  );
$$;


-- -----------------------------------------------------------------------------
-- 3. M1-07 (D-040): document has_role's semantics; no behaviour change.
-- -----------------------------------------------------------------------------
comment on function private.has_role(public.app_role, uuid) is
  'TRUE if the CALLER (auth.uid()) is a verified member and holds role r for university uni, '
  'OR holds admin for any university. Role-or-admin, caller only: do not use it for an exact-role '
  'check or to inspect another user''s roles — privileged RPCs add dedicated helpers (D-040).';


-- -----------------------------------------------------------------------------
-- 4. M1-09 (D-037): display-name fallback is a neutral alias, never the email local part.
-- -----------------------------------------------------------------------------
-- Leading/trailing whitespace of every kind is trimmed (M1-12), the result is capped
-- at 50 chars, and an empty / whitespace-only name becomes 'Member-' + the first six
-- hex characters of the user id (upper case).
create or replace function private.handle_new_user()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  v_uni  uuid;
  v_name text;
begin
  select d.university_id into strict v_uni
  from public.university_domains d
  where d.domain = lower(btrim(substring(new.email from '@([^@]+)$')));

  v_name := regexp_replace(coalesce(new.raw_user_meta_data ->> 'display_name', ''),
                           '^[[:space:]]+|[[:space:]]+$', '', 'g');
  v_name := left(v_name, 50);
  if v_name !~ '[^[:space:]]' then
    v_name := 'Member-' || upper(left(replace(new.id::text, '-', ''), 6));
  end if;

  insert into public.profiles (id, university_id, display_name) values (new.id, v_uni, v_name);
  insert into public.account_status (user_id) values (new.id);
  return new;
end;
$$;

-- Unchanged privileges, restated so this migration is self-evidently safe.
revoke all on function private.is_suspended()    from public, anon;
revoke all on function private.handle_new_user() from public, anon, authenticated;


-- -----------------------------------------------------------------------------
-- 5. M1-10: event times must be finite (no 'infinity' / '-infinity').
-- -----------------------------------------------------------------------------
alter table public.events
  add constraint events_times_finite check (isfinite(starts_at) and isfinite(ends_at));


-- -----------------------------------------------------------------------------
-- 6. M1-12: required text must contain a non-whitespace character.
-- -----------------------------------------------------------------------------
-- btrim() strips spaces only, so tab/newline-only text passed. Same length caps as before.
-- Known limitation (requirements §4): [[:space:]] may not match every Unicode space
-- (e.g. non-breaking or zero-width spaces).
alter table public.profiles
  drop constraint profiles_display_name_check,
  add  constraint profiles_display_name_check
       check (char_length(display_name) <= 50 and display_name ~ '[^[:space:]]');
alter table public.host_applications
  drop constraint host_applications_org_name_check,
  add  constraint host_applications_org_name_check
       check (char_length(org_name) <= 200 and org_name ~ '[^[:space:]]'),
  drop constraint host_applications_org_role_check,
  add  constraint host_applications_org_role_check
       check (char_length(org_role) <= 200 and org_role ~ '[^[:space:]]'),
  drop constraint host_applications_description_check,
  add  constraint host_applications_description_check
       check (char_length(description) <= 2000 and description ~ '[^[:space:]]');
alter table public.events
  drop constraint events_title_check,
  add  constraint events_title_check
       check (char_length(title) <= 120 and title ~ '[^[:space:]]');
alter table public.comments
  drop constraint comments_body_check,
  add  constraint comments_body_check
       check (char_length(body) <= 500 and body ~ '[^[:space:]]');
alter table public.reports
  drop constraint reports_reason_check,
  add  constraint reports_reason_check
       check (char_length(reason) <= 500 and reason ~ '[^[:space:]]');


-- -----------------------------------------------------------------------------
-- 7. M1-01 / M1-04 / D-035 / D-042: comment relationships and moderation evidence
-- -----------------------------------------------------------------------------
-- (a) No client-supplied parent until the comments migration adds the reply trigger
--     (same event, top-level parent, event host only — D-023). Closes cross-event
--     reply links and the parent-FK existence oracle.
revoke insert (parent_comment_id) on public.comments from authenticated;

-- (b) A comment that has ANY report (pending, dismissed or actioned) can't be deleted —
--     not by its author, and not indirectly by a cascade (question → host reply,
--     user deletion, event deletion by SQL). Side effects: requirements §4.
alter table public.reports
  drop constraint reports_comment_id_fkey,
  add  constraint reports_comment_id_fkey
       foreign key (comment_id) references public.comments (id) on delete restrict;

-- (c) Authors may delete only their visible comments; hidden/removed ones stay as
--     moderation evidence (RLS filters the delete to 0 rows).
drop policy comments_delete_own on public.comments;
create policy comments_delete_own on public.comments
  for delete to authenticated
  using (author_id = auth.uid() and moderation = 'visible' and private.can_write());


-- -----------------------------------------------------------------------------
-- 8. M1-03: a reporter sees their report only while they can still see its target
-- -----------------------------------------------------------------------------
-- FR-36 lists reports among the paths that inherit event visibility.
drop policy reports_select on public.reports;
create policy reports_select on public.reports
  for select to authenticated using (
    ( reporter_id = auth.uid()
      and private.is_active_member()
      and ( (reports.event_id is not null and private.can_view_event(reports.event_id))
         or (reports.comment_id is not null
             and exists (select 1 from public.comments c where c.id = reports.comment_id)) ) )  -- comments RLS applies
    or private.has_role('moderator', coalesce(
         (select e.university_id from public.events e where e.id = reports.event_id),
         (select e.university_id from public.comments c join public.events e on e.id = c.event_id
          where c.id = reports.comment_id)))
  );


-- -----------------------------------------------------------------------------
-- 9. D-041 scope cut: deferred features closed at the database
-- -----------------------------------------------------------------------------
-- Reports (FR-26/27) and follows (FR-21) are deferred. Until their feature migrations,
-- authenticated may not create rows (revoking table INSERT also revokes the column
-- grants). This also resolves M1-02 (following non-hosts) for now; the follows
-- migration must add the host-role check (D-034) when it re-grants INSERT.
-- SELECT/DELETE stay so the existing policies remain coherent; no rows can be created.
revoke insert on public.reports      from authenticated;
revoke insert on public.host_follows from authenticated;
