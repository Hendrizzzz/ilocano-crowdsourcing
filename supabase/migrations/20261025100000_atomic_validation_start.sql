-- Forward repair: preserve migration history and the v3 compatibility path.
-- The quota RPC commits separately: its network-origin lock must not span allocation.
create function public.allocation_nonblank_v1(value text) returns boolean
language sql immutable set search_path = '' as $fn$
  select btrim(coalesce(value,''), U&'\0009\000A\000B\000C\000D\0020\00A0\1680\2000\2001\2002\2003\2004\2005\2006\2007\2008\2009\200A\2028\2029\202F\205F\3000\FEFF') <> '';
$fn$;

create function public.allocation_eligible_entries_v1(p_validator_id text)
returns table(entry_id text) language sql stable set search_path = '' as $fn$
  with coverage as (
    select v.dataset_entry_id,
      bool_or(v.evaluation = 'correct_natural' or public.allocation_nonblank_v1(v.corrected_instruction)) judgment,
      bool_or(public.allocation_nonblank_v1(v.english_translation)) english,
      bool_or(public.allocation_nonblank_v1(v.filipino_translation)) filipino
    from public.validations v
    where v.evaluation in ('correct_natural','correct_unnatural','incorrect')
    group by v.dataset_entry_id
  )
  select e.id from public.dataset_entries e
  left join coverage c on c.dataset_entry_id=e.id
  where e.is_active and not coalesce(c.judgment and c.english and c.filipino,false)
    and not exists (select 1 from public.validations v where v.validator_id=p_validator_id and v.dataset_entry_id=e.id)
    and not exists (select 1 from public.batch_entries be join public.validation_batches b on b.id=be.batch_id
                    where b.validator_id=p_validator_id and be.dataset_entry_id=e.id);
$fn$;

-- A consistent claim order avoids reversed overlapping upserts deadlocking.
create or replace function public.claim_entry_reservations(p_validator_id text,p_entry_ids text[],p_ttl_seconds integer)
returns table(entry_id text) language sql volatile set search_path = '' as $fn$
  insert into public.entry_reservations as r(entry_id,validator_id,reserved_at,expires_at)
  select distinct candidate,p_validator_id,now(),now()+make_interval(secs=>greatest(p_ttl_seconds,1))
  from unnest(p_entry_ids) candidate order by candidate
  on conflict(entry_id) do update set validator_id=excluded.validator_id,
    reserved_at=excluded.reserved_at,expires_at=excluded.expires_at
  where r.expires_at<=now() or r.validator_id=p_validator_id
  returning r.entry_id;
$fn$;

create function public.allocate_validation_batch_v6(
  p_validator_id text,p_batch_id text,p_batch_size integer,p_ttl_seconds integer,p_created_at timestamptz
) returns table(entry_id text,entry_position integer,entry_category text,entry_instruction text,
  entry_origin text,entry_destination text,entry_transit_mode text,entry_transit_modes text[])
language plpgsql volatile set search_path = '' as $fn$
declare
  v_eligible text[]; v_picked text[]; v_won text[]; v_seen text[] := '{}'; v_granted text[] := '{}';
  v_round integer; v_size integer := least(greatest(p_batch_size,1),50);
begin
  if not exists(select 1 from public.validators where id=p_validator_id and consent_version='2026-10-22-v2' and consent_accepted_at is not null) then
    raise exception using errcode='P0001',message='consent_required';
  end if;
  select coalesce(array_agg(x.entry_id),'{}') into v_eligible from public.allocation_eligible_entries_v1(p_validator_id) x;
  for v_round in 1..3 loop
    exit when cardinality(v_granted)>=v_size;
    select coalesce(array_agg(x.id),'{}') into v_picked from (
      select e.id from public.dataset_entries e join unnest(v_eligible) eligible(id) on eligible.id=e.id
      where not(e.id=any(v_seen))
        and not exists(select 1 from public.entry_reservations r where r.entry_id=e.id and r.validator_id<>p_validator_id and r.expires_at>now())
      order by random() limit (v_size-cardinality(v_granted))
      for update of e skip locked
    ) x;
    exit when cardinality(v_picked)=0;
    select coalesce(array_agg(x.entry_id),'{}') into v_won from public.claim_entry_reservations(p_validator_id,v_picked,p_ttl_seconds) x;
    v_seen:=v_seen||v_picked;
    -- Preserve random presentation order independently of lexical claim locking.
    select v_granted||coalesce(array_agg(x.id order by x.ord),'{}') into v_granted
      from unnest(v_picked) with ordinality x(id,ord) where x.id=any(v_won);
  end loop;
  if cardinality(v_granted)=0 then return; end if;
  insert into public.validation_batches(id,validator_id,created_at) values(p_batch_id,p_validator_id,p_created_at);
  insert into public.batch_entries(batch_id,dataset_entry_id,position)
    select p_batch_id,x.id,x.ord from unnest(v_granted) with ordinality x(id,ord);
  return query select e.id,be.position,e.category,e.instruction,e.origin,e.destination,e.transit_mode,e.transit_modes
    from public.batch_entries be join public.dataset_entries e on e.id=be.dataset_entry_id
    where be.batch_id=p_batch_id order by be.position;
end;
$fn$;

-- Shared recovery arbitration for both startup and direct batch URL reloads.
create function public.renew_validation_batch_v1(p_validator_id text,p_batch_id text,p_ttl_seconds integer)
returns boolean language plpgsql volatile set search_path = '' as $fn$
declare v_pending text[]; v_won text[];
begin
  perform pg_advisory_xact_lock(hashtextextended('sadino:start:'||p_validator_id,0));
  if p_ttl_seconds is null or p_ttl_seconds<1 or p_ttl_seconds>86400 or not exists(
    select 1 from public.validation_batches b join public.validators v on v.id=b.validator_id
    where b.id=p_batch_id and b.validator_id=p_validator_id and v.ilocano_proficiency is not null
      and v.consent_version='2026-10-22-v2' and v.consent_accepted_at is not null
  ) then return false; end if;
  select array_agg(be.dataset_entry_id order by be.dataset_entry_id) into v_pending from public.batch_entries be
    where be.batch_id=p_batch_id and not exists(select 1 from public.validations v where v.validator_id=p_validator_id and v.dataset_entry_id=be.dataset_entry_id);
  if v_pending is null then return true; end if;
  begin
    perform e.id from public.dataset_entries e where e.id=any(v_pending) order by e.id for update;
    if exists(select 1 from public.dataset_entries e where e.id=any(v_pending) and not e.is_active) then
      raise exception using errcode='P0101',message='recovery_unavailable';
    end if;
    select array_agg(x.entry_id) into v_won from public.claim_entry_reservations(p_validator_id,v_pending,p_ttl_seconds) x;
    if coalesce(cardinality(v_won),0)<>cardinality(v_pending) then
      raise exception using errcode='P0101',message='recovery_unavailable';
    end if;
    return true;
  exception when sqlstate 'P0101' then
    return false;
  end;
end;
$fn$;

create function public.start_validation_batch_v1(
  p_validator_id text,p_batch_id text,p_batch_size integer,p_ttl_seconds integer,p_created_at timestamptz
) returns jsonb language plpgsql volatile set search_path = '' as $fn$
declare
  v_profile public.validators%rowtype; v_batch text;
  v_entry public.dataset_entries%rowtype; v_position integer; v_total integer; v_completed integer;
  v_resumed boolean := false; v_placed integer;
begin
  if p_validator_id !~ '^VAL_[0-9a-f]{32}$' or p_batch_id !~ '^BAT_[0-9a-f]{32}$'
     or p_batch_size is null or p_batch_size<1 or p_batch_size>50
     or p_ttl_seconds is null or p_ttl_seconds<1 or p_ttl_seconds>86400 or p_created_at is null then
    return jsonb_build_object('status','failed','reason','invalid');
  end if;
  perform pg_advisory_xact_lock(hashtextextended('sadino:start:'||p_validator_id,0));
  select * into v_profile from public.validators where id=p_validator_id for share;
  if not found then return jsonb_build_object('status','failed','reason','unknown_validator'); end if;
  if v_profile.ilocano_proficiency is null then return jsonb_build_object('status','failed','reason','screening_required'); end if;
  if v_profile.consent_version is distinct from '2026-10-22-v2' or v_profile.consent_accepted_at is null then
    return jsonb_build_object('status','failed','reason','consent_required');
  end if;
  select b.id into v_batch from public.validation_batches b
    where b.validator_id=p_validator_id and exists(select 1 from public.batch_entries be where be.batch_id=b.id
      and not exists(select 1 from public.validations v where v.validator_id=p_validator_id and v.dataset_entry_id=be.dataset_entry_id))
    order by b.created_at desc,b.id desc limit 1;
  if v_batch is not null then
    v_resumed:=public.renew_validation_batch_v1(p_validator_id,v_batch,p_ttl_seconds);
    if not v_resumed then v_batch:=null; end if;
  end if;
  if v_batch is null then
    select count(*) into v_placed from public.allocate_validation_batch_v6(p_validator_id,p_batch_id,p_batch_size,p_ttl_seconds,p_created_at);
    if v_placed=0 then
      if exists(select 1 from public.allocation_eligible_entries_v1(p_validator_id)) then return jsonb_build_object('status','busy'); end if;
      return jsonb_build_object('status','exhausted');
    end if;
    v_batch:=p_batch_id;
  end if;
  select count(*),count(v.id) into v_total,v_completed from public.batch_entries be
    left join public.validations v on v.dataset_entry_id=be.dataset_entry_id and v.validator_id=p_validator_id where be.batch_id=v_batch;
  select be.position into v_position from public.batch_entries be where be.batch_id=v_batch
    and not exists(select 1 from public.validations v where v.validator_id=p_validator_id and v.dataset_entry_id=be.dataset_entry_id)
    order by be.position limit 1;
  select e.* into strict v_entry from public.dataset_entries e join public.batch_entries be on be.dataset_entry_id=e.id
    where be.batch_id=v_batch and be.position=v_position;
  return jsonb_build_object('status',case when v_resumed then 'resumed' else 'started' end,
    'batchId',v_batch,'position',v_position,'total',v_total,'completedCount',v_completed,
    'entry',jsonb_build_object('id',v_entry.id,'category',v_entry.category,'instruction',v_entry.instruction,
      'origin',v_entry.origin,'destination',v_entry.destination,'transitMode',
      coalesce(to_jsonb(v_entry.transit_modes),to_jsonb(v_entry.transit_mode),'null'::jsonb)));
end;
$fn$;

revoke all on function public.allocation_nonblank_v1(text),public.allocation_eligible_entries_v1(text),
  public.renew_validation_batch_v1(text,text,integer),
  public.allocate_validation_batch_v6(text,text,integer,integer,timestamptz),
  public.start_validation_batch_v1(text,text,integer,integer,timestamptz) from public,anon,authenticated;
grant execute on function public.allocation_nonblank_v1(text),public.allocation_eligible_entries_v1(text),
  public.renew_validation_batch_v1(text,text,integer),
  public.allocate_validation_batch_v6(text,text,integer,integer,timestamptz),
  public.start_validation_batch_v1(text,text,integer,integer,timestamptz) to service_role;
notify pgrst,'reload schema';
