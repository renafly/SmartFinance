-- Recurring payments were stored at Lisbon midnight. In summer time that is
-- 23:00 UTC of the day before, so a payment due on the 1st counted in the
-- previous month. Store midnight UTC of the due date, as imports do.
-- Only the v_scheduled_at line of the function changes. Stored rows need no
-- correction: the live database had no recurring payments on 2026-12-23, and
-- winter dates are the same either way until 28 March 2027.
create or replace function public.execute_due_recurring_movements(p_as_of_date date DEFAULT (timezone('Europe/Lisbon'::text, now()))::date) RETURNS TABLE(completed_count integer, skipped_count integer, failed_count integer)
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
declare
  v_rule public.recurring_transactions%rowtype;
  v_execution_id uuid;
  v_execution_status public.recurring_execution_status;
  v_destination_account_id uuid;
  v_transfer_group_id uuid;
  v_source_transaction_id uuid;
  v_destination_transaction_id uuid;
  v_source_balance numeric(14,2);
  v_scheduled_at timestamptz;
  v_next_run date;
  v_reached_end boolean;
begin
  completed_count := 0;
  skipped_count := 0;
  failed_count := 0;

  <<due_rules>>
  loop
    select rt.*
    into v_rule
    from public.recurring_transactions rt
    where rt.is_active
      and rt.next_run <= p_as_of_date
    order by rt.next_run, rt.created_at, rt.id
    limit 1
    for update skip locked;

    exit when not found;

    -- Rule's next occurrence falls on/after its end date: retire the rule,
    -- no transaction is generated for a date past its end.
    if v_rule.end_condition = 'date' and v_rule.next_run > v_rule.end_date then
      update public.recurring_transactions
      set is_active = false
      where id = v_rule.id;
      continue;
    end if;

    insert into public.recurring_run_executions (
      recurring_transaction_id,
      scheduled_for,
      status
    )
    values (v_rule.id, v_rule.next_run, 'pending')
    on conflict (recurring_transaction_id, scheduled_for) do nothing
    returning id into v_execution_id;

    if v_execution_id is null then
      select id, status
      into v_execution_id, v_execution_status
      from public.recurring_run_executions
      where recurring_transaction_id = v_rule.id
        and scheduled_for = v_rule.next_run
      for update;

      if v_execution_status in ('completed', 'skipped') then
        continue;
      end if;

      update public.recurring_run_executions
      set status = 'pending', skip_reason = null, error_message = null,
          transaction_ids = '{}', started_at = now(), finished_at = null
      where id = v_execution_id;
    end if;

    v_scheduled_at := v_rule.next_run::timestamp at time zone 'UTC';
    v_next_run := public.next_recurring_occurrence(
      v_rule.next_run,
      v_rule.frequency,
      v_rule.excluded_months
    );

    begin
      select a.initial_balance
      into v_source_balance
      from public.accounts a
      where a.id = v_rule.account_id
        and a.household_id = v_rule.household_id
        and not a.is_archived
      for update;

      if not found then
        update public.recurring_run_executions
        set status = 'skipped', skip_reason = 'source_account_unavailable', finished_at = now()
        where id = v_execution_id;

        update public.recurring_transactions
        set next_run = v_next_run, last_run = v_rule.next_run
        where id = v_rule.id;

        skipped_count := skipped_count + 1;
        continue;
      end if;

      if v_rule.rule_kind = 'transfer' then
        if v_rule.destination_pot_id is not null then
          select a.id
          into v_destination_account_id
          from public.saving_pot_accounts spa
          join public.accounts a on a.id = spa.account_id
          where spa.pot_id = v_rule.destination_pot_id
            and a.household_id = v_rule.household_id
            and not a.is_archived
          order by a.created_at, a.id
          limit 1;
        else
          v_destination_account_id := v_rule.destination_account_id;
        end if;

        if v_destination_account_id is null
          or v_destination_account_id = v_rule.account_id
          or not exists (
            select 1
            from public.accounts a
            where a.id = v_destination_account_id
              and a.household_id = v_rule.household_id
              and not a.is_archived
          ) then
          update public.recurring_run_executions
          set status = 'skipped', skip_reason = 'destination_account_unavailable', finished_at = now()
          where id = v_execution_id;

          update public.recurring_transactions
          set next_run = v_next_run, last_run = v_rule.next_run
          where id = v_rule.id;

          skipped_count := skipped_count + 1;
          continue;
        end if;
      end if;

      if v_rule.rule_kind = 'transfer' or v_rule.type = 'expense' then
        select a.initial_balance + coalesce(sum(
          case when t.type = 'income' then t.amount else -t.amount end
        ), 0)
        into v_source_balance
        from public.accounts a
        left join public.transactions t on t.account_id = a.id
        where a.id = v_rule.account_id
        group by a.id, a.initial_balance;

        if v_source_balance < v_rule.amount then
          update public.recurring_run_executions
          set status = 'skipped', skip_reason = 'insufficient_funds', finished_at = now()
          where id = v_execution_id;

          update public.recurring_transactions
          set next_run = v_next_run, last_run = v_rule.next_run
          where id = v_rule.id;

          skipped_count := skipped_count + 1;
          continue;
        end if;
      end if;

      if v_rule.rule_kind = 'transfer' then
        v_transfer_group_id := gen_random_uuid();

        insert into public.transactions (
          household_id, account_id, category_id, transfer_group_id,
          recurring_execution_id, title, notes, amount, type,
          transaction_date, created_by
        )
        values (
          v_rule.household_id, v_rule.account_id, v_rule.category_id, v_transfer_group_id,
          v_execution_id, v_rule.title, v_rule.notes, v_rule.amount, 'expense',
          v_scheduled_at, v_rule.created_by
        )
        returning id into v_source_transaction_id;

        insert into public.transactions (
          household_id, account_id, category_id, transfer_group_id, pot_id,
          recurring_execution_id, title, notes, amount, type,
          transaction_date, created_by
        )
        values (
          v_rule.household_id, v_destination_account_id, v_rule.category_id,
          v_transfer_group_id, v_rule.destination_pot_id, v_execution_id,
          v_rule.title, v_rule.notes, v_rule.amount, 'income',
          v_scheduled_at, v_rule.created_by
        )
        returning id into v_destination_transaction_id;

        update public.recurring_run_executions
        set status = 'completed', transaction_ids = array[v_source_transaction_id, v_destination_transaction_id],
            finished_at = now()
        where id = v_execution_id;
      else
        insert into public.transactions (
          household_id, account_id, category_id, pot_id, recurring_execution_id,
          title, notes, amount, type, transaction_date, created_by
        )
        values (
          v_rule.household_id, v_rule.account_id, v_rule.category_id, v_rule.pot_id,
          v_execution_id, v_rule.title, v_rule.notes, v_rule.amount, v_rule.type,
          v_scheduled_at, v_rule.created_by
        )
        returning id into v_source_transaction_id;

        update public.recurring_run_executions
        set status = 'completed', transaction_ids = array[v_source_transaction_id], finished_at = now()
        where id = v_execution_id;
      end if;

      v_reached_end := v_rule.end_condition = 'count'
        and (v_rule.occurrences_count + 1) >= v_rule.end_after_occurrences;

      update public.recurring_transactions
      set next_run = v_next_run,
          last_run = v_rule.next_run,
          occurrences_count = occurrences_count + 1,
          is_active = case when v_reached_end then false else is_active end
      where id = v_rule.id;

      completed_count := completed_count + 1;
    exception when others then
      update public.recurring_run_executions
      set status = 'failed', error_message = left(sqlerrm, 1000), finished_at = now()
      where id = v_execution_id;

      -- A malformed rule must not block every later scheduled movement.
      update public.recurring_transactions
      set next_run = v_next_run, last_run = v_rule.next_run
      where id = v_rule.id;

      failed_count := failed_count + 1;
    end;
  end loop;

  return next;
end;
$$;
