-- Support the infrequent retention sweep without scanning all operational history.
-- Operational metadata only: no research record or export column changes.
create index operational_events_created_at_idx on public.operational_events(created_at);
