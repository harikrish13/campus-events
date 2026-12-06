-- Q3 (wiring, read-only): RLS state of every public table, every RLS policy on public tables
-- and storage.objects (policy expressions compared by a short hash), and the triggers on
-- auth.users and on public tables (P028, D-080).
select line from (
  select format('RLS|%s|enabled=%s|forced=%s', c.relname, c.relrowsecurity, c.relforcerowsecurity) as line
  from pg_class c join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public' and c.relkind in ('r', 'p')
  union all
  select format('POL|%s.%s|%s|%s|%s|expr=%s', schemaname, tablename, policyname, cmd,
                array_to_string(roles, ','), left(md5(coalesce(qual, '') || '|' || coalesce(with_check, '')), 8))
  from pg_policies
  where schemaname = 'public' or (schemaname = 'storage' and tablename = 'objects')
  union all
  select format('TRG|%s.%s|%s|enabled=%s|fn=%s', n.nspname, c.relname, t.tgname, t.tgenabled, t.tgfoid::regproc::text)
  from pg_trigger t
  join pg_class c on c.oid = t.tgrelid
  join pg_namespace n on n.oid = c.relnamespace
  where not t.tgisinternal and ((n.nspname = 'auth' and c.relname = 'users') or n.nspname = 'public')
) x
order by line;
