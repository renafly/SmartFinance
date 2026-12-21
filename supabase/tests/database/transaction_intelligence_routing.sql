-- M6 ordinary-income routing, G1 one-to-many suggestions, and G5 Monthly Budget routing.
-- These tests use isolated fixtures and roll back all changes.

begin;

create function pg_temp.expect_error(p_sql text, p_expected text, p_label text)
returns void language plpgsql as $$
begin
    execute p_sql;
    raise exception 'expected failure: %', p_label;
exception when others then
    if sqlerrm like 'expected failure%' then raise exception '%', sqlerrm; end if;
    if sqlerrm not like p_expected then
        raise exception '% failed with "%", expected "%"', p_label, sqlerrm, p_expected;
    end if;
end;
$$;

create function pg_temp.transfer(p_hh uuid, p_from uuid, p_to uuid, p_amount numeric)
returns uuid language plpgsql as $$
declare
    v_group uuid;
    v_leg uuid;
begin
    v_group := public.create_transfer(
        p_household_id => p_hh,
        p_from_account_id => p_from,
        p_to_account_id => p_to,
        p_amount => p_amount,
        p_title => 'routing test',
        p_notes => '',
        p_transaction_date => now(),
        p_created_by => null::uuid,
        p_category_id => null::uuid,
        p_monthly_budget_run_id => null::uuid,
        p_generated_by_rule_id => null::uuid,
        p_budget_section => null::public.monthly_budget_section
    );
    select id into v_leg
      from public.transactions
     where transfer_group_id = v_group and type = 'income';
    return v_leg;
end;
$$;

create function pg_temp.out_leg(p_income_leg uuid)
returns uuid language sql as $$
    select o.id
      from public.transactions i
      join public.transactions o on o.transfer_group_id = i.transfer_group_id and o.type = 'expense'
     where i.id = p_income_leg;
$$;

create function pg_temp.budget_transfer(
    p_hh uuid,
    p_batch uuid,
    p_from uuid,
    p_to uuid,
    p_amount numeric
) returns uuid language plpgsql as $$
declare
    v_group uuid := gen_random_uuid();
    v_income uuid;
    v_user uuid := auth.uid();
begin
    insert into public.transactions (
        household_id, account_id, transfer_group_id, title, amount, type,
        transaction_date, created_by, monthly_budget_batch_id
    ) values (
        p_hh, p_from, v_group, 'budget routing test', p_amount, 'expense',
        now(), v_user, p_batch
    );
    insert into public.transactions (
        household_id, account_id, transfer_group_id, title, amount, type,
        transaction_date, created_by, monthly_budget_batch_id
    ) values (
        p_hh, p_to, v_group, 'budget routing test', p_amount, 'income',
        now(), v_user, p_batch
    ) returning id into v_income;
    return v_income;
end;
$$;

create function public.test_fail_transaction_routing_insert()
returns trigger language plpgsql as $$
begin
    if current_setting('app.test_fail_transaction_routing', true) = 'on' then
        raise exception 'test_routing_failure';
    end if;
    return new;
end;
$$;
create trigger test_fail_transaction_routing_insert
    before insert on public.transfer_routings
    for each row execute function public.test_fail_transaction_routing_insert();

do $$
declare
    v_user uuid := gen_random_uuid();
    v_other uuid := gen_random_uuid();
    v_hh uuid;
    v_hh2 uuid;
    v_m6_source uuid;
    v_m6_dest1 uuid;
    v_m6_dest2 uuid;
    v_m6_other uuid;
    v_g1_source uuid;
    v_g1_dest1 uuid;
    v_g1_dest2 uuid;
    v_g1_dest3 uuid;
    v_g1_dest4 uuid;
    v_g5_origin uuid;
    v_g5_hub uuid;
    v_g5_old_dest uuid;
    v_g5_dest1 uuid;
    v_g5_dest2 uuid;
    v_multi_source1 uuid;
    v_multi_source2 uuid;
    v_multi_hub uuid;
    v_multi_dest1 uuid;
    v_multi_dest2 uuid;
    v_fail_source uuid;
    v_fail_hub uuid;
    v_fail_dest uuid;
    v_other_account uuid;
    v_salary uuid;
    v_salary2 uuid;
    v_salary_wrong_household uuid;
    v_m6_transfer1 uuid;
    v_m6_transfer2 uuid;
    v_wrong_account_transfer uuid;
    v_expense uuid;
    v_reimbursement uuid;
    v_reimbursement_income uuid;
    v_g1_income uuid;
    v_g1_transfer1 uuid;
    v_g1_transfer2 uuid;
    v_g1_transfer3 uuid;
    v_g1_transfer4 uuid;
    v_g1_suggestion uuid;
    v_suggestion_count int;
    v_result jsonb;
    v_batch1 uuid;
    v_batch2 uuid;
    v_fail_batch uuid;
    v_g5_income uuid;
    v_g5_old_transfer uuid;
    v_g5_transfer1 uuid;
    v_g5_transfer2 uuid;
    v_g5_expense uuid;
    v_allocation_id uuid;
    v_old_routing_id uuid;
    v_multi_income30 uuid;
    v_multi_income80 uuid;
    v_multi_transfer30 uuid;
    v_multi_transfer50 uuid;
    v_multi_suggestion30 uuid;
    v_multi_suggestion50 uuid;
    v_fail_income uuid;
    v_fail_transfer uuid;
    v_link_count int;
    v_route_sum numeric;
    v_g5_route1 numeric;
    v_g5_route2 numeric;
begin
    insert into auth.users (
        instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
        created_at, updated_at, raw_app_meta_data, raw_user_meta_data, is_super_admin,
        confirmation_token, recovery_token, email_change_token_new, email_change
    ) values
      ('00000000-0000-0000-0000-000000000000', v_user, 'authenticated', 'authenticated',
       'ti-routing-owner@example.com', crypt('password123', gen_salt('bf')), now(), now(), now(),
       '{"provider":"email","providers":["email"]}', '{}', false, '', '', '', ''),
      ('00000000-0000-0000-0000-000000000000', v_other, 'authenticated', 'authenticated',
       'ti-routing-other@example.com', crypt('password123', gen_salt('bf')), now(), now(), now(),
       '{"provider":"email","providers":["email"]}', '{}', false, '', '', '', '');
    insert into public.profiles (id, email, full_name) values
      (v_user, 'ti-routing-owner@example.com', 'Routing Owner'),
      (v_other, 'ti-routing-other@example.com', 'Routing Other')
    on conflict (id) do nothing;
    insert into public.households (name, owner_id) values ('Routing', v_user) returning id into v_hh;
    insert into public.household_members (household_id, user_id, role, status)
    values (v_hh, v_user, 'owner', 'accepted');
    insert into public.households (name, owner_id) values ('Routing Other', v_other) returning id into v_hh2;
    insert into public.household_members (household_id, user_id, role, status)
    values (v_hh2, v_other, 'owner', 'accepted');

    insert into public.accounts (household_id, name, type, currency) values (v_hh, 'M6 source', 'bank', 'EUR') returning id into v_m6_source;
    insert into public.accounts (household_id, name, type, currency) values (v_hh, 'M6 destination one', 'bank', 'EUR') returning id into v_m6_dest1;
    insert into public.accounts (household_id, name, type, currency) values (v_hh, 'M6 destination two', 'bank', 'EUR') returning id into v_m6_dest2;
    insert into public.accounts (household_id, name, type, currency) values (v_hh, 'M6 other', 'bank', 'EUR') returning id into v_m6_other;
    insert into public.accounts (household_id, name, type, currency) values (v_hh, 'G1 salary account', 'bank', 'EUR') returning id into v_g1_source;
    insert into public.accounts (household_id, name, type, currency) values (v_hh, 'G1 destination one', 'savings', 'EUR') returning id into v_g1_dest1;
    insert into public.accounts (household_id, name, type, currency) values (v_hh, 'G1 destination two', 'savings', 'EUR') returning id into v_g1_dest2;
    insert into public.accounts (household_id, name, type, currency) values (v_hh, 'G1 destination three', 'savings', 'EUR') returning id into v_g1_dest3;
    insert into public.accounts (household_id, name, type, currency) values (v_hh, 'G1 destination four', 'savings', 'EUR') returning id into v_g1_dest4;
    insert into public.accounts (household_id, name, type, currency) values (v_hh, 'G5 origin', 'bank', 'EUR') returning id into v_g5_origin;
    insert into public.accounts (household_id, name, type, currency) values (v_hh, 'G5 hub', 'bank', 'EUR') returning id into v_g5_hub;
    insert into public.accounts (household_id, name, type, currency) values (v_hh, 'G5 existing destination', 'bank', 'EUR') returning id into v_g5_old_dest;
    insert into public.accounts (household_id, name, type, currency) values (v_hh, 'G5 pot one', 'savings', 'EUR') returning id into v_g5_dest1;
    insert into public.accounts (household_id, name, type, currency) values (v_hh, 'G5 pot two', 'savings', 'EUR') returning id into v_g5_dest2;
    insert into public.accounts (household_id, name, type, currency) values (v_hh, 'Multi source one', 'bank', 'EUR') returning id into v_multi_source1;
    insert into public.accounts (household_id, name, type, currency) values (v_hh, 'Multi source two', 'bank', 'EUR') returning id into v_multi_source2;
    insert into public.accounts (household_id, name, type, currency) values (v_hh, 'Multi hub', 'bank', 'EUR') returning id into v_multi_hub;
    insert into public.accounts (household_id, name, type, currency) values (v_hh, 'Multi destination one', 'savings', 'EUR') returning id into v_multi_dest1;
    insert into public.accounts (household_id, name, type, currency) values (v_hh, 'Multi destination two', 'savings', 'EUR') returning id into v_multi_dest2;
    insert into public.accounts (household_id, name, type, currency) values (v_hh, 'Failure source', 'bank', 'EUR') returning id into v_fail_source;
    insert into public.accounts (household_id, name, type, currency) values (v_hh, 'Failure hub', 'bank', 'EUR') returning id into v_fail_hub;
    insert into public.accounts (household_id, name, type, currency) values (v_hh, 'Failure destination', 'savings', 'EUR') returning id into v_fail_dest;
    insert into public.accounts (household_id, name, type, currency) values (v_hh2, 'Other household account', 'bank', 'EUR') returning id into v_other_account;

    perform set_config('request.jwt.claim.sub', v_user::text, true);
    perform set_config('request.jwt.claims', json_build_object('sub', v_user, 'role', 'authenticated')::text, true);
    set local role authenticated;

    -- M6: ordinary, non-reimbursement income can route money to transfer outlegs.
    insert into public.transactions (household_id, account_id, title, amount, type, transaction_date, created_by)
    values (v_hh, v_m6_source, 'Salary', 100, 'income', now(), v_user)
    returning id into v_salary;
    v_m6_transfer1 := pg_temp.transfer(v_hh, v_m6_source, v_m6_dest1, 60);
    v_m6_transfer2 := pg_temp.transfer(v_hh, v_m6_source, v_m6_dest2, 60);

    perform pg_temp.expect_error(format(
      'select public.save_replenishment_links(%L, %L, %L)',
      v_salary, '[]'::jsonb,
      jsonb_build_array(
        jsonb_build_object('outbound_leg_id', pg_temp.out_leg(v_m6_transfer1), 'amount', 60),
        jsonb_build_object('outbound_leg_id', pg_temp.out_leg(v_m6_transfer2), 'amount', 41)
      )
    ), '%inbound_over_allocated%', '(M6) source cap');
    perform public.save_replenishment_links(
      v_salary,
      '[]'::jsonb,
      jsonb_build_array(
        jsonb_build_object('outbound_leg_id', pg_temp.out_leg(v_m6_transfer1), 'amount', 60),
        jsonb_build_object('outbound_leg_id', pg_temp.out_leg(v_m6_transfer2), 'amount', 40)
      )
    );
    if (select sum(amount) from public.transfer_routings where inbound_leg_id = v_salary) <> 100 then
      raise exception '(M6) ordinary income did not route up to its cap';
    end if;

    insert into public.transactions (household_id, account_id, title, amount, type, transaction_date, created_by)
    values (v_hh, v_m6_source, 'Second salary', 50, 'income', now(), v_user)
    returning id into v_salary2;
    perform pg_temp.expect_error(format(
      'select public.save_replenishment_links(%L, %L, %L)',
      v_salary2, '[]'::jsonb,
      jsonb_build_array(jsonb_build_object('outbound_leg_id', pg_temp.out_leg(v_m6_transfer1), 'amount', 1))
    ), '%outbound_over_routed%', '(M6) outbound cap');

    insert into public.transactions (household_id, account_id, title, amount, type, transaction_date, created_by)
    values (v_hh, v_m6_source, 'Expense', 20, 'expense', now(), v_user)
    returning id into v_expense;
    perform pg_temp.expect_error(format(
      'select public.save_replenishment_links(%L, %L)',
      v_salary,
      jsonb_build_array(jsonb_build_object('expense_id', v_expense, 'amount', 1))
    ), '%income_source_cannot_replenish_expenses%', '(M6) ordinary income is routing-only');

    v_wrong_account_transfer := pg_temp.transfer(v_hh, v_m6_dest2, v_m6_dest1, 5);
    perform pg_temp.expect_error(format(
      'select public.save_replenishment_links(%L, %L, %L)',
      v_salary, '[]'::jsonb,
      jsonb_build_array(jsonb_build_object('outbound_leg_id', pg_temp.out_leg(v_wrong_account_transfer), 'amount', 1))
    ), '%invalid_routing%', '(M6) wrong account');

    set local role postgres;
    insert into public.transactions (household_id, account_id, title, amount, type, transaction_date, created_by)
    values (v_hh2, v_other_account, 'Other household income', 25, 'income', now(), v_other)
    returning id into v_salary_wrong_household;
    insert into public.transactions (household_id, account_id, title, amount, type, transaction_date, created_by)
    values (v_hh, v_m6_source, 'Reimbursed expense', 40, 'expense', now(), v_user)
    returning id into v_expense;
    insert into public.transaction_reimbursements (
      household_id, transaction_id, payer_name, amount, created_by, source_type, account_id
    ) values (
      v_hh, v_expense, 'Third party', 10, v_user, 'account', v_m6_source
    ) returning id into v_reimbursement;
    select id into v_reimbursement_income
      from public.transactions where reimbursement_id = v_reimbursement;
    set local role authenticated;
    perform pg_temp.expect_error(format(
      'select public.save_replenishment_links(%L, %L, %L)',
      v_reimbursement_income, '[]'::jsonb, '[]'::jsonb
    ), '%invalid_inbound_leg%', '(M6) reimbursement income rejected');
    perform pg_temp.expect_error(format(
      'select public.save_replenishment_links(%L, %L, %L)',
      v_salary_wrong_household, '[]'::jsonb, '[]'::jsonb
    ), '%not_authorized%', '(M6) cross-household income rejected');

    -- G1: four outlegs are suggested together, but no routing is written automatically.
    insert into public.transactions (household_id, account_id, title, amount, type, transaction_date, created_by)
    values (v_hh, v_g1_source, 'Salary for pots', 2000, 'income', now(), v_user)
    returning id into v_g1_income;
    v_g1_transfer1 := pg_temp.transfer(v_hh, v_g1_source, v_g1_dest1, 500);
    v_g1_transfer2 := pg_temp.transfer(v_hh, v_g1_source, v_g1_dest2, 1000);
    v_g1_transfer3 := pg_temp.transfer(v_hh, v_g1_source, v_g1_dest3, 200);
    v_g1_transfer4 := pg_temp.transfer(v_hh, v_g1_source, v_g1_dest4, 300);
    select id into v_g1_suggestion
      from public.transaction_suggestions
     where transaction_id = v_g1_income
       and kind = 'routing'
       and suggestion_key like 'g1:%'
       and status = 'pending';
    if v_g1_suggestion is null
       or (select confidence from public.transaction_suggestions where id = v_g1_suggestion) <> 'high'
       or jsonb_array_length((select payload -> 'routings' from public.transaction_suggestions where id = v_g1_suggestion)) <> 4
       or (select sum((item.value ->> 'amount')::numeric)
             from jsonb_array_elements((select payload -> 'routings' from public.transaction_suggestions where id = v_g1_suggestion)) as item(value)) <> 2000 then
      raise exception '(G1) expected one exact four-leg routing suggestion';
    end if;
    if exists (select 1 from public.transfer_routings where inbound_leg_id = v_g1_income) then
      raise exception '(G1) suggestions must not save links';
    end if;
    select count(*) into v_suggestion_count
      from public.transaction_suggestions
     where transaction_id = v_g1_income and kind = 'routing' and status = 'pending';
    v_result := public.suggest_transfer_routings(v_g1_income, 3);
    if v_result ->> 'suggestion_id' <> v_g1_suggestion::text then
      raise exception '(G1) rerun changed the suggestion identity';
    end if;
    select count(*) into v_link_count
      from public.transaction_suggestions
     where transaction_id = v_g1_income and kind = 'routing' and status = 'pending';
    if v_link_count <> v_suggestion_count then raise exception '(G1) rerun duplicated the suggestion'; end if;
    update public.transaction_suggestions
       set status = 'rejected', decided_by = v_user, decided_at = now()
     where id = v_g1_suggestion;
    v_result := public.suggest_transfer_routings(v_g1_income, 3);
    if v_result ->> 'status' <> 'rejected'
       or (select status from public.transaction_suggestions where id = v_g1_suggestion) <> 'rejected' then
      raise exception '(G1) rejected suggestion was re-offered';
    end if;

    set local role postgres;
    perform set_config('request.jwt.claim.sub', v_other::text, true);
    perform set_config('request.jwt.claims', json_build_object('sub', v_other, 'role', 'authenticated')::text, true);
    set local role authenticated;
    perform pg_temp.expect_error(format('select public.suggest_transfer_routings(%L, 3)', v_g1_income),
      '%not_authorized%', '(G1) other household denied');
    set local role postgres;
    perform set_config('request.jwt.claim.sub', v_user::text, true);
    perform set_config('request.jwt.claims', json_build_object('sub', v_user, 'role', 'authenticated')::text, true);
    set local role authenticated;

    -- G5 one source: cap the batch at the remaining source amount and keep prior link ids.
    set local role postgres;
    insert into public.monthly_budget_batches (household_id, month, created_by)
    values (v_hh, date_trunc('month', current_date)::date, v_user)
    returning id into v_batch1;
    set local role authenticated;
    v_g5_income := pg_temp.budget_transfer(v_hh, v_batch1, v_g5_origin, v_g5_hub, 100);
    v_g5_old_transfer := pg_temp.transfer(v_hh, v_g5_hub, v_g5_old_dest, 20);
    insert into public.transactions (household_id, account_id, title, amount, type, transaction_date, created_by)
    values (v_hh, v_g5_hub, 'Existing allocation expense', 10, 'expense', now(), v_user)
    returning id into v_g5_expense;
    perform public.save_replenishment_links(
      v_g5_income,
      jsonb_build_array(jsonb_build_object('expense_id', v_g5_expense, 'amount', 10)),
      jsonb_build_array(jsonb_build_object('outbound_leg_id', pg_temp.out_leg(v_g5_old_transfer), 'amount', 20))
    );
    select id into v_allocation_id from public.replenishment_allocations where inbound_leg_id = v_g5_income;
    select id into v_old_routing_id from public.transfer_routings
     where inbound_leg_id = v_g5_income and outbound_leg_id = pg_temp.out_leg(v_g5_old_transfer);

    v_g5_transfer1 := pg_temp.budget_transfer(v_hh, v_batch1, v_g5_hub, v_g5_dest1, 60);
    v_g5_transfer2 := pg_temp.budget_transfer(v_hh, v_batch1, v_g5_hub, v_g5_dest2, 60);
    set local role postgres;
    update public.monthly_budget_batches set transfer_count = 3 where id = v_batch1;
    set local role authenticated;

    select amount into v_g5_route1 from public.transfer_routings
     where inbound_leg_id = v_g5_income and outbound_leg_id = pg_temp.out_leg(v_g5_transfer1);
    select amount into v_g5_route2 from public.transfer_routings
     where inbound_leg_id = v_g5_income and outbound_leg_id = pg_temp.out_leg(v_g5_transfer2);
    if least(v_g5_route1, v_g5_route2) <> 10
       or greatest(v_g5_route1, v_g5_route2) <> 60 then
      raise exception '(G5) outgoing leg caps expected 60/10, got %/%', v_g5_route1, v_g5_route2;
    end if;
    if not exists (select 1 from public.replenishment_allocations where id = v_allocation_id)
       or not exists (select 1 from public.transfer_routings where id = v_old_routing_id) then
      raise exception '(G5) routing removed existing links';
    end if;
    select sum(amount) into v_route_sum
      from public.transfer_routings where inbound_leg_id = v_g5_income;
    if v_route_sum <> 90
       or v_route_sum + (select sum(amount) from public.replenishment_allocations where inbound_leg_id = v_g5_income) <> 100 then
      raise exception '(G5) source cap includes previous allocation and routing amounts';
    end if;
    perform public.route_monthly_budget_batch(v_batch1);
    if not exists (select 1 from public.replenishment_allocations where id = v_allocation_id)
       or not exists (select 1 from public.transfer_routings where id = v_old_routing_id) then
      raise exception '(G5) idempotent rerun replaced existing rows';
    end if;

    -- G5 ambiguous sources: exact open amount wins, otherwise the most available is suggested.
    set local role postgres;
    insert into public.monthly_budget_batches (household_id, month, created_by)
    values (v_hh, (date_trunc('month', current_date) - interval '1 month')::date, v_user)
    returning id into v_batch2;
    set local role authenticated;
    v_multi_income30 := pg_temp.budget_transfer(v_hh, v_batch2, v_multi_source1, v_multi_hub, 30);
    v_multi_income80 := pg_temp.budget_transfer(v_hh, v_batch2, v_multi_source2, v_multi_hub, 80);
    v_multi_transfer30 := pg_temp.budget_transfer(v_hh, v_batch2, v_multi_hub, v_multi_dest1, 30);
    v_multi_transfer50 := pg_temp.budget_transfer(v_hh, v_batch2, v_multi_hub, v_multi_dest2, 50);
    perform public.route_monthly_budget_batch(v_batch2);
    select id into v_multi_suggestion30
      from public.transaction_suggestions
     where transaction_id = v_multi_income30
       and kind = 'routing'
       and suggestion_key = 'g5:' || pg_temp.out_leg(v_multi_transfer30)::text;
    select id into v_multi_suggestion50
      from public.transaction_suggestions
     where transaction_id = v_multi_income80
       and kind = 'routing'
       and suggestion_key = 'g5:' || pg_temp.out_leg(v_multi_transfer50)::text;
    if v_multi_suggestion30 is null or v_multi_suggestion50 is null then
      raise exception '(G5) exact and largest-open incoming legs were not selected';
    end if;
    if exists (
      select 1 from public.transfer_routings
       where outbound_leg_id in (pg_temp.out_leg(v_multi_transfer30), pg_temp.out_leg(v_multi_transfer50))
    ) then
      raise exception '(G5) ambiguous match must remain a suggestion';
    end if;
    perform public.route_monthly_budget_batch(v_batch2);
    update public.transaction_suggestions
       set status = 'rejected', decided_by = v_user, decided_at = now()
     where id = v_multi_suggestion50;
    perform public.route_monthly_budget_batch(v_batch2);
    if (select count(*) from public.transaction_suggestions
         where id = v_multi_suggestion50 and status = 'rejected') <> 1
       or (select count(*) from public.transaction_suggestions
            where transaction_id = v_multi_income80
              and kind = 'routing'
              and suggestion_key = 'g5:' || pg_temp.out_leg(v_multi_transfer50)::text) <> 1 then
      raise exception '(G5) rejected suggestion was re-offered';
    end if;

    -- Optional routing failure is caught by the budget trigger; the batch update commits.
    set local role postgres;
    insert into public.monthly_budget_batches (household_id, month, created_by)
    values (v_hh, (date_trunc('month', current_date) - interval '2 months')::date, v_user)
    returning id into v_fail_batch;
    set local role authenticated;
    v_fail_income := pg_temp.budget_transfer(v_hh, v_fail_batch, v_fail_source, v_fail_hub, 100);
    v_fail_transfer := pg_temp.budget_transfer(v_hh, v_fail_batch, v_fail_hub, v_fail_dest, 50);

    set local role postgres;
    perform set_config('app.test_fail_transaction_routing', 'on', true);
    update public.monthly_budget_batches set transfer_count = 2 where id = v_fail_batch;
    perform set_config('app.test_fail_transaction_routing', 'off', true);
    if (select transfer_count from public.monthly_budget_batches where id = v_fail_batch) <> 2 then
      raise exception '(G5) optional route failure rolled back batch confirmation';
    end if;
    if exists (select 1 from public.transfer_routings where inbound_leg_id = v_fail_income) then
      raise exception '(G5) failed routing left partial links';
    end if;

    raise notice 'transaction_intelligence_routing.sql: all checks passed';
end;
$$;

set local role postgres;
drop trigger test_fail_transaction_routing_insert on public.transfer_routings;
drop function public.test_fail_transaction_routing_insert();

rollback;
