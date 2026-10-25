-- SET search_path prevents SQL-function inlining. Coverage calls this predicate
-- three times per evaluable response, so interpretive call overhead grows with collection.
-- The sole callable dependency is explicitly pg_catalog-qualified; no caller-controlled
-- search path can replace it. Preserve the exact whitespace literal and permissions.
create or replace function public.allocation_nonblank_v1(value text) returns boolean
language sql immutable as $fn$
  select pg_catalog.btrim(coalesce(value,''), U&'\0009\000A\000B\000C\000D\0020\00A0\1680\2000\2001\2002\2003\2004\2005\2006\2007\2008\2009\200A\2028\2029\202F\205F\3000\FEFF') <> '';
$fn$;
revoke all on function public.allocation_nonblank_v1(text) from public,anon,authenticated;
grant execute on function public.allocation_nonblank_v1(text) to service_role;
