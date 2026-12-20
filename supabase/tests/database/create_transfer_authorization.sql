-- Regression test for public.create_transfer authorization
-- (migration 20261218160000_create_transfer_authorization.sql).
--
-- Before the fix, all three overloads were SECURITY DEFINER with no membership or
-- account checks, so any signed-in user could write transfer legs into another
-- household with a forged created_by. Builds its own users/households/accounts and
-- rolls everything back, like statement_import.sql.

begin;

-- Calls the 12-argument create_transfer and requires it to fail with p_expected.
create function pg_temp.expect_transfer_error(
    p_hh uuid, p_from uuid, p_to uuid, p_created_by uuid, p_label text, p_expected text,
    p_category uuid default null, p_run uuid default null, p_rule uuid default null)
returns void language plpgsql as $$
begin
    perform public.create_transfer(p_household_id => p_hh, p_from_account_id => p_from, p_to_account_id => p_to,
        p_amount => 10.00, p_title => 'test', p_notes => '', p_transaction_date => now(), p_created_by => p_created_by,
        p_category_id => p_category, p_monthly_budget_run_id => p_run, p_generated_by_rule_id => p_rule,
        p_budget_section => null::public.monthly_budget_section);
    raise exception 'expected failure: %', p_label;
exception when others then
    if sqlerrm like 'expected failure%' then raise exception '%', sqlerrm; end if;
    if sqlerrm <> p_expected then
        raise exception '% failed with "%", expected "%"', p_label, sqlerrm, p_expected;
    end if;
end;
$$;

do $$
declare
    v_user uuid := gen_random_uuid();
    v_attacker uuid := gen_random_uuid();
    v_hh uuid; v_hh2 uuid;
    v_a uuid; v_b uuid; v_theirs uuid;
    v_cat_theirs uuid; v_config_theirs uuid; v_run_theirs uuid;
    v_group uuid;
    v_creators uuid[];
    v_before int;
begin
    -- ---------------------------------------------------------------- fixture (as postgres)
    insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, created_at, updated_at,
        raw_app_meta_data, raw_user_meta_data, is_super_admin, confirmation_token, recovery_token, email_change_token_new, email_change)
    values ('00000000-0000-0000-0000-000000000000', v_user, 'authenticated', 'authenticated', 'create-transfer-owner@example.com',
        crypt('password123', gen_salt('bf')), now(), now(), now(), '{"provider":"email","providers":["email"]}', '{}', false, '', '', '', ''),
           ('00000000-0000-0000-0000-000000000000', v_attacker, 'authenticated', 'authenticated', 'create-transfer-attacker@example.com',
        crypt('password123', gen_salt('bf')), now(), now(), now(), '{"provider":"email","providers":["email"]}', '{}', false, '', '', '', '');
    insert into public.profiles (id, email, full_name) values (v_user, 'create-transfer-owner@example.com', 'Owner') on conflict (id) do nothing;
    insert into public.profiles (id, email, full_name) values (v_attacker, 'create-transfer-attacker@example.com', 'Attacker') on conflict (id) do nothing;

    insert into public.households (name, owner_id) values ('Victim household', v_user) returning id into v_hh;
    insert into public.household_members (household_id, user_id, role, status) values (v_hh, v_user, 'owner', 'accepted');
    insert into public.households (name, owner_id) values ('Attacker household', v_attacker) returning id into v_hh2;
    insert into public.household_members (household_id, user_id, role, status) values (v_hh2, v_attacker, 'owner', 'accepted');

    insert into public.accounts (household_id, name, type, currency) values (v_hh, 'Current', 'bank', 'EUR') returning id into v_a;
    insert into public.accounts (household_id, name, type, currency) values (v_hh, 'Savings', 'savings', 'EUR') returning id into v_b;
    insert into public.accounts (household_id, name, type, currency) values (v_hh2, 'Attacker bank', 'bank', 'EUR') returning id into v_theirs;
    insert into public.categories (household_id, name, type) values (v_hh2, 'Attacker transfers', 'account') returning id into v_cat_theirs;
    insert into public.budget_configs (household_id, name) values (v_hh2, 'Attacker budget') returning id into v_config_theirs;
    insert into public.monthly_budget_runs (household_id, budget_config_id, month)
        values (v_hh2, v_config_theirs, date '2026-12-01') returning id into v_run_theirs;

    -- ---------------------------------------------------------------- (1) attacker cannot write into the victim household
    perform set_config('request.jwt.claim.sub', v_attacker::text, true);
    perform set_config('request.jwt.claims', json_build_object('sub', v_attacker, 'role', 'authenticated')::text, true);
    set local role authenticated;

    perform pg_temp.expect_transfer_error(v_hh, v_a, v_b, v_user, '(1) non-member, forged created_by', 'Not authorized for this household');

    -- The 8- and 9-argument overloads can't be called on their own: with defaults on
    -- the longer ones, an 8- or 9-argument call is "not unique" in Postgres. They
    -- delegate to the guarded 12-argument overload anyway.

    -- (2) a member of their own household still cannot use the victim's accounts
    perform pg_temp.expect_transfer_error(v_hh2, v_theirs, v_a, v_attacker, '(2) foreign destination account', 'Transfer accounts are invalid for this household');

    -- ---------------------------------------------------------------- (3) anonymous caller refused
    set local role postgres;
    perform set_config('request.jwt.claim.sub', '', true);
    perform set_config('request.jwt.claims', '{"role":"anon"}', true);
    set local role anon;
    -- Refused either by the function or, where anon has no EXECUTE grant, before it runs.
    begin
        perform pg_temp.expect_transfer_error(v_hh, v_a, v_b, v_user, '(3) anonymous caller', 'Not authorized for this household');
    exception when others then
        if sqlerrm not like '%permission denied for function create_transfer%' then raise exception '%', sqlerrm; end if;
    end;

    -- ---------------------------------------------------------------- (4) the member: happy path and per-household checks
    set local role postgres;
    perform set_config('request.jwt.claim.sub', v_user::text, true);
    perform set_config('request.jwt.claims', json_build_object('sub', v_user, 'role', 'authenticated')::text, true);
    set local role authenticated;

    perform pg_temp.expect_transfer_error(v_hh, v_a, v_b, v_user, '(4a) category of another household', 'Transfer category is invalid for this household', p_category => v_cat_theirs);
    perform pg_temp.expect_transfer_error(v_hh, v_a, v_b, v_user, '(4b) budget run of another household', 'Monthly budget run is invalid for this household', p_run => v_run_theirs);
    perform pg_temp.expect_transfer_error(v_hh, v_a, v_a, v_user, '(4c) same account', 'Source and destination accounts must be different');

    -- created_by is the caller, whatever p_created_by says
    v_group := public.create_transfer(p_household_id => v_hh, p_from_account_id => v_a, p_to_account_id => v_b,
        p_amount => 25.50, p_title => 'Top-up', p_notes => '', p_transaction_date => now(), p_created_by => v_attacker,
        p_category_id => null::uuid, p_monthly_budget_run_id => null::uuid, p_generated_by_rule_id => null::uuid,
        p_budget_section => null::public.monthly_budget_section);

    select array_agg(distinct created_by) into v_creators from public.transactions where transfer_group_id = v_group;
    if v_creators is distinct from array[v_user] then raise exception '(4d) created_by not forced to caller: %', v_creators; end if;
    if (select count(*) from public.transactions where transfer_group_id = v_group) <> 2 then raise exception '(4e) expected two legs'; end if;

    -- ---------------------------------------------------------------- (5) nothing reached the victim household from the attacker
    set local role postgres;
    select count(*) into v_before from public.transactions where household_id = v_hh and created_by = v_attacker;
    if v_before <> 0 then raise exception '(5) attacker rows in victim household: %', v_before; end if;

    raise notice 'create_transfer_authorization: all checks passed';
end;
$$;

rollback;
