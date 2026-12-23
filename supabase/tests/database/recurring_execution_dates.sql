-- Recurring payments are stored at midnight UTC of their due date, all year.
-- Lisbon midnight is 23:00 UTC of the day before in summer time, which put a
-- payment due on the 1st in the previous month.
--
-- Builds its own fixtures inside the transaction and rolls everything back.

begin;

do $$
declare
    v_user_id uuid := gen_random_uuid();
    v_household_id uuid;
    v_source_id uuid;
    v_destination_id uuid;
    v_count integer;
    v_wrong text;
begin
    insert into auth.users (
        instance_id, id, aud, role, email, encrypted_password,
        email_confirmed_at, created_at, updated_at,
        raw_app_meta_data, raw_user_meta_data, is_super_admin,
        confirmation_token, recovery_token, email_change_token_new, email_change
    ) values (
        '00000000-0000-0000-0000-000000000000',
        v_user_id, 'authenticated', 'authenticated',
        'recurring-dates-test@example.com',
        crypt('password123', gen_salt('bf')),
        now(), now(), now(),
        '{"provider":"email","providers":["email"]}', '{}', false,
        '', '', '', ''
    );

    insert into public.profiles (id, email, full_name)
    values (v_user_id, 'recurring-dates-test@example.com', 'Recurring Dates Test User')
    on conflict (id) do nothing;

    insert into public.households (name, owner_id)
    values ('Recurring Dates Test Household', v_user_id)
    returning id into v_household_id;

    insert into public.household_members (household_id, user_id, role, status)
    values (v_household_id, v_user_id, 'owner', 'accepted');

    insert into public.accounts (household_id, name, type, currency, initial_balance)
    values (v_household_id, 'Test Checking', 'bank', 'EUR', 10000)
    returning id into v_source_id;

    insert into public.accounts (household_id, name, type, currency)
    values (v_household_id, 'Test Savings', 'bank', 'EUR')
    returning id into v_destination_id;

    insert into public.recurring_transactions (
        household_id, account_id, title, amount, type, frequency, next_run, created_by
    ) values (
        v_household_id, v_source_id, 'Test rent', 100, 'expense', 'monthly', '2026-01-01', v_user_id
    );

    insert into public.recurring_transactions (
        household_id, account_id, destination_account_id, rule_kind,
        title, amount, type, frequency, next_run, created_by
    ) values (
        v_household_id, v_source_id, v_destination_id, 'transfer',
        'Test saving', 50, 'expense', 'monthly', '2026-07-01', v_user_id
    );

    -- Catches up January to July: winter and summer time.
    perform public.execute_due_recurring_movements('2026-07-01');

    select count(*),
           string_agg(e.scheduled_for || ' -> ' || (t.transaction_date at time zone 'UTC'), ', ' order by e.scheduled_for)
               filter (where t.transaction_date <> e.scheduled_for::timestamp at time zone 'UTC')
      into v_count, v_wrong
      from public.transactions t
      join public.recurring_run_executions e on e.id = t.recurring_execution_id
     where t.household_id = v_household_id;

    if v_count <> 9 then
        raise exception 'Expected 7 expenses and both sides of 1 transfer, got % rows', v_count;
    end if;
    if v_wrong is not null then
        raise exception 'Recurring payments stored on another day: %', v_wrong;
    end if;
end;
$$;

rollback;
