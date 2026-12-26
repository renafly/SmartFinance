-- Regression test for the shared demo account
-- (20261226100000_demo_account.sql): only the demo user can reset it, a reset
-- always ends in the same clean household whatever visitors left behind, other
-- households are untouched, and the demo cannot reach real people or storage.
--
-- Self-contained like notes_rls.sql: it creates its own auth users inside the
-- transaction and rolls everything back at the end.

begin;

do $$
declare
    c_household constant uuid := 'de300000-0000-4000-8000-000000000001';
    v_demo uuid := gen_random_uuid();
    v_other uuid := gen_random_uuid();
    v_user uuid;
    v_household uuid;
    v_other_household uuid;
    v_other_account uuid;
    v_other_transaction uuid;
    v_main uuid;
    v_holiday uuid;
    v_expense uuid;
    v_category uuid;
    v_count int;
    v_totals text;
    v_first_totals text;
    v_statement text;
    v_error text;
begin
    -- Step aside for a demo user that already exists here; rolled back at the end.
    set local session_replication_role = replica; -- its login is locked by a trigger
    update auth.users set email = 'replaced-' || id || '@example.com' where email = 'demo@kintally.invalid';
    update public.profiles set email = 'replaced-' || id || '@example.com' where email = 'demo@kintally.invalid';
    set local session_replication_role = origin;

    foreach v_user in array array[v_demo, v_other] loop
        insert into auth.users (
            instance_id, id, aud, role, email, encrypted_password,
            email_confirmed_at, created_at, updated_at,
            raw_app_meta_data, raw_user_meta_data, is_super_admin,
            confirmation_token, recovery_token, email_change_token_new, email_change
        ) values (
            '00000000-0000-0000-0000-000000000000',
            v_user, 'authenticated', 'authenticated',
            case when v_user = v_demo then 'demo@kintally.invalid' else 'demo-test-' || v_user || '@example.com' end,
            '', now(), now(), now(),
            '{"provider":"email","providers":["email"]}', '{}', false,
            '', '', '', ''
        );
        insert into public.profiles (id, email, full_name)
        values (v_user, v_user || '@example.com', 'Demo Test User')
        on conflict (id) do nothing;
    end loop;

    -- 1. An ordinary user keeps working as before, and cannot reset the demo.
    perform set_config('request.jwt.claim.sub', v_other::text, true);
    perform set_config('request.jwt.claims', json_build_object('sub', v_other, 'role', 'authenticated')::text, true);
    set local role authenticated;

    v_other_household := (public.create_household('Real household')).id;
    insert into public.accounts (household_id, name, type) values (v_other_household, 'Real account', 'bank')
    returning id into v_other_account;
    insert into public.transactions (household_id, account_id, title, amount, type, transaction_date, created_by)
    values (v_other_household, v_other_account, 'Real expense', 12, 'expense', now(), v_other)
    returning id into v_other_transaction;
    insert into public.household_invitations (household_id, email, token)
    values (v_other_household, 'someone@example.com', gen_random_uuid()::text);
    insert into storage.objects (bucket_id, name)
    values ('attachments', format('households/%s/transactions/%s/receipt.png', v_other_household, v_other_transaction));

    begin
        perform public.reset_demo_account();
        raise exception 'An ordinary user reset the demo';
    exception when insufficient_privilege then
        if sqlerrm <> 'demo_only' then raise; end if;
    end;

    set local role anon;
    begin
        perform public.reset_demo_account();
        raise exception 'anon reset the demo';
    exception when insufficient_privilege then
        if sqlerrm not like 'permission denied%' then raise; end if;
    end;

    -- 2. The demo user's first reset builds the sample household.
    perform set_config('request.jwt.claim.sub', v_demo::text, true);
    perform set_config('request.jwt.claims', json_build_object('sub', v_demo, 'role', 'authenticated')::text, true);
    set local role authenticated;

    v_household := public.reset_demo_account();
    if v_household <> c_household then
        raise exception 'Expected the fixed demo household id, got %', v_household;
    end if;
    select count(*) into v_count from public.households;
    if v_count <> 1 then
        raise exception 'Expected the demo to see 1 household, got %', v_count;
    end if;
    select count(*) into v_count from public.transactions where transaction_date::date > (now() at time zone 'Europe/Lisbon')::date;
    if v_count <> 0 then
        raise exception 'The sample has % movement(s) in the future', v_count;
    end if;
    select count(*) into v_count from public.transactions where transfer_group_id is null and category_id is null;
    if v_count <> 0 then
        raise exception 'The sample has % movement(s) without a category', v_count;
    end if;
    -- A plan that was already paid this month must not count as still due.
    select count(*) into v_count
    from public.planned_items p
    where exists (
        select 1 from public.transactions t
        where t.title = p.name and t.transaction_date >= date_trunc('month', now() at time zone 'Europe/Lisbon')
    ) and not exists (
        select 1 from public.planned_item_occurrences o
        join public.planned_item_matches m on m.occurrence_id = o.id
        where o.planned_item_id = p.id and o.status = 'matched'
    );
    if v_count <> 0 then
        raise exception '% paid plan(s) still count as due', v_count;
    end if;
    -- Salary and savings are left for the visitor to create from Monthly Budget.
    select count(*) into v_count
    from public.planned_item_occurrences o join public.planned_items p on p.id = o.planned_item_id
    where o.month = date_trunc('month', now() at time zone 'Europe/Lisbon')::date
      and (o.status = 'planned' or p.name = 'Rent')
      and (p.direction = 'outflow' and p.name = 'Rent' or exists (
          select 1 from public.planned_item_occurrence_destinations d where d.occurrence_id = o.id and d.amount = p.amount));
    if v_count <> 3 then
        raise exception 'Expected this month''s 3 plans to be ready, got %', v_count;
    end if;
    if (select default_household_id from public.profiles where id = v_demo) is distinct from c_household then
        raise exception 'The demo household is not the default household';
    end if;

    select format('%s accounts, %s pots, %s movements, %s budgets, %s planned, %s recurring',
        (select count(*) from public.accounts),
        (select count(*) from public.saving_pots),
        (select count(*) from public.transactions),
        (select count(*) from public.category_budgets),
        (select count(*) from public.planned_items),
        (select count(*) from public.recurring_transactions))
    into v_first_totals;
    if v_first_totals not like '5 accounts, 1 pots, % movements, 2 budgets, 3 planned, 2 recurring' then
        raise exception 'Unexpected sample data: %', v_first_totals;
    end if;

    -- 3. Whatever a visitor adds, including rows that block deletes, is gone
    -- after the next reset.
    select id into v_main from public.accounts where name = 'Main account';
    select id into v_holiday from public.accounts where name = 'Holiday fund';
    select id, category_id into v_expense, v_category from public.transactions
    where type = 'expense' and category_id is not null limit 1;

    insert into public.recurring_transactions (household_id, account_id, destination_account_id, rule_kind, title, amount, type, frequency, next_run, created_by)
    values (c_household, v_main, v_holiday, 'transfer', 'Visitor transfer', 5, 'expense', 'monthly', current_date, v_demo);
    insert into public.transaction_splits (household_id, transaction_id, category_id, amount)
    values (c_household, v_expense, v_category, 1);
    insert into public.planned_items (household_id, name, direction, amount, category_id, source_account_id, start_month, created_by)
    values (c_household, 'Visitor plan', 'outflow', 5, v_category, v_main, date_trunc('month', current_date)::date, v_demo);
    insert into public.transaction_tags (household_id, name, created_by) values (c_household, 'Visitor tag', v_demo);
    insert into public.notes (household_id, title) values (c_household, 'Visitor note');
    insert into public.transaction_reimbursements (household_id, transaction_id, payer_name, amount, created_by)
    values (c_household, v_expense, 'Visitor', 1, v_demo);
    insert into public.dashboard_home_configs (profile_id) values (v_demo);
    update public.profiles set full_name = 'Visitor', email = 'visitor@example.com', theme = 'dark' where id = v_demo;
    v_household := (public.create_household('Second household')).id;
    insert into public.accounts (household_id, name, type) values (v_household, 'Second account', 'bank');

    perform public.reset_demo_account();
    set constraints all immediate;
    set constraints all deferred;

    select format('%s accounts, %s pots, %s movements, %s budgets, %s planned, %s recurring',
        (select count(*) from public.accounts),
        (select count(*) from public.saving_pots),
        (select count(*) from public.transactions),
        (select count(*) from public.category_budgets),
        (select count(*) from public.planned_items),
        (select count(*) from public.recurring_transactions))
    into v_totals;
    if v_totals <> v_first_totals then
        raise exception 'Second reset differs: % instead of %', v_totals, v_first_totals;
    end if;
    select count(*) into v_count from public.households;
    if v_count <> 1 then
        raise exception 'Expected 1 household after the second reset, got %', v_count;
    end if;
    select (select count(*) from public.notes) + (select count(*) from public.transaction_tags)
         + (select count(*) from public.transaction_splits) + (select count(*) from public.transaction_reimbursements)
         + (select count(*) from public.dashboard_home_configs)
    into v_count;
    if v_count <> 0 then
        raise exception '% visitor row(s) survived the reset', v_count;
    end if;
    if not exists (
        select 1 from public.profiles
        where id = v_demo and full_name = 'Demo' and email = 'demo@kintally.invalid' and theme = 'system'
    ) then
        raise exception 'The demo profile was not restored';
    end if;

    -- 4. A visitor can delete the household; the next reset brings it back.
    perform public.delete_household(c_household);
    perform public.reset_demo_account();
    select count(*) into v_count from public.households where id = c_household and deleted_at is null;
    if v_count <> 1 then
        raise exception 'The demo household did not come back after being deleted';
    end if;

    -- 5. Nothing in the demo reaches other people, AI or file storage, and a
    -- visitor's phone cannot register for pushes or upload its bank alerts.
    select id into v_expense from public.transactions where type = 'expense' limit 1;
    foreach v_statement in array array[
        format($q$insert into public.household_invitations (household_id, email, token) values (%L, 'someone@example.com', 'demo-token')$q$, c_household),
        format($q$insert into public.household_members (household_id, user_id, role, status) values (%L, %L, 'member', 'accepted')$q$, c_household, v_other),
        format($q$insert into public.user_ai_settings (user_id, ai_enabled) values (%L, true)$q$, v_demo),
        format($q$insert into public.push_devices (user_id, expo_push_token, platform) values (%L, 'ExponentPushToken[demo]', 'android')$q$, v_demo),
        format($q$insert into public.web_push_subscriptions (user_id, endpoint, p256dh, auth) values (%L, 'https://push.example.com/demo', 'key', 'auth')$q$, v_demo),
        format($q$insert into public.transaction_candidates (household_id, capture_id, parser_id, parser_version, package_name, account_ref, type, amount, currency, title, occurred_on, posted_at)
            values (%L, 'demo-capture', 'mbway', 1, 'pt.example.bank', '', 'expense', 5, 'EUR', 'Private payment', current_date, now())$q$, c_household),
        $q$select public.submit_app_feedback('demo-feedback-key', 'bug', 'Title', 'Description')$q$,
        format($q$insert into storage.objects (bucket_id, name) values ('attachments', %L)$q$,
            format('households/%s/transactions/%s/receipt.png', c_household, v_expense))
    ] loop
        v_error := null;
        begin
            execute v_statement;
        exception when insufficient_privilege then
            v_error := sqlerrm;
        end;
        if v_error is null then
            raise exception 'The demo was allowed to run: %', v_statement;
        end if;
        if v_error <> 'demo_not_available' and v_statement not like '%storage.objects%' then
            raise exception 'Unexpected error "%" for: %', v_error, v_statement;
        end if;
    end loop;

    -- 6. A visitor cannot pass for a real person to reach their invitations.
    update public.profiles set email = 'Someone@example.com' where id = v_demo;
    if (select email from public.profiles where id = v_demo) <> 'demo@kintally.invalid' then
        raise exception 'A visitor changed the demo profile email';
    end if;
    if exists (select 1 from public.list_my_household_invitations()) then
        raise exception 'The demo can see a real person''s invitation';
    end if;
    -- Even an invitation sent to the demo itself does not let it join a real household.
    reset role;
    begin
        insert into public.household_members (household_id, user_id, role, status)
        values (v_other_household, v_demo, 'member', 'accepted');
        raise exception 'The demo joined a real household';
    exception when insufficient_privilege then
        if sqlerrm <> 'demo_not_available' then raise; end if;
    end;

    -- 7. Auth finishes creating the login itself; from the first sign-in on, a
    -- visitor cannot change it, which would lock everyone out.
    update auth.users set raw_user_meta_data = '{"email_verified":true}' where id = v_demo;
    update auth.users set last_sign_in_at = now() where id = v_demo;
    foreach v_statement in array array[
        $q$email = 'visitor@example.com'$q$, $q$email_change = 'visitor@example.com'$q$, $q$phone_change = '351900000000'$q$,
        $q$encrypted_password = 'x'$q$, $q$raw_user_meta_data = '{"big":"x"}'$q$
    ] loop
        begin
            execute format('update auth.users set %s where id = %L', v_statement, v_demo);
            v_error := null;
        exception when insufficient_privilege then
            v_error := sqlerrm;
        end;
        if v_error is distinct from 'demo_not_available' then
            raise exception 'The demo login could be changed: %', v_statement;
        end if;
        execute format('update auth.users set %s where id = %L', v_statement, v_other);
    end loop;
    if (select email_change_sent_at from auth.users where id = v_demo) < now() + interval '1 year' then
        raise exception 'A visitor could send email-change messages to strangers';
    end if;

    -- 8. Nor add so many movements that a reset no longer finishes in time.
    set local role authenticated;
    select id into v_main from public.accounts where name = 'Main account';
    begin
        insert into public.transactions (household_id, account_id, title, amount, type, transaction_date, created_by)
        select c_household, v_main, 'Flood', 1, 'expense', now(), v_demo from generate_series(1, 2000);
        raise exception 'The demo took 2000 more movements';
    exception when insufficient_privilege then
        if sqlerrm <> 'demo_full' then raise; end if;
    end;

    -- 9. The ordinary user's data is exactly as they left it.
    perform set_config('request.jwt.claim.sub', v_other::text, true);
    perform set_config('request.jwt.claims', json_build_object('sub', v_other, 'role', 'authenticated')::text, true);
    select count(*) into v_count from public.households;
    if v_count <> 1 then
        raise exception 'The ordinary user sees % household(s) instead of their own', v_count;
    end if;
    select count(*) into v_count from public.transactions where id = v_other_transaction and amount = 12;
    if v_count <> 1 then
        raise exception 'A demo reset changed an ordinary user''s movement';
    end if;
end;
$$;

rollback;
