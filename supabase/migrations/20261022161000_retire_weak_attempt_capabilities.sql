-- Legacy short attempt IDs appeared in historical batch URLs and cannot prove ownership.
-- Preserve every stored record and receipt. New participation uses existing 128-bit attempt IDs.
create or replace function public.submit_validation_response_v4(
  p_response_id text, p_batch_id text, p_dataset_entry_id text, p_evaluation text,
  p_corrected_instruction text, p_english_translation text, p_filipino_translation text,
  p_created_at timestamptz, p_active_attempt_id text, p_origin_key text, p_actor_key text
) returns table(status text, response_id text, reservation_released boolean, refusal_reason text)
language plpgsql volatile set search_path = '' as $fn$
begin
  if p_active_attempt_id is null or p_active_attempt_id !~ '^VAL_[0-9a-f]{32}$' then
    return query select 'refused'::text,null::text,false,'unknown_batch'::text;
    return;
  end if;
  if not public.consume_public_rate_limit_v1('submit',p_origin_key,p_actor_key) then
    return query select 'refused'::text,null::text,false,'throttled'::text;
    return;
  end if;
  if not exists (select 1 from public.validation_batches where id=p_batch_id and validator_id=p_active_attempt_id) then
    return query select 'refused'::text,null::text,false,'unknown_batch'::text;
    return;
  end if;
  return query select * from public.submit_validation_response_v3(
    p_response_id,p_batch_id,p_dataset_entry_id,p_evaluation,p_corrected_instruction,
    p_english_translation,p_filipino_translation,p_created_at);
end;
$fn$;
revoke all on function public.submit_validation_response_v4(text,text,text,text,text,text,text,timestamptz,text,text,text) from public,anon,authenticated;
grant execute on function public.submit_validation_response_v4(text,text,text,text,text,text,text,timestamptz,text,text,text) to service_role;
