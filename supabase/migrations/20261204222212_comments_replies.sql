-- =============================================================================
-- CampusPulse — migration 8: Q&A comments and host replies (P026)
-- =============================================================================
-- Implements: FR-19 (questions + one level of host replies, D-023), FR-24 / FR-25 for
-- comments (word filter, 30/day + 10 s burst), FR-36 for comments (D-065), M1-01 / M1-04
-- (parent_comment_id re-granted only together with the reply-rules trigger; one error for
-- every invalid parent), D-045 (no deleting a question while a reply under it is hidden or
-- removed), D-064 (no new comments on cancelled events). Also fixes a P025 oracle: the
-- cancelled-event check on likes/saves ran before RLS and revealed invisible cancelled events.
-- Tests: supabase/tests/comments_test.sql, security_test.sql (T-SEC-09/12/13), data_test.sql.
--
-- Errors: P0002 "Question not available" (any invalid reply) · CP001 blocked words ·
-- CP004 daily limit · CP005 too fast · CP007 cancelled event · CP008 question can't be
-- deleted right now (D-045). 23503 (reported comment, D-035) is unchanged.
-- =============================================================================


-- -----------------------------------------------------------------------------
-- 1. Reply rules + is_host_reply + no new comments on cancelled events (BEFORE INSERT)
-- -----------------------------------------------------------------------------
-- A reply's parent must be a VISIBLE, TOP-LEVEL comment on the SAME event, and the author
-- must be that event's HOST (D-023). Every failure raises the same P0002, and this BEFORE
-- trigger runs before the parent foreign key is checked, so a non-existent parent can't be
-- told apart from an invalid one (M1-04). If the caller can't see the event at all, the
-- trigger stays silent and RLS answers with the same 42501 as for a missing event — so
-- neither "cancelled" nor "invalid parent" leaks anything about invisible events.
-- Rows written by a database session without a user (seed, fixtures) are validated too.
create function private.comments_before_insert()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  v_host   uuid;
  v_status public.event_status;
begin
  select e.host_id, e.status into v_host, v_status from public.events e where e.id = new.event_id;
  new.is_host_reply := (new.author_id is not distinct from v_host);

  if auth.uid() is not null and not private.can_view_event(new.event_id) then
    return new;                                   -- RLS refuses it (42501), like a missing event
  end if;

  if v_status = 'cancelled' then
    raise exception 'Event is cancelled' using errcode = 'CP007';          -- D-064
  end if;

  if new.parent_comment_id is not null
     and ( new.author_id is distinct from v_host
           or not exists (select 1 from public.comments p
                          where p.id = new.parent_comment_id
                            and p.event_id = new.event_id
                            and p.parent_comment_id is null
                            and p.moderation = 'visible') ) then
    raise exception 'Question not available' using errcode = 'P0002';
  end if;
  return new;
end;
$$;

create trigger comments_10_before_insert
  before insert on public.comments
  for each row execute function private.comments_before_insert();


-- -----------------------------------------------------------------------------
-- 2. Word filter on comments (FR-24) — the shared function from migration 6
-- -----------------------------------------------------------------------------
create function private.comments_check_blocked_terms()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  if private.contains_blocked_term(new.body) then
    raise exception 'Text contains words that are not allowed' using errcode = 'CP001';
  end if;
  return new;
end;
$$;

create trigger comments_20_check_blocked_terms
  before insert or update of body on public.comments
  for each row execute function private.comments_check_blocked_terms();


-- -----------------------------------------------------------------------------
-- 3. Comment quota (FR-25): 30/day + 10 s burst from quota_limits (migration 6)
-- -----------------------------------------------------------------------------
-- Counted for every comment written through the app / Data API: there author_id always
-- equals auth.uid() (column default, no INSERT grant on author_id, RLS check). Database
-- sessions inserting rows for other authors (seed, test fixtures) are not counted (D-059).
create function private.comments_consume_quota()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  if auth.uid() is not null and new.author_id = auth.uid() then
    perform private.consume_quota('comment');
  end if;
  return null;
end;
$$;

create trigger comments_90_consume_quota
  after insert on public.comments
  for each row execute function private.comments_consume_quota();


-- -----------------------------------------------------------------------------
-- 4. D-045: a question can't be deleted while any reply under it is hidden or removed
-- -----------------------------------------------------------------------------
-- (Deleting a question still removes its visible host reply — D-035 option 1A — and a
-- reported comment still can't be deleted at all: reports.comment_id is ON DELETE RESTRICT.)
create function private.comments_block_question_delete()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  if old.parent_comment_id is null
     and exists (select 1 from public.comments r
                 where r.parent_comment_id = old.id and r.moderation <> 'visible') then
    raise exception 'Comment can''t be deleted right now' using errcode = 'CP008';
  end if;
  return old;
end;
$$;

create trigger comments_block_question_delete
  before delete on public.comments
  for each row execute function private.comments_block_question_delete();


-- -----------------------------------------------------------------------------
-- 5. D-065: replies under a hidden/removed question are not readable either
-- -----------------------------------------------------------------------------
-- SECURITY DEFINER so the policy can look at the parent row without re-entering the
-- comments policy (recursive RLS); it returns only a boolean about that one parent.
create function private.comment_parent_visible(p_parent uuid)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (select 1 from public.comments p where p.id = p_parent and p.moderation = 'visible');
$$;

drop policy comments_select on public.comments;
create policy comments_select on public.comments
  for select to authenticated using (
    private.can_view_event(event_id)
    and ( ( moderation = 'visible'
            and (parent_comment_id is null or private.comment_parent_visible(parent_comment_id)) )
          or author_id = auth.uid()
          or private.has_role('moderator', (select e.university_id from public.events e where e.id = comments.event_id)) )
  );


-- -----------------------------------------------------------------------------
-- 5b. Proposed D-067: authors edit only VISIBLE comments. D-042 already stops them deleting
--     hidden/removed comments (moderation evidence); editing one would erase the evidence
--     just the same.
-- -----------------------------------------------------------------------------
drop policy comments_update_own on public.comments;
create policy comments_update_own on public.comments
  for update to authenticated
  using      (author_id = auth.uid() and moderation = 'visible' and private.can_write() and private.can_view_event(event_id))
  with check (author_id = auth.uid() and moderation = 'visible' and private.can_write() and private.can_view_event(event_id));


-- -----------------------------------------------------------------------------
-- 6. P025 fix: the cancelled-event check on likes/saves must not reveal invisible events
-- -----------------------------------------------------------------------------
create or replace function private.likes_saves_not_cancelled()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  if auth.uid() is not null and not private.can_view_event(new.event_id) then
    return new;                                   -- RLS refuses it (42501), like a missing event
  end if;
  if exists (select 1 from public.events e where e.id = new.event_id and e.status = 'cancelled') then
    raise exception 'Event is cancelled' using errcode = 'CP007';
  end if;
  return new;
end;
$$;


-- -----------------------------------------------------------------------------
-- 7. Privileges: parent_comment_id becomes insertable NOW that the reply trigger exists
--    (architecture §4.3, M1-01/M1-04). Nothing new for anon.
-- -----------------------------------------------------------------------------
grant insert (parent_comment_id) on public.comments to authenticated;

revoke all on function private.comments_before_insert()           from public, anon, authenticated;
revoke all on function private.comments_check_blocked_terms()     from public, anon, authenticated;
revoke all on function private.comments_consume_quota()           from public, anon, authenticated;
revoke all on function private.comments_block_question_delete()   from public, anon, authenticated;
revoke all on function private.likes_saves_not_cancelled()        from public, anon, authenticated;
revoke all on function private.comment_parent_visible(uuid)       from public, anon, authenticated;
grant execute on function private.comment_parent_visible(uuid) to authenticated;   -- D-065 (policy helper)
