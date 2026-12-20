-- Regression test for scheduler inserts that omit household_id: a
-- recurring_run_executions row must take its household from its recurring rule.
--
-- Builds its own user, household, account and recurring rule inside the
-- transaction and rolls everything back, so it does not depend on seed data
-- and is safe to run against any migrated database.

begin;

do $$
declare
    v_user_id uuid := gen_random_uuid();
    v_household_id uuid;
    v_account_id uuid;
    v_rule public.recurring_transactions%rowtype;
    v_execution_household_id uuid;
begin
    -- Fixtures (as the superuser session, bypassing RLS). The auth.users
    -- signup trigger already creates the profile.
    insert into auth.users (
        instance_id, id, aud, role, email, encrypted_password,
        email_confirmed_at, created_at, updated_at,
        raw_app_meta_data, raw_user_meta_data, is_super_admin,
        confirmation_token, recovery_token, email_change_token_new, email_change
    ) values (
        '00000000-0000-0000-0000-000000000000',
        v_user_id, 'authenticated', 'authenticated',
        'recurring-execution-test@example.com',
        crypt('password123', gen_salt('bf')),
        now(), now(), now(),
        '{"provider":"email","providers":["email"]}', '{}', false,
        '', '', '', ''
    );

    insert into public.profiles (id, email, full_name)
    values (v_user_id, 'recurring-execution-test@example.com', 'Recurring Test User')
    on conflict (id) do nothing;

    insert into public.households (name, owner_id)
    values ('Recurring Execution Test Household', v_user_id)
    returning id into v_household_id;

    insert into public.household_members (household_id, user_id, role, status)
    values (v_household_id, v_user_id, 'owner', 'accepted');

    insert into public.accounts (household_id, name, type, currency)
    values (v_household_id, 'Test Checking', 'bank', 'EUR')
    returning id into v_account_id;

    insert into public.recurring_transactions (
        household_id, account_id, title, amount, type, frequency, next_run, created_by
    ) values (
        v_household_id, v_account_id, 'Test rent', 100, 'expense', 'monthly', current_date, v_user_id
    )
    returning * into v_rule;

    -- The scheduler inserts without household_id.
    insert into public.recurring_run_executions (
        recurring_transaction_id,
        scheduled_for,
        status
    )
    values (
        v_rule.id,
        v_rule.next_run + 10000,
        'pending'
    )
    returning household_id into v_execution_household_id;

    if v_execution_household_id is distinct from v_rule.household_id then
        raise exception 'Execution household was not derived from its recurring rule';
    end if;
end;
$$;

rollback;
