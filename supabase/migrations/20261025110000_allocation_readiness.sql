-- Deploy gate has no research data and is callable only with the server credential.
create function public.allocation_readiness_v1() returns text
language plpgsql stable set search_path = '' as $fn$
begin
  if not has_function_privilege('service_role','public.start_validation_batch_v1(text,text,integer,integer,timestamptz)','EXECUTE')
     or not has_function_privilege('service_role','public.renew_validation_batch_v1(text,text,integer)','EXECUTE')
     or has_function_privilege('anon','public.renew_validation_batch_v1(text,text,integer)','EXECUTE')
     or has_function_privilege('authenticated','public.renew_validation_batch_v1(text,text,integer)','EXECUTE')
     or has_function_privilege('anon','public.start_validation_batch_v1(text,text,integer,integer,timestamptz)','EXECUTE')
     or has_function_privilege('authenticated','public.start_validation_batch_v1(text,text,integer,integer,timestamptz)','EXECUTE')
     or not has_function_privilege('service_role','public.allocate_validation_batch_v6(text,text,integer,integer,timestamptz)','EXECUTE') then
    raise exception 'allocation contract permissions are not ready';
  end if;
  return 'sadino-start-v1-allocation-v6';
end;
$fn$;
revoke all on function public.allocation_readiness_v1() from public,anon,authenticated;
grant execute on function public.allocation_readiness_v1() to service_role;
notify pgrst,'reload schema';
