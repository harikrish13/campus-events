-- =============================================================================
-- CampusPulse — migration 5: fixes from the independent review of migration 4 (P022)
-- =============================================================================
-- Review: ai-context/reviews/P021_chatgpt_migration4_review.md. Disposition approved by
-- Hari as D-051 (findings) and D-052 (test IDs). Both defects were reproduced locally
-- before fixing (P022).
--
--   M4-01 (Low, D-051): the RPCs locked the target row BEFORE checking the caller's role,
--         so a caller with no right to act waited on another session's lock — a timing
--         side channel revealing that the id exists. Fix: the role / university / not-self
--         conditions are part of the locking query, so such a caller never takes or waits
--         for the lock and gets the same immediate "not available" as for a missing id.
--         The checks after the lock stay (each statement sees newly committed data).
--   M4-02 (Low): `p_target NOT IN (...)` is NULL for a NULL target, so a NULL target fell
--         into the comment branch and could moderate a comment. NULL target/action → 22023.
--   M4-03 (hardening): can_write() is checked again AFTER the lock, so a moderator
--         suspended while waiting for it is refused.
--
-- Behaviour, error codes and messages are otherwise unchanged (see migration 4 header).
-- CREATE OR REPLACE keeps owner and privileges; the REVOKE/GRANT lines are restated anyway.
-- Tests: supabase/tests/host_moderation_test.sql (T-MOD-08 NULL cases, T-RBAC-03/04,
-- T-SEC-07 additions), tests/concurrency/moderation-races.mjs (T-CON-05/06/07).
-- =============================================================================


-- -----------------------------------------------------------------------------
-- 1. approve_host_application(id)
-- -----------------------------------------------------------------------------
create or replace function public.approve_host_application(p_application_id uuid)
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

  -- M4-01: only a moderator of the applicant's university (or an admin), never the applicant,
  -- matches the row — so nobody else ever takes or waits for its lock. A concurrent decision
  -- by an allowed moderator waits here and then sees the committed status (T-CON-04/05).
  select a.* into v_app
    from public.host_applications a
    join public.profiles p on p.id = a.user_id
   where a.id = p_application_id
     and a.user_id <> auth.uid()
     and private.has_role('moderator', p.university_id)
     for update of a;
  if not found then
    raise exception 'Application not available' using errcode = 'P0002';
  end if;

  -- M4-03: re-check after (possibly) waiting for the lock.
  if not private.can_write() then
    raise exception 'Application not available' using errcode = 'P0002';
  end if;

  select p.university_id into v_uni from public.profiles p where p.id = v_app.user_id;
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
-- 2. reject_host_application(id, reason)
-- -----------------------------------------------------------------------------
create or replace function public.reject_host_application(p_application_id uuid, p_reason text)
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

  -- M4-01: authorization is part of the locking query (see approve_host_application).
  select a.* into v_app
    from public.host_applications a
    join public.profiles p on p.id = a.user_id
   where a.id = p_application_id
     and a.user_id <> auth.uid()
     and private.has_role('moderator', p.university_id)
     for update of a;
  if not found then
    raise exception 'Application not available' using errcode = 'P0002';
  end if;

  -- M4-03: re-check after (possibly) waiting for the lock.
  if not private.can_write() then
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
-- 3. moderate_content(target, id, action, reason)
-- -----------------------------------------------------------------------------
-- Transitions unchanged: hide visible→hidden · remove visible|hidden→removed ·
-- restore hidden→visible. Removed is final in the app (D-047).
create or replace function public.moderate_content(p_target text, p_id uuid, p_action text, p_reason text)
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
  -- M4-02: NOT IN is NULL (not true) for a NULL argument, so test NULL explicitly.
  if p_target is null or p_target not in ('event', 'comment') then
    raise exception 'Unknown target' using errcode = '22023';
  end if;
  if p_action is null or p_action not in ('hide', 'remove', 'restore') then
    raise exception 'Unknown action' using errcode = '22023';
  end if;
  if not private.can_write() then
    raise exception 'Content not available' using errcode = 'P0002';
  end if;

  -- M4-01: only a moderator of the content's university (or an admin) matches the row, so
  -- nobody else takes or waits for its lock. Concurrent actions by allowed moderators
  -- serialize here (T-CON-06).
  if p_target = 'event' then
    v_table := 'events';
    select e.university_id, e.host_id, e.moderation into v_uni, v_owner, v_state
      from public.events e
     where e.id = p_id
       and private.has_role('moderator', e.university_id)
       for update;
  else
    v_table := 'comments';
    select e.university_id, c.author_id, c.moderation into v_uni, v_owner, v_state
      from public.comments c join public.events e on e.id = c.event_id
     where c.id = p_id
       and private.has_role('moderator', e.university_id)
       for update of c;
  end if;

  -- No row (missing or not allowed) leaves v_uni NULL. M4-03: can_write() re-checked
  -- after (possibly) waiting for the lock.
  if v_uni is null or not private.can_write() or not private.has_role('moderator', v_uni) then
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
-- 4. Privileges (unchanged; restated): authenticated only (security.md §5)
-- -----------------------------------------------------------------------------
revoke all on function public.approve_host_application(uuid)            from public, anon, authenticated;
revoke all on function public.reject_host_application(uuid, text)       from public, anon, authenticated;
revoke all on function public.moderate_content(text, uuid, text, text)  from public, anon, authenticated;
grant execute on function public.approve_host_application(uuid)           to authenticated;
grant execute on function public.reject_host_application(uuid, text)      to authenticated;
grant execute on function public.moderate_content(text, uuid, text, text) to authenticated;
