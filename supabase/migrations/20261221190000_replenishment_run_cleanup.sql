-- M5: remove the retired replenishment re-point model after R and M1/M2/M3.
-- original_* columns remain for import provenance and source labels.

drop function if exists public.confirm_replenishment_run(uuid, jsonb, jsonb);
drop function if exists public.update_replenishment_run_sources(uuid, jsonb);

alter table public.transactions
  drop column if exists replenishment_run_id cascade;
alter table public.transaction_allocations
  drop column if exists replenishment_run_id cascade;

drop table if exists public.replenishment_run_transactions cascade;
drop table if exists public.replenishment_run_sources cascade;
drop table if exists public.replenishment_runs cascade;

drop type if exists public.replenishment_run_status cascade;
