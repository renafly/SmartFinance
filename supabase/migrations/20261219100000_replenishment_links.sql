-- Replenishment links (plan §4, M1).
--
-- Replenishment no longer moves money: the real transfers already do that. These tables
-- only record which incoming transfer leg repays which expense (replenishment_allocations)
-- and which onward transfer carried money that arrived in an intermediary account
-- (transfer_routings). Balances, income and expense totals are untouched by them.
--
-- Invariants, enforced by save_replenishment_links under row locks (the only write path):
--   * a transfer leg is never allocated or routed beyond its amount;
--   * an expense part is never replenished beyond its replenishable amount
--     (replenishable_units: its amount on that account minus its reimbursed share);
--   * money is allocated to an expense only where it arrived: the inbound leg's account;
--   * routing goes from an inbound leg to an outbound leg on the same account;
--   * everything is in one household.
-- Changing the amount, account, type or funding of a linked transaction is refused
-- ("unlink first"); deleting it removes its links.

-- ----------------------------------------------------------------- tables

create table public.replenishment_allocations (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  inbound_leg_id uuid not null,
  expense_id uuid not null,
  expense_account_id uuid not null,
  amount numeric(14,2) not null check (amount > 0),
  created_by uuid not null,
  created_at timestamptz not null default now(),
  constraint replenishment_allocations_leg_fkey foreign key (inbound_leg_id, household_id)
    references public.transactions (id, household_id) on delete cascade,
  constraint replenishment_allocations_expense_fkey foreign key (expense_id, household_id)
    references public.transactions (id, household_id) on delete cascade,
  constraint replenishment_allocations_account_fkey foreign key (expense_account_id, household_id)
    references public.accounts (id, household_id) on delete cascade,
  constraint replenishment_allocations_unique unique (inbound_leg_id, expense_id, expense_account_id)
);
create index replenishment_allocations_expense_idx on public.replenishment_allocations (expense_id);
create index replenishment_allocations_household_idx on public.replenishment_allocations (household_id);

comment on table public.replenishment_allocations is
'Which incoming transfer leg (inbound_leg_id, the income leg) repays how much of which expense part (expense_id on expense_account_id). Annotation only: never changes balances. Written only by save_replenishment_links.';

create table public.transfer_routings (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  inbound_leg_id uuid not null,
  outbound_leg_id uuid not null,
  amount numeric(14,2) not null check (amount > 0),
  created_by uuid not null,
  created_at timestamptz not null default now(),
  constraint transfer_routings_inbound_fkey foreign key (inbound_leg_id, household_id)
    references public.transactions (id, household_id) on delete cascade,
  constraint transfer_routings_outbound_fkey foreign key (outbound_leg_id, household_id)
    references public.transactions (id, household_id) on delete cascade,
  constraint transfer_routings_unique unique (inbound_leg_id, outbound_leg_id),
  constraint transfer_routings_distinct check (inbound_leg_id <> outbound_leg_id)
);
create index transfer_routings_outbound_idx on public.transfer_routings (outbound_leg_id);
create index transfer_routings_household_idx on public.transfer_routings (household_id);

comment on table public.transfer_routings is
'Money that arrived in an intermediary account via inbound_leg_id (an income transfer leg) and left it again via outbound_leg_id (an expense transfer leg on the same account). Annotation only. Written only by save_replenishment_links.';

alter table public.replenishment_allocations enable row level security;
alter table public.transfer_routings enable row level security;

create policy "Members can view replenishment allocations" on public.replenishment_allocations
  for select using (public.is_household_member(household_id, (select auth.uid())));
create policy "Members can view transfer routings" on public.transfer_routings
  for select using (public.is_household_member(household_id, (select auth.uid())));

-- Explicit grants: read-only for members; writes go through save_replenishment_links.
revoke all on table public.replenishment_allocations, public.transfer_routings from public, anon, authenticated;
grant select on table public.replenishment_allocations, public.transfer_routings to authenticated;
grant all on table public.replenishment_allocations, public.transfer_routings to service_role;

-- ----------------------------------------------------------------- write path

create or replace function public.save_replenishment_links(
  p_inbound_leg_id uuid,
  p_allocations jsonb default '[]'::jsonb,
  p_routings jsonb default '[]'::jsonb
) returns void
  language plpgsql security definer
  set search_path to ''
as $$
declare
  v_user uuid := (select auth.uid());
  v_leg public.transactions%rowtype;
  v_target public.transactions%rowtype;
  v_item jsonb;
  v_amount numeric;
  v_cap numeric;
  v_used numeric;
  v_total numeric := 0;
begin
  select * into v_leg from public.transactions where id = p_inbound_leg_id for update;
  if not found or v_user is null or not public.is_household_member(v_leg.household_id, v_user) then
    raise exception 'not_authorized';
  end if;
  if v_leg.transfer_group_id is null or v_leg.type <> 'income' then
    raise exception 'invalid_inbound_leg';
  end if;

  p_allocations := coalesce(p_allocations, '[]'::jsonb);
  p_routings := coalesce(p_routings, '[]'::jsonb);
  if jsonb_typeof(p_allocations) <> 'array' or jsonb_typeof(p_routings) <> 'array' then
    raise exception 'invalid_payload';
  end if;

  -- Lock every expense and outbound leg involved, in id order (no deadlocks between savers).
  perform 1 from public.transactions t
   where t.id in (select (e ->> 'expense_id')::uuid from jsonb_array_elements(p_allocations) e
                  union
                  select (r ->> 'outbound_leg_id')::uuid from jsonb_array_elements(p_routings) r)
   order by t.id
     for update;

  -- The call replaces this leg's whole set.
  delete from public.replenishment_allocations where inbound_leg_id = v_leg.id;
  delete from public.transfer_routings where inbound_leg_id = v_leg.id;

  for v_item in select * from jsonb_array_elements(p_allocations) loop
    v_amount := (v_item ->> 'amount')::numeric;
    if v_amount is null or v_amount <= 0 or v_amount <> round(v_amount, 2) then
      raise exception 'invalid_amount';
    end if;

    select * into v_target from public.transactions where id = (v_item ->> 'expense_id')::uuid;
    if not found or v_target.household_id <> v_leg.household_id
       or v_target.type <> 'expense' or v_target.transfer_group_id is not null then
      raise exception 'invalid_expense';
    end if;

    -- The money must arrive where (this part of) the expense was paid.
    select u.replenishable_amount into v_cap
      from public.replenishable_units(v_leg.household_id, array[v_target.id]) u
     where u.account_id = v_leg.account_id;
    if v_cap is null then
      raise exception 'expense_not_on_leg_account';
    end if;

    select coalesce(sum(a.amount), 0) into v_used
      from public.replenishment_allocations a
     where a.expense_id = v_target.id and a.expense_account_id = v_leg.account_id;
    if v_used + v_amount > v_cap then
      raise exception 'expense_over_replenished';
    end if;

    insert into public.replenishment_allocations (household_id, inbound_leg_id, expense_id, expense_account_id, amount, created_by)
    values (v_leg.household_id, v_leg.id, v_target.id, v_leg.account_id, v_amount, v_user);
    v_total := v_total + v_amount;
  end loop;

  for v_item in select * from jsonb_array_elements(p_routings) loop
    v_amount := (v_item ->> 'amount')::numeric;
    if v_amount is null or v_amount <= 0 or v_amount <> round(v_amount, 2) then
      raise exception 'invalid_amount';
    end if;

    select * into v_target from public.transactions where id = (v_item ->> 'outbound_leg_id')::uuid;
    if not found or v_target.household_id <> v_leg.household_id
       or v_target.type <> 'expense' or v_target.transfer_group_id is null
       or v_target.transfer_group_id = v_leg.transfer_group_id
       or v_target.account_id <> v_leg.account_id then
      raise exception 'invalid_routing';
    end if;

    select coalesce(sum(r.amount), 0) into v_used
      from public.transfer_routings r
     where r.outbound_leg_id = v_target.id;
    if v_used + v_amount > v_target.amount then
      raise exception 'outbound_over_routed';
    end if;

    insert into public.transfer_routings (household_id, inbound_leg_id, outbound_leg_id, amount, created_by)
    values (v_leg.household_id, v_leg.id, v_target.id, v_amount, v_user);
    v_total := v_total + v_amount;
  end loop;

  if v_total > v_leg.amount then
    raise exception 'inbound_over_allocated';
  end if;
end;
$$;

comment on function public.save_replenishment_links(uuid, jsonb, jsonb) is
'Replaces the replenishment links of one incoming transfer leg. p_allocations: [{expense_id, amount}] (money that arrived on the leg''s account repays that expense part); p_routings: [{outbound_leg_id, amount}] (money passed on by an onward transfer from the same account). Errors: not_authorized, invalid_inbound_leg, invalid_payload, invalid_amount, invalid_expense, expense_not_on_leg_account, expense_over_replenished, invalid_routing, outbound_over_routed, inbound_over_allocated.';

revoke all on function public.save_replenishment_links(uuid, jsonb, jsonb) from public, anon;
grant execute on function public.save_replenishment_links(uuid, jsonb, jsonb) to authenticated;

-- ----------------------------------------------------------------- guards on linked transactions

create or replace function public.guard_replenishment_links()
  returns trigger
  language plpgsql
  set search_path to ''
as $$
declare
  v_id uuid;
begin
  if tg_table_name = 'transactions' then
    if new.amount < old.amount
       or new.account_id is distinct from old.account_id
       or new.type is distinct from old.type
       or new.transfer_group_id is distinct from old.transfer_group_id
       or new.is_split is distinct from old.is_split
       or new.household_id is distinct from old.household_id then
      if exists (select 1 from public.replenishment_allocations a where a.expense_id = old.id or a.inbound_leg_id = old.id)
         or exists (select 1 from public.transfer_routings r where r.inbound_leg_id = old.id or r.outbound_leg_id = old.id) then
        raise exception 'replenishment_links_exist';
      end if;
    end if;
    return new;
  end if;

  -- transaction_allocations / transaction_reimbursements: a linked expense's funding is frozen.
  v_id := case when tg_op = 'DELETE' then old.transaction_id else new.transaction_id end;
  if exists (select 1 from public.replenishment_allocations a where a.expense_id = v_id)
     -- a cascade from deleting the expense itself is fine: its links go with it
     and exists (select 1 from public.transactions t where t.id = v_id) then
    raise exception 'replenishment_links_exist';
  end if;
  if tg_op = 'UPDATE' and old.transaction_id is distinct from new.transaction_id
     and exists (select 1 from public.replenishment_allocations a where a.expense_id = old.transaction_id) then
    raise exception 'replenishment_links_exist';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end;
$$;

create trigger guard_replenishment_links
  before update on public.transactions
  for each row execute function public.guard_replenishment_links();
create trigger guard_replenishment_links
  before insert or update or delete on public.transaction_allocations
  for each row execute function public.guard_replenishment_links();
create trigger guard_replenishment_links
  before insert or update or delete on public.transaction_reimbursements
  for each row execute function public.guard_replenishment_links();

-- ----------------------------------------------------------------- import undo refuses while links exist
-- (the retired replenishment_run_transactions check is dropped: runs were reset and can no longer be confirmed)

create or replace function public.rollback_import_batch(p_batch_id uuid)
returns integer
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare
    v_batch public.transaction_import_batches%rowtype;
    v_ids uuid[];
    v_deleted int;
begin
    select * into v_batch from public.transaction_import_batches where id = p_batch_id for update;
    if not found then raise exception 'import_batch_not_found'; end if;
    if v_batch.status <> 'completed' then raise exception 'import_batch_not_completed'; end if;

    -- Lock the imported rows and their ETF counterpart legs before checking them, so nothing
    -- (an edit, a tag, a reimbursement) can attach between the checks and the delete.
    perform 1
       from public.transactions t
      where t.import_batch_id = p_batch_id
         or (t.import_batch_id is null and t.transfer_group_id in (
                select s.transfer_group_id from public.transactions s
                 where s.import_batch_id = p_batch_id and s.transfer_group_id is not null))
        for update;
    select array_agg(t.id) into v_ids
      from public.transactions t
     where t.import_batch_id = p_batch_id
        or (t.import_batch_id is null and t.transfer_group_id in (
               select s.transfer_group_id from public.transactions s
                where s.import_batch_id = p_batch_id and s.transfer_group_id is not null));
    v_ids := coalesce(v_ids, '{}');

    -- Refuse rather than silently delete the user's later work (most references cascade).
    if exists (select 1 from public.transactions where id = any(v_ids) and updated_at > v_batch.completed_at)
       or exists (select 1 from public.replenishment_allocations where inbound_leg_id = any(v_ids) or expense_id = any(v_ids))
       or exists (select 1 from public.transfer_routings where inbound_leg_id = any(v_ids) or outbound_leg_id = any(v_ids))
       or exists (select 1 from public.transaction_reimbursements where transaction_id = any(v_ids))
       or exists (select 1 from public.transaction_allocations where transaction_id = any(v_ids))
       or exists (select 1 from public.transaction_splits where transaction_id = any(v_ids))
       or exists (select 1 from public.transaction_tag_assignments where transaction_id = any(v_ids))
       or exists (select 1 from public.attachments where transaction_id = any(v_ids))
       or exists (select 1 from public.planned_item_matches where transaction_id = any(v_ids))
       or exists (select 1 from public.recurring_expense_matches where transaction_id = any(v_ids)) then
        raise exception 'import_batch_modified';
    end if;

    delete from public.transactions where id = any(v_ids);
    get diagnostics v_deleted = row_count;
    update public.transaction_import_batches set status = 'rolled_back', rolled_back_at = now() where id = p_batch_id;
    return v_deleted;
end;
$$;

-- ----------------------------------------------------------------- retire the re-point runs

create or replace function public.confirm_replenishment_run(p_run_id uuid, p_unit_sources jsonb, p_preview jsonb)
returns public.replenishment_runs
language plpgsql security definer set search_path to ''
as $$ begin raise exception 'replenishment_runs_retired'; end; $$;

create or replace function public.update_replenishment_run_sources(p_run_id uuid, p_unit_sources jsonb)
returns public.replenishment_runs
language plpgsql security definer set search_path to ''
as $$ begin raise exception 'replenishment_runs_retired'; end; $$;

comment on function public.confirm_replenishment_run(uuid, jsonb, jsonb) is
'Retired: replenishment now links real transfers to expenses (save_replenishment_links). Always raises replenishment_runs_retired.';
comment on function public.update_replenishment_run_sources(uuid, jsonb) is
'Retired: replenishment now links real transfers to expenses (save_replenishment_links). Always raises replenishment_runs_retired.';
