-- Restore optional RESEARCH translations; the WEBSITE remains English-only.
-- Preserve all judgments and historical consent receipts. No fabricated translations.
alter table public.validations
  add column english_translation text,
  add column filipino_translation text,
  add constraint validations_english_translation_not_blank check (english_translation is null or length(btrim(english_translation, U&'\0009\000A\000B\000C\000D\0020\00A0\1680\2000\2001\2002\2003\2004\2005\2006\2007\2008\2009\200A\2028\2029\202F\205F\3000\FEFF')) > 0),
  add constraint validations_filipino_translation_not_blank check (filipino_translation is null or length(btrim(filipino_translation, U&'\0009\000A\000B\000C\000D\0020\00A0\1680\2000\2001\2002\2003\2004\2005\2006\2007\2008\2009\200A\2028\2029\202F\205F\3000\FEFF')) > 0),
  add constraint validations_no_translation_when_unevaluable check (evaluation <> 'cannot_evaluate' or (english_translation is null and filipino_translation is null));

drop function public.allocate_validation_batch_v2(text, text, integer, integer, timestamptz);
drop function public.submit_validation_response_v2(text, text, text, text, text, timestamptz);
drop function public.record_attempt_consent_v1(text, text, timestamptz);

create function public.record_attempt_consent_v2(p_validator_id text, p_consent_version text, p_accepted_at timestamptz)
returns text language plpgsql volatile set search_path = '' as $fn$
declare v_profile public.validators%rowtype;
begin
  if p_consent_version is distinct from '2026-10-22-v2' or p_accepted_at is null then
    raise exception using errcode = 'P0001', message = 'consent_required';
  end if;
  select * into v_profile from public.validators where id = p_validator_id for update;
  if not found then return 'absent'; end if;
  if v_profile.ilocano_proficiency is null then return 'not_screened'; end if;
  if v_profile.consent_version = p_consent_version and v_profile.consent_accepted_at is not null then
    return 'accepted';
  end if;
  update public.validators set consent_version = p_consent_version, consent_accepted_at = p_accepted_at
    where id = p_validator_id;
  return 'accepted';
end;
$fn$;
revoke all on function public.record_attempt_consent_v2(text, text, timestamptz) from public, anon, authenticated;
grant execute on function public.record_attempt_consent_v2(text, text, timestamptz) to service_role;

create function public.allocate_validation_batch_v3(
  p_validator_id text,
  p_batch_id     text,
  p_batch_size   integer,
  p_ttl_seconds  integer,
  p_created_at   timestamptz
)
returns table (entry_id text, entry_position integer)
language plpgsql
volatile
set search_path = ''
as $fn$
declare

  v_size integer := greatest(p_batch_size, 1);
  v_ttl  integer := greatest(p_ttl_seconds, 1);

  v_seen    text[] := '{}';
  v_granted text[] := '{}';
  v_picked  text[];
  v_won     text[];
  v_round   integer;
begin
  if not exists (select 1 from public.validators v where v.id = p_validator_id
    and v.consent_version = '2026-10-22-v2' and v.consent_accepted_at is not null) then
    raise exception using errcode = 'P0001', message = 'consent_required';
  end if;

  for v_round in 1..3 loop
    exit when cardinality(v_granted) >= v_size;

    select coalesce(array_agg(picked.id), '{}')
      into v_picked
      from (
        select e.id
          from public.dataset_entries as e
         where e.is_active

           and not (
                 exists (select 1
                           from public.validations as v
                          where v.dataset_entry_id = e.id
                            and v.evaluation in ('correct_natural', 'correct_unnatural', 'incorrect')
                            and (v.evaluation = 'correct_natural'
                                 or btrim(coalesce(v.corrected_instruction, ''), U&'\0009\000A\000B\000C\000D\0020\00A0\1680\2000\2001\2002\2003\2004\2005\2006\2007\2008\2009\200A\2028\2029\202F\205F\3000\FEFF') <> ''))
             and exists (select 1
                           from public.validations as v
                          where v.dataset_entry_id = e.id
                            and v.evaluation in ('correct_natural', 'correct_unnatural', 'incorrect')
                            and btrim(coalesce(v.english_translation, ''), U&'\0009\000A\000B\000C\000D\0020\00A0\1680\2000\2001\2002\2003\2004\2005\2006\2007\2008\2009\200A\2028\2029\202F\205F\3000\FEFF') <> '')
             and exists (select 1
                           from public.validations as v
                          where v.dataset_entry_id = e.id
                            and v.evaluation in ('correct_natural', 'correct_unnatural', 'incorrect')
                            and btrim(coalesce(v.filipino_translation, ''), U&'\0009\000A\000B\000C\000D\0020\00A0\1680\2000\2001\2002\2003\2004\2005\2006\2007\2008\2009\200A\2028\2029\202F\205F\3000\FEFF') <> '')
             )
           and not exists (select 1
                             from public.validations as v
                            where v.dataset_entry_id = e.id
                              and v.validator_id = p_validator_id)

           and not exists (select 1
                             from public.batch_entries as be
                             join public.validation_batches as b on b.id = be.batch_id
                            where be.dataset_entry_id = e.id
                              and b.validator_id = p_validator_id)

           and not exists (select 1
                             from public.entry_reservations as r
                            where r.entry_id = e.id
                              and r.validator_id <> p_validator_id
                              and r.expires_at > now())
           and not (e.id = any (v_seen))
         order by random()
         limit (v_size - cardinality(v_granted))
      ) as picked;

    exit when cardinality(v_picked) = 0;

    select coalesce(array_agg(won.entry_id), '{}')
      into v_won
      from public.claim_entry_reservations(p_validator_id, v_picked, v_ttl) as won;

    v_seen := v_seen || v_picked;
    v_granted := v_granted || v_won;

    exit when cardinality(v_won) = 0;
  end loop;

  if cardinality(v_granted) = 0 then
    return;
  end if;

  insert into public.validation_batches as b (id, validator_id, created_at)
  values (p_batch_id, p_validator_id, p_created_at);

  insert into public.batch_entries as be (batch_id, dataset_entry_id, position)
  select p_batch_id, g.id, g.ord
    from unnest(v_granted) with ordinality as g(id, ord);

  return query
    select be.dataset_entry_id as entry_id, be.position as entry_position
      from public.batch_entries as be
     where be.batch_id = p_batch_id
     order by be.position;
end;
$fn$;

comment on function public.allocate_validation_batch_v3(text, text, integer, integer, timestamptz) is
  'Allocates pooled-coverage-incomplete entries atomically with current consent, attempt exclusions and reservation arbitration. Service_role only.';

revoke all on function public.allocate_validation_batch_v3(text, text, integer, integer, timestamptz) from public, anon, authenticated;
grant execute on function public.allocate_validation_batch_v3(text, text, integer, integer, timestamptz) to service_role;

create function public.submit_validation_response_v3(
  p_response_id           text,
  p_batch_id              text,
  p_dataset_entry_id      text,
  p_evaluation            text,
  p_corrected_instruction text,
  p_english_translation text,
  p_filipino_translation text,
  p_created_at            timestamptz
)
returns table (
  status               text,
  response_id          text,
  reservation_released boolean,
  refusal_reason       text
)
language plpgsql
volatile
set search_path = ''
as $fn$
declare
  v_validator text;
  v_member    boolean;
  v_stored_id text;
  v_released  boolean := false;
begin

  select b.validator_id
    into v_validator
    from public.validation_batches as b
   where b.id = p_batch_id;

  if v_validator is null then
    return query select 'refused'::text, null::text, false, 'unknown_batch'::text;
    return;
  end if;

  if not exists (select 1 from public.validators v where v.id = v_validator
    and v.consent_version = '2026-10-22-v2' and v.consent_accepted_at is not null) then
    return query select 'refused'::text, null::text, false, 'consent_required'::text;
    return;
  end if;

  select exists (
    select 1
      from public.batch_entries as e
     where e.batch_id = p_batch_id
       and e.dataset_entry_id = p_dataset_entry_id
  ) into v_member;

  if not v_member then
    return query select 'refused'::text, null::text, false, 'not_in_batch'::text;
    return;
  end if;

  insert into public.validations as v (
    id,
    validator_id,
    dataset_entry_id,
    batch_id,
    evaluation,
    corrected_instruction,
    english_translation,
    filipino_translation,
    created_at,
    updated_at
  )
  values (
    p_response_id,
    v_validator,
    p_dataset_entry_id,
    p_batch_id,
    p_evaluation,
    p_corrected_instruction,
    p_english_translation,
    p_filipino_translation,
    p_created_at,
    p_created_at
  )
  on conflict (validator_id, dataset_entry_id) do nothing
  returning v.id into v_stored_id;

  if found then

    begin
      perform public.release_entry_reservation(v_validator, p_dataset_entry_id);
      v_released := true;
    exception
      when others then
        v_released := false;
    end;
    return query select 'recorded'::text, v_stored_id, v_released, null::text;
    return;
  end if;

  select s.id
    into v_stored_id
    from public.validations as s
   where s.validator_id = v_validator
     and s.dataset_entry_id = p_dataset_entry_id;

  if v_stored_id is null then
    raise exception 'submit_validation_response_v3: conflicting insert left no row for '
      'validator batch % entry %', p_batch_id, p_dataset_entry_id;
  end if;

  begin
    perform public.release_entry_reservation(v_validator, p_dataset_entry_id);
    v_released := true;
  exception
    when others then
      v_released := false;
  end;

  return query select 'already_recorded'::text, v_stored_id, v_released, null::text;
  return;
end
$fn$;

comment on function
  public.submit_validation_response_v3(text, text, text, text, text, text, text, timestamptz)
  is 'Persists one validation response in one call: batch-owned validator resolution, membership check, idempotent insert, best-effort reservation release. Service_role only.';

revoke all on function
  public.submit_validation_response_v3(text, text, text, text, text, text, text, timestamptz)
  from public, anon, authenticated;
grant execute on function
  public.submit_validation_response_v3(text, text, text, text, text, text, text, timestamptz)
  to service_role;
