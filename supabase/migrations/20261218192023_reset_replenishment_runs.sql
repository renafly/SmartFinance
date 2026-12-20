-- Reset of the re-point replenishment model (plan Q2 = c, step R).
--
-- A confirmed replenishment run moved each covered expense (or its split parts) from
-- the account that paid it onto the source account(s), remembering the old account in
-- original_*. That model is retired in favour of linking real transfers to expenses, so
-- every run is undone here: each expense goes back to the account that paid it, then the
-- run rows are deleted. Balances move back by exactly the re-pointed amounts.
--
-- Split expenses: a part created by a run (replenishment_run_id set) goes back to its own
-- original account; an unmarked part sitting on one of the run's source accounts (a later
-- manual funding edit kept the replenished money there) goes back to the expense's
-- original account; any other part is a manual choice and stays. Parts on the same account
-- are merged; a split left on one account becomes a plain expense on it.
--
-- No-op where there are no runs (fresh and local databases).

do $$
declare
  v_unsupported int;
begin
  -- shortcut: account sources only (production has no pot cases); extend before reuse with pots.
  select count(*) into v_unsupported
    from public.transactions t
   where t.replenishment_run_id is not null
     and (t.pot_id is not null or t.original_pot_id is not null or t.original_source_type is distinct from 'account'
          or exists (select 1 from public.transaction_allocations a
                      where a.transaction_id = t.id and (a.pot_id is not null or a.original_pot_id is not null)));
  if v_unsupported > 0 then
    raise exception 'reset_replenishment_runs: % row(s) involve pots, not supported', v_unsupported;
  end if;

  create temp table _reset_parts on commit drop as
  select a.household_id, a.transaction_id, a.amount, a.sort_order,
         case
           when a.replenishment_run_id is not null then coalesce(a.original_account_id, t.original_account_id)
           when a.account_id in (
             select (s ->> 'account_id')::uuid
               from public.replenishment_run_transactions rt
              cross join lateral jsonb_array_elements(rt.new_sources) s
              where rt.transaction_id = t.id and s ->> 'account_id' is not null
           ) then t.original_account_id
           else a.account_id
         end as account_id
    from public.transaction_allocations a
    join public.transactions t on t.id = a.transaction_id
   where t.replenishment_run_id is not null;

  create temp table _reset_merged on commit drop as
  select household_id, transaction_id, account_id, sum(amount) as amount, min(sort_order) as sort_order,
         count(*) over (partition by transaction_id) as parts
    from _reset_parts
   group by household_id, transaction_id, account_id;

  delete from public.transaction_allocations a
   using (select distinct transaction_id from _reset_parts) p
   where a.transaction_id = p.transaction_id;

  insert into public.transaction_allocations (household_id, transaction_id, source_type, account_id, amount, sort_order)
  select household_id, transaction_id, 'account', account_id, amount, sort_order
    from _reset_merged
   where parts > 1;

  -- One statement: account_id is computed from the old original_* before they are cleared.
  update public.transactions t
     set account_id = coalesce(single.account_id, t.original_account_id),
         is_split = case when single.account_id is not null then false else t.is_split end,
         original_source_type = null,
         original_account_id = null,
         original_pot_id = null,
         replenishment_run_id = null
    from public.transactions t2
    left join (select transaction_id, account_id from _reset_merged where parts = 1) single
      on single.transaction_id = t2.id
   where t.id = t2.id
     and t2.replenishment_run_id is not null;

  delete from public.replenishment_run_transactions;
  delete from public.replenishment_run_sources;
  delete from public.replenishment_runs;
end;
$$;
