-- Q4 (read-only): what is public.rls_auto_enable()? It exists on the hosted project but in no
-- migration (P028 hosted catalog check, Q1/Q2 difference). Shows owner, return type, security
-- settings, grants, any event trigger that uses it, and the full definition.
select p.oid::regprocedure::text as function,
       pg_get_userbyid(p.proowner) as owner,
       p.prorettype::regtype::text as returns,
       p.prosecdef as security_definer,
       p.proconfig as config,
       p.proacl::text as acl,
       (select string_agg(format('%s on %s (enabled=%s, owner=%s)', e.evtname, e.evtevent, e.evtenabled,
                                 pg_get_userbyid(e.evtowner)), '; ')
          from pg_event_trigger e where e.evtfoid = p.oid) as event_triggers,
       pg_get_functiondef(p.oid) as definition
from pg_proc p join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public' and p.proname = 'rls_auto_enable';
