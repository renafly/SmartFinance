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

-- ============================================================ transaction_candidates
do $$
declare
    v_a uuid := gen_random_uuid();
    v_b uuid := gen_random_uuid();
    v_c uuid := gen_random_uuid();
    v_user uuid;
    v_hh1 uuid; v_hh2 uuid;
    v_shared uuid; v_a_own uuid; v_b_own uuid;
    v_on_shared uuid; v_on_a_own uuid; v_unmapped uuid;
    v_count int;
    v_caught text;
begin
    foreach v_user in array array[v_a, v_b, v_c] loop
        insert into auth.users (
            instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, created_at, updated_at,
            raw_app_meta_data, raw_user_meta_data, is_super_admin, confirmation_token, recovery_token, email_change_token_new, email_change
        ) values (
            '00000000-0000-0000-0000-000000000000', v_user, 'authenticated', 'authenticated',
            'candidates-test-' || v_user || '@example.com', crypt('password123', gen_salt('bf')), now(), now(), now(),
            '{"provider":"email","providers":["email"]}', '{}', false, '', '', '', ''
        );
        insert into public.profiles (id, email, full_name)
        values (v_user, 'candidates-test-' || v_user || '@example.com', 'Candidates Test User') on conflict (id) do nothing;
    end loop;
    insert into public.households (name, owner_id) values ('Candidates Test 1', v_a) returning id into v_hh1;
    insert into public.households (name, owner_id) values ('Candidates Test 2', v_c) returning id into v_hh2;
    insert into public.household_members (household_id, user_id, role, status)
    values (v_hh1, v_a, 'owner', 'accepted'), (v_hh1, v_b, 'member', 'accepted'), (v_hh2, v_c, 'owner', 'accepted');
    insert into public.accounts (household_id, name, type, currency) values (v_hh1, 'Shared', 'bank', 'EUR') returning id into v_shared;
    insert into public.accounts (household_id, owner_profile_id, name, type, currency) values (v_hh1, v_a, 'A own', 'bank', 'EUR') returning id into v_a_own;
    insert into public.accounts (household_id, owner_profile_id, name, type, currency) values (v_hh1, v_b, 'B own', 'bank', 'EUR') returning id into v_b_own;

    -- ------------------------------------------------------------ 1. A uploads three captures; re-uploading is a no-op
    perform set_config('request.jwt.claim.sub', v_a::text, true);
    perform set_config('request.jwt.claims', json_build_object('sub', v_a, 'role', 'authenticated')::text, true);
    set local role authenticated;

    insert into public.transaction_candidates
        (household_id, capture_id, parser_id, parser_version, package_name, account_ref, account_id, type, amount, currency, title, occurred_on, posted_at)
    values
        (v_hh1, 'k1|1', 'activobank', 1, 'pt.bank', '9161', v_shared, 'expense', 16.80, 'EUR', 'CANTINHO S JOSE', '2026-12-16', now()),
        (v_hh1, 'k2|2', 'activobank', 1, 'pt.bank', '9161', v_a_own,  'expense', 7.50,  'EUR', 'Pagamento',       '2026-12-16', now()),
        (v_hh1, 'k3|3', 'activobank', 1, 'pt.bank', '',     null,     'income',  5.00,  'EUR', 'Transferência',   '2026-12-16', now());
    insert into public.transaction_candidates
        (household_id, capture_id, parser_id, parser_version, package_name, type, amount, currency, title, occurred_on, posted_at)
    values (v_hh1, 'k1|1', 'activobank', 1, 'pt.bank', 'expense', 16.80, 'EUR', 'CANTINHO S JOSE', '2026-12-16', now())
    on conflict (household_id, created_by, capture_id) do nothing;
    select count(*) into v_count from public.transaction_candidates;
    if v_count <> 3 then raise exception 'A should have 3 candidates after a duplicate upload, got %', v_count; end if;
    select id into v_on_shared from public.transaction_candidates where capture_id = 'k1|1';
    select id into v_on_a_own from public.transaction_candidates where capture_id = 'k2|2';
    select id into v_unmapped from public.transaction_candidates where capture_id = 'k3|3';

    -- refused uploads: on B's personal account, as B, in another household, a full account number
    v_caught := null;
    begin
        insert into public.transaction_candidates (household_id, capture_id, parser_id, parser_version, package_name, account_id, type, amount, currency, title, occurred_on, posted_at)
        values (v_hh1, 'x|1', 'p', 1, 'pt.bank', v_b_own, 'expense', 1, 'EUR', 'X', '2026-12-16', now());
    exception when insufficient_privilege then v_caught := 'ok'; end;
    if v_caught is null then raise exception 'A uploaded a candidate on B''s personal account'; end if;
    v_caught := null;
    begin
        insert into public.transaction_candidates (household_id, created_by, capture_id, parser_id, parser_version, package_name, type, amount, currency, title, occurred_on, posted_at)
        values (v_hh1, v_b, 'x|2', 'p', 1, 'pt.bank', 'expense', 1, 'EUR', 'X', '2026-12-16', now());
    exception when insufficient_privilege then v_caught := 'ok'; end;
    if v_caught is null then raise exception 'A uploaded a candidate on behalf of B'; end if;
    v_caught := null;
    begin
        insert into public.transaction_candidates (household_id, capture_id, parser_id, parser_version, package_name, type, amount, currency, title, occurred_on, posted_at)
        values (v_hh2, 'x|3', 'p', 1, 'pt.bank', 'expense', 1, 'EUR', 'X', '2026-12-16', now());
    exception when insufficient_privilege then v_caught := 'ok'; end;
    if v_caught is null then raise exception 'A uploaded a candidate into another household'; end if;
    v_caught := null;
    begin
        insert into public.transaction_candidates (household_id, capture_id, parser_id, parser_version, package_name, account_ref, type, amount, currency, title, occurred_on, posted_at)
        values (v_hh1, 'x|4', 'p', 1, 'pt.bank', '12345678901', 'expense', 1, 'EUR', 'X', '2026-12-16', now());
    exception when check_violation then v_caught := 'ok'; end;
    if v_caught is null then raise exception 'A full account number was accepted in account_ref'; end if;

    -- the captured facts cannot be edited, only the review fields
    v_caught := null;
    begin
        update public.transaction_candidates set amount = 1 where id = v_on_shared;
    exception when insufficient_privilege then v_caught := 'ok'; end;
    if v_caught is null then raise exception 'A changed the captured amount'; end if;
    update public.transaction_candidates set category_cleared = true, description = 'Dinner' where id = v_on_shared;
    if not exists (select 1 from public.transaction_candidates where id = v_on_shared and description = 'Dinner' and title = 'CANTINHO S JOSE') then
        raise exception 'naming a payment should keep the captured title';
    end if;
    v_caught := null;
    begin
        update public.transaction_candidates set description = '  ' where id = v_on_shared;
    exception when check_violation then v_caught := 'ok'; end;
    if v_caught is null then raise exception 'a blank description was accepted'; end if;

    -- A may not file their own capture on B's personal account
    v_caught := null;
    begin
        update public.transaction_candidates set account_id = v_b_own where id = v_unmapped;
    exception when insufficient_privilege then v_caught := 'ok'; end;
    if v_caught is null then raise exception 'A moved a candidate to B''s personal account'; end if;

    -- ------------------------------------------------------------ 2. B sees and reviews everything that has an account
    perform set_config('request.jwt.claim.sub', v_b::text, true);
    perform set_config('request.jwt.claims', json_build_object('sub', v_b, 'role', 'authenticated')::text, true);
    select count(*) into v_count from public.transaction_candidates;
    if v_count <> 2 then raise exception 'B should see the 2 candidates with an account, saw %', v_count; end if;
    update public.transaction_candidates set status = 'dismissed' where id in (v_on_shared, v_on_a_own, v_unmapped);
    get diagnostics v_count = row_count;
    if v_count <> 2 then raise exception 'B should review the 2 candidates with an account, updated %', v_count; end if;
    v_caught := null;
    begin
        update public.transaction_candidates set account_id = v_b_own where id = v_on_shared;
    exception when insufficient_privilege then v_caught := 'ok'; end;
    if v_caught is null then raise exception 'B moved A''s candidate to another account'; end if;
    v_caught := null;
    begin
        update public.transaction_candidates set account_id = null where id = v_on_a_own;
    exception when insufficient_privilege then v_caught := 'ok'; end;
    if v_caught is null then raise exception 'B took the account off A''s candidate'; end if;
    delete from public.transaction_candidates where id = v_on_shared;
    get diagnostics v_count = row_count;
    if v_count <> 0 then raise exception 'B deleted A''s candidate'; end if;

    -- ------------------------------------------------------------ 3. C (other household) sees nothing
    perform set_config('request.jwt.claim.sub', v_c::text, true);
    perform set_config('request.jwt.claims', json_build_object('sub', v_c, 'role', 'authenticated')::text, true);
    select count(*) into v_count from public.transaction_candidates;
    if v_count <> 0 then raise exception 'C sees % candidates of another household', v_count; end if;

    -- ------------------------------------------------------------ 4. retention: only old rows go
    set local role postgres;
    alter table public.transaction_candidates disable trigger set_transaction_candidates_updated_at;
    update public.transaction_candidates set updated_at = now() - interval '31 days' where id = v_on_shared;   -- reviewed long ago
    alter table public.transaction_candidates disable trigger transaction_candidates_guard_update;
    update public.transaction_candidates set posted_at = now() - interval '31 days' where id = v_unmapped;    -- never reviewed
    alter table public.transaction_candidates enable trigger transaction_candidates_guard_update;
    alter table public.transaction_candidates enable trigger set_transaction_candidates_updated_at;
    if public.purge_transaction_candidates_older_than(30) <> 2 then raise exception 'purge should delete exactly the 2 old candidates'; end if;
    if not exists (select 1 from public.transaction_candidates where id = v_on_a_own) then raise exception 'purge deleted a fresh pending candidate'; end if;

    -- ------------------------------------------------------------ 5. deleting the account keeps the candidate, unmapped
    delete from public.accounts where id = v_a_own;
    if exists (select 1 from public.transaction_candidates where id = v_on_a_own and account_id is not null) then
        raise exception 'candidate should survive its account, unmapped';
    end if;

    raise notice 'notification_capture.sql (transaction_candidates): all checks passed';
end;
$$;

rollback;
