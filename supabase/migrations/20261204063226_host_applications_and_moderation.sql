-- =============================================================================
-- CampusPulse — migration 4: host-application decisions + moderator content actions (P020)
-- =============================================================================
-- Implements: FR-06/07/08 (host onboarding), FR-29 P0 part (audit of host decisions),
-- moderator hide/remove/restore kept by the scope cut (D-041, D-044), M1-11 for
-- proof_url. Rules: architecture §4.5 (privileged RPCs), security.md §5 checklist,
-- CLAUDE.md rule 7. Decisions: D-047 (removed is final in the app; admins fix by SQL),
-- D-048 (no self-moderation; moderators can't act on admin-owned content).
--
-- Every function: SECURITY DEFINER (runs as the table owner, so it can write columns
-- and tables no API role can), SET search_path = '', schema-qualified names, checks
-- can_write() + role + university FIRST, locks the row it changes, writes its change
-- and the audit row in the same transaction, EXECUTE only for authenticated.
--
-- Errors (mapped to friendly text in the app, never shown raw):
--   P0002 "... not available"  not found, not allowed, or own application — one message,
--                              so callers can't probe which (I5)
--   55000 already decided / action not allowed in the current state
--   42501 a moderator acting on their own or an admin's content (they can already see it)
--   22023 missing reason / unknown action or target
-- Tests: supabase/tests/host_moderation_test.sql (T-RBAC-02/03/04, T-SEC-07, T-MOD-07,
-- T-MOD-08), tests/concurrency/approve-race.mjs (T-CON-04), T-SEC-09/13 allow-lists.
-- =============================================================================


-- -----------------------------------------------------------------------------
-- 1. M1-11: proof links need a real host and no userinfo
-- -----------------------------------------------------------------------------
-- Same pattern text as src/schemas/host-application.ts (unit test compares them):
-- https, host = labels with at least one dot, optional port, then / ? or # and no
-- whitespace. Blocks "https://trusted.edu@evil.example", "https:///x", backslashes.
-- events.meeting_url gets the same rule with the events task.
alter table public.host_applications
  drop constraint host_applications_proof_url_check,
  add  constraint host_applications_proof_url_check
       check (proof_url ~ '^https://[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)+(:[0-9]{1,5})?([/?#]\S*)?$'
              and char_length(proof_url) <= 500);


-- -----------------------------------------------------------------------------
-- 2. approve_host_application(id) — FR-07/08: atomic status + host role + audit row
-- -----------------------------------------------------------------------------
create function public.approve_host_application(p_application_id uuid)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_app public.host_applications%rowtype;
  v_uni uuid;
begin
  if not private.can_write() then                     -- verified, not suspended
    raise exception 'Application not available' using errcode = 'P0002';
  end if;

  -- Lock first: a concurrent decision on the same application waits here and then
  -- sees the committed status (T-CON-04).
  select * into v_app from public.host_applications where id = p_application_id for update;
  if not found then
    raise exception 'Application not available' using errcode = 'P0002';
  end if;

  select p.university_id into v_uni from public.profiles p where p.id = v_app.user_id;

  -- Moderator of the applicant's university (has_role: role OR admin, caller only — D-040);
  -- nobody decides their own application.
  if v_app.user_id = auth.uid() or not private.has_role('moderator', v_uni) then
    raise exception 'Application not available' using errcode = 'P0002';
  end if;

  if v_app.status <> 'pending' then
    raise exception 'Application already decided' using errcode = '55000';
  end if;

  update public.host_applications
     set status = 'approved', decided_by = auth.uid(), decided_at = now(), decision_reason = null
   where id = v_app.id;

  -- Approval can grant only the host role, only for the applicant's own university (FR-08).
  insert into public.user_roles (user_id, role, university_id, granted_by)
  values (v_app.user_id, 'host', v_uni, auth.uid())
  on conflict (user_id, role) do nothing;

  insert into public.audit_log (actor_id, university_id, action, target_table, target_id)
  values (auth.uid(), v_uni, 'approve_host_application', 'host_applications', v_app.id::text);
end;
$$;


-- -----------------------------------------------------------------------------
-- 3. reject_host_application(id, reason) — reason required; applicant may re-apply (FR-06)
-- -----------------------------------------------------------------------------
create function public.reject_host_application(p_application_id uuid, p_reason text)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_app    public.host_applications%rowtype;
  v_uni    uuid;
  v_reason text := regexp_replace(coalesce(p_reason, ''), '^[[:space:]]+|[[:space:]]+$', '', 'g');
begin
  if not private.can_write() then
    raise exception 'Application not available' using errcode = 'P0002';
  end if;

  select * into v_app from public.host_applications where id = p_application_id for update;
  if not found then
    raise exception 'Application not available' using errcode = 'P0002';
  end if;

  select p.university_id into v_uni from public.profiles p where p.id = v_app.user_id;
  if v_app.user_id = auth.uid() or not private.has_role('moderator', v_uni) then
    raise exception 'Application not available' using errcode = 'P0002';
  end if;

  if v_reason !~ '[^[:space:]]' or char_length(v_reason) > 500 then
    raise exception 'A reason is required' using errcode = '22023';
  end if;

  if v_app.status <> 'pending' then
    raise exception 'Application already decided' using errcode = '55000';
  end if;

  update public.host_applications
     set status = 'rejected', decided_by = auth.uid(), decided_at = now(), decision_reason = v_reason
   where id = v_app.id;

  insert into public.audit_log (actor_id, university_id, action, target_table, target_id, reason)
  values (auth.uid(), v_uni, 'reject_host_application', 'host_applications', v_app.id::text, v_reason);
end;
$$;


-- -----------------------------------------------------------------------------
-- 4. moderate_content(target, id, action, reason) — hide / remove / restore (D-041, D-044)
-- -----------------------------------------------------------------------------
-- Transitions: hide visible→hidden · remove visible|hidden→removed · restore hidden→visible.
-- Removed is final in the app (D-047). No report logic (reports deferred, D-041).
create function public.moderate_content(p_target text, p_id uuid, p_action text, p_reason text)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_uni    uuid;
  v_owner  uuid;
  v_state  public.moderation_state;
  v_new    public.moderation_state;
  v_table  text;
  v_reason text := regexp_replace(coalesce(p_reason, ''), '^[[:space:]]+|[[:space:]]+$', '', 'g');
begin
  if p_target not in ('event', 'comment') then
    raise exception 'Unknown target' using errcode = '22023';
  end if;
  if p_action not in ('hide', 'remove', 'restore') then
    raise exception 'Unknown action' using errcode = '22023';
  end if;
  if not private.can_write() then
    raise exception 'Content not available' using errcode = 'P0002';
  end if;

  if p_target = 'event' then
    v_table := 'events';
    select e.university_id, e.host_id, e.moderation into v_uni, v_owner, v_state
      from public.events e where e.id = p_id
      for update;
  else
    v_table := 'comments';
    select e.university_id, c.author_id, c.moderation into v_uni, v_owner, v_state
      from public.comments c join public.events e on e.id = c.event_id
     where c.id = p_id
       for update of c;
  end if;

  if v_uni is null or not private.has_role('moderator', v_uni) then
    raise exception 'Content not available' using errcode = 'P0002';
  end if;

  -- D-048: not your own content; content by an admin only by another admin.
  if v_owner = auth.uid() then
    raise exception 'You cannot moderate your own content' using errcode = '42501';
  end if;
  if exists (select 1 from public.user_roles r where r.user_id = v_owner and r.role = 'admin')
     and not exists (select 1 from public.user_roles r where r.user_id = auth.uid() and r.role = 'admin') then
    raise exception 'Only an admin can moderate this content' using errcode = '42501';
  end if;

  if v_reason !~ '[^[:space:]]' or char_length(v_reason) > 500 then
    raise exception 'A reason is required' using errcode = '22023';
  end if;

  v_new := case
    when p_action = 'hide'    and v_state = 'visible'                then 'hidden'
    when p_action = 'remove'  and v_state in ('visible', 'hidden')   then 'removed'
    when p_action = 'restore' and v_state = 'hidden'                 then 'visible'
  end::public.moderation_state;
  if v_new is null then
    raise exception 'This action is not allowed for the content''s current state' using errcode = '55000';
  end if;

  if p_target = 'event' then
    update public.events set moderation = v_new where id = p_id;
  else
    update public.comments set moderation = v_new where id = p_id;
  end if;

  insert into public.audit_log (actor_id, university_id, action, target_table, target_id, reason)
  values (auth.uid(), v_uni, 'moderate_content:' || p_action, v_table, p_id::text, v_reason);
end;
$$;


-- -----------------------------------------------------------------------------
-- 5. Privileges: authenticated only (security.md §5). Migration 2 removed the
--    EXECUTE-to-PUBLIC default; revoke explicitly anyway.
-- -----------------------------------------------------------------------------
revoke all on function public.approve_host_application(uuid)            from public, anon, authenticated;
revoke all on function public.reject_host_application(uuid, text)       from public, anon, authenticated;
revoke all on function public.moderate_content(text, uuid, text, text)  from public, anon, authenticated;
grant execute on function public.approve_host_application(uuid)           to authenticated;
grant execute on function public.reject_host_application(uuid, text)      to authenticated;
grant execute on function public.moderate_content(text, uuid, text, text) to authenticated;
