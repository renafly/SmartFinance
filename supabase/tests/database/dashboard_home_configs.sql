-- Regression test for the per-person Home settings
-- (public.dashboard_home_configs, 20261224090000_dashboard_home_configs.sql):
-- one person cannot reach another's row, anon reaches nothing.
--
-- Self-contained like notes_rls.sql: it creates its own auth users and
-- profiles inside the transaction and rolls everything back at the end.

begin;

do $$
declare
    v_user_a uuid := gen_random_uuid();
    v_user_b uuid := gen_random_uuid();
    v_count int;
    v_error_caught boolean;
    v_user uuid;
begin
    foreach v_user in array array[v_user_a, v_user_b] loop
        insert into auth.users (
            instance_id, id, aud, role, email, encrypted_password,
            email_confirmed_at, created_at, updated_at,
            raw_app_meta_data, raw_user_meta_data, is_super_admin,
            confirmation_token, recovery_token, email_change_token_new, email_change
        ) values (
            '00000000-0000-0000-0000-000000000000',
            v_user, 'authenticated', 'authenticated',
            'home-test-' || v_user || '@example.com',
            crypt('password123', gen_salt('bf')),
            now(), now(), now(),
            '{"provider":"email","providers":["email"]}', '{}', false,
            '', '', '', ''
        );

        insert into public.profiles (id, email, full_name)
        values (v_user, 'home-test-' || v_user || '@example.com', 'Home Test User')
        on conflict (id) do nothing;
    end loop;

    -- 1. A saves and reads their own row.
    perform set_config('request.jwt.claim.sub', v_user_a::text, true);
    perform set_config('request.jwt.claims', json_build_object('sub', v_user_a, 'role', 'authenticated')::text, true);
    set local role authenticated;

    insert into public.dashboard_home_configs (profile_id) values (v_user_a);

    select count(*) into v_count from public.dashboard_home_configs;
    if v_count <> 1 then
        raise exception 'Expected A to read their own row, got % row(s)', v_count;
    end if;

    -- 2. B cannot see, change, delete or forge A's row.
    perform set_config('request.jwt.claim.sub', v_user_b::text, true);
    perform set_config('request.jwt.claims', json_build_object('sub', v_user_b, 'role', 'authenticated')::text, true);

    select count(*) into v_count from public.dashboard_home_configs;
    if v_count <> 0 then
        raise exception 'B can see A''s Home settings';
    end if;

    update public.dashboard_home_configs set show_timeline = false where profile_id = v_user_a;
    get diagnostics v_count = row_count;
    if v_count <> 0 then
        raise exception 'B was able to edit A''s Home settings';
    end if;

    delete from public.dashboard_home_configs where profile_id = v_user_a;
    get diagnostics v_count = row_count;
    if v_count <> 0 then
        raise exception 'B was able to delete A''s Home settings';
    end if;

    v_error_caught := false;
    begin
        insert into public.dashboard_home_configs (profile_id) values (v_user_a);
    exception when insufficient_privilege then
        v_error_caught := true;
    end;
    if not v_error_caught then
        raise exception 'B was able to insert a row for A';
    end if;

    -- 3. anon has no access at all.
    set local role anon;
    v_error_caught := false;
    begin
        select count(*) into v_count from public.dashboard_home_configs;
    exception when insufficient_privilege then
        v_error_caught := true;
    end;
    if not v_error_caught then
        raise exception 'anon was able to query public.dashboard_home_configs';
    end if;
end;
$$;

rollback;
