-- Q2 (T-SEC-09, read-only): every SECURITY DEFINER function in public/private pins
-- search_path to empty; anon can use/execute nothing in private; API roles can't create
-- objects; app objects are owned by postgres. Function bodies are compared by a short hash,
-- so a function that differs between local and hosted shows up as a changed line (P028, D-080).
select line from (
  select format('SD|%s|search_path=%s|body=%s', p.oid::regprocedure::text,
                case when 'search_path=""' = any(coalesce(p.proconfig, '{}')) then 'empty' else 'NOT-PINNED' end,
                left(md5(p.prosrc), 8)) as line
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname in ('public', 'private') and p.prosecdef
  union all
  select format('SUMMARY|secdef_not_pinned=%s', count(*))
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname in ('public', 'private') and p.prosecdef
    and not ('search_path=""' = any(coalesce(p.proconfig, '{}')))
  union all
  select format('SUMMARY|anon_exec_private=%s', count(*))
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'private' and has_function_privilege('anon', p.oid, 'execute')
  union all
  select format('SUMMARY|anon_usage_private=%s', has_schema_privilege('anon', 'private', 'usage'))
  union all
  select format('SUMMARY|api_create_on_public_or_private=%s',
                has_schema_privilege('anon', 'public', 'create') or has_schema_privilege('authenticated', 'public', 'create')
                or has_schema_privilege('anon', 'private', 'create') or has_schema_privilege('authenticated', 'private', 'create'))
  union all
  select format('SUMMARY|not_owned_by_postgres=%s', count(*))
  from pg_class c join pg_namespace n on n.oid = c.relnamespace
  where n.nspname in ('public', 'private') and c.relkind in ('r', 'S', 'v', 'm', 'p')
    and pg_get_userbyid(c.relowner) <> 'postgres'
) x
order by line;
