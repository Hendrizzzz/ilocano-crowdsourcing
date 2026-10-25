-- Additive compatibility rollout. Preserve every base dataset row and research response.
-- Older deployments/RPCs continue reading scalar/pair storage; current readers see arrays.
create function public.normalize_transit_modes_v1(p_modes text[]) returns text[]
language plpgsql immutable set search_path = '' as $fn$
declare v_mode text; v_result text[] := '{}';
begin
  if array_ndims(p_modes)>1 then raise exception 'transit modes must be a flat array'; end if;
  foreach v_mode in array coalesce(p_modes,'{}') loop
    if v_mode='walking' then v_mode:='walk'; end if;
    if v_mode is null or v_mode not in ('walk','jeepney','taxi','private_vehicle') then
      raise exception using errcode='22023',message='unknown transit mode';
    end if;
    if not(v_mode=any(v_result)) then v_result:=array_append(v_result,v_mode); end if;
  end loop;
  return v_result;
end;
$fn$;

create view public.dataset_entries_normalized with(security_invoker=true) as
select id,category,source_entry_id,category_name,instruction,origin,destination,
  public.normalize_transit_modes_v1(coalesce(transit_modes,
    case when transit_mode is null then '{}'::text[] else array[transit_mode] end)) as transit_mode,
  source_payload,is_active,created_at
from public.dataset_entries;

create function public.dataset_entries_import_v4(
  p_id text,p_category text,p_source_entry_id integer,p_category_name text,p_instruction text,
  p_origin text,p_destination text,p_transit_mode text[],p_source_payload jsonb,p_is_active boolean
) returns text language plpgsql volatile security invoker set search_path = '' as $fn$
declare v_modes text[]:=public.normalize_transit_modes_v1(p_transit_mode); v_legacy text[];
begin
  -- Existing study categories hold no mode, one mode or a double-transit pair.
  if cardinality(v_modes)>2 then raise exception 'study categories support at most two transit modes'; end if;
  select array_agg(case when x.mode='walk' then 'walking' else x.mode end order by x.ord)
    into v_legacy from unnest(v_modes) with ordinality x(mode,ord);
  return public.dataset_entries_import_v3(p_id,p_category,p_source_entry_id,p_category_name,p_instruction,
    p_origin,p_destination,case when cardinality(v_modes)=1 then v_legacy[1] else null end,
    case when cardinality(v_modes)=2 then v_legacy else null end,p_source_payload,p_is_active);
end;
$fn$;

create function public.start_validation_batch_v2(
  p_validator_id text,p_batch_id text,p_batch_size integer,p_ttl_seconds integer,p_created_at timestamptz
) returns jsonb language plpgsql volatile set search_path = '' as $fn$
declare v_result jsonb; v_modes jsonb;
begin
  v_result:=public.start_validation_batch_v1(p_validator_id,p_batch_id,p_batch_size,p_ttl_seconds,p_created_at);
  if v_result->>'status' in ('started','resumed') then
    select to_jsonb(e.transit_mode) into strict v_modes from public.dataset_entries_normalized e
      where e.id=v_result#>>'{entry,id}';
    return jsonb_set(v_result,'{entry,transitMode}',v_modes);
  end if;
  return v_result;
end;
$fn$;

create function public.allocation_readiness_v2() returns text
language plpgsql stable set search_path = '' as $fn$
begin
  perform public.allocation_readiness_v1();
  if not has_table_privilege('service_role','public.dataset_entries_normalized','SELECT')
     or has_table_privilege('anon','public.dataset_entries_normalized','SELECT')
     or has_table_privilege('authenticated','public.dataset_entries_normalized','SELECT')
     or not has_function_privilege('service_role','public.start_validation_batch_v2(text,text,integer,integer,timestamptz)','EXECUTE')
     or has_function_privilege('anon','public.start_validation_batch_v2(text,text,integer,integer,timestamptz)','EXECUTE')
     or has_function_privilege('authenticated','public.start_validation_batch_v2(text,text,integer,integer,timestamptz)','EXECUTE')
     or not has_function_privilege('service_role','public.dataset_entries_import_v4(text,text,integer,text,text,text,text,text[],jsonb,boolean)','EXECUTE')
     or has_function_privilege('anon','public.dataset_entries_import_v4(text,text,integer,text,text,text,text,text[],jsonb,boolean)','EXECUTE')
     or has_function_privilege('authenticated','public.dataset_entries_import_v4(text,text,integer,text,text,text,text,text[],jsonb,boolean)','EXECUTE') then
    raise exception 'normalized transit contract permissions are not ready';
  end if;
  return 'sadino-start-v2-transit-arrays-v1';
end;
$fn$;

revoke all on public.dataset_entries_normalized from public,anon,authenticated;
grant select on public.dataset_entries_normalized to service_role;
revoke all on function public.normalize_transit_modes_v1(text[]),
  public.dataset_entries_import_v4(text,text,integer,text,text,text,text,text[],jsonb,boolean),
  public.start_validation_batch_v2(text,text,integer,integer,timestamptz),public.allocation_readiness_v2()
  from public,anon,authenticated;
grant execute on function public.normalize_transit_modes_v1(text[]),
  public.dataset_entries_import_v4(text,text,integer,text,text,text,text,text[],jsonb,boolean),
  public.start_validation_batch_v2(text,text,integer,integer,timestamptz),public.allocation_readiness_v2() to service_role;
notify pgrst,'reload schema';
