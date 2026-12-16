-- Regression test for public.notification_account_mappings (automatic tracking):
-- private to the person who set it, only to their own or shared active accounts,
-- account_ref limited to '' or exactly 4 digits, and one row per key (upsert).
--
-- Builds its own users/households/accounts and rolls everything back, like notes_rls.sql.

begin;

do $$
declare
    v_a uuid := gen_random_uuid();
    v_b uuid := gen_random_uuid();
    v_c uuid := gen_random_uuid();
    v_user uuid;
    v_hh1 uuid; v_hh2 uuid;
    v_shared uuid; v_a_own uuid; v_b_own uuid; v_archived uuid; v_other_hh uuid;
    v_count int;
    v_caught text;
begin
    -- ------------------------------------------------------------ fixtures (superuser, bypasses RLS)
    foreach v_user in array array[v_a, v_b, v_c] loop
        insert into auth.users (
            instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, created_at, updated_at,
            raw_app_meta_data, raw_user_meta_data, is_super_admin, confirmation_token, recovery_token, email_change_token_new, email_change
        ) values (
            '00000000-0000-0000-0000-000000000000', v_user, 'authenticated', 'authenticated',
            'capture-test-' || v_user || '@example.com', crypt('password123', gen_salt('bf')), now(), now(), now(),
            '{"provider":"email","providers":["email"]}', '{}', false, '', '', '', ''
        );
        insert into public.profiles (id, email, full_name)
        values (v_user, 'capture-test-' || v_user || '@example.com', 'Capture Test User') on conflict (id) do nothing;
    end loop;

    insert into public.households (name, owner_id) values ('Capture Test 1', v_a) returning id into v_hh1;
    insert into public.households (name, owner_id) values ('Capture Test 2', v_c) returning id into v_hh2;
    insert into public.household_members (household_id, user_id, role, status)
    values (v_hh1, v_a, 'owner', 'accepted'), (v_hh1, v_b, 'member', 'accepted'), (v_hh2, v_c, 'owner', 'accepted');

    insert into public.accounts (household_id, name, type, currency) values (v_hh1, 'Shared', 'bank', 'EUR') returning id into v_shared;
    insert into public.accounts (household_id, owner_profile_id, name, type, currency) values (v_hh1, v_a, 'A own', 'bank', 'EUR') returning id into v_a_own;
    insert into public.accounts (household_id, owner_profile_id, name, type, currency) values (v_hh1, v_b, 'B own', 'bank', 'EUR') returning id into v_b_own;
    insert into public.accounts (household_id, name, type, currency, is_archived) values (v_hh1, 'Old', 'bank', 'EUR', true) returning id into v_archived;
    insert into public.accounts (household_id, name, type, currency) values (v_hh2, 'Theirs', 'bank', 'EUR') returning id into v_other_hh;

    -- ------------------------------------------------------------ 1. A maps to a shared account and to their own
    perform set_config('request.jwt.claim.sub', v_a::text, true);
    perform set_config('request.jwt.claims', json_build_object('sub', v_a, 'role', 'authenticated')::text, true);
    set local role authenticated;

    insert into public.notification_account_mappings (household_id, package_name, account_ref, account_id)
    values (v_hh1, 'pt.bank', '9161', v_shared), (v_hh1, 'pt.bank', '', v_a_own);
    select count(*) into v_count from public.notification_account_mappings where profile_id = v_a;
    if v_count <> 2 then raise exception 'A should see 2 own mappings, got %', v_count; end if;

    -- ------------------------------------------------------------ 2. the same key upserts instead of duplicating
    insert into public.notification_account_mappings (household_id, package_name, account_ref, account_id)
    values (v_hh1, 'pt.bank', '9161', v_a_own)
    on conflict (household_id, profile_id, package_name, account_ref) do update set account_id = excluded.account_id;
    select count(*) into v_count from public.notification_account_mappings where account_ref = '9161' and account_id = v_a_own;
    if v_count <> 1 then raise exception 'Upsert should update the existing 9161 mapping, got % rows', v_count; end if;

    -- ------------------------------------------------------------ 3. refused targets
    v_caught := null;
    begin
        insert into public.notification_account_mappings (household_id, package_name, account_id) values (v_hh1, 'pt.other', v_b_own);
    exception when insufficient_privilege then v_caught := 'ok'; end;
    if v_caught is null then raise exception 'A could map to B''s personal account'; end if;

    v_caught := null;
    begin
        insert into public.notification_account_mappings (household_id, package_name, account_id) values (v_hh1, 'pt.other', v_archived);
    exception when insufficient_privilege then v_caught := 'ok'; end;
    if v_caught is null then raise exception 'A could map to an archived account'; end if;

    v_caught := null;
    begin
        insert into public.notification_account_mappings (household_id, package_name, account_id) values (v_hh2, 'pt.other', v_other_hh);
    exception when insufficient_privilege then v_caught := 'ok'; end;
    if v_caught is null then raise exception 'A could map in a household they do not belong to'; end if;

    v_caught := null;
    begin
        insert into public.notification_account_mappings (household_id, package_name, account_ref, account_id) values (v_hh1, 'pt.other', '12345678901', v_shared);
    exception when check_violation then v_caught := 'ok'; end;
    if v_caught is null then raise exception 'A full account number was accepted in account_ref'; end if;

    v_caught := null;
    begin
        insert into public.notification_account_mappings (household_id, profile_id, package_name, account_id) values (v_hh1, v_b, 'pt.forged', v_shared);
    exception when insufficient_privilege then v_caught := 'ok'; end;
    if v_caught is null then raise exception 'A could create a mapping on behalf of B'; end if;

    -- moving an existing mapping to B's account is refused as well
    v_caught := null;
    begin
        update public.notification_account_mappings set account_id = v_b_own where account_ref = '';
    exception when insufficient_privilege then v_caught := 'ok'; end;
    if v_caught is null then raise exception 'A could move a mapping to B''s personal account'; end if;

    -- ------------------------------------------------------------ 4. B and C cannot see, change or delete A's mappings
    perform set_config('request.jwt.claim.sub', v_b::text, true);
    perform set_config('request.jwt.claims', json_build_object('sub', v_b, 'role', 'authenticated')::text, true);
    select count(*) into v_count from public.notification_account_mappings;
    if v_count <> 0 then raise exception 'B can see % of A''s mappings', v_count; end if;
    update public.notification_account_mappings set account_id = v_shared;
    get diagnostics v_count = row_count;
    if v_count <> 0 then raise exception 'B updated % of A''s mappings', v_count; end if;
    delete from public.notification_account_mappings;
    get diagnostics v_count = row_count;
    if v_count <> 0 then raise exception 'B deleted % of A''s mappings', v_count; end if;

    perform set_config('request.jwt.claim.sub', v_c::text, true);
    perform set_config('request.jwt.claims', json_build_object('sub', v_c, 'role', 'authenticated')::text, true);
    select count(*) into v_count from public.notification_account_mappings;
    if v_count <> 0 then raise exception 'C (other household) can see % mappings', v_count; end if;

    -- ------------------------------------------------------------ 5. archiving is not retroactive; deleting the account cascades
    set local role postgres;
    delete from public.accounts where id = v_a_own;
    select count(*) into v_count from public.notification_account_mappings where profile_id = v_a;
    if v_count <> 0 then raise exception 'Mappings to a deleted account should be removed, % left', v_count; end if;

    raise notice 'notification_capture.sql: all checks passed';
end;
$$;

rollback;
