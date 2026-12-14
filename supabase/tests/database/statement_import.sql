-- Regression test for public.import_statement_batch and public.rollback_import_batch
-- (bank statement import: atomic import with ETF transfer pairs, idempotent retry,
-- NULL-safe row validation, and an undo that refuses once the user changed anything).
--
-- Builds its own users/households/accounts and rolls everything back, like
-- transaction_funding.sql. Everything runs in one database transaction, so now()
-- never moves: "time passing after an import" is simulated by back-dating the
-- batch and its rows (see pg_temp.backdate_batch).

begin;

-- Calls import_statement_batch and requires it to fail (optionally with an exact message).
create function pg_temp.expect_import_error(p_batch uuid, p_rows jsonb, p_inv uuid, p_label text, p_expected text default null)
returns void language plpgsql as $$
begin
    perform public.import_statement_batch(p_batch, p_rows, p_inv);
    raise exception 'expected failure: %', p_label;
exception when others then
    if sqlerrm like 'expected failure%' then raise exception '%', sqlerrm; end if;
    if p_expected is not null and sqlerrm <> p_expected then
        raise exception '% failed with "%", expected "%"', p_label, sqlerrm, p_expected;
    end if;
end;
$$;

-- Pretends the batch was imported an hour ago (rows and completed_at), so later edits look later.
create function pg_temp.backdate_batch(p_batch uuid) returns void language plpgsql security definer as $$
begin
    alter table public.transactions disable trigger set_transactions_updated_at;
    update public.transactions set updated_at = now() - interval '1 hour'
     where import_batch_id = p_batch
        or transfer_group_id in (select transfer_group_id from public.transactions where import_batch_id = p_batch and transfer_group_id is not null);
    alter table public.transactions enable trigger set_transactions_updated_at;
    update public.transaction_import_batches set completed_at = now() - interval '1 hour' where id = p_batch;
end;
$$;

do $$
declare
    v_user uuid := gen_random_uuid();
    v_user2 uuid := gen_random_uuid();
    v_hh uuid; v_hh2 uuid;
    v_tr uuid; v_inv uuid; v_inv_archived uuid; v_acc2 uuid;
    v_cat uuid; v_cat_archived uuid; v_cat2 uuid; v_tag uuid;
    v_b1 uuid; v_b2 uuid; v_bad uuid; v_b3 uuid;
    v_result int; v_count int; v_before int;
    v_tx uuid; v_group uuid;
    v_leg_tr public.transactions%rowtype; v_leg_inv public.transactions%rowtype;
    v_manual_group uuid; v_unrelated uuid;
    v_error text;
    v_row_expense jsonb; v_row_buy jsonb;
begin
    -- ---------------------------------------------------------------- fixture (as postgres)
    insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, created_at, updated_at,
        raw_app_meta_data, raw_user_meta_data, is_super_admin, confirmation_token, recovery_token, email_change_token_new, email_change)
    values ('00000000-0000-0000-0000-000000000000', v_user, 'authenticated', 'authenticated', 'statement-import-test@example.com',
        crypt('password123', gen_salt('bf')), now(), now(), now(), '{"provider":"email","providers":["email"]}', '{}', false, '', '', '', ''),
           ('00000000-0000-0000-0000-000000000000', v_user2, 'authenticated', 'authenticated', 'statement-import-other@example.com',
        crypt('password123', gen_salt('bf')), now(), now(), now(), '{"provider":"email","providers":["email"]}', '{}', false, '', '', '', '');
    insert into public.profiles (id, email, full_name) values (v_user, 'statement-import-test@example.com', 'Import Test') on conflict (id) do nothing;
    insert into public.profiles (id, email, full_name) values (v_user2, 'statement-import-other@example.com', 'Other') on conflict (id) do nothing;

    insert into public.households (name, owner_id) values ('Import Test', v_user) returning id into v_hh;
    insert into public.household_members (household_id, user_id, role, status) values (v_hh, v_user, 'owner', 'accepted');
    insert into public.households (name, owner_id) values ('Other household', v_user2) returning id into v_hh2;
    insert into public.household_members (household_id, user_id, role, status) values (v_hh2, v_user2, 'owner', 'accepted');

    insert into public.accounts (household_id, name, type, currency) values (v_hh, 'Trade Republic', 'bank', 'EUR') returning id into v_tr;
    insert into public.accounts (household_id, name, type, currency) values (v_hh, 'ETFs', 'investment', 'EUR') returning id into v_inv;
    insert into public.accounts (household_id, name, type, currency, is_archived) values (v_hh, 'Old ETFs', 'investment', 'EUR', true) returning id into v_inv_archived;
    insert into public.accounts (household_id, name, type, currency) values (v_hh2, 'Other bank', 'bank', 'EUR') returning id into v_acc2;
    insert into public.categories (household_id, name, type) values (v_hh, 'Import test groceries', 'expense') returning id into v_cat;
    insert into public.categories (household_id, name, type, is_archived) values (v_hh, 'Import test old', 'expense', true) returning id into v_cat_archived;
    insert into public.categories (household_id, name, type) values (v_hh2, 'Import test theirs', 'expense') returning id into v_cat2;
    insert into public.transaction_tags (household_id, name, created_by) values (v_hh, 'checked', v_user) returning id into v_tag;

    perform set_config('request.jwt.claim.sub', v_user::text, true);
    perform set_config('request.jwt.claims', json_build_object('sub', v_user, 'role', 'authenticated')::text, true);
    set local role authenticated;

    v_row_expense := jsonb_build_object('source_row', 2, 'fingerprint', 'tr|2026-12-06|5.07|expense|lidl agradece|18331.16', 'title', 'LIDL AGRADECE',
        'notes', null, 'amount', 5.07, 'type', 'expense', 'transaction_date', '2026-12-06', 'category_id', v_cat, 'investment', false);
    v_row_buy := jsonb_build_object('source_row', 3, 'fingerprint', 'tr|2026-12-02|50.00|expense|savings plan|18218.69', 'title', 'Savings plan execution',
        'notes', null, 'amount', 50.00, 'type', 'expense', 'transaction_date', '2026-12-02', 'category_id', null, 'investment', true);

    insert into public.transaction_import_batches (household_id, account_id, created_by, source_file_name, total_rows, mapping)
    values (v_hh, v_tr, v_user, 'Extrato_de_conta.pdf', 2, '{"parser":"trade_republic","parserVersion":1}') returning id into v_b1;

    -- ---------------------------------------------------------------- (1) import + (7) pair consistency
    v_result := public.import_statement_batch(v_b1, jsonb_build_array(v_row_expense, v_row_buy), v_inv);
    if v_result <> 2 then raise exception '(1) expected 2 imported rows, got %', v_result; end if;
    select count(*) into v_count from public.transactions where household_id = v_hh;
    if v_count <> 3 then raise exception '(1) expected 3 transaction rows, got %', v_count; end if;
    if (select count(*) from public.transactions where account_id = v_tr) <> 2 then raise exception '(1) expected 2 rows on TR'; end if;
    if not exists (select 1 from public.transaction_import_batches where id = v_b1 and status = 'completed' and imported_rows = 2 and skipped_rows = 0) then
        raise exception '(1) batch not completed with imported_rows = 2';
    end if;
    if (select transaction_date from public.transactions where import_fingerprint = v_row_expense->>'fingerprint') <> '2026-12-06 00:00:00+00'::timestamptz then
        raise exception '(1) statement date not stored as midnight UTC';
    end if;
    if (select category_id from public.transactions where import_fingerprint = v_row_expense->>'fingerprint') is distinct from v_cat then
        raise exception '(1) category not stored';
    end if;
    select * into v_leg_tr from public.transactions where import_fingerprint = v_row_buy->>'fingerprint';
    select * into v_leg_inv from public.transactions where account_id = v_inv;
    if v_leg_tr.transfer_group_id is null or v_leg_tr.transfer_group_id is distinct from v_leg_inv.transfer_group_id then
        raise exception '(7) ETF legs do not share a transfer group';
    end if;
    if v_leg_tr.type <> 'expense' or v_leg_inv.type <> 'income' or v_leg_tr.amount <> v_leg_inv.amount then
        raise exception '(7) ETF legs not opposite/equal: % % / % %', v_leg_tr.type, v_leg_tr.amount, v_leg_inv.type, v_leg_inv.amount;
    end if;
    if v_leg_inv.import_batch_id is not null or v_leg_inv.import_fingerprint is not null or v_leg_inv.category_id is not null then
        raise exception '(7) counterpart leg must have no provenance and no category';
    end if;

    -- ---------------------------------------------------------------- (2) retry on the completed batch
    v_result := public.import_statement_batch(v_b1, jsonb_build_array(v_row_expense, v_row_buy), v_inv);
    if v_result <> 2 then raise exception '(2) retry should return 2, got %', v_result; end if;
    if (select count(*) from public.transactions where household_id = v_hh) <> 3 then raise exception '(2) retry inserted rows'; end if;

    -- ---------------------------------------------------------------- (10) cross-batch idempotency
    insert into public.transaction_import_batches (household_id, account_id, created_by, source_file_name, total_rows, mapping)
    values (v_hh, v_tr, v_user, 'again.pdf', 1, '{}') returning id into v_b2;
    perform pg_temp.expect_import_error(v_b2, jsonb_build_array(v_row_expense), null, '(10) already imported fingerprint', 'already_imported');
    if (select count(*) from public.transactions where household_id = v_hh) <> 3 then raise exception '(10) rows inserted despite already_imported'; end if;

    -- ---------------------------------------------------------------- (3), (6), (9) validation on a fresh preview batch
    insert into public.transaction_import_batches (household_id, account_id, created_by, source_file_name, total_rows, mapping)
    values (v_hh, v_tr, v_user, 'bad.pdf', 2, '{}') returning id into v_bad;
    v_row_expense := v_row_expense || jsonb_build_object('fingerprint', 'fresh-1');
    v_row_buy := v_row_buy || jsonb_build_object('fingerprint', 'fresh-2');
    perform pg_temp.expect_import_error(v_bad, jsonb_build_array(v_row_buy), null, '(3) investment without account');
    perform pg_temp.expect_import_error(v_bad, jsonb_build_array(v_row_buy), v_tr, '(3) investment account = statement account');
    perform pg_temp.expect_import_error(v_bad, jsonb_build_array(v_row_buy), v_acc2, '(3) investment account from another household');
    perform pg_temp.expect_import_error(v_bad, jsonb_build_array(v_row_buy), v_inv_archived, '(6) archived investment account');
    perform pg_temp.expect_import_error(v_bad, jsonb_build_array(v_row_expense || jsonb_build_object('category_id', v_cat2)), null, '(6) category from another household', 'invalid_row');
    perform pg_temp.expect_import_error(v_bad, jsonb_build_array(v_row_expense || jsonb_build_object('category_id', v_cat_archived)), null, '(9) archived category', 'invalid_row');
    perform pg_temp.expect_import_error(v_bad, jsonb_build_array(v_row_expense || jsonb_build_object('amount', 0)), null, '(6) amount 0', 'invalid_row');
    perform pg_temp.expect_import_error(v_bad, jsonb_build_array(v_row_expense || jsonb_build_object('amount', -1)), null, '(6) negative amount', 'invalid_row');
    perform pg_temp.expect_import_error(v_bad, jsonb_build_array(v_row_expense, v_row_expense || jsonb_build_object('fingerprint', 'fresh-3')), null, '(6) duplicate source_row', 'invalid_row');
    perform pg_temp.expect_import_error(v_bad, jsonb_build_array(v_row_expense || jsonb_build_object('source_row', 1)), null, '(6) source_row 1', 'invalid_row');
    perform pg_temp.expect_import_error(v_bad, jsonb_build_array(v_row_expense || jsonb_build_object('source_row', 4)), null, '(9) source_row total_rows + 2', 'invalid_row');
    perform pg_temp.expect_import_error(v_bad, jsonb_build_array(v_row_expense, v_row_buy, v_row_expense || jsonb_build_object('source_row', 3, 'fingerprint', 'x')), v_inv, '(6) more rows than total_rows', 'invalid_rows');
    perform pg_temp.expect_import_error(v_bad, '{}'::jsonb, null, '(6) p_rows object', 'invalid_rows');
    perform pg_temp.expect_import_error(v_bad, 'null'::jsonb, null, '(9) p_rows json null', 'invalid_rows');
    perform pg_temp.expect_import_error(v_bad, '[]'::jsonb, null, '(9) p_rows empty', 'invalid_rows');
    perform pg_temp.expect_import_error(v_bad, jsonb_build_array(v_row_expense - 'amount'), null, '(9) amount missing', 'invalid_row');
    perform pg_temp.expect_import_error(v_bad, jsonb_build_array(v_row_expense || jsonb_build_object('amount', '5.07')), null, '(9) amount as string', 'invalid_row');
    perform pg_temp.expect_import_error(v_bad, jsonb_build_array(v_row_expense - 'type'), null, '(9) type missing', 'invalid_row');
    perform pg_temp.expect_import_error(v_bad, jsonb_build_array(v_row_expense || jsonb_build_object('type', 'transfer')), null, '(9) type transfer', 'invalid_row');
    perform pg_temp.expect_import_error(v_bad, jsonb_build_array(v_row_expense || jsonb_build_object('investment', null)), null, '(9) investment null', 'invalid_row');
    perform pg_temp.expect_import_error(v_bad, jsonb_build_array(v_row_expense || jsonb_build_object('title', '   ')), null, '(9) blank title', 'invalid_row');
    perform pg_temp.expect_import_error(v_bad, jsonb_build_array(v_row_expense - 'fingerprint'), null, '(9) fingerprint missing', 'invalid_row');
    perform pg_temp.expect_import_error(v_bad, jsonb_build_array(v_row_expense || jsonb_build_object('transaction_date', '2026-02-31')), null, '(9) impossible date', 'invalid_row');
    perform pg_temp.expect_import_error(v_bad, jsonb_build_array(v_row_expense || jsonb_build_object('category_id', 'not-a-uuid')), null, '(9) category not a uuid', 'invalid_row');
    if (select count(*) from public.transactions where household_id = v_hh) <> 3 then raise exception '(6/9) failed calls inserted rows'; end if;
    if (select status from public.transaction_import_batches where id = v_bad) <> 'preview' then raise exception '(6/9) failed calls changed the batch'; end if;

    -- ---------------------------------------------------------------- (12) an unrelated manual transfer to the same investment account
    v_manual_group := public.create_transfer(p_household_id => v_hh, p_from_account_id => v_tr, p_to_account_id => v_inv, p_amount => 10.00,
        p_title => 'Manual top-up', p_notes => '', p_transaction_date => now(), p_created_by => v_user, p_category_id => null::uuid,
        p_monthly_budget_run_id => null::uuid, p_generated_by_rule_id => null::uuid, p_budget_section => null::public.monthly_budget_section);

    -- ---------------------------------------------------------------- (5) undo refused after later changes
    perform pg_temp.backdate_batch(v_b1);
    update public.transactions set title = 'LIDL (edited)' where import_fingerprint = 'tr|2026-12-06|5.07|expense|lidl agradece|18331.16';
    v_error := null;
    begin perform public.rollback_import_batch(v_b1); exception when others then v_error := sqlerrm; end;
    if v_error is distinct from 'import_batch_modified' then raise exception '(5a) edited row: expected import_batch_modified, got %', v_error; end if;
    perform pg_temp.backdate_batch(v_b1);

    select id into v_tx from public.transactions where import_fingerprint = 'tr|2026-12-06|5.07|expense|lidl agradece|18331.16';
    insert into public.transaction_tag_assignments (household_id, transaction_id, tag_id) values (v_hh, v_tx, v_tag);
    v_error := null;
    begin perform public.rollback_import_batch(v_b1); exception when others then v_error := sqlerrm; end;
    if v_error is distinct from 'import_batch_modified' then raise exception '(5b) tagged row: expected import_batch_modified, got %', v_error; end if;
    if not exists (select 1 from public.transaction_tag_assignments where transaction_id = v_tx) then raise exception '(5b) tag lost by a refused undo'; end if;
    delete from public.transaction_tag_assignments where transaction_id = v_tx;
    if (select count(*) from public.transactions where household_id = v_hh) <> 5 then raise exception '(5) a refused undo deleted rows'; end if;

    -- ---------------------------------------------------------------- (4) undo + (12) manual transfer survives
    v_result := public.rollback_import_batch(v_b1);
    if v_result <> 3 then raise exception '(4) expected 3 deleted rows, got %', v_result; end if;
    if exists (select 1 from public.transactions where import_batch_id = v_b1) then raise exception '(4) provenance rows left'; end if;
    if exists (select 1 from public.transactions where transfer_group_id = v_leg_tr.transfer_group_id) then raise exception '(4) ETF transfer legs left'; end if;
    if (select count(*) from public.transactions where transfer_group_id = v_manual_group) <> 2 then raise exception '(12) manual transfer legs deleted'; end if;
    if not exists (select 1 from public.transaction_import_batches where id = v_b1 and status = 'rolled_back' and rolled_back_at is not null) then
        raise exception '(4) batch not marked rolled_back';
    end if;
    v_error := null;
    begin perform public.rollback_import_batch(v_b1); exception when others then v_error := sqlerrm; end;
    if v_error is null then raise exception '(4) second rollback accepted'; end if;
    perform pg_temp.expect_import_error(v_b1, jsonb_build_array(v_row_expense), null, '(2) import on a rolled_back batch');

    -- ---------------------------------------------------------------- (8) ETF buy + sale, (11) undo right after import
    insert into public.transactions (household_id, account_id, title, amount, type, created_by)
    values (v_hh, v_inv, 'Dividend', 3.00, 'income', v_user) returning id into v_unrelated;
    insert into public.transaction_import_batches (household_id, account_id, created_by, source_file_name, total_rows, mapping)
    values (v_hh, v_tr, v_user, 'sale.pdf', 2, '{}') returning id into v_b3;
    v_result := public.import_statement_batch(v_b3, jsonb_build_array(
        v_row_buy || jsonb_build_object('source_row', 2, 'fingerprint', 'buy'),
        v_row_buy || jsonb_build_object('source_row', 3, 'fingerprint', 'sale', 'type', 'income', 'amount', 20.00)), v_inv);
    if v_result <> 2 then raise exception '(8) expected 2 imported rows, got %', v_result; end if;
    select * into v_leg_tr from public.transactions where import_fingerprint = 'sale';
    select * into v_leg_inv from public.transactions where transfer_group_id = v_leg_tr.transfer_group_id and id <> v_leg_tr.id;
    if v_leg_tr.type <> 'income' or v_leg_tr.account_id <> v_tr or v_leg_inv.type <> 'expense' or v_leg_inv.account_id <> v_inv then
        raise exception '(8) sale legs wrong: TR % on %, counterpart % on %', v_leg_tr.type, v_leg_tr.account_id, v_leg_inv.type, v_leg_inv.account_id;
    end if;
    v_result := public.rollback_import_batch(v_b3); -- (11) fresh rows are not "modified"
    if v_result <> 4 then raise exception '(8) expected 4 deleted rows, got %', v_result; end if;
    if not exists (select 1 from public.transactions where id = v_unrelated) then raise exception '(8) unrelated investment transaction deleted'; end if;
    if (select count(*) from public.transactions where transfer_group_id = v_manual_group) <> 2 then raise exception '(8) manual transfer legs deleted'; end if;

    raise notice 'statement_import: all checks passed';
end;
$$;

rollback;
