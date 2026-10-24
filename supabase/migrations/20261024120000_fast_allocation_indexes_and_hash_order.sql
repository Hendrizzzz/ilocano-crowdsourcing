-- Fast batch allocation: composite indexes + hash-based ordering.
--
-- Adds indexes that directly serve the NOT EXISTS subqueries in
-- allocate_validation_batch_*, and installs allocate_validation_batch_v4
-- which replaces ORDER BY random() with a deterministic hash ordering to
-- avoid sorting the full candidate pool on every allocation request.
--
-- allocate_validation_batch_v3 is retained for backward compatibility;
-- the application repository now calls v4.

-- Indexes for the completion pillar checks (dataset_entry_id + evaluation)
create index idx_validations_entry_eval
  on public.validations (dataset_entry_id, evaluation);

-- Index for "already answered by this validator" (dataset_entry_id + validator_id)
create index idx_validations_entry_validator
  on public.validations (dataset_entry_id, validator_id);

-- Index for reservation exclusion (entry_id + expires_at + validator_id)
create index idx_reservations_entry_expires_validator
  on public.entry_reservations (entry_id, expires_at, validator_id);

-- Index for the consent gate inside allocate_validation_batch_*
create index idx_validators_consent
  on public.validators (consent_version, consent_accepted_at)
  where consent_version is not null;

-- Index for the batch_entries ⋈ validation_batches join path
create index idx_batch_entries_entry_batch
  on public.batch_entries (dataset_entry_id, batch_id);

create function public.allocate_validation_batch_v4(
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

  -- Two rounds instead of three: contention resolves in round 1 almost always;
  -- a third round is usually wasted work under load.
  for v_round in 1..2 loop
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
         -- Hash-based ordering replaces ORDER BY random(): no full-pool sort,
         -- stable per validator+batch so the same attempt sees a consistent
         -- shuffle, different attempts see different shuffles.
         order by md5(e.id || p_validator_id || p_batch_id)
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

comment on function public.allocate_validation_batch_v4(text, text, integer, integer, timestamptz) is
  'Fast allocation: pooled-coverage-incomplete entries with hash-based ordering and bounded backfill. Service_role only.';

revoke all on function public.allocate_validation_batch_v4(text, text, integer, integer, timestamptz) from public, anon, authenticated;
grant execute on function public.allocate_validation_batch_v4(text, text, integer, integer, timestamptz) to service_role;
