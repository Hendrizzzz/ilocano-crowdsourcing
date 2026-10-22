-- Forward-only hardening. Existing research rows and export columns remain unchanged.
alter table public.validations add constraint validations_research_text_size
  check (coalesce(char_length(corrected_instruction),0) <= 8192
     and coalesce(char_length(english_translation),0) <= 8192
     and coalesce(char_length(filipino_translation),0) <= 8192) not valid;

create table public.public_rate_buckets (
  bucket_key text primary key,
  hit_count integer not null check (hit_count > 0),
  expires_at timestamptz not null
);
create index public_rate_buckets_expiry on public.public_rate_buckets(expires_at);
create table public.public_security_maintenance (
  id boolean primary key default true check (id),
  next_cleanup_at timestamptz not null
);
insert into public.public_security_maintenance values (true, now());
alter table public.public_rate_buckets enable row level security;
alter table public.public_security_maintenance enable row level security;
revoke all on public.public_rate_buckets, public.public_security_maintenance from public, anon, authenticated;
grant all on public.public_rate_buckets, public.public_security_maintenance to service_role;

create function public.prune_public_security_state_v1() returns void
language plpgsql volatile set search_path = '' as $fn$
declare v_now timestamptz := clock_timestamp();
begin
  -- At most one sweep per five minutes across all instances. Never a per-event DELETE.
  if not pg_try_advisory_xact_lock(6490635100::bigint) then return; end if;
  if not exists (select 1 from public.public_security_maintenance where next_cleanup_at <= v_now) then return; end if;
  update public.public_security_maintenance set next_cleanup_at = v_now + interval '5 minutes' where id;
  delete from public.public_rate_buckets where expires_at <= v_now;
  delete from public.operational_events where created_at < v_now - interval '30 days';
end;
$fn$;

create function public.consume_public_rate_limit_v1(p_action text, p_origin_key text, p_actor_key text)
returns boolean language plpgsql volatile set search_path = '' as $fn$
declare
  v_now timestamptz := clock_timestamp();
  v_origin_limit integer;
  v_actor_limit integer;
  v_keys text[];
  v_key text;
  v_count integer;
  v_expiry timestamptz;
  v_limit integer;
begin
  if p_origin_key is null or p_origin_key !~ '^[0-9a-f]{64}$' then return false; end if;
  case p_action
    when 'enroll' then v_origin_limit := 120; v_actor_limit := null;
    when 'resume' then v_origin_limit := 600; v_actor_limit := 120;
    when 'allocate' then v_origin_limit := 600; v_actor_limit := 60;
    when 'session_open' then v_origin_limit := 1800; v_actor_limit := 300;
    when 'submit' then v_origin_limit := 1800; v_actor_limit := 120;
    when 'next_entry' then v_origin_limit := 1800; v_actor_limit := 300;
    when 'checkpoint' then v_origin_limit := 1800; v_actor_limit := 300;
    when 'beacon' then v_origin_limit := 120; v_actor_limit := 10;
    else return false;
  end case;
  if v_actor_limit is not null and (p_actor_key is null or p_actor_key !~ '^[0-9a-f]{64}$') then return false; end if;
  perform public.prune_public_security_state_v1();
  v_keys := array[p_action || ':origin:' || p_origin_key];
  if v_actor_limit is not null then v_keys := v_keys || (p_action || ':actor:' || p_actor_key); end if;
  -- Lock both scopes in a fixed order, then inspect both before consuming either allowance.
  for v_key in select unnest(v_keys) order by 1 loop
    perform pg_advisory_xact_lock(hashtextextended(v_key,0));
  end loop;
  foreach v_key in array v_keys loop
    v_limit := case when v_key = v_keys[1] then v_origin_limit else v_actor_limit end;
    select hit_count, expires_at into v_count, v_expiry from public.public_rate_buckets where bucket_key=v_key;
    if found and v_expiry > v_now and v_count >= v_limit then return false; end if;
  end loop;
  foreach v_key in array v_keys loop
    insert into public.public_rate_buckets as b values(v_key,1,v_now + interval '5 minutes')
    on conflict (bucket_key) do update set
      hit_count = case when b.expires_at <= v_now then 1 else b.hit_count + 1 end,
      expires_at = case when b.expires_at <= v_now then excluded.expires_at else b.expires_at end;
  end loop;
  return true;
end;
$fn$;

create function public.submit_validation_response_v4(
  p_response_id text, p_batch_id text, p_dataset_entry_id text, p_evaluation text,
  p_corrected_instruction text, p_english_translation text, p_filipino_translation text,
  p_created_at timestamptz, p_active_attempt_id text, p_origin_key text, p_actor_key text
) returns table(status text, response_id text, reservation_released boolean, refusal_reason text)
language plpgsql volatile set search_path = '' as $fn$
begin
  if not public.consume_public_rate_limit_v1('submit',p_origin_key,p_actor_key) then
    return query select 'refused'::text,null::text,false,'throttled'::text;
    return;
  end if;
  if not exists (select 1 from public.validation_batches where id=p_batch_id and validator_id=p_active_attempt_id) then
    return query select 'refused'::text,null::text,false,'unknown_batch'::text;
    return;
  end if;
  -- Reuse the shipped integrity, consent, idempotency, and reservation semantics in the same RPC.
  return query select * from public.submit_validation_response_v3(
    p_response_id,p_batch_id,p_dataset_entry_id,p_evaluation,p_corrected_instruction,
    p_english_translation,p_filipino_translation,p_created_at);
end;
$fn$;

create function public.research_export_within_budget_v1(p_maximum_bytes bigint)
returns boolean language sql stable set search_path = '' as $fn$
  -- Conservative work estimate covers JSON escaping, both formats, working copies and row overhead.
  -- Checked before response rows or rendered documents are loaded into the application.
  select coalesce(sum(work_bytes),0) <= least(greatest(p_maximum_bytes,0),134217728)
  from (
    select 2048::bigint + 64::bigint * (octet_length(id) + octet_length(instruction)
      + coalesce(octet_length(origin),0) + coalesce(octet_length(destination),0)
      + coalesce(octet_length(transit_mode::text),0)) work_bytes
      from public.dataset_entries where is_active
    union all
    select 4096::bigint + 64::bigint * (octet_length(v.id) + octet_length(v.validator_id)
      + coalesce(octet_length(v.corrected_instruction),0)
      + coalesce(octet_length(v.english_translation),0) + coalesce(octet_length(v.filipino_translation),0))
      from public.validations v join public.dataset_entries e on e.id=v.dataset_entry_id where e.is_active
  ) budget;
$fn$;

revoke all on function public.prune_public_security_state_v1() from public,anon,authenticated;
revoke all on function public.consume_public_rate_limit_v1(text,text,text) from public,anon,authenticated;
revoke all on function public.submit_validation_response_v4(text,text,text,text,text,text,text,timestamptz,text,text,text) from public,anon,authenticated;
revoke all on function public.research_export_within_budget_v1(bigint) from public,anon,authenticated;
grant execute on function public.prune_public_security_state_v1() to service_role;
grant execute on function public.consume_public_rate_limit_v1(text,text,text) to service_role;
grant execute on function public.submit_validation_response_v4(text,text,text,text,text,text,text,timestamptz,text,text,text) to service_role;
grant execute on function public.research_export_within_budget_v1(bigint) to service_role;
