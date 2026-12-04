-- =============================================================================
-- CampusPulse — migration 6: events rules, flyer storage, word filter, quotas (P024)
-- =============================================================================
-- Implements: FR-09/10/11/13 (events + flyers), FR-24 (word filter, events now; the
-- shared function is ready for comments), FR-25 (daily event quota; burst + global caps
-- in the shared function for comments / extraction later), FR-38, FR-40 (meeting URL).
-- Pre-deploy gate items (D-031, D-033): word filter, quotas, flyer ownership (T-SEC-03),
-- event-area check (T-EVT-08). Decisions: D-054 (no event burst), D-055 (2 storage-policy
-- helpers for authenticated), D-056 (normalization tested in SQL), D-057 (a cancelled event
-- can't be edited). Rules: architecture §4.4, §4.6, §4.9; security.md §4; CLAUDE.md rule 7.
--
-- Error contract (mapped to fixed messages in src/features/events/errors.ts, never raw):
--   CP001 blocked words · CP002 pin outside the event area · CP003 flyer not available ·
--   CP004 daily limit reached · CP005 posting too fast · CP006 cancelled event can't be edited
--   (existing: 23514 check violations, incl. "A cancelled event cannot be re-published").
--
-- Every function: SET search_path = '', schema-qualified names, SECURITY DEFINER (trigger
-- functions too: they read tables or call helpers that API roles can't). Only the two
-- storage-policy helpers are executable by authenticated (D-055); nothing by anon.
-- Tests: supabase/tests/events_test.sql, storage_test.sql, security_test.sql (T-SEC-09/13),
-- tests/concurrency/quota-race.mjs (T-MOD-04).
-- =============================================================================


-- -----------------------------------------------------------------------------
-- 1. Meeting URL: same rule as proof_url (M1-11) — https, a real host, no userinfo.
--    Same pattern text as src/schemas/event.ts / url.ts (a unit test compares them).
-- -----------------------------------------------------------------------------
alter table public.events
  drop constraint events_meeting_url_check,
  add  constraint events_meeting_url_check
       check (meeting_url ~ '^https://[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)+(:[0-9]{1,5})?([/?#]\S*)?$'
              and char_length(meeting_url) <= 500);

-- Used by the flyer storage-policy helpers.
create index events_flyer_path_idx on public.events (flyer_path) where flyer_path is not null;


-- -----------------------------------------------------------------------------
-- 2. Trusted configuration: quota limits (SEC-07) and the blocked-word list
-- -----------------------------------------------------------------------------
-- FR-25. Events have no burst limit (D-054). Global caps use one canonical day (UTC).
insert into public.quota_limits (action, per_user_daily, global_daily, burst_seconds) values
  ('event',    5, null,  0),
  ('comment', 30, null, 10),
  ('extract', 20,  200,  0);

-- Terms are single lowercase words; matching allows repeated letters (see §3).
alter table public.blocked_terms
  add constraint blocked_terms_term_letters check (term ~ '^[a-z]+$');

-- Starter list (common English profanity). Extend with SQL in a later migration; the
-- tests insert their own terms and don't depend on this list.
insert into public.blocked_terms (term) values
  ('fuck'), ('fucking'), ('fucked'), ('fucker'), ('motherfucker'),
  ('shit'), ('shitty'), ('bullshit'), ('bitch'), ('asshole'),
  ('bastard'), ('cunt'), ('slut'), ('whore');


-- -----------------------------------------------------------------------------
-- 3. Word filter (FR-24) — shared by events now and comments later
-- -----------------------------------------------------------------------------
-- Normalization: lower case; $→s @→a 0→o 1→i 3→e 4→a 5→s 7→t; - _ / become spaces;
-- every other non-letter is removed (so "s.h.i.t" → "shit").
create function private.normalize_text(p text)
returns text
language sql immutable security definer
set search_path = ''
as $$
  select regexp_replace(
           regexp_replace(translate(lower(coalesce(p, '')), '$@013457', 'saoieast'), '[-_/]', ' ', 'g'),
           '[^a-z[:space:]]', '', 'g');
$$;

-- Whole-word match; each letter of a term may repeat ("fuuuck" matches "fuck"), so the
-- terms themselves are never collapsed ("as" does not match "ass"). Known limitations
-- (requirements §4): creative spellings, words split by spaces, false positives.
create function private.contains_blocked_term(p text)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.blocked_terms b
    where private.normalize_text(p) ~ ('\m' || regexp_replace(b.term, '([a-z])', '\1+', 'g') || '\M')
  );
$$;


-- -----------------------------------------------------------------------------
-- 4. Quotas (FR-25, architecture §4.4, ARCH-05) — atomic under concurrency (ADR-008)
-- -----------------------------------------------------------------------------
-- Limits come only from quota_limits (no limit argument, T-SEC-10). The burst limit is
-- independent of the date (doesn't reset at midnight, T-CON-02). Per-user days are the
-- user's university-local date (US-17 AC2); the global scope uses the UTC date.
create function private.consume_quota(p_action text)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_lim public.quota_limits%rowtype;
  v_tz  text;
  v_hit integer;
begin
  select * into v_lim from public.quota_limits where action = p_action;
  if not found then
    raise exception 'Unknown quota action' using errcode = '22023';
  end if;
  if v_uid is null then
    raise exception 'Quota needs a signed-in user' using errcode = '22023';
  end if;

  if v_lim.burst_seconds > 0 then
    insert into public.burst_usage as b (user_id, action, last_at)
    values (v_uid, p_action, now())
    on conflict (user_id, action) do update
      set last_at = excluded.last_at
      where b.last_at <= now() - make_interval(secs => v_lim.burst_seconds)
    returning 1 into v_hit;
    if v_hit is null then
      raise exception 'Posting too fast' using errcode = 'CP005';
    end if;
  end if;

  select u.timezone into v_tz
    from public.profiles p join public.universities u on u.id = p.university_id
   where p.id = v_uid;

  v_hit := null;
  insert into public.quota_usage as q (scope, action, day, count)
  values (v_uid::text, p_action, (now() at time zone coalesce(v_tz, 'UTC'))::date, 1)
  on conflict (scope, action, day) do update
    set count = q.count + 1
    where q.count < v_lim.per_user_daily
  returning 1 into v_hit;
  if v_hit is null then
    raise exception 'Daily limit reached' using errcode = 'CP004';
  end if;

  if v_lim.global_daily is not null then
    v_hit := null;
    insert into public.quota_usage as q (scope, action, day, count)
    values ('global', p_action, (now() at time zone 'UTC')::date, 1)
    on conflict (scope, action, day) do update
      set count = q.count + 1
      where q.count < v_lim.global_daily
    returning 1 into v_hit;
    if v_hit is null then
      raise exception 'Daily limit reached' using errcode = 'CP004';
    end if;
  end if;
end;
$$;


-- -----------------------------------------------------------------------------
-- 5. Event triggers (BEFORE triggers fire in name order; the numbers fix that order)
-- -----------------------------------------------------------------------------

-- D-057: a cancelled event can't be edited (status is guarded by events_guard_status;
-- moderation changes by moderate_content stay possible).
create function private.events_no_edit_when_cancelled()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  if old.status = 'cancelled'
     and (new.title, new.description, new.category_id, new.starts_at, new.ends_at, new.event_type,
          new.lat, new.lng, new.room_note, new.meeting_url, new.visibility, new.flyer_path)
         is distinct from
         (old.title, old.description, old.category_id, old.starts_at, old.ends_at, old.event_type,
          old.lat, old.lng, old.room_note, old.meeting_url, old.visibility, old.flyer_path) then
    raise exception 'A cancelled event can''t be edited' using errcode = 'CP006';
  end if;
  return new;
end;
$$;

-- FR-24: no blocked words in the event's text.
create function private.events_check_blocked_terms()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  if private.contains_blocked_term(new.title)
     or private.contains_blocked_term(new.description)
     or private.contains_blocked_term(new.room_note) then
    raise exception 'Text contains words that are not allowed' using errcode = 'CP001';
  end if;
  return new;
end;
$$;

-- FR-10 / T-EVT-08: a pin must be inside the event's OWN university's event area.
create function private.events_check_area()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  u public.universities%rowtype;
begin
  if new.lat is null and new.lng is null then
    return new;                       -- no pin: events_pin_required decides (online is fine)
  end if;
  select * into u from public.universities where id = new.university_id;
  if not found or new.lat is null or new.lng is null
     or not (new.lat between u.event_min_lat and u.event_max_lat
             and new.lng between u.event_min_lng and u.event_max_lng) then
    raise exception 'Pin is outside the event area' using errcode = 'CP002';
  end if;
  return new;
end;
$$;

-- FR-13 / T-SEC-03 (ARCH-07): an event may reference only an existing flyer in its own
-- host's folder, named {host_id}/{uuid}.{jpg|png|webp}.
create function private.events_check_flyer()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  if new.flyer_path is null
     or (tg_op = 'UPDATE' and new.flyer_path is not distinct from old.flyer_path) then
    return new;
  end if;
  if new.flyer_path !~ ('^' || new.host_id::text
                        || '/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png|webp)$')
     or not exists (select 1 from storage.objects o
                    where o.bucket_id = 'flyers' and o.name = new.flyer_path) then
    raise exception 'Flyer not available' using errcode = 'CP003';
  end if;
  return new;
end;
$$;

-- FR-25: one unit of the host's daily event quota per saved event (edits and cancels
-- don't count). Requests through the API always carry a user (auth.uid()); a trusted SQL
-- session (seed, migrations, a maintainer) has none and is not throttled.
create function private.events_consume_quota()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  if auth.uid() is not null then
    perform private.consume_quota('event');
  end if;
  return null;
end;
$$;

create trigger events_10_no_edit_when_cancelled
  before update on public.events
  for each row execute function private.events_no_edit_when_cancelled();
create trigger events_20_check_blocked_terms
  before insert or update of title, description, room_note on public.events
  for each row execute function private.events_check_blocked_terms();
create trigger events_30_check_area
  before insert or update of lat, lng, event_type on public.events
  for each row execute function private.events_check_area();
create trigger events_40_check_flyer
  before insert or update of flyer_path on public.events
  for each row execute function private.events_check_flyer();
create trigger events_90_consume_quota
  after insert on public.events
  for each row execute function private.events_consume_quota();


-- -----------------------------------------------------------------------------
-- 6. Flyer storage (FR-13, architecture §4.6, security.md §4): private bucket + policies
-- -----------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('flyers', 'flyers', false, 5242880, array['image/jpeg', 'image/png', 'image/webp']);

-- D-055: policy helpers (SECURITY DEFINER so they see every event, then apply the
-- caller's visibility via can_view_event).
create function private.flyer_visible(p_name text)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (select 1 from public.events e
                 where e.flyer_path = p_name and private.can_view_event(e.id));
$$;

create function private.flyer_attached(p_name text)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (select 1 from public.events e where e.flyer_path = p_name);
$$;

-- Upload: a host who can write, into their own folder, with a {uuid}.{ext} name.
create policy flyers_insert_own on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'flyers'
    and name ~ ('^' || auth.uid()::text
                || '/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png|webp)$')
    and private.can_write()
    and private.has_role('host', private.current_university())
  );

-- Read (and so obtain a signed URL): the owner, or anyone who may see an event using it.
create policy flyers_select on storage.objects
  for select to authenticated
  using (
    bucket_id = 'flyers'
    and ( (starts_with(name, auth.uid()::text || '/') and private.is_active_member())
          or private.flyer_visible(name) )
  );

-- Delete: the owner, who can write, and only while no event references the file.
create policy flyers_delete_own on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'flyers'
    and starts_with(name, auth.uid()::text || '/')
    and private.can_write()
    and not private.flyer_attached(name)
  );
-- No UPDATE policy: an uploaded flyer can't be overwritten or moved.


-- -----------------------------------------------------------------------------
-- 7. Privileges (security.md §5): nothing for anon; authenticated only the 2 helpers
-- -----------------------------------------------------------------------------
revoke all on function private.normalize_text(text)               from public, anon, authenticated;
revoke all on function private.contains_blocked_term(text)        from public, anon, authenticated;
revoke all on function private.consume_quota(text)                from public, anon, authenticated;
revoke all on function private.events_no_edit_when_cancelled()    from public, anon, authenticated;
revoke all on function private.events_check_blocked_terms()       from public, anon, authenticated;
revoke all on function private.events_check_area()                from public, anon, authenticated;
revoke all on function private.events_check_flyer()               from public, anon, authenticated;
revoke all on function private.events_consume_quota()             from public, anon, authenticated;
revoke all on function private.flyer_visible(text)                from public, anon, authenticated;
revoke all on function private.flyer_attached(text)               from public, anon, authenticated;
grant execute on function private.flyer_visible(text)  to authenticated;
grant execute on function private.flyer_attached(text) to authenticated;
