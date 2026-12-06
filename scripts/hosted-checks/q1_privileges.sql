-- Q1 (T-SEC-13, read-only): EFFECTIVE privileges of anon and authenticated (incl. PUBLIC
-- inheritance) on app tables, columns and functions. One sorted line per privilege, so the
-- local and hosted outputs can be diffed line by line (P028, D-080).
--   T|role|table|PRIV            table-level privilege
--   C|role|table.column|PRIV     column-level privilege not already covered by the table level
--   F|role|schema.function(args) EXECUTE on a function in public or private
with roles(r) as (values ('anon'), ('authenticated')),
tabs as (
  select c.oid, c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public' and c.relkind in ('r', 'p', 'v', 'm')
),
tprivs(p) as (values ('SELECT'), ('INSERT'), ('UPDATE'), ('DELETE'), ('TRUNCATE'), ('REFERENCES'), ('TRIGGER')),
cprivs(p) as (values ('SELECT'), ('INSERT'), ('UPDATE'), ('REFERENCES'))
select line from (
  select format('T|%s|%s|%s', r, t.relname, p) as line
  from roles, tabs t, tprivs
  where has_table_privilege(r, t.oid, p)
  union all
  select format('C|%s|%s.%s|%s', r, t.relname, a.attname, p)
  from roles, tabs t
  join pg_attribute a on a.attrelid = t.oid and a.attnum > 0 and not a.attisdropped
  cross join cprivs
  where has_column_privilege(r, t.oid, a.attnum, p) and not has_table_privilege(r, t.oid, p)
  union all
  select format('F|%s|%s', r, p.oid::regprocedure::text)
  from roles, pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname in ('public', 'private') and has_function_privilege(r, p.oid, 'execute')
) x
order by line;
