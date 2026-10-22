-- Calibrate the conservative work estimate for a full 4,800-entry, three-response study.
-- This is estimated allocation/rendering work, not an allowed payload or ZIP size.
create or replace function public.research_export_within_budget_v1(p_maximum_bytes bigint)
returns boolean language sql stable set search_path = '' as $fn$
  select coalesce(sum(work_bytes),0) <= least(greatest(p_maximum_bytes,0),536870912)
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
revoke all on function public.research_export_within_budget_v1(bigint) from public,anon,authenticated;
grant execute on function public.research_export_within_budget_v1(bigint) to service_role;
