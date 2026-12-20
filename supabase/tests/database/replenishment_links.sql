-- Regression test for replenishment links (migration *_replenishment_links.sql):
-- save_replenishment_links, the guards on linked transactions, import undo, RLS and the
-- retired run RPCs. Covers plan scenarios A-I. Builds its own fixture and rolls back.
--
-- Not covered here: two concurrent savers (needs two sessions); the row locks in
-- save_replenishment_links are what serialise them.

begin;

-- Runs p_sql and requires it to fail with exactly p_expected.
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

-- Creates a transfer as the current user and returns its income (inbound) leg.
create function pg_temp.transfer(p_hh uuid, p_from uuid, p_to uuid, p_amount numeric)
returns uuid language plpgsql as $$
declare v_group uuid; v_leg uuid;
begin
    v_group := public.create_transfer(p_household_id => p_hh, p_from_account_id => p_from, p_to_account_id => p_to,
        p_amount => p_amount, p_title => 'transfer', p_notes => '', p_transaction_date => now(), p_created_by => null::uuid,
        p_category_id => null::uuid, p_monthly_budget_run_id => null::uuid, p_generated_by_rule_id => null::uuid,
        p_budget_section => null::public.monthly_budget_section);
    select id into v_leg from public.transactions where transfer_group_id = v_group and type = 'income';
    return v_leg;
end;
$$;

-- Outbound (expense) leg of the transfer whose inbound leg is p_leg.
create function pg_temp.out_leg(p_leg uuid) returns uuid language sql as $$
    select o.id from public.transactions o join public.transactions i on i.transfer_group_id = o.transfer_group_id
     where i.id = p_leg and o.type = 'expense';
$$;

create function pg_temp.replenished(p_expense uuid) returns numeric language sql as $$
    select coalesce(sum(amount), 0) from public.replenishment_allocations where expense_id = p_expense;
$$;

do $$
declare
    v_user uuid := gen_random_uuid();
    v_other uuid := gen_random_uuid();
    v_hh uuid; v_hh2 uuid;
    v_sav_a uuid; v_sav_b uuid; v_cur uuid; v_exp uuid; v_theirs uuid;
    v_e1 uuid; v_e2 uuid; v_e3 uuid; v_e4 uuid; v_e_imported uuid;
    v_t1 uuid; v_t2 uuid; v_t3 uuid; v_t4 uuid; v_t5 uuid; v_t6 uuid;
    v_batch uuid;
    v_balances_before jsonb; v_balances_after jsonb;
    v_count int;
begin
    -- ---------------------------------------------------------------- fixture (as postgres)
    insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, created_at, updated_at,
        raw_app_meta_data, raw_user_meta_data, is_super_admin, confirmation_token, recovery_token, email_change_token_new, email_change)
    values ('00000000-0000-0000-0000-000000000000', v_user, 'authenticated', 'authenticated', 'links-owner@example.com',
        crypt('password123', gen_salt('bf')), now(), now(), now(), '{"provider":"email","providers":["email"]}', '{}', false, '', '', '', ''),
           ('00000000-0000-0000-0000-000000000000', v_other, 'authenticated', 'authenticated', 'links-other@example.com',
        crypt('password123', gen_salt('bf')), now(), now(), now(), '{"provider":"email","providers":["email"]}', '{}', false, '', '', '', '');
    insert into public.profiles (id, email, full_name) values (v_user, 'links-owner@example.com', 'Owner') on conflict (id) do nothing;
    insert into public.profiles (id, email, full_name) values (v_other, 'links-other@example.com', 'Other') on conflict (id) do nothing;

    insert into public.households (name, owner_id) values ('Links', v_user) returning id into v_hh;
    insert into public.household_members (household_id, user_id, role, status) values (v_hh, v_user, 'owner', 'accepted');
    insert into public.households (name, owner_id) values ('Other', v_other) returning id into v_hh2;
    insert into public.household_members (household_id, user_id, role, status) values (v_hh2, v_other, 'owner', 'accepted');

    insert into public.accounts (household_id, name, type, currency) values (v_hh, 'Savings A', 'savings', 'EUR') returning id into v_sav_a;
    insert into public.accounts (household_id, name, type, currency) values (v_hh, 'Savings B', 'savings', 'EUR') returning id into v_sav_b;
    insert into public.accounts (household_id, name, type, currency) values (v_hh, 'Current', 'bank', 'EUR') returning id into v_cur;
    insert into public.accounts (household_id, name, type, currency) values (v_hh, 'Expenses card', 'bank', 'EUR') returning id into v_exp;
    insert into public.accounts (household_id, name, type, currency) values (v_hh2, 'Theirs', 'bank', 'EUR') returning id into v_theirs;

    insert into public.transactions (household_id, account_id, title, amount, type, transaction_date, created_by)
    values (v_hh, v_exp, 'Holiday', 500, 'expense', now(), v_user) returning id into v_e1;
    insert into public.transactions (household_id, account_id, title, amount, type, transaction_date, created_by)
    values (v_hh, v_exp, 'Gifts', 150, 'expense', now(), v_user) returning id into v_e2;
    insert into public.transactions (household_id, account_id, title, amount, type, transaction_date, created_by)
    values (v_hh, v_exp, 'Household', 150, 'expense', now(), v_user) returning id into v_e3;
    insert into public.transactions (household_id, account_id, title, amount, type, transaction_date, created_by)
    values (v_hh, v_exp, 'Big purchase', 400, 'expense', now(), v_user) returning id into v_e4;

    perform set_config('request.jwt.claim.sub', v_user::text, true);
    perform set_config('request.jwt.claims', json_build_object('sub', v_user, 'role', 'authenticated')::text, true);
    set local role authenticated;

    select jsonb_object_agg(id, current_balance) into v_balances_before from public.account_balances where household_id = v_hh;

    v_t1 := pg_temp.transfer(v_hh, v_sav_a, v_exp, 200);   -- savings A -> expense card
    v_t2 := pg_temp.transfer(v_hh, v_sav_b, v_exp, 300);   -- savings B -> expense card
    v_t3 := pg_temp.transfer(v_hh, v_sav_a, v_exp, 500);   -- one transfer for several expenses
    v_t4 := pg_temp.transfer(v_hh, v_sav_a, v_cur, 100);   -- savings A -> current (intermediary)
    v_t5 := pg_temp.transfer(v_hh, v_cur, v_exp, 100);     -- current -> expense card

    -- ---------------------------------------------------------------- A + E: direct, partial (200 of 500)
    perform public.save_replenishment_links(v_t1, jsonb_build_array(jsonb_build_object('expense_id', v_e1, 'amount', 200)));
    if pg_temp.replenished(v_e1) <> 200 then raise exception '(A) expected 200 replenished'; end if;

    -- B + G + E: a second source completes it (200 + 300 = 500)
    perform public.save_replenishment_links(v_t2, jsonb_build_array(jsonb_build_object('expense_id', v_e1, 'amount', 300)));
    if pg_temp.replenished(v_e1) <> 500 then raise exception '(B/G) expected 500 replenished'; end if;

    -- never beyond the expense
    perform pg_temp.expect_error(format('select public.save_replenishment_links(%L, %L)', v_t3,
        jsonb_build_array(jsonb_build_object('expense_id', v_e1, 'amount', 0.01))), 'expense_over_replenished', '(E) over-replenish');

    -- ---------------------------------------------------------------- F + I: one transfer, three expenses, 200 left unallocated
    perform public.save_replenishment_links(v_t3, jsonb_build_array(
        jsonb_build_object('expense_id', v_e2, 'amount', 150),
        jsonb_build_object('expense_id', v_e3, 'amount', 150)));
    if (select sum(amount) from public.replenishment_allocations where inbound_leg_id = v_t3) <> 300 then raise exception '(F) expected 300 of 500 allocated'; end if;

    -- never beyond the transfer (300 + 400 > 500)
    perform pg_temp.expect_error(format('select public.save_replenishment_links(%L, %L)', v_t3, jsonb_build_array(
        jsonb_build_object('expense_id', v_e2, 'amount', 150),
        jsonb_build_object('expense_id', v_e3, 'amount', 150),
        jsonb_build_object('expense_id', v_e4, 'amount', 201))), 'inbound_over_allocated', '(I) over-allocate transfer');
    -- the failed call changed nothing
    if (select sum(amount) from public.replenishment_allocations where inbound_leg_id = v_t3) <> 300 then raise exception '(I) failed call changed links'; end if;

    -- ---------------------------------------------------------------- C + D: routing through the current account
    perform public.save_replenishment_links(v_t4, '[]'::jsonb,
        jsonb_build_array(jsonb_build_object('outbound_leg_id', pg_temp.out_leg(v_t5), 'amount', 100)));
    perform public.save_replenishment_links(v_t5, jsonb_build_array(jsonb_build_object('expense_id', v_e4, 'amount', 100)));
    if (select amount from public.transfer_routings where inbound_leg_id = v_t4) <> 100 then raise exception '(C) routing not saved'; end if;
    if pg_temp.replenished(v_e4) <> 100 then raise exception '(C) expected 100 on the big purchase'; end if;

    -- D: a second inbound leg into the hub cannot route more than the outbound leg carried
    v_t6 := pg_temp.transfer(v_hh, v_sav_b, v_cur, 50);
    perform pg_temp.expect_error(format('select public.save_replenishment_links(%L, %L, %L)', v_t6, '[]',
        jsonb_build_array(jsonb_build_object('outbound_leg_id', pg_temp.out_leg(v_t5), 'amount', 1))), 'outbound_over_routed', '(D) over-route');

    -- ---------------------------------------------------------------- shape errors
    perform pg_temp.expect_error(format('select public.save_replenishment_links(%L, %L)', v_t4,
        jsonb_build_array(jsonb_build_object('expense_id', v_e2, 'amount', 10))), 'expense_not_on_leg_account', '(4) money arrived elsewhere');
    perform pg_temp.expect_error(format('select public.save_replenishment_links(%L, %L)', v_t1,
        jsonb_build_array(jsonb_build_object('expense_id', pg_temp.out_leg(v_t2), 'amount', 10))), 'invalid_expense', '(5) transfer leg as expense');
    perform pg_temp.expect_error(format('select public.save_replenishment_links(%L, %L)', pg_temp.out_leg(v_t1), '[]'),
        'invalid_inbound_leg', '(5) outbound leg as inbound');
    perform pg_temp.expect_error(format('select public.save_replenishment_links(%L, %L, %L)', v_t6, '[]',
        jsonb_build_array(jsonb_build_object('outbound_leg_id', pg_temp.out_leg(v_t1), 'amount', 1))), 'invalid_routing', '(3) route from another account');
    perform pg_temp.expect_error(format('select public.save_replenishment_links(%L, %L)', v_t3,
        jsonb_build_array(jsonb_build_object('expense_id', v_e2, 'amount', 1.234))), 'invalid_amount', 'amount with 3 decimals');

    -- ---------------------------------------------------------------- links never move money
    select jsonb_object_agg(id, current_balance) into v_balances_after from public.account_balances where household_id = v_hh;
    -- after = before + transfers only: savings A -800, savings B -350, current +50, expense card +1100
    if (v_balances_after ->> v_sav_a::text)::numeric - (v_balances_before ->> v_sav_a::text)::numeric <> -800
       or (v_balances_after ->> v_exp::text)::numeric - (v_balances_before ->> v_exp::text)::numeric <> 1100 then
        raise exception '(balances) links changed balances: before % after %', v_balances_before, v_balances_after;
    end if;

    -- ---------------------------------------------------------------- guards on linked transactions
    perform pg_temp.expect_error(format('update public.transactions set amount = 499 where id = %L', v_e1), 'replenishment_links_exist', 'shrink linked expense');
    perform pg_temp.expect_error(format('update public.transactions set account_id = %L where id = %L', v_cur, v_e1), 'replenishment_links_exist', 'move linked expense');
    perform pg_temp.expect_error(format('update public.transactions set amount = 1 where id = %L', v_t1), 'replenishment_links_exist', 'shrink linked transfer leg');
    perform pg_temp.expect_error(format('insert into public.transaction_allocations (household_id, transaction_id, source_type, account_id, amount) values (%L, %L, %L, %L, 10)',
        v_hh, v_e1, 'account', v_cur), 'replenishment_links_exist', 'change funding of linked expense');
    update public.transactions set title = 'Holiday (renamed)', amount = 600 where id = v_e1;   -- harmless edits still work

    -- deleting removes the links with it
    delete from public.transactions where id = v_e3;
    if exists (select 1 from public.replenishment_allocations where expense_id = v_e3) then raise exception '(delete) links not removed'; end if;
    if (select sum(amount) from public.replenishment_allocations where inbound_leg_id = v_t3) <> 150 then raise exception '(delete) leg total wrong'; end if;

    -- replace semantics: an empty save unlinks
    perform public.save_replenishment_links(v_t3, '[]'::jsonb);
    if exists (select 1 from public.replenishment_allocations where inbound_leg_id = v_t3) then raise exception '(replace) not cleared'; end if;

    -- ---------------------------------------------------------------- import undo refuses while links exist
    insert into public.transaction_import_batches (household_id, account_id, created_by, source_file_name, total_rows, mapping)
    values (v_hh, v_exp, v_user, 'links.pdf', 1, '{}') returning id into v_batch;
    perform public.import_statement_batch(v_batch, jsonb_build_array(jsonb_build_object('source_row', 2, 'fingerprint', 'links|1',
        'title', 'Imported shop', 'notes', null, 'amount', 40, 'type', 'expense', 'transaction_date', '2026-12-10',
        'category_id', null, 'investment', false)), null);
    select id into v_e_imported from public.transactions where import_batch_id = v_batch;
    perform public.save_replenishment_links(v_t3, jsonb_build_array(jsonb_build_object('expense_id', v_e_imported, 'amount', 40)));
    set local role postgres;
    update public.transaction_import_batches set completed_at = now() + interval '1 hour' where id = v_batch;  -- the link is the only change
    set local role authenticated;
    perform pg_temp.expect_error(format('select public.rollback_import_batch(%L)', v_batch), 'import_batch_modified', 'import undo with links');

    -- ---------------------------------------------------------------- retired run RPCs
    perform pg_temp.expect_error(format('select public.confirm_replenishment_run(%L, %L, %L)', gen_random_uuid(), '[]', '{}'),
        'replenishment_runs_retired', 'confirm run');
    perform pg_temp.expect_error(format('select public.update_replenishment_run_sources(%L, %L)', gen_random_uuid(), '[]'),
        'replenishment_runs_retired', 'update run sources');

    -- ---------------------------------------------------------------- another household
    set local role postgres;
    perform set_config('request.jwt.claim.sub', v_other::text, true);
    perform set_config('request.jwt.claims', json_build_object('sub', v_other, 'role', 'authenticated')::text, true);
    set local role authenticated;

    perform pg_temp.expect_error(format('select public.save_replenishment_links(%L, %L)', v_t1, '[]'), 'not_authorized', '(security) foreign leg');
    select count(*) into v_count from public.replenishment_allocations;
    if v_count <> 0 then raise exception '(security) other household sees % allocations', v_count; end if;
    select count(*) into v_count from public.transfer_routings;
    if v_count <> 0 then raise exception '(security) other household sees % routings', v_count; end if;
    perform pg_temp.expect_error(format('insert into public.replenishment_allocations (household_id, inbound_leg_id, expense_id, expense_account_id, amount, created_by) values (%L, %L, %L, %L, 1, %L)',
        v_hh, v_t1, v_e2, v_exp, v_other), 'permission denied for table replenishment_allocations', '(security) direct insert');

    raise notice 'replenishment_links: all checks passed';
end;
$$;

rollback;
