-- =============================================================================
-- CampusPulse — migration 1: schema, privileges, RLS, helpers, auth triggers
-- =============================================================================
-- Implements: architecture.md v1.1 §3 (data model), §4.1 (signup trigger),
-- §4.2 (private helpers), §4.3 (column privileges), §4.10 (indexes);
-- security.md §4 (RLS matrix); decisions D-029–D-032.
--
-- NOT in this migration (D-031 — each ships with its own feature + tests):
-- word filter, daily quotas + burst limit, duplicate key computation, event-area
-- pin check, flyer-path check + storage bucket/policies, reply rules and
-- is_host_reply, report auto-hide, privileged RPCs (§4.5), quota_limits values,
-- blocked_terms list. PRE-DEPLOY GATE (D-031): word-filter and quota triggers
-- must exist and pass their tests before any deploy.
--
-- Conventions: every function in `private` uses SET search_path = '' and
-- schema-qualified names; helpers are SECURITY DEFINER (they run as the owner,
-- which bypasses RLS, so policies can call them without recursion).
-- =============================================================================


-- -----------------------------------------------------------------------------
-- 0. Start closed: no default privileges for API roles on future objects
-- -----------------------------------------------------------------------------
-- Supabase grants anon/authenticated ALL on new public tables and EXECUTE on new
-- public functions by default (verified locally). Remove that so anything added
-- by later migrations must be granted explicitly. Each table below is also
-- revoked explicitly (section 8).
-- SCOPE: ALTER DEFAULT PRIVILEGES without FOR ROLE applies only to objects
-- created later BY THE ROLE RUNNING THIS MIGRATION — `postgres` (verified: it
-- owns the migrated objects). Objects created by other roles (e.g.
-- supabase_admin, which keeps its own defaults granting anon/authenticated)
-- are NOT covered, so every migration must still revoke/grant explicitly; the
-- T-SEC-11 checks (no anon privileges, RLS on every public table) catch misses.
alter default privileges in schema public revoke all on tables    from anon, authenticated;
alter default privileges in schema public revoke all on sequences from anon, authenticated;
alter default privileges in schema public revoke all on functions from anon, authenticated;

-- Helpers live in `private`, which is NOT in the API's exposed schemas
-- (supabase/config.jsonc api.schemas = public, graphql_public).
create schema private;
revoke all on schema private from public;
grant usage on schema private to authenticated;   -- RLS policies and column defaults evaluate helpers as the caller


-- -----------------------------------------------------------------------------
-- 1. Enum types (architecture §4.9: enum values enforced by the database)
-- -----------------------------------------------------------------------------
create type public.event_type         as enum ('in_person', 'online', 'hybrid');
create type public.event_visibility   as enum ('campus_only', 'open');
create type public.event_status       as enum ('published', 'cancelled');
create type public.moderation_state   as enum ('visible', 'hidden', 'removed');
create type public.report_status      as enum ('pending', 'dismissed', 'actioned');
create type public.app_role           as enum ('host', 'moderator', 'admin');
create type public.application_status as enum ('pending', 'approved', 'rejected');


-- -----------------------------------------------------------------------------
-- 2. Identity tables (needed by the helpers in section 3)
-- -----------------------------------------------------------------------------
create table public.universities (
  id             uuid primary key default gen_random_uuid(),
  name           text not null check (char_length(name) between 1 and 200),
  slug           text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  timezone       text not null check (char_length(timezone) between 1 and 64),
  -- Event area: campus + ~5 km; pins for in-person/hybrid events must fall inside (FR-10)
  event_min_lat  double precision not null check (event_min_lat between -90 and 90),
  event_max_lat  double precision not null check (event_max_lat between -90 and 90),
  event_min_lng  double precision not null check (event_min_lng between -180 and 180),
  event_max_lng  double precision not null check (event_max_lng between -180 and 180),
  -- Campus bounds: tighter box for Happening Now (FR-18)
  campus_min_lat double precision not null,
  campus_max_lat double precision not null,
  campus_min_lng double precision not null,
  campus_max_lng double precision not null,
  center_lat     double precision not null,
  center_lng     double precision not null,
  created_at     timestamptz not null default now(),
  constraint universities_event_area_valid check (event_min_lat < event_max_lat and event_min_lng < event_max_lng),
  constraint universities_campus_in_event_area check (
    campus_min_lat < campus_max_lat and campus_min_lng < campus_max_lng
    and campus_min_lat >= event_min_lat and campus_max_lat <= event_max_lat
    and campus_min_lng >= event_min_lng and campus_max_lng <= event_max_lng),
  constraint universities_center_on_campus check (
    center_lat between campus_min_lat and campus_max_lat
    and center_lng between campus_min_lng and campus_max_lng)
);
comment on table public.universities is 'Adding a university = inserting a row here plus its domains (NFR-13).';

-- Exact-match allow-list (FR-01). The primary key makes a domain belong to one university (US-23 AC2).
create table public.university_domains (
  domain        text primary key
                check (domain = lower(domain) and domain ~ '^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$'),
  university_id uuid not null references public.universities (id) on delete cascade
);

-- Public profile fields only (SEC-01). Email stays in auth.users; suspension in account_status.
create table public.profiles (
  id            uuid primary key references auth.users (id) on delete cascade,
  university_id uuid not null references public.universities (id),
  display_name  text not null check (char_length(display_name) <= 50 and btrim(display_name) <> ''),  -- D-032 (j)
  created_at    timestamptz not null default now(),
  -- Target for composite FKs: an event's / role's university must equal the user's (D-032 h)
  constraint profiles_id_university_key unique (id, university_id)
);

create table public.account_status (
  user_id      uuid primary key references public.profiles (id) on delete cascade,
  suspended_at timestamptz,
  reason       text check (char_length(reason) <= 500),
  suspended_by uuid references public.profiles (id)
);

-- No direct writes for anyone (no INSERT/UPDATE/DELETE privileges). Admin rows
-- come only from seed/SQL (D-026); moderator rows from set_moderator() (later).
create table public.user_roles (
  user_id       uuid not null,
  role          public.app_role not null,
  university_id uuid not null,
  granted_by    uuid references public.profiles (id),
  created_at    timestamptz not null default now(),
  primary key (user_id, role),
  constraint user_roles_user_university_fk foreign key (user_id, university_id)
    references public.profiles (id, university_id) on delete cascade
);


-- -----------------------------------------------------------------------------
-- 3. Authorization helpers (architecture §4.2) — all SECURITY DEFINER, search_path ''
-- -----------------------------------------------------------------------------
-- Verified member: has a profile, a confirmed email, AND that email's domain
-- still maps to the profile's university (FR-03 re-validation, D-032 i).
-- Per-row cost noted in architecture §8.
create function private.is_active_member()
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1
    from auth.users u
    join public.profiles p on p.id = u.id
    join public.university_domains d
      on d.domain = lower(substring(u.email from '@([^@]+)$'))
     and d.university_id = p.university_id
    where u.id = auth.uid()
      and u.email_confirmed_at is not null
  );
$$;

create function private.is_suspended()
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select coalesce(
    (select s.suspended_at is not null from public.account_status s where s.user_id = auth.uid()),
    false);
$$;

-- The single write gate used by every INSERT/UPDATE/DELETE policy (FR-05, D-024).
create function private.can_write()
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select private.is_active_member() and not private.is_suspended();
$$;

-- Caller holds role r for university uni, or holds admin (any university).
-- Roles only count for verified members.
create function private.has_role(r public.app_role, uni uuid)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select private.is_active_member() and exists (
    select 1 from public.user_roles ur
    where ur.user_id = auth.uid()
      and (ur.role = 'admin' or (ur.role = r and ur.university_id = uni))
  );
$$;

create function private.current_university()
returns uuid
language sql stable security definer
set search_path = ''
as $$
  select p.university_id from public.profiles p where p.id = auth.uid();
$$;


-- -----------------------------------------------------------------------------
-- 4. Remaining tables
-- -----------------------------------------------------------------------------
create table public.categories (
  id   smallint generated by default as identity primary key,
  name text not null unique check (char_length(name) between 1 and 50)
);

create table public.host_applications (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid not null default auth.uid() references public.profiles (id) on delete cascade,  -- D-032 (g)
  org_name        text not null check (char_length(org_name) <= 200 and btrim(org_name) <> ''),
  org_role        text not null check (char_length(org_role) <= 200 and btrim(org_role) <> ''),
  description     text not null check (char_length(description) <= 2000 and btrim(description) <> ''),
  proof_url       text not null check (proof_url ~ '^https://[^[:space:]]+$' and char_length(proof_url) <= 500),
  status          public.application_status not null default 'pending',
  decided_by      uuid references public.profiles (id),
  decision_reason text check (char_length(decision_reason) <= 500),
  decided_at      timestamptz,
  created_at      timestamptz not null default now()
);

create table public.events (
  id            uuid primary key default gen_random_uuid(),
  host_id       uuid not null default auth.uid(),                        -- D-032 (g): no INSERT privilege
  university_id uuid not null default private.current_university(),     -- D-032 (g): no INSERT privilege
  title         text not null check (char_length(title) <= 120 and btrim(title) <> ''),
  description   text not null default '' check (char_length(description) <= 2000),
  category_id   smallint not null references public.categories (id),
  starts_at     timestamptz not null,
  ends_at       timestamptz not null,
  event_type    public.event_type not null,
  lat           double precision check (lat between -90 and 90),
  lng           double precision check (lng between -180 and 180),
  room_note     text check (char_length(room_note) <= 200),
  meeting_url   text check (meeting_url ~ '^https://[^[:space:]]+$' and char_length(meeting_url) <= 500),
  visibility    public.event_visibility not null,
  status        public.event_status not null default 'published',
  moderation    public.moderation_state not null default 'visible',
  flyer_path    text check (char_length(flyer_path) <= 300),
  dedupe_key    text,                                                    -- computed by the duplicate-check trigger (later, FR-28)
  created_at    timestamptz not null default now(),
  constraint events_end_after_start check (ends_at > starts_at),
  constraint events_pin_required    check (event_type = 'online'    or (lat is not null and lng is not null)),
  constraint events_url_required    check (event_type = 'in_person' or meeting_url is not null),
  constraint events_host_university_fk foreign key (host_id, university_id)
    references public.profiles (id, university_id)                      -- D-032 (h)
);

-- One level of replies (D-023). Reply validation and is_host_reply computation
-- arrive with the comments feature (T-SOC-01, T-SEC-05, T-DATA-02).
create table public.comments (
  id                uuid primary key default gen_random_uuid(),
  event_id          uuid not null references public.events (id) on delete cascade,
  author_id         uuid not null default auth.uid() references public.profiles (id) on delete cascade,  -- D-032 (g)
  parent_comment_id uuid references public.comments (id) on delete cascade,
  body              text not null check (char_length(body) <= 500 and btrim(body) <> ''),
  is_host_reply     boolean not null default false,
  moderation        public.moderation_state not null default 'visible',
  created_at        timestamptz not null default now()
);

create table public.event_likes (
  user_id    uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  event_id   uuid not null references public.events (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, event_id)
);

create table public.event_saves (
  user_id    uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  event_id   uuid not null references public.events (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, event_id)
);

create table public.host_follows (
  follower_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  host_id     uuid not null references public.profiles (id) on delete cascade,
  created_at  timestamptz not null default now(),
  primary key (follower_id, host_id),
  constraint host_follows_not_self check (follower_id <> host_id)
);

create table public.reports (
  id          uuid primary key default gen_random_uuid(),
  reporter_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,  -- D-032 (g)
  event_id    uuid references public.events (id) on delete cascade,
  comment_id  uuid references public.comments (id) on delete cascade,
  reason      text not null check (char_length(reason) <= 500 and btrim(reason) <> ''),
  status      public.report_status not null default 'pending',
  created_at  timestamptz not null default now(),
  constraint reports_exactly_one_target check (num_nonnulls(event_id, comment_id) = 1),   -- ARCH-06
  constraint reports_one_per_event   unique (reporter_id, event_id),
  constraint reports_one_per_comment unique (reporter_id, comment_id)
);

-- Append-only. Rows are inserted only inside privileged functions (later); no
-- INSERT/UPDATE/DELETE privileges for any API role (SEC-04, T-MOD-07).
-- actor_id has no FK on purpose: deleting a user must not rewrite the audit trail.
create table public.audit_log (
  id            bigint generated always as identity primary key,
  actor_id      uuid,
  university_id uuid not null references public.universities (id),
  action        text not null check (char_length(action) <= 64),
  target_table  text not null check (char_length(target_table) <= 64),
  target_id     text not null check (char_length(target_id) <= 200),
  reason        text check (char_length(reason) <= 500),
  created_at    timestamptz not null default now()
);

-- Trusted configuration and counters: read/written only by functions (SEC-07).
-- Values for quota_limits arrive with the quota migration (D-031).
create table public.quota_limits (
  action         text primary key check (action in ('event', 'comment', 'extract')),
  per_user_daily integer not null check (per_user_daily > 0),
  global_daily   integer check (global_daily > 0),
  burst_seconds  integer not null default 0 check (burst_seconds >= 0)
);

create table public.quota_usage (
  scope  text not null check (char_length(scope) <= 64),   -- a user id, or 'global'
  action text not null references public.quota_limits (action),
  day    date not null,                                    -- day in the university's time zone
  count  integer not null default 0 check (count >= 0),
  primary key (scope, action, day)
);

create table public.burst_usage (
  user_id uuid not null references public.profiles (id) on delete cascade,
  action  text not null references public.quota_limits (action),
  last_at timestamptz not null,
  primary key (user_id, action)
);

create table public.blocked_terms (
  term text primary key check (term = lower(term) and char_length(term) between 1 and 100)
);


-- -----------------------------------------------------------------------------
-- 5. Event visibility helper (needs public.events) — ARCH-01
-- -----------------------------------------------------------------------------
-- Every branch requires a verified member; suspended users can still read.
create function private.can_view_event(p_event_id uuid)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select private.is_active_member() and exists (
    select 1
    from public.events e
    where e.id = p_event_id
      and (
            ( e.status in ('published', 'cancelled')
              and e.moderation = 'visible'
              and (e.visibility = 'open' or e.university_id = private.current_university()) )
         or e.host_id = auth.uid()
         or private.has_role('moderator', e.university_id)   -- has_role includes admin
      )
  );
$$;


-- -----------------------------------------------------------------------------
-- 6. Trigger functions
-- -----------------------------------------------------------------------------
-- §4.1: exact domain allow-list on signup AND on email change (ADR-003).
-- Covers every route that writes auth.users, including the direct Auth API.
create function private.enforce_university_email()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  v_domain  text := lower(btrim(substring(new.email from '@([^@]+)$')));
  v_new_uni uuid;
  v_old_uni uuid;
begin
  select d.university_id into v_new_uni
  from public.university_domains d
  where d.domain = v_domain;

  if v_new_uni is null then
    raise exception 'Email domain is not an approved university domain'
      using errcode = 'check_violation';
  end if;

  if tg_op = 'UPDATE' then
    select p.university_id into v_old_uni from public.profiles p where p.id = new.id;
    if v_old_uni is not null and v_old_uni <> v_new_uni then
      raise exception 'Email change to another university is not allowed'
        using errcode = 'check_violation';
    end if;
  end if;

  return new;
end;
$$;

-- Creates the public profile (university assigned by the database, FR-03) and
-- an empty account_status row. Display name comes from signup metadata — user
-- input, so it is trimmed and capped; it is rendered as plain text (FR-40).
create function private.handle_new_user()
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

  v_name := left(btrim(coalesce(new.raw_user_meta_data ->> 'display_name', '')), 50);
  if v_name = '' then
    v_name := left(split_part(new.email, '@', 1), 50);
  end if;

  insert into public.profiles (id, university_id, display_name) values (new.id, v_uni, v_name);
  insert into public.account_status (user_id) values (new.id);
  return new;
end;
$$;

-- §4.3: a host may change status only to 'cancelled'; a cancelled event stays cancelled.
create function private.events_guard_status()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if old.status = 'cancelled' and new.status <> 'cancelled' then
    raise exception 'A cancelled event cannot be re-published'
      using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

create trigger enforce_university_email
  before insert or update of email on auth.users
  for each row execute function private.enforce_university_email();

create trigger handle_new_user
  after insert on auth.users
  for each row execute function private.handle_new_user();

create trigger events_guard_status
  before update of status on public.events
  for each row execute function private.events_guard_status();


-- -----------------------------------------------------------------------------
-- 7. Function privileges (SEC-07, CLAUDE.md rule 7)
-- -----------------------------------------------------------------------------
revoke all on function private.is_active_member()                 from public, anon, authenticated;
revoke all on function private.is_suspended()                     from public, anon, authenticated;
revoke all on function private.can_write()                        from public, anon, authenticated;
revoke all on function private.has_role(public.app_role, uuid)    from public, anon, authenticated;
revoke all on function private.current_university()               from public, anon, authenticated;
revoke all on function private.can_view_event(uuid)               from public, anon, authenticated;
revoke all on function private.enforce_university_email()         from public, anon, authenticated;
revoke all on function private.handle_new_user()                  from public, anon, authenticated;
revoke all on function private.events_guard_status()              from public, anon, authenticated;

-- RLS policies and column defaults evaluate these as the caller. `private` is
-- not an exposed schema, so they are not callable as RPCs.
grant execute on function private.is_active_member()              to authenticated;
grant execute on function private.is_suspended()                  to authenticated;
grant execute on function private.can_write()                     to authenticated;
grant execute on function private.has_role(public.app_role, uuid) to authenticated;
grant execute on function private.current_university()            to authenticated;
grant execute on function private.can_view_event(uuid)            to authenticated;
-- Trigger functions: no grants (triggers fire regardless).


-- -----------------------------------------------------------------------------
-- 8. Table and column privileges (architecture §4.3, NFR-17, CLAUDE.md rule 16)
-- -----------------------------------------------------------------------------
revoke all on all tables    in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;
-- anon: nothing, anywhere. authenticated: exactly the following.

grant select on public.universities, public.university_domains, public.categories to authenticated;

grant select on public.profiles to authenticated;
grant update (display_name) on public.profiles to authenticated;

grant select on public.account_status, public.user_roles, public.audit_log to authenticated;

grant select on public.host_applications to authenticated;
grant insert (org_name, org_role, description, proof_url) on public.host_applications to authenticated;

grant select on public.events to authenticated;
grant insert (title, description, category_id, starts_at, ends_at, event_type, lat, lng,
              room_note, meeting_url, visibility, flyer_path) on public.events to authenticated;
grant update (title, description, category_id, starts_at, ends_at, event_type, lat, lng,
              room_note, meeting_url, visibility, flyer_path, status) on public.events to authenticated;

grant select on public.comments to authenticated;
grant insert (event_id, parent_comment_id, body) on public.comments to authenticated;
grant update (body) on public.comments to authenticated;
grant delete on public.comments to authenticated;

grant select, delete on public.event_likes, public.event_saves to authenticated;
grant insert (event_id) on public.event_likes, public.event_saves to authenticated;

grant select, delete on public.host_follows to authenticated;
grant insert (host_id) on public.host_follows to authenticated;

grant select on public.reports to authenticated;
grant insert (event_id, comment_id, reason) on public.reports to authenticated;

-- quota_limits, quota_usage, burst_usage, blocked_terms: no privileges (functions only).


-- -----------------------------------------------------------------------------
-- 9. Row Level Security (security.md §4). Every write policy includes can_write().
-- -----------------------------------------------------------------------------
alter table public.universities       enable row level security;
alter table public.university_domains enable row level security;
alter table public.profiles           enable row level security;
alter table public.account_status     enable row level security;
alter table public.user_roles         enable row level security;
alter table public.categories         enable row level security;
alter table public.host_applications  enable row level security;
alter table public.events             enable row level security;
alter table public.comments           enable row level security;
alter table public.event_likes        enable row level security;
alter table public.event_saves        enable row level security;
alter table public.host_follows       enable row level security;
alter table public.reports            enable row level security;
alter table public.audit_log          enable row level security;
alter table public.quota_limits       enable row level security;   -- no policies: functions only
alter table public.quota_usage        enable row level security;   -- no policies: functions only
alter table public.burst_usage        enable row level security;   -- no policies: functions only
alter table public.blocked_terms      enable row level security;   -- no policies: functions only

-- Reference data: verified members only.
create policy universities_select on public.universities
  for select to authenticated using (private.is_active_member());
create policy university_domains_select on public.university_domains
  for select to authenticated using (private.is_active_member());
create policy categories_select on public.categories
  for select to authenticated using (private.is_active_member());

-- profiles: any verified member reads public fields; own display_name only.
create policy profiles_select on public.profiles
  for select to authenticated using (private.is_active_member());
create policy profiles_update_own on public.profiles
  for update to authenticated
  using      (id = auth.uid() and private.can_write())
  with check (id = auth.uid() and private.can_write());

-- account_status: own; moderators of the user's university; admins. Writes via RPC only.
create policy account_status_select on public.account_status
  for select to authenticated using (
    (user_id = auth.uid() and private.is_active_member())
    or private.has_role('moderator', (select p.university_id from public.profiles p where p.id = account_status.user_id))
  );

-- user_roles: own; moderators of the same university; admins. Writes via RPC/seed only.
create policy user_roles_select on public.user_roles
  for select to authenticated using (
    (user_id = auth.uid() and private.is_active_member())
    or private.has_role('moderator', university_id)
  );

-- host_applications: own; moderators of the applicant's university; admins. Insert own; decisions via RPC.
create policy host_applications_select on public.host_applications
  for select to authenticated using (
    (user_id = auth.uid() and private.is_active_member())
    or private.has_role('moderator', (select p.university_id from public.profiles p where p.id = host_applications.user_id))
  );
create policy host_applications_insert_own on public.host_applications
  for insert to authenticated
  with check (user_id = auth.uid() and status = 'pending' and private.can_write());

-- events: visibility via can_view_event. Insert: host role in own university.
-- host_id = auth.uid() is repeated here on top of the column default (D-032 g, Hari's note).
create policy events_select on public.events
  for select to authenticated using (private.can_view_event(id));
create policy events_insert_host on public.events
  for insert to authenticated
  with check (
    host_id = auth.uid()
    and university_id = private.current_university()
    and private.has_role('host', university_id)
    and private.can_write()
  );
create policy events_update_own on public.events
  for update to authenticated
  using      (host_id = auth.uid() and private.can_write())
  with check (host_id = auth.uid() and private.can_write());
-- No DELETE policy or privilege: hosts cancel instead (FR-11).

-- comments: readable when the event is; hidden/removed ones only to the author and moderators.
create policy comments_select on public.comments
  for select to authenticated using (
    private.can_view_event(event_id)
    and ( moderation = 'visible'
          or author_id = auth.uid()
          or private.has_role('moderator', (select e.university_id from public.events e where e.id = comments.event_id)) )
  );
create policy comments_insert_own on public.comments
  for insert to authenticated
  with check (author_id = auth.uid() and private.can_write() and private.can_view_event(event_id));
create policy comments_update_own on public.comments
  for update to authenticated
  using      (author_id = auth.uid() and private.can_write() and private.can_view_event(event_id))
  with check (author_id = auth.uid() and private.can_write() and private.can_view_event(event_id));
create policy comments_delete_own on public.comments
  for delete to authenticated
  using (author_id = auth.uid() and private.can_write());

-- likes / saves: own rows, only while the event is visible to the user.
create policy event_likes_select_own on public.event_likes
  for select to authenticated using (user_id = auth.uid() and private.can_view_event(event_id));
create policy event_likes_insert_own on public.event_likes
  for insert to authenticated
  with check (user_id = auth.uid() and private.can_write() and private.can_view_event(event_id));
create policy event_likes_delete_own on public.event_likes
  for delete to authenticated using (user_id = auth.uid() and private.can_write());

create policy event_saves_select_own on public.event_saves
  for select to authenticated using (user_id = auth.uid() and private.can_view_event(event_id));
create policy event_saves_insert_own on public.event_saves
  for insert to authenticated
  with check (user_id = auth.uid() and private.can_write() and private.can_view_event(event_id));
create policy event_saves_delete_own on public.event_saves
  for delete to authenticated using (user_id = auth.uid() and private.can_write());

-- follows: own rows.
create policy host_follows_select_own on public.host_follows
  for select to authenticated using (follower_id = auth.uid() and private.is_active_member());
create policy host_follows_insert_own on public.host_follows
  for insert to authenticated with check (follower_id = auth.uid() and private.can_write());
create policy host_follows_delete_own on public.host_follows
  for delete to authenticated using (follower_id = auth.uid() and private.can_write());

-- reports: own; moderators of the target's university; admins. Insert own, target visible to reporter.
create policy reports_select on public.reports
  for select to authenticated using (
    (reporter_id = auth.uid() and private.is_active_member())
    or private.has_role('moderator', coalesce(
         (select e.university_id from public.events e where e.id = reports.event_id),
         (select e.university_id from public.comments c join public.events e on e.id = c.event_id
          where c.id = reports.comment_id)))
  );
create policy reports_insert_own on public.reports
  for insert to authenticated
  with check (
    reporter_id = auth.uid()
    and status = 'pending'
    and private.can_write()
    and ( (reports.event_id is not null and private.can_view_event(reports.event_id))
       or (reports.comment_id is not null
           and exists (select 1 from public.comments c where c.id = reports.comment_id)) )  -- RLS: only comments the reporter can see
  );

-- audit_log: moderators of that university; admins. No write policies.
create policy audit_log_select on public.audit_log
  for select to authenticated using (private.has_role('moderator', university_id));


-- -----------------------------------------------------------------------------
-- 10. Indexes (architecture §4.10)
-- -----------------------------------------------------------------------------
create index events_feed_idx         on public.events (university_id, moderation, status, starts_at, id);
create index events_host_idx         on public.events (host_id, starts_at);
create unique index events_dedupe_key_published_idx on public.events (dedupe_key) where status = 'published';
create index comments_event_idx      on public.comments (event_id, created_at);
create index reports_event_pending_idx   on public.reports (event_id)   where status = 'pending';
create index reports_comment_pending_idx on public.reports (comment_id) where status = 'pending';
create unique index host_applications_one_pending_idx on public.host_applications (user_id) where status = 'pending';  -- FR-06
create index user_roles_lookup_idx   on public.user_roles (user_id, role, university_id);
create index host_follows_host_idx   on public.host_follows (host_id);
-- event_saves (user_id, event_id) and host_follows (follower_id, host_id) are covered by their primary keys.


-- -----------------------------------------------------------------------------
-- 11. Reference data needed in every environment
-- -----------------------------------------------------------------------------
insert into public.categories (name) values
  ('Academic'), ('Career'), ('Tech'), ('Arts'), ('Sports'), ('Social'), ('Workshop'), ('Other');

-- UNC Charlotte. Coordinates are approximate (main campus); review on a map.
-- Campus ~2 km box; event area = campus centre ± ~5 km (0.045° lat, 0.055° lng at 35.3°N).
insert into public.universities (name, slug, timezone,
  event_min_lat, event_max_lat, event_min_lng, event_max_lng,
  campus_min_lat, campus_max_lat, campus_min_lng, campus_max_lng,
  center_lat, center_lng)
values ('UNC Charlotte', 'unc-charlotte', 'America/New_York',
  35.2620, 35.3520, -80.7890, -80.6790,
  35.2970, 35.3160, -80.7470, -80.7220,
  35.3071, -80.7337);

insert into public.university_domains (domain, university_id)
select d.domain, u.id
from public.universities u
cross join (values ('charlotte.edu'), ('uncc.edu')) as d(domain)
where u.slug = 'unc-charlotte';
