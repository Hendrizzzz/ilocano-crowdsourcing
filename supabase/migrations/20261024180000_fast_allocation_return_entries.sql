-- Fast batch allocation v5: return entry data from the RPC.
--
-- Phase 3 of the allocation performance plan: the function already reads from stored
-- batch_entries (RETURN QUERY), so joining dataset_entries there lets the
-- application skip the findById (batch read-back) and listByIds (entry projection)
-- round trips entirely. The integrity guarantee is preserved at the SQL level:
-- the RETURN QUERY reads what was STORED, not what was granted.
--
-- allocate_validation_batch_v4 is superseded by v5, which returns entry data
-- from stored rows so the application can skip the read-back round trips.

-- Preconditions first, so applying this file to a database that cannot serve it fails with
-- the missing piece NAMED rather than with a function that deploys and then fails per call.

do $$
declare
  missing text[];
begin
  select array_agg(required.need)
    into missing
    from (
      values
        ('public.dataset_entries'),
        ('public.validators'),
        ('public.validations'),
        ('public.validation_batches'),
        ('public.batch_entries'),
        ('public.entry_reservations')
    ) as required(need)
   where to_regclass(required.need) is null;

  if missing is not null then
    raise exception 'allocate_validation_batch_v5 precondition: missing relation(s): %',
      array_to_string(missing, ', ');
  end if;

  if to_regprocedure('public.claim_entry_reservations(text, text[], integer)') is null then
    raise exception 'allocate_validation_batch_v5 precondition: '
      'public.claim_entry_reservations(text, text[], integer) is not installed; '
      'apply the entry_reservations migration first';
  end if;
end
$$;

-- Drop v4 so the return type can change (CREATE OR REPLACE cannot alter OUT params).
drop function if exists public.allocate_validation_batch_v4(text, text, integer, integer, timestamptz);

create function public.allocate_validation_batch_v5(
  p_validator_id text,
  p_batch_id     text,
  p_batch_size   integer,
  p_ttl_seconds  integer,
  p_created_at   timestamptz
)
returns table (
  entry_id           text,
  entry_position     integer,
  entry_category     text,
  entry_instruction  text,
  entry_origin       text,
  entry_destination  text,
  entry_transit_mode  text
)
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
                                 or btrim(coalesce(v.corrected_instruction, ''), U&'\\0009\\000A\\000B\\000C\\000D\\0020\\00A0\\1680\\2000\\2001\\2002\\2003\\2004\\2005\\2006\\2007\\2008\\2009\\200A\\2028\\2029\\202F\\205F\\3000\\FEFF') <> ''))
               and exists (select 1
                           from public.validations as v
                          where v.dataset_entry_id = e.id
                            and v.evaluation in ('correct_natural', 'correct_unnatural', 'incorrect')
                            and btrim(coalesce(v.english_translation, ''), U&'\\0009\\000A\\000B\\000C\\000D\\0020\\00A0\\1680\\2000\\2001\\2002\\2003\\2004\\2005\\2006\\2007\\2008\\2009\\200A\\2028\\2029\\202F\\205F\\3000\\FEFF') <> '')
               and exists (select 1
                           from public.validations as v
                          where v.dataset_entry_id = e.id
                            and v.evaluation in ('correct_natural', 'correct_unnatural', 'incorrect')
                            and btrim(coalesce(v.filipino_translation, ''), U&'\\0009\\000A\\000B\\000C\\000D\\0020\\00A0\\1680\\2000\\2001\\2002\\2003\\2004\\2005\\2006\\2007\\2008\\2009\\200A\\2028\\2029\\202F\\205F\\3000\\FEFF') <> '')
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
  -- Return stored rows joined with dataset_entries so the application can project
  -- directly without a separate findById + listByIds. Reads from batch_entries
  -- (what was stored), not from the grant.
  return query
    select be.dataset_entry_id as entry_id,
           be.position as entry_position,
           de.category as entry_category,
           de.instruction as entry_instruction,
           de.origin as entry_origin,
           de.destination as entry_destination,
           de.transit_mode as entry_transit_mode
      from public.batch_entries as be
      join public.dataset_entries as de on de.id = be.dataset_entry_id
     where be.batch_id = p_batch_id
     order by be.position;
end;
$fn$;

comment on function public.allocate_validation_batch_v5(text, text, integer, integer, timestamptz) is
  'Fast allocation v5: pooled-coverage-incomplete entries with hash-based ordering, bounded backfill, and entry data returned from stored rows. Service_role only.';

revoke all on function public.allocate_validation_batch_v5(text, text, integer, integer, timestamptz) from public, anon, authenticated;
grant execute on function public.allocate_validation_batch_v5(text, text, integer, integer, timestamptz) to service_role;

