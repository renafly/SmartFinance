-- ============================================================
-- Restore Data API table grants that production has but a database
-- built from these migrations does not.
-- ============================================================
-- Why they were missing:
--   These 22 tables were created (in the migrations now archived under
--   supabase/migrations_archive/) without any explicit GRANT. In production
--   they got their privileges implicitly from Supabase's legacy default
--   privileges for `postgres` in `public`, which auto-granted every new table
--   to anon / authenticated / service_role. The baseline squash
--   (20261001000007_baseline_grants.sql) only carries the grants that were
--   written explicitly, so it has nothing for these tables.
--
--   Newer Supabase CLI / cloud builds no longer auto-expose new tables (see
--   `auto_expose_new_tables` in supabase/config.toml): the default ACL now
--   gives those roles only TRUNCATE / REFERENCES / TRIGGER / MAINTAIN. So on a
--   fresh build (supabase db reset, preview branches) these tables were
--   unreadable by authenticated and service_role ("permission denied for
--   table ...").
--
-- What this grants:
--   Exactly what production (jzkgqutbzcgboxloltbr) has for these tables, read
--   from information_schema.role_table_grants on 2026-12-20: SELECT, INSERT,
--   UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER for anon, authenticated and
--   service_role. `anon` is kept as production has it; access is still gated
--   by RLS, which is enabled on every table below. On production this
--   migration is a no-op.

grant select, insert, update, delete, truncate, references, trigger on table
  public.category_budgets,
  public.dashboard_network_configs,
  public.feedback_email_attempts,
  public.feedback_email_outbox,
  public.feedback_rate_limit_events,
  public.feedback_rpc_requests,
  public.household_encryption_status,
  public.household_key_wraps,
  public.income_sources,
  public.monthly_budget_batches,
  public.monthly_budget_periods,
  public.planned_item_destinations,
  public.planned_item_matches,
  public.planned_item_occurrence_destinations,
  public.planned_item_occurrences,
  public.planned_items,
  public.recurring_expense_matches,
  public.recurring_expenses,
  public.replenishment_run_sources,
  public.replenishment_run_transactions,
  public.replenishment_runs,
  public.user_keypairs
to anon, authenticated, service_role;
