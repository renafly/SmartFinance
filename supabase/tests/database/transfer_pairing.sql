-- Regression test for transfer pairing (migration *_transfer_pairing.sql):
-- import rows that pair with an existing row or create the other leg, undo that restores
-- pre-existing rows, and pair_as_transfer / unpair_transfer. Builds its own fixture, rolls back.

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

-- One import row; extra keys (pair_transaction_id, counterpart_account_id, ...) are merged in.
create function pg_temp.row(p_source int, p_title text, p_amount numeric, p_type text, p_extra jsonb default '{}')
returns jsonb language sql as $$
    select jsonb_build_object('source_row', p_source, 'fingerprint', 'pairing|' || p_source || '|' || p_title,
        'title', p_title, 'notes', null, 'amount', p_amount, 'type', p_type, 'transaction_date', '2026-12-10',
        'category_id', null, 'investment', false) || p_extra;
$$;

do $$
declare
    v_user uuid := gen_random_uuid();
    v_other uuid := gen_random_uuid();
    v_hh uuid; v_hh2 uuid;
    v_a uuid; v_b uuid; v_c uuid; v_theirs uuid;
    v_cat uuid;
    v_x uuid; v_y uuid; v_z uuid; v_split uuid;
    v_batch uuid; v_batch2 uuid;
    v_group uuid;
    v_leg public.transactions%rowtype;
    v_balance_before numeric; v_balance_after numeric;
begin
    -- ---------------------------------------------------------------- fixture (as postgres)
    insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, created_at, updated_at,
        raw_app_meta_data, raw_user_meta_data, is_super_admin, confirmation_token, recovery_token, email_change_token_new, email_change)
    values ('00000000-0000-0000-0000-000000000000', v_user, 'authenticated', 'authenticated', 'pairing-owner@example.com',
        crypt('password123', gen_salt('bf')), now(), now(), now(), '{"provider":"email","providers":["email"]}', '{}', false, '', '', '', ''),
           ('00000000-0000-0000-0000-000000000000', v_other, 'authenticated', 'authenticated', 'pairing-other@example.com',
        crypt('password123', gen_salt('bf')), now(), now(), now(), '{"provider":"email","providers":["email"]}', '{}', false, '', '', '', '');
    insert into public.profiles (id, email, full_name) values (v_user, 'pairing-owner@example.com', 'Owner') on conflict (id) do nothing;
    insert into public.profiles (id, email, full_name) values (v_other, 'pairing-other@example.com', 'Other') on conflict (id) do nothing;
    insert into public.households (name, owner_id) values ('Pairing', v_user) returning id into v_hh;
    insert into public.household_members (household_id, user_id, role, status) values (v_hh, v_user, 'owner', 'accepted');
    insert into public.households (name, owner_id) values ('Other', v_other) returning id into v_hh2;
    insert into public.household_members (household_id, user_id, role, status) values (v_hh2, v_other, 'owner', 'accepted');

    insert into public.accounts (household_id, name, type, currency) values (v_hh, 'Bank A', 'bank', 'EUR') returning id into v_a;
    insert into public.accounts (household_id, name, type, currency) values (v_hh, 'Savings B', 'savings', 'EUR') returning id into v_b;
    insert into public.accounts (household_id, name, type, currency) values (v_hh, 'Bank C', 'bank', 'EUR') returning id into v_c;
    insert into public.accounts (household_id, name, type, currency) values (v_hh2, 'Theirs', 'bank', 'EUR') returning id into v_theirs;
    insert into public.categories (household_id, name, type) values (v_hh, 'Pairing groceries', 'expense') returning id into v_cat;

    -- Already in Activity: B's income of 100 (the other side of A's coming expense), categorised.
    insert into public.transactions (household_id, account_id, category_id, title, amount, type, transaction_date, created_by)
    values (v_hh, v_b, v_cat, 'From A', 100, 'income', '2026-12-11', v_user) returning id into v_x;
    insert into public.transactions (household_id, account_id, title, amount, type, transaction_date, created_by)
    values (v_hh, v_c, 'Sent to B', 40, 'expense', '2026-12-09', v_user) returning id into v_y;
    insert into public.transactions (household_id, account_id, title, amount, type, transaction_date, created_by)
    values (v_hh, v_b, 'Received from C', 40, 'income', '2026-12-09', v_user) returning id into v_z;

    perform set_config('request.jwt.claim.sub', v_user::text, true);
    perform set_config('request.jwt.claims', json_build_object('sub', v_user, 'role', 'authenticated')::text, true);
    set local role authenticated;

    select current_balance into v_balance_before from public.account_balances where id = v_b;

    -- ---------------------------------------------------------------- (1) import pairs with an existing row and creates a missing leg
    insert into public.transaction_import_batches (household_id, account_id, created_by, source_file_name, total_rows, mapping)
    values (v_hh, v_a, v_user, 'pairing.pdf', 3, '{"parser":"test"}') returning id into v_batch;
    perform public.import_statement_batch(v_batch, jsonb_build_array(
        pg_temp.row(2, 'Transfer to savings', 100, 'expense', jsonb_build_object('pair_transaction_id', v_x, 'counterpart_account_id', v_b)),
        pg_temp.row(3, 'Transfer to C', 25, 'expense', jsonb_build_object('counterpart_account_id', v_c)),
        pg_temp.row(4, 'Shop', 7, 'expense')), null);

    select * into v_leg from public.transactions where import_batch_id = v_batch and import_source_row = 2;
    if v_leg.transfer_group_id is null or (select transfer_group_id from public.transactions where id = v_x) is distinct from v_leg.transfer_group_id then
        raise exception '(1) existing row not paired';
    end if;
    if (select category_id from public.transactions where id = v_x) is not null then raise exception '(1) paired row kept its category'; end if;
    if (select count(*) from public.transactions where id <> v_x and transfer_group_id = v_leg.transfer_group_id) <> 1 then
        raise exception '(1) pairing created an extra leg';
    end if;
    select * into v_leg from public.transactions where import_batch_id = v_batch and import_source_row = 3;
    if (select count(*) from public.transactions where transfer_group_id = v_leg.transfer_group_id and account_id = v_c and type = 'income') <> 1 then
        raise exception '(1) missing leg not created on C';
    end if;
    if (select transfer_group_id from public.transactions where import_batch_id = v_batch and import_source_row = 4) is not null then
        raise exception '(1) plain row became a transfer';
    end if;
    -- B's balance is unchanged: the existing income simply became the transfer's income leg.
    select current_balance into v_balance_after from public.account_balances where id = v_b;
    if v_balance_after <> v_balance_before then raise exception '(1) pairing changed B balance: % -> %', v_balance_before, v_balance_after; end if;

    -- ---------------------------------------------------------------- (2) undo deletes what the import created and restores the paired row
    perform public.rollback_import_batch(v_batch);
    if not exists (select 1 from public.transactions where id = v_x and transfer_group_id is null and category_id = v_cat) then
        raise exception '(2) paired row not restored with its category';
    end if;
    if exists (select 1 from public.transactions where account_id = v_c and type = 'income') then raise exception '(2) created leg not deleted'; end if;
    if exists (select 1 from public.transactions where import_batch_id = v_batch) then raise exception '(2) imported rows not deleted'; end if;

    -- ---------------------------------------------------------------- (3) invalid pairings are refused before anything is written
    insert into public.transaction_import_batches (household_id, account_id, created_by, source_file_name, total_rows, mapping)
    values (v_hh, v_a, v_user, 'bad.pdf', 2, '{}') returning id into v_batch2;
    perform pg_temp.expect_error(format('select public.import_statement_batch(%L, %L, null)', v_batch2,
        jsonb_build_array(pg_temp.row(2, 'Wrong amount', 99, 'expense', jsonb_build_object('pair_transaction_id', v_x)))), 'invalid_row', '(3) amount differs');
    perform pg_temp.expect_error(format('select public.import_statement_batch(%L, %L, null)', v_batch2,
        jsonb_build_array(pg_temp.row(2, 'Same direction', 100, 'income', jsonb_build_object('pair_transaction_id', v_x)))), 'invalid_row', '(3) same direction');
    perform pg_temp.expect_error(format('select public.import_statement_batch(%L, %L, null)', v_batch2,
        jsonb_build_array(pg_temp.row(2, 'Foreign account', 5, 'expense', jsonb_build_object('counterpart_account_id', v_theirs)))), 'invalid_row', '(3) other household account');
    perform pg_temp.expect_error(format('select public.import_statement_batch(%L, %L, null)', v_batch2,
        jsonb_build_array(pg_temp.row(2, 'To itself', 5, 'expense', jsonb_build_object('counterpart_account_id', v_a)))), 'invalid_row', '(3) same account');
    perform pg_temp.expect_error(format('select public.import_statement_batch(%L, %L, null)', v_batch2,
        jsonb_build_array(pg_temp.row(2, 'Twice a', 100, 'expense', jsonb_build_object('pair_transaction_id', v_x)),
                          pg_temp.row(3, 'Twice b', 100, 'expense', jsonb_build_object('pair_transaction_id', v_x)))), 'invalid_row', '(3) one row paired twice');
    if exists (select 1 from public.transactions where import_batch_id = v_batch2) then raise exception '(3) refused import wrote rows'; end if;

    -- ---------------------------------------------------------------- (4) pair_as_transfer in Activity, then unpair
    v_group := public.pair_as_transfer(v_y, v_z, null);
    if (select count(*) from public.transactions where transfer_group_id = v_group) <> 2 then raise exception '(4) not paired'; end if;
    perform pg_temp.expect_error(format('select public.pair_as_transfer(%L, %L, null)', v_y, v_z), 'already_transfer', '(4) pair twice');
    perform public.unpair_transfer(v_group);
    if exists (select 1 from public.transactions where id in (v_y, v_z) and transfer_group_id is not null) then raise exception '(4) not unpaired'; end if;

    -- a missing leg created on another account
    v_group := public.pair_as_transfer(v_y, null, v_a);
    if (select count(*) from public.transactions where transfer_group_id = v_group and account_id = v_a and type = 'income' and amount = 40) <> 1 then
        raise exception '(4) missing leg not created';
    end if;

    perform pg_temp.expect_error(format('select public.pair_as_transfer(%L, %L, %L)', v_x, v_z, v_a), 'invalid_counterpart', '(4) both counterpart kinds');
    perform pg_temp.expect_error(format('select public.pair_as_transfer(%L, %L, null)', v_x, v_z), 'invalid_counterpart', '(4) same direction');

    -- a split expense can't become a transfer leg
    set local role postgres;
    insert into public.transactions (household_id, account_id, title, amount, type, transaction_date, created_by, is_split)
    values (v_hh, v_a, 'Split', 10, 'expense', '2026-12-10', v_user, true) returning id into v_split;
    insert into public.transaction_allocations (household_id, transaction_id, source_type, account_id, amount)
    values (v_hh, v_split, 'account', v_a, 5), (v_hh, v_split, 'account', v_c, 5);
    set local role authenticated;
    perform pg_temp.expect_error(format('select public.pair_as_transfer(%L, null, %L)', v_split, v_b), 'split_transaction', '(4) split');

    -- ---------------------------------------------------------------- (5) another household
    set local role postgres;
    perform set_config('request.jwt.claim.sub', v_other::text, true);
    perform set_config('request.jwt.claims', json_build_object('sub', v_other, 'role', 'authenticated')::text, true);
    set local role authenticated;
    perform pg_temp.expect_error(format('select public.pair_as_transfer(%L, null, %L)', v_x, v_theirs), 'not_authorized', '(5) foreign pair');
    perform pg_temp.expect_error(format('select public.unpair_transfer(%L)', v_group), 'not_authorized', '(5) foreign unpair');

    raise notice 'transfer_pairing: all checks passed';
end;
$$;

rollback;
