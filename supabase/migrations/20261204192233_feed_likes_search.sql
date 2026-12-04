-- =============================================================================
-- CampusPulse — migration 7: feed + search function, like counts, no likes/saves on
-- cancelled events (P025)
-- =============================================================================
-- Implements: FR-14 (feed, keyset paging), FR-15 (search + filters), FR-20 (like counts),
-- FR-36 (visibility inherited: the function runs as the caller), FR-11 (cancelled events).
-- Decisions: D-060 (list_events = SECURITY INVOKER, pinned search_path; RLS decides rows),
-- D-061 (no NEW likes/saves on cancelled events; unlike/unsave keep the D-024 write gate),
-- D-063 (T-SOC-04). architecture §3 "Planned (P1, FR-20): like_count" is built here.
-- Tests: supabase/tests/feed_test.sql, security_test.sql (T-SEC-09/13).
-- =============================================================================


-- -----------------------------------------------------------------------------
-- 1. like_count (FR-20, T-SOC-04): maintained by a trigger, readable wherever the event is
-- -----------------------------------------------------------------------------
-- No INSERT/UPDATE grant is added: authenticated keeps exactly the §4.3 column list, so the
-- column can't be written by any API role (T-SEC-13 checks the exact list). SELECT comes
-- from the existing table-level grant, so the count is only readable through events RLS.
alter table public.events
  add column like_count integer not null default 0 check (like_count >= 0);

update public.events e
   set like_count = (select count(*) from public.event_likes l where l.event_id = e.id);

-- Runs as the owner (the liker can't update events). The UPDATE row-locks the event, so
-- concurrent likes are counted one after another.
create function private.event_likes_count()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    update public.events set like_count = like_count + 1 where id = new.event_id;
  else
    update public.events set like_count = greatest(like_count - 1, 0) where id = old.event_id;
  end if;
  return null;
end;
$$;

create trigger event_likes_count
  after insert or delete on public.event_likes
  for each row execute function private.event_likes_count();


-- -----------------------------------------------------------------------------
-- 2. D-061: no new likes or saves on a cancelled event (unlike / unsave still allowed)
-- -----------------------------------------------------------------------------
create function private.likes_saves_not_cancelled()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  if exists (select 1 from public.events e where e.id = new.event_id and e.status = 'cancelled') then
    raise exception 'Event is cancelled' using errcode = 'CP007';
  end if;
  return new;
end;
$$;

create trigger event_likes_not_cancelled
  before insert on public.event_likes
  for each row execute function private.likes_saves_not_cancelled();
create trigger event_saves_not_cancelled
  before insert on public.event_saves
  for each row execute function private.likes_saves_not_cancelled();


-- -----------------------------------------------------------------------------
-- 3. list_events (D-060): the Home feed and /explore
-- -----------------------------------------------------------------------------
-- SECURITY INVOKER: it reads public.events as the caller, so RLS (can_view_event) decides
-- which rows exist; the function only narrows them to the feed: published, visible, not
-- ended. Ordered by (starts_at, id); "Load more" passes the last row as the keyset cursor.
-- The keyword is a typed parameter matched literally (\ % _ escaped) against title or
-- description, case-insensitively; blank = no keyword. Page size 1–50 (default 20).
create function public.list_events(
  p_q            text        default null,
  p_category     smallint    default null,
  p_from         timestamptz default null,
  p_to           timestamptz default null,
  p_after_starts timestamptz default null,
  p_after_id     uuid        default null,
  p_limit        integer     default 20
)
returns setof public.events
language sql stable security invoker
set search_path = ''
as $$
  with k as (
    select case when nullif(btrim(coalesce(p_q, '')), '') is null then null
                else '%' || replace(replace(replace(left(btrim(p_q), 100), '\', '\\'), '%', '\%'), '_', '\_') || '%'
           end as pattern
  )
  select e.*
    from public.events e, k
   where e.status = 'published'
     and e.moderation = 'visible'
     and e.ends_at > now()
     and (k.pattern is null or e.title ilike k.pattern or e.description ilike k.pattern)
     and (p_category is null or e.category_id = p_category)
     and (p_from is null or e.starts_at >= p_from)
     and (p_to is null or e.starts_at < p_to)
     and (p_after_starts is null
          or e.starts_at > p_after_starts
          or (e.starts_at = p_after_starts and p_after_id is not null and e.id > p_after_id))
   order by e.starts_at, e.id
   limit least(greatest(coalesce(p_limit, 20), 1), 50);
$$;


-- -----------------------------------------------------------------------------
-- 4. Privileges (security.md §5)
-- -----------------------------------------------------------------------------
revoke all on function private.event_likes_count()           from public, anon, authenticated;
revoke all on function private.likes_saves_not_cancelled()   from public, anon, authenticated;
revoke all on function public.list_events(text, smallint, timestamptz, timestamptz, timestamptz, uuid, integer)
  from public, anon, authenticated;
grant execute on function public.list_events(text, smallint, timestamptz, timestamptz, timestamptz, uuid, integer)
  to authenticated;
