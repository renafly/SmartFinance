-- Shared demo account: one ordinary user with its own household that anyone can
-- open from the homepage (the demo-session edge function signs them in) and
-- reset to the same sample data. ".invalid" can never receive mail, so nobody
-- can take the account over by email.

insert into public.auth_access_allowlist (email)
values ('demo@kintally.invalid')
on conflict do nothing;

-- Looked up in auth.users because people can edit profiles.email themselves.
create or replace function public.demo_user_id()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
    select id from auth.users where email = 'demo@kintally.invalid';
$$;

revoke all on function public.demo_user_id() from public, anon;
grant execute on function public.demo_user_id() to authenticated, service_role;

-- The demo is public, so it must not reach real people, spend AI credit, store
-- files, push to visitors' devices or take in the bank alerts their phones
-- captured (rejected captures stay on the phone), nor join a real household.
-- Households are checked by owner too, because edge functions write with the
-- service role, where auth.uid() is empty.
create or replace function public.block_demo_account_write()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
    v_demo uuid := public.demo_user_id();
    v_blocked boolean;
begin
    if v_demo is null then
        return new;
    end if;

    if tg_table_name in ('household_invitations', 'household_members') then
        v_blocked := auth.uid() is not distinct from v_demo or exists (
            select 1 from public.households h
            where h.id = new.household_id and h.owner_id = v_demo
        );
        if tg_table_name = 'household_members' then
            if new.user_id = v_demo then
                v_blocked := not exists (
                    select 1 from public.households h
                    where h.id = new.household_id and h.owner_id = v_demo
                );
            end if;
        end if;
    elsif tg_table_name = 'transaction_candidates' then
        v_blocked := new.created_by = v_demo;
    else
        v_blocked := new.user_id = v_demo;
    end if;

    if v_blocked then
        raise exception 'demo_not_available' using errcode = '42501';
    end if;
    return new;
end;
$$;

revoke all on function public.block_demo_account_write() from public, anon, authenticated;

create trigger block_demo_account_write
before insert or update on public.household_invitations
for each row execute function public.block_demo_account_write();

create trigger block_demo_account_write
before insert or update on public.household_members
for each row execute function public.block_demo_account_write();

create trigger block_demo_account_write
before insert or update on public.app_feedback
for each row execute function public.block_demo_account_write();

create trigger block_demo_account_write
before insert or update on public.user_ai_settings
for each row execute function public.block_demo_account_write();

create trigger block_demo_account_write
before insert or update on public.user_ai_credentials
for each row execute function public.block_demo_account_write();

create trigger block_demo_account_write
before insert or update on public.push_devices
for each row execute function public.block_demo_account_write();

create trigger block_demo_account_write
before insert or update on public.web_push_subscriptions
for each row execute function public.block_demo_account_write();

create trigger block_demo_account_write
before insert or update on public.transaction_candidates
for each row execute function public.block_demo_account_write();

-- Invitations are matched by profiles.email, which people can edit themselves:
-- in the demo that would open a real person's invitations to anyone.
create or replace function public.keep_demo_profile_email()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
    if new.id = public.demo_user_id() then
        new.email := 'demo@kintally.invalid';
    end if;
    return new;
end;
$$;

revoke all on function public.keep_demo_profile_email() from public, anon, authenticated;

create trigger keep_demo_profile_email
before insert or update on public.profiles
for each row execute function public.keep_demo_profile_email();

-- Every visitor holds a real session, so any of them could change the shared
-- login through the Auth API and lock the others out (metadata is copied into
-- each token, so a large value breaks every request).
create or replace function public.keep_demo_login()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
    -- Until the first sign-in, only Auth itself is filling in the new user.
    if tg_op = 'UPDATE' and old.last_sign_in_at is not null and (
        new.email is distinct from old.email
        or new.phone is distinct from old.phone
        or new.encrypted_password is distinct from old.encrypted_password
        or new.raw_user_meta_data is distinct from old.raw_user_meta_data
        or coalesce(new.email_change, '') <> ''
        or coalesce(new.phone_change, '') <> ''
    ) then
        raise exception 'demo_not_available' using errcode = '42501';
    end if;
    -- Auth emails the new address before it saves the change, unless it sent one
    -- a moment ago. This keeps visitors from sending mail to strangers.
    new.email_change_sent_at := '2999-01-01';
    return new;
end;
$$;

revoke all on function public.keep_demo_login() from public, anon, authenticated;

create trigger keep_demo_login_on_insert
before insert on auth.users
for each row when (new.email = 'demo@kintally.invalid')
execute function public.keep_demo_login();

create trigger keep_demo_login_on_update
before update on auth.users
for each row when (old.email = 'demo@kintally.invalid')
execute function public.keep_demo_login();

-- A flood of movements would make the reset too slow to ever finish.
create or replace function public.limit_demo_transactions()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
    if auth.uid() = public.demo_user_id() and exists (
        select 1
        from (select distinct household_id from added) a
        where (select count(*) from public.transactions t where t.household_id = a.household_id) > 2000
    ) then
        raise exception 'demo_full' using errcode = '42501';
    end if;
    return null;
end;
$$;

revoke all on function public.limit_demo_transactions() from public, anon, authenticated;

create trigger limit_demo_transactions
after insert on public.transactions
referencing new table as added
for each statement execute function public.limit_demo_transactions();

create policy "The demo account cannot upload files"
on storage.objects
as restrictive
for insert
to authenticated
with check ((select auth.uid()) is distinct from (select public.demo_user_id()));

-- Deletes everything the demo user owns and rebuilds the sample household, in
-- one transaction. The household keeps its id, so other open sessions go on
-- working after a reset. It may take longer than the API's usual 8 seconds.
create or replace function public.reset_demo_account()
returns uuid
language plpgsql
security definer
set statement_timeout = '60s'
set search_path = ''
as $$
declare
    c_household constant uuid := 'de300000-0000-4000-8000-000000000001';
    v_demo uuid := public.demo_user_id();
    v_today date := (now() at time zone 'Europe/Lisbon')::date;
    v_this_month date := date_trunc('month', now() at time zone 'Europe/Lisbon')::date;
    v_first_month date := (date_trunc('month', now() at time zone 'Europe/Lisbon') - interval '3 months')::date;
    v_month date;
    v_households uuid[];
    v_main uuid;
    v_cash uuid;
    v_holiday uuid;
    v_index uuid;
    v_pot uuid;
    v_item uuid;
    v_occurrence uuid;
begin
    if v_demo is null or auth.uid() is distinct from v_demo then
        raise exception 'demo_only' using errcode = '42501';
    end if;

    perform pg_advisory_xact_lock(hashtext('reset_demo_account'));

    select coalesce(array_agg(id), '{}') into v_households
    from public.households
    where owner_id = v_demo or id = c_household;

    -- Children first, in this order: deleting the household alone fails, since
    -- its category deletes update movements whose account is already gone.
    delete from public.replenishment_allocations where household_id = any(v_households);
    delete from public.transfer_routings where household_id = any(v_households);
    delete from public.transaction_reimbursements where household_id = any(v_households);
    delete from public.transactions where household_id = any(v_households);
    delete from public.transaction_import_batches where household_id = any(v_households);
    delete from public.transaction_rules where household_id = any(v_households);
    delete from public.recurring_transactions where household_id = any(v_households);
    delete from public.recurring_expenses where household_id = any(v_households);
    delete from public.income_sources where household_id = any(v_households);
    delete from public.planned_items where household_id = any(v_households);
    delete from public.monthly_budget_runs where household_id = any(v_households);
    delete from public.budget_configs where household_id = any(v_households);
    delete from public.saving_pots where household_id = any(v_households);
    delete from public.households where id = any(v_households);

    -- Rows that belong to the user rather than to a household.
    delete from public.household_members where user_id = v_demo;
    delete from public.dashboard_home_configs where profile_id = v_demo;
    delete from public.dashboard_network_configs where profile_id = v_demo;
    delete from public.app_notifications where recipient_id = v_demo;
    delete from public.user_keypairs where user_id = v_demo;
    delete from public.audit_logs where profile_id = v_demo or household_id = any(v_households);

    update public.profiles
    set full_name = 'Demo',
        avatar_url = null,
        locale = 'en',
        theme = 'system',
        preferred_currency = 'EUR',
        onboarding_guides = '{}'
    where id = v_demo;

    -- An insert trigger creates the default categories.
    insert into public.households (id, name, owner_id) values (c_household, 'Demo household', v_demo);
    insert into public.household_members (household_id, user_id, role, status)
    values (c_household, v_demo, 'owner', 'accepted');
    update public.profiles set default_household_id = c_household where id = v_demo;

    insert into public.accounts (household_id, name, type, initial_balance, icon, color)
    values (c_household, 'Main account', 'bank', 1800, 'landmark', '#2196F3') returning id into v_main;
    insert into public.accounts (household_id, name, type, initial_balance, icon, color)
    values (c_household, 'Cash', 'cash', 60, 'wallet', '#4CAF50') returning id into v_cash;
    insert into public.accounts (household_id, name, type, initial_balance, icon, color)
    values (c_household, 'Emergency fund', 'savings', 4500, 'shield', '#FF9800');
    insert into public.accounts (household_id, name, type, initial_balance, icon, color)
    values (c_household, 'Holiday fund', 'savings', 400, 'piggy-bank', '#009688') returning id into v_holiday;
    insert into public.accounts (household_id, name, type, initial_balance, icon, color)
    values (c_household, 'Index fund', 'investment', 6200, 'trending-up', '#673AB7') returning id into v_index;

    insert into public.saving_pots (household_id, name, target_amount, created_by)
    values (c_household, 'Summer holiday', 2400, v_demo) returning id into v_pot;
    insert into public.saving_pot_accounts (pot_id, account_id) values (v_pot, v_holiday);

    for v_month in
        select generate_series(v_first_month, v_this_month, interval '1 month')::date
    loop
        insert into public.transactions
            (household_id, account_id, category_id, title, amount, type, transaction_date, created_by)
        select c_household,
               case when s.from_cash then v_cash else v_main end,
               public.default_category_id(c_household, s.category),
               s.title,
               s.amount,
               case when s.category = 'salary' then 'income' else 'expense' end::public.transaction_type,
               (v_month + s.day - 1)::timestamp at time zone 'UTC',
               v_demo
        from (values
            (1,  'Salary',          'salary',          2450.00, false),
            (2,  'Rent',            'rent',             850.00, false),
            (3,  'Metro pass',      'publicTransport',   40.00, false),
            (4,  'Supermarket',     'supermarket',       62.40, false),
            (5,  'Electricity',     'electricity',       64.20, false),
            (6,  'Internet',        'internet',          34.99, false),
            (8,  'Film streaming',  'streaming',         12.99, false),
            (11, 'Supermarket',     'supermarket',       71.15, false),
            (13, 'Dinner out',      'restaurants',       38.50, false),
            (16, 'Coffee',          'coffee',             6.80, true),
            (18, 'Supermarket',     'supermarket',       58.90, false),
            (22, 'Dinner out',      'restaurants',       46.00, false),
            (25, 'Supermarket',     'supermarket',       80.25, false)
        ) as s(day, title, category, amount, from_cash)
        where v_month + s.day - 1 <= v_today
            -- This month's salary and holiday savings are still planned, for the
            -- visitor to create from Monthly Budget.
            and (s.title <> 'Salary' or v_month < v_this_month);

        if v_month + 1 <= v_today then
            -- All 12 arguments by name: shorter calls match several versions.
            perform public.create_transfer(
                p_household_id => c_household, p_from_account_id => v_main, p_to_account_id => t.account_id,
                p_amount => t.amount, p_title => t.title, p_notes => null,
                p_transaction_date => (v_month + 1)::timestamp at time zone 'UTC', p_created_by => v_demo,
                p_category_id => null, p_monthly_budget_run_id => null,
                p_generated_by_rule_id => null, p_budget_section => null
            )
            from (values
                (v_holiday, 300.00, 'Holiday savings'),
                (v_index, 150.00, 'Index fund')
            ) as t(account_id, amount, title)
            where t.account_id <> v_holiday or v_month < v_this_month;
        end if;
    end loop;

    insert into public.category_budgets (household_id, category_id, amount, effective_month, created_by)
    values
        (c_household, public.default_category_id(c_household, 'groceries'), 320, v_first_month, v_demo),
        (c_household, public.default_category_id(c_household, 'food'), 120, v_first_month, v_demo);

    insert into public.planned_items (household_id, name, direction, amount, category_id, start_month, created_by)
    values (c_household, 'Salary', 'inflow', 2450, public.default_category_id(c_household, 'salary'), v_this_month, v_demo)
    returning id into v_item;
    insert into public.planned_item_destinations (planned_item_id, destination_account_id) values (v_item, v_main);
    insert into public.planned_items (household_id, name, direction, amount, category_id, source_account_id, start_month, created_by)
    values (c_household, 'Rent', 'outflow', 850, public.default_category_id(c_household, 'rent'), v_main, v_this_month, v_demo);
    insert into public.planned_items (household_id, name, direction, amount, category_id, source_account_id, start_month, created_by)
    values (c_household, 'Holiday savings', 'outflow', 300, public.default_category_id(c_household, 'savings'), v_main, v_this_month, v_demo)
    returning id into v_item;
    insert into public.planned_item_destinations (planned_item_id, destination_account_id) values (v_item, v_holiday);

    -- This month's plans, as the app saves them. Rent is settled by its movement.
    for v_item in select id from public.planned_items where household_id = c_household loop
        insert into public.planned_item_occurrences
            (planned_item_id, household_id, month, expected_amount, source_account_id, category_id, is_estimate, source_definition_version)
        select id, household_id, v_this_month, amount, source_account_id, category_id, is_estimate, definition_version
        from public.planned_items where id = v_item
        returning id into v_occurrence;
        insert into public.planned_item_occurrence_destinations
            (occurrence_id, planned_item_destination_id, destination_account_id, amount)
        select v_occurrence, d.id, d.destination_account_id, p.amount
        from public.planned_item_destinations d join public.planned_items p on p.id = d.planned_item_id
        where d.planned_item_id = v_item;
        perform public.match_planned_item_occurrence(v_occurrence, t.id, v_demo)
        from public.transactions t join public.planned_items p on p.household_id = t.household_id and p.name = t.title
        where p.id = v_item and p.name = 'Rent' and t.transaction_date::date >= v_this_month;
    end loop;

    insert into public.recurring_transactions
        (household_id, account_id, category_id, title, amount, type, frequency, next_run, expense_kind, created_by)
    select c_household, v_main, public.default_category_id(c_household, r.category), r.title, r.amount, 'expense', 'monthly',
           case when v_this_month + r.day - 1 > v_today
                then v_this_month + r.day - 1
                else (v_this_month + interval '1 month')::date + r.day - 1 end,
           r.kind::public.recurring_expense_kind, v_demo
    from (values
        (6, 'Internet', 'internet', 34.99, 'bill'),
        (8, 'Film streaming', 'streaming', 12.99, 'subscription')
    ) as r(day, title, category, amount, kind);

    return c_household;
end;
$$;

revoke all on function public.reset_demo_account() from public, anon;
grant execute on function public.reset_demo_account() to authenticated;
