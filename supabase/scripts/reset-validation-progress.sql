-- DESTRUCTIVE, MANUAL OPERATOR SCRIPT. Never put this in supabase/migrations.
-- Back up research responses and pause collection before using it.
-- Explicit opt-in in the SAME connection:
-- SET sadino.reset_validation_progress = 'CONFIRM_RESET_VALIDATION_PROGRESS';
begin;
set local lock_timeout = '10s';
set local statement_timeout = '60s';
do $confirm$
begin
  if current_setting('sadino.reset_validation_progress',true) is distinct from 'CONFIRM_RESET_VALIDATION_PROGRESS' then
    raise exception 'Reset refused: set sadino.reset_validation_progress to CONFIRM_RESET_VALIDATION_PROGRESS in this connection first';
  end if;
end;
$confirm$;

-- Stop new public writes first, then acquire research locks in parent-first order.
-- Importers cannot change the preserved dataset during the snapshot comparison.
lock table public.dataset_entries in share mode;
lock table public.public_rate_buckets,public.validators,public.validation_batches,
  public.batch_entries,public.validations,public.validation_sessions,public.entry_reservations,
  public.operational_events,public.operational_alerts in access exclusive mode;

create temporary table sadino_reset_dataset_snapshot on commit drop as
  select count(*) n,md5(coalesce(jsonb_agg(to_jsonb(e) order by id)::text,'')) digest
  from public.dataset_entries e;

-- No CASCADE: a future dependency must cause a safe refusal, never an expanded deletion.
-- Clearing attempts also clears their cached totals and retires old browser capabilities.
truncate table public.public_rate_buckets,
  public.entry_reservations,public.validations,public.batch_entries,public.validation_batches,
  public.validation_sessions,public.validators restart identity;
delete from public.operational_events where signal<>'researcher_signin_failed';
delete from public.operational_alerts where rule<>'researcher_signin_failed';

do $preserve$
declare v_count bigint; v_digest text;
begin
  select count(*),md5(coalesce(jsonb_agg(to_jsonb(e) order by id)::text,''))
    into v_count,v_digest from public.dataset_entries e;
  if not exists(select 1 from sadino_reset_dataset_snapshot where n=v_count and digest=v_digest) then
    raise exception 'Reset rolled back: dataset changed';
  end if;
end;
$preserve$;

-- Researcher sign-in protection, security maintenance, schema and dataset remain intact.
reset sadino.reset_validation_progress;
select (select count(*) from public.dataset_entries) dataset_entries_preserved,
       (select count(*) from public.validations) responses,
       (select count(*) from public.validation_batches) batches,
       (select count(*) from public.validators) attempts,
       (select count(*) from public.entry_reservations) reservations;
commit;
